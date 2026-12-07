// サーバー専用: 記録の読み取り。組織と権限は認証済みプロフィールから決める。
import { getAdminDb } from "@/lib/firebaseAdmin";
import type { VerifiedProfile } from "@/lib/auth/verifyRequest";
import { timed } from "@/lib/perf";
import { contactHistory } from "@/lib/contactModel";
import {
  canReadRecord, changeVersion, recordDetail, recordTitles, TITLE_SOURCE_FIELDS, type Viewer,
} from "@/lib/recordView";

export const viewerOf = (auth: { uid: string; profile: VerifiedProfile }): Viewer => ({
  uid: auth.uid, organizationId: auth.profile.organizationId, isAdmin: auth.profile.accessLevel === "admin",
});

const siteQuery = (who: Viewer, siteId: string) =>
  getAdminDb().collection("visit_records").where("organizationId", "==", who.organizationId).where("siteId", "==", siteId);

export async function readVersion(who: Viewer, siteId: string): Promise<number> {
  const snap = await timed("records.version", getAdminDb().collection("site_record_changes").doc(siteId).get(), () => 1);
  return changeVersion(snap.data(), who);
}

export async function readTitles(who: Viewer, siteId: string) {
  // 版を先に読む(読む間に書き込まれても、次の確認で取り直せる)
  const version = await readVersion(who, siteId);
  const snap = await timed("records.titles", siteQuery(who, siteId).select(...TITLE_SOURCE_FIELDS).get(), (s) => s.size);
  return { version, records: recordTitles(snap.docs.map((d) => ({ id: d.id, data: d.data() })), who) };
}

export async function readContactHistory(who: Viewer, siteId: string) {
  const snap = await siteQuery(who, siteId)
    .select("organizationId", "authorUid", "visibility", "deletedAt", "visitDate", "productionName",
      "authorName", "authorJobType", "contacts")
    .get();
  return contactHistory(snap.docs.map((d) => d.data()).filter((r) => canReadRecord(r, who)) as never);
}

// 読めない記録は null(存在も知らせない)
export async function readDetail(who: Viewer, recordId: string) {
  const data = (await timed("records.detail", getAdminDb().collection("visit_records").doc(recordId).get(), () => 1)).data();
  return data && canReadRecord(data, who) ? recordDetail(recordId, data) : null;
}
