// サーバー専用: 会社の職種一覧を読む。
import { getAdminDb } from "@/lib/firebaseAdmin";
import { DEFAULT_JOB_TYPES, normalizeJobTypes } from "@/lib/jobTypes";

export async function getOrgJobTypes(organizationId: string): Promise<string[]> {
  const snap = await getAdminDb().collection("org_settings").doc(organizationId).get();
  return normalizeJobTypes(snap.data()?.jobTypes) ?? [...DEFAULT_JOB_TYPES];
}
