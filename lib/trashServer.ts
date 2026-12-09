// サーバー専用: ゴミ箱への移動・復元・完全削除。組織と権限は認証済みプロフィールから決める。
import { FieldValue, Timestamp, type DocumentReference } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { getAdminDb } from "@/lib/firebaseAdmin";
import type { VerifiedProfile } from "@/lib/auth/verifyRequest";
import { retiredFor } from "@/lib/retiredServer";
import { nameByUid } from "@/lib/retiredModel";
import { canRestore, filesToDelete, isDeleted, isExpired, MAX_WRITES, type TrashType } from "@/lib/trashModel";
import { writeRecord } from "@/lib/recordsServer";

type Actor = { uid: string; profile: VerifiedProfile };
export type TrashResult = { ok: true } | { ok: false; status: number; error: string };
const fail = (status: number, error: string): TrashResult => ({ ok: false, status, error });
const notFound = () => fail(404, "対象が見つかりません");
const COLLECTION = { record: "visit_records", pin: "pins", production: "productions" } as const;
const CLEAR = { deletedAt: FieldValue.delete(), deletedBy: FieldValue.delete(), deletedByName: FieldValue.delete() };

// 場所と作品の削除(管理者のみ。呼び出し側の verifyRequest で確認する)。ほかの項目は変えない。
export async function trashDoc(actor: Actor, type: "pin" | "production", id: string): Promise<TrashResult> {
  const db = getAdminDb();
  const ref = db.collection(COLLECTION[type]).doc(id);
  return db.runTransaction(async (tx) => {
    const data = (await tx.get(ref)).data();
    if (!data || data.organizationId !== actor.profile.organizationId || isDeleted(data) ||
        (type === "pin" && data.mergedInto)) return notFound();
    tx.update(ref, { deletedAt: Timestamp.now(), deletedBy: actor.uid, deletedByName: actor.profile.name ?? "" });
    return { ok: true };
  });
}

export async function restoreItem(actor: Actor, type: TrashType, id: string): Promise<TrashResult> {
  const db = getAdminDb();
  const who = { uid: actor.uid, organizationId: actor.profile.organizationId, isAdmin: actor.profile.accessLevel === "admin" };
  if (type === "record") {
    const result = await writeRecord(actor, id, { type: "restore" });
    if (result === "ok") return { ok: true };
    return result === "sitedeleted" ? fail(409, "場所が削除されています。先に場所を復元してください") : notFound();
  }
  const ref = db.collection(COLLECTION[type]).doc(id);
  return db.runTransaction(async (tx) => {
    const data = (await tx.get(ref)).data();
    if (!data || !isDeleted(data) || !canRestore(type, data, who)) return notFound();
    if (data.mergedInto && type === "pin") return fail(409, "統合した場所は、「最近の統合」から取り消してください");
    if (data.purgeStartedAt) return fail(409, "完全削除の途中のため、復元できません");
    tx.update(ref, CLEAR);
    return { ok: true };
  });
}

type Purged = { ok: true; writes: number; done: boolean } | { ok: false; status: number; error: string };

// 完全削除。1回の書き込みは budget 件まで。場所は関連データを先に消し、残れば done=false(もう一度実行する)。
export async function purgeItem(organizationId: string, type: TrashType, id: string, budget = MAX_WRITES): Promise<Purged> {
  const db = getAdminDb();
  const ref = db.collection(COLLECTION[type]).doc(id);
  const data = (await ref.get()).data();
  if (!data || data.organizationId !== organizationId || !isDeleted(data) || (type === "pin" && data.mergedInto)) {
    return { ok: false, status: 404, error: "対象が見つかりません" };
  }
  const own = (name: string, field: string, value: string) =>
    db.collection(name).where("organizationId", "==", organizationId).where(field, "==", value).get();

  // 消すドキュメントを、子から順に並べる(本体は最後)
  const children: { ref: DocumentReference; data: Record<string, unknown> }[] = [];
  const add = (snap: FirebaseFirestore.QuerySnapshot) =>
    snap.docs.forEach((d) => children.push({ ref: d.ref, data: { ...d.data(), ...d.data().before } }));
  if (type === "record") {
    add(await own("record_revisions", "recordId", id));
    add(await own("record_reactions", "recordId", id));
  } else if (type === "pin") {
    const sources = (await own("pins", "mergedInto", id)).docs;
    for (const siteId of [id, ...sources.map((d) => d.id)]) {
      const records = await own("visit_records", "siteId", siteId);
      for (const r of records.docs) {
        add(await own("record_revisions", "recordId", r.id));
        add(await own("record_reactions", "recordId", r.id));
      }
      add(records);
      add(await own("site_annotations", "pinId", siteId));
      add(await own("pin_revisions", "pinId", siteId));
      add(await own("site_info_revisions", "siteId", siteId));
      for (const name of ["site_stats", "site_info", "site_proposals", "site_record_changes"]) {
        const snap = await db.collection(name).doc(siteId).get();
        if (snap.data()?.organizationId === organizationId) children.push({ ref: snap.ref, data: {} });
      }
    }
    sources.forEach((d) => children.push({ ref: d.ref, data: d.data() }));
  }
  // 同じドキュメントを2回数えない
  const unique = [...new Map(children.map((c) => [c.ref.path, c])).values()];
  const done = unique.length + 1 <= budget;
  if (!done && type !== "pin") return { ok: true, writes: 0, done: false };
  const batchDocs = done ? unique : unique.slice(0, budget - 1);

  const committed = await db.runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data();
    if (!current || !isDeleted(current)) return false; // 途中で復元された
    for (const c of batchDocs) tx.delete(c.ref);
    if (done) tx.delete(ref);
    else tx.update(ref, { purgeStartedAt: Timestamp.now() });
    return true;
  });
  if (!committed) return { ok: false, status: 409, error: "復元されたため、削除しませんでした" };

  const files = filesToDelete([...batchDocs.map((c) => c.data), ...(done ? [data] : [])], organizationId);
  const bucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (files.length && bucket) {
    // 失敗して残ったファイルは scripts/find-orphan-files.mjs で見つけられる
    await Promise.allSettled(files.map((path) => getStorage().bucket(bucket).file(path).delete({ ignoreNotFound: true })));
  }
  return { ok: true, writes: batchDocs.length + 1, done };
}

export type TrashEntry = { type: TrashType; id: string; name: string; deletedByName: string; deletedAt: number };

export async function listTrash(organizationId: string): Promise<TrashEntry[]> {
  const db = getAdminDb();
  const all = (name: string) => db.collection(name).where("organizationId", "==", organizationId).get();
  const [pins, records, productions] = await Promise.all([all("pins"), all("visit_records"), all("productions")]);
  const retired = await retiredFor(organizationId);
  const pinName = new Map(pins.docs.map((d) => [d.id, String(d.data().name ?? "")]));
  const entries = (type: TrashType, snap: FirebaseFirestore.QuerySnapshot, name: (d: FirebaseFirestore.DocumentData) => string) =>
    snap.docs.filter((d) => isDeleted(d.data()) && !(type === "pin" && d.data().mergedInto)).map((d) => ({
      type, id: d.id, name: name(d.data()), deletedByName: nameByUid(retired, d.data().deletedBy, String(d.data().deletedByName ?? "")),
      deletedAt: d.data().deletedAt.toMillis() as number,
    }));
  return [
    ...entries("record", records, (d) => `${d.visibility === "org" ? "" : "【秘匿】"}${d.visitDate} ${pinName.get(d.siteId) ?? "(場所なし)"} / ${nameByUid(retired, d.authorUid, String(d.authorName ?? ""))}`),
    ...entries("pin", pins, (d) => String(d.name ?? "")),
    ...entries("production", productions, (d) => String(d.name ?? "")),
  ].sort((a, b) => b.deletedAt - a.deletedAt);
}

// 30日を過ぎたものをまとめて完全削除する。書き込みの上限に達したら、残りの件数を返す。
export async function purgeExpired(organizationId: string, now = Date.now()) {
  const targets = (await listTrash(organizationId)).filter((e) => isExpired(e.deletedAt, now));
  let budget = MAX_WRITES, purged = 0;
  for (const t of targets) {
    if (budget < 2) break;
    const result = await purgeItem(organizationId, t.type, t.id, budget);
    if (!result.ok) continue; // 先に場所と一緒に消えた記録など
    budget -= result.writes;
    if (result.done) purged++;
    else break;
  }
  const remaining = (await listTrash(organizationId)).filter((e) => isExpired(e.deletedAt, now)).length;
  return { purged, remaining };
}
