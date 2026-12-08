// 記録の読み取りAPIが返す形(外部依存なし)。返す項目はここで列挙したものだけ。
// 読める条件は firestore.rules の visit_records と同じにする。
import type { Contact, ScheduleRow } from "./recordModel";
import type { ReactionSummary } from "./reactionModel";

export type Viewer = { uid: string; organizationId: string; isAdmin: boolean };
type Data = Record<string, unknown>;

export function canReadRecord(r: Data, who: Viewer): boolean {
  return !!who.organizationId && r.organizationId === who.organizationId && !r.deletedAt &&
    (r.visibility === "org" || r.authorUid === who.uid || who.isAdmin);
}

// 一覧の1行
export type RecordTitle = {
  id: string; visitDate: string; kind: string; productionId: string | null; productionName: string;
  authorName: string; authorJobType: string; secret: boolean;
  mine: boolean; reactions?: ReactionSummary; // 集計は一覧の取得時に付ける
};
export const TITLE_SOURCE_FIELDS = [
  "organizationId", "authorUid", "visibility", "deletedAt", "createdAt",
  "visitDate", "kind", "productionId", "productionName", "authorName", "authorJobType",
];

const text = (v: unknown) => (typeof v === "string" ? v : "");
const millis = (v: unknown) => (v as { toMillis?: () => number } | null)?.toMillis?.() ?? 0;

// 利用者が読める記録の見出し。訪問日の新しい順(同じ日は作成の新しい順)。
export function recordTitles(docs: readonly { id: string; data: Data }[], who: Viewer): RecordTitle[] {
  return docs
    .filter((d) => canReadRecord(d.data, who))
    .sort((a, b) => text(b.data.visitDate).localeCompare(text(a.data.visitDate)) ||
      millis(b.data.createdAt) - millis(a.data.createdAt))
    .map(({ id, data }) => ({
      id, visitDate: text(data.visitDate), kind: text(data.kind),
      productionId: text(data.productionId) || null, productionName: text(data.productionName),
      authorName: text(data.authorName), authorJobType: text(data.authorJobType),
      secret: data.visibility !== "org",
      mine: data.authorUid === who.uid,
    }));
}

// 「過去の記録をコピー」の選択肢の上限
export const MAX_COPY_CHOICES = 30;

export type RecordDetail = {
  id: string; siteId: string; authorUid: string; authorName: string; authorJobType: string;
  kind: string; visitDate: string; visibility: "org" | "secret"; productionId: string | null; productionName: string;
  common: Record<string, string>; typeFields: Record<string, string>;
  photos: { path: string; caption: string }[]; drawings: { path: string; fileName: string }[];
  contacts: Contact[]; schedule: ScheduleRow[];
};

export function recordDetail(id: string, data: Data): RecordDetail {
  const d = data as Partial<RecordDetail>;
  return {
    id, siteId: text(d.siteId), authorUid: text(d.authorUid), authorName: text(d.authorName),
    authorJobType: text(d.authorJobType), kind: text(d.kind), visitDate: text(d.visitDate),
    visibility: d.visibility === "org" ? "org" : "secret",
    productionId: d.productionId ?? null, productionName: text(d.productionName),
    common: d.common ?? {}, typeFields: d.typeFields ?? {}, photos: d.photos ?? [], drawings: d.drawings ?? [],
    contacts: d.contacts ?? [], schedule: d.schedule ?? [],
  };
}

// 場所ごとの最終更新時刻(site_record_changes)。秘匿の記録の更新は、本人と管理者の値にだけ表れる。
export type SiteChanges = { organizationId?: unknown; openAt?: number; ownAt?: Record<string, number> };

export function changeVersion(changes: SiteChanges | undefined, who: Viewer): number {
  if (!changes || !who.organizationId || changes.organizationId !== who.organizationId) return 0;
  const own = who.isAdmin ? Object.values(changes.ownAt ?? {}) : [changes.ownAt?.[who.uid] ?? 0];
  return Math.max(changes.openAt ?? 0, 0, ...own);
}
