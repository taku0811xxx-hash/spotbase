// サーバー専用: 組織の無効のメンバー。組織は認証済みプロフィールから決める。
import { getAdminDb } from "@/lib/firebaseAdmin";
import { buildRetired, type Retired } from "@/lib/retiredModel";

export async function retiredFor(organizationId: string): Promise<Retired> {
  const snap = await getAdminDb().collection("users").where("organizationId", "==", organizationId)
    .select("name", "status").get();
  return buildRetired(snap.docs.map((d) => ({ uid: d.id, ...d.data() })));
}
