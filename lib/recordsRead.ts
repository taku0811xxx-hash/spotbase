// サーバー専用: 記録の読み取り。組織と権限は認証済みプロフィールから決める。
import { getAdminDb } from "@/lib/firebaseAdmin";
import type { VerifiedProfile } from "@/lib/auth/verifyRequest";
import { timed } from "@/lib/perf";
import { contactHistory } from "@/lib/contactModel";
import { isLiveSite } from "@/lib/trashModel";
import { retiredFor } from "@/lib/retiredServer";
import { nameByUid, type Retired } from "@/lib/retiredModel";
import { reactionSummaries } from "@/lib/reactionServer";
import {
  canReadRecord, changeVersion, recordDetail, recordTitles, TITLE_SOURCE_FIELDS, type Viewer,
} from "@/lib/recordView";

export const viewerOf = (auth: { uid: string; profile: VerifiedProfile }): Viewer => ({
  uid: auth.uid, organizationId: auth.profile.organizationId, isAdmin: auth.profile.accessLevel === "admin",
});

const siteQuery = (who: Viewer, siteId: string) =>
  getAdminDb().collection("visit_records").where("organizationId", "==", who.organizationId).where("siteId", "==", siteId);

const mask = (retired: Retired, d: FirebaseFirestore.DocumentData): FirebaseFirestore.DocumentData =>
  ({ ...d, authorName: nameByUid(retired, d.authorUid, String(d.authorName ?? "")) });

// 削除済みの場所の記録は、記録を書き換えずに、まとめて見せない
const liveSite = async (who: Viewer, siteId: string) =>
  isLiveSite((await getAdminDb().collection("pins").doc(siteId).get()).data(), who.organizationId);

export async function readVersion(who: Viewer, siteId: string): Promise<number> {
  const snap = await timed("records.version", getAdminDb().collection("site_record_changes").doc(siteId).get(), () => 1);
  return changeVersion(snap.data(), who);
}

export async function readTitles(who: Viewer, siteId: string) {
  // 版を先に読む(読む間に書き込まれても、次の確認で取り直せる)
  const version = await readVersion(who, siteId);
  if (!(await liveSite(who, siteId))) return { version, records: [] };
  const snap = await timed("records.titles", siteQuery(who, siteId).select(...TITLE_SOURCE_FIELDS).get(), (s) => s.size);
  const retired = await retiredFor(who.organizationId);
  const records = recordTitles(snap.docs.map((d) => ({ id: d.id, data: mask(retired, d.data()) })), who);
  const reactions = await timed("records.reactions", reactionSummaries(who, records.map((r) => r.id)), (m) => m.size);
  return { version, records: records.map((r) => ({ ...r, reactions: reactions.get(r.id) })) };
}

export async function readContactHistory(who: Viewer, siteId: string) {
  if (!(await liveSite(who, siteId))) return [];
  const snap = await siteQuery(who, siteId)
    .select("organizationId", "authorUid", "visibility", "deletedAt", "visitDate", "productionName",
      "authorName", "authorJobType", "contacts")
    .get();
  const retired = await retiredFor(who.organizationId);
  return contactHistory(snap.docs.map((d) => mask(retired, d.data())).filter((r) => canReadRecord(r, who)) as never);
}

// 読めない記録は null(存在も知らせない)
export async function readDetail(who: Viewer, recordId: string) {
  const data = (await timed("records.detail", getAdminDb().collection("visit_records").doc(recordId).get(), () => 1)).data();
  return data && canReadRecord(data, who) && (await liveSite(who, data.siteId)) ? recordDetail(recordId, mask(await retiredFor(who.organizationId), data)) : null;
}
