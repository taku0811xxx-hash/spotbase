import {
  addDoc, collection, deleteDoc, deleteField, doc, getDocs, onSnapshot, query, serverTimestamp,
  Timestamp, updateDoc, where, type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";
import {
  ANNOTATION_KINDS, ANNOTATION_SHAPES, MAX_MEASURED, MAX_POLYGON_POINTS, MIN_POINTS, measuredUnit, parseAnnotationData,
} from "./siteAnnotationParse";
import { areaM2, formatArea, formatLength, lengthM } from "./measure";

export { ANNOTATION_KINDS, ANNOTATION_SHAPES, MAX_MEASURED, MAX_POLYGON_POINTS, MIN_POINTS, measuredUnit };

// SpotBase本体(pro)専用: 事前確認の「現場メモ」(地図への描き込み)。
// トップレベルの site_annotations に置き、organizationId / category(親ピンのものを複製)で
// pins と同じルールでアクセス制御する(firestore.rules の site_annotations 参照)。
// 作成者・更新者は uid が正で、名前(createdByName / updatedByName)は表示用の複製。
// ルールは users.name との一致を検証するが、後から users.name が変わっても過去の名前は更新されない。

export type AnnotationKind = (typeof ANNOTATION_KINDS)[number];
export type AnnotationShape = (typeof ANNOTATION_SHAPES)[number];
export type Measured = { value: number; unit: "m" | "m2" };
export type LatLng = { lat: number; lng: number };

export const KIND_META: Record<AnnotationKind, { label: string; icon: string; color: string; hint: string }> = {
  parking: { label: "駐車位置", icon: "P", color: "#2563eb", hint: "中継車・機材車" },
  power: { label: "電源", icon: "⚡", color: "#d97706", hint: "電源が取れる場所" },
  entrance: { label: "出入口", icon: "⇥", color: "#16a34a", hint: "出入口・搬入口" },
  line: { label: "回線", icon: "≋", color: "#7c3aed", hint: "電波・有線・Wi-Fi の状況" },
  caution: { label: "注意", icon: "!", color: "#dc2626", hint: "立入禁止・許可が必要など" },
  memo: { label: "メモ", icon: "✎", color: "#4b5563", hint: "その他" },
  dimension: { label: "寸法", icon: "↔", color: "#0f766e", hint: "道幅・広さなどの測定" },
};

export const MAX_LABEL = 40;
export const MAX_NOTE = 1000;
// 1ピンあたりの件数上限。Firestoreルールでは件数を数えられないため、クライアント側のみの制限。
export const MAX_ANNOTATIONS_PER_PIN = 200;
export const STALE_DAYS = 180;

export type SiteAnnotation = {
  id: string;
  organizationId: string;
  category: string;
  pinId: string;
  kind: AnnotationKind;
  shape: AnnotationShape;
  points: LatLng[];
  label: string;
  note: string;
  measured?: Measured | null;
  lastConfirmedAt: Timestamp | null;
  createdBy: string;
  createdByName: string;
  updatedBy: string;
  updatedByName: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
};

export type AnnotationScope = { organizationId: string; category: string; isAdmin: boolean };
export type AnnotationActor = { uid: string; name: string };
export type AnnotationDraft = {
  kind: AnnotationKind; shape: AnnotationShape; points: LatLng[]; label: string; note: string;
  measured: Measured | null;
};

const COL = "site_annotations";

// 航空写真上の目安の値。点は値なし(null)。
export function estimateText(a: { shape: AnnotationShape; points: LatLng[] }): string | null {
  if (a.shape === "line") return a.points.length >= 2 ? formatLength(lengthM(a.points)) : null;
  if (a.shape === "polygon") return a.points.length >= 3 ? formatArea(areaM2(a.points)) : null;
  return null;
}

export function measureText(a: { shape: AnnotationShape; points: LatLng[]; measured?: Measured | null }): string | null {
  const estimate = estimateText(a);
  if (!estimate) return null;
  const m = a.measured;
  return `目安(航空写真): ${estimate}${m ? ` / 実測: ${m.value} ${m.unit === "m" ? "m" : "m²"}` : ""}`;
}

export function isStale(a: Pick<SiteAnnotation, "lastConfirmedAt">, now = Date.now()): boolean {
  if (!a.lastConfirmedAt) return false; // 書き込み直後(サーバー時刻の確定前)は新しい扱い
  return now - a.lastConfirmedAt.toMillis() > STALE_DAYS * 86400000;
}

export function daysAgo(ts: Timestamp | null, now = Date.now()): number | null {
  if (!ts) return null;
  return Math.max(0, Math.floor((now - ts.toMillis()) / 86400000));
}

export function formatDaysAgo(n: number | null): string {
  if (n === null) return "たった今";
  return n === 0 ? "今日" : `${n}日前`;
}

export function isPermissionError(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "permission-denied";
}

function buildQuery(pinId: string, scope: AnnotationScope, byCategory: boolean) {
  const base = [where("organizationId", "==", scope.organizationId)];
  if (byCategory) base.push(where("category", "==", scope.category));
  return query(collection(db, COL), ...base, where("pinId", "==", pinId));
}

export function subscribeAnnotations(
  pinId: string,
  scope: AnnotationScope,
  onData: (list: SiteAnnotation[]) => void,
  onError: (e: unknown) => void
): Unsubscribe {
  let stop: Unsubscribe = () => {};
  let closed = false;
  // 組織の全員が読める。ルールの反映前は権限エラーになるので、そのときだけ従来の条件で購読し直す。
  const listen = (byCategory: boolean) => {
    stop = onSnapshot(
      buildQuery(pinId, scope, byCategory),
      // 地図・航空写真・見取り図のレイヤーはすべてこの結果だけを描くので、不正データはここで一括して除く。
      (snap) => onData(snap.docs.flatMap((d) => {
        const data = parseAnnotationData(d.data({ serverTimestamps: "estimate" }));
        return data ? [{ ...(data as Omit<SiteAnnotation, "id">), id: d.id }] : [];
      })),
      (e) => {
        if (!closed && !byCategory && !scope.isAdmin && isPermissionError(e)) listen(true);
        else onError(e);
      }
    );
  };
  listen(false);
  return () => { closed = true; stop(); };
}

export async function createAnnotation(
  pinId: string, pin: { organizationId: string; category: string }, actor: AnnotationActor, d: AnnotationDraft
) {
  await addDoc(collection(db, COL), {
    organizationId: pin.organizationId, category: pin.category, pinId,
    kind: d.kind, shape: d.shape, points: d.points, label: d.label, note: d.note,
    ...(d.measured && { measured: d.measured }),
    lastConfirmedAt: serverTimestamp(),
    createdBy: actor.uid, createdByName: actor.name, updatedBy: actor.uid, updatedByName: actor.name,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
}

// 内容の編集。確認日は変えない(「確認した」ボタンだけが更新する)。
export async function updateAnnotation(id: string, actor: AnnotationActor, d: AnnotationDraft) {
  await updateDoc(doc(db, COL, id), {
    kind: d.kind, shape: d.shape, points: d.points, label: d.label, note: d.note,
    measured: d.measured ?? deleteField(),
    updatedBy: actor.uid, updatedByName: actor.name, updatedAt: serverTimestamp(),
  });
}

export async function confirmAnnotation(id: string, actor: AnnotationActor) {
  await updateDoc(doc(db, COL, id), {
    lastConfirmedAt: serverTimestamp(),
    updatedBy: actor.uid, updatedByName: actor.name, updatedAt: serverTimestamp(),
  });
}

export async function deleteAnnotation(id: string) {
  await deleteDoc(doc(db, COL, id));
}

export function canDeleteAnnotation(a: SiteAnnotation, actor: { uid: string; isAdmin: boolean }) {
  return actor.isAdmin || a.createdBy === actor.uid;
}

// ピン削除時の後始末(ベストエフォート)。削除できるのは作成者か管理者のみのため、
// 他人の描き込みが残る場合は孤立したまま残す。孤立した描き込みは pinId で引くため、
// どの画面・集計にも現れない(バックアップには残る)。
export async function deleteAnnotationsForPin(
  pinId: string, scope: AnnotationScope, actor: { uid: string }
): Promise<void> {
  try {
    const snap = await getDocs(buildQuery(pinId, scope, !scope.isAdmin));
    await Promise.allSettled(
      snap.docs
        .filter((d) => scope.isAdmin || d.data().createdBy === actor.uid)
        .map((d) => deleteDoc(d.ref))
    );
  } catch {
    // ルール未デプロイ等でも、ピン削除自体は妨げない
  }
}
