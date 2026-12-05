import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { getOrgJobTypes } from "@/lib/jobTypesServer";

// 管理者専用: 自組織のメンバーの職種を設定する。他組織・存在しないuidはどちらも404。
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ uid: string }> }) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "member-update", limit: 60 } });
  if (!auth.ok) return auth.response;
  const { uid } = await ctx.params;
  const notFound = () => NextResponse.json({ error: "メンバーが見つかりません" }, { status: 404 });
  if (!uid || uid.length > 128 || uid.includes("/")) return notFound();
  const body = await req.json().catch(() => null);
  const jobTypes = await getOrgJobTypes(auth.profile.organizationId);
  if (typeof body?.category !== "string" || !jobTypes.includes(body.category)) {
    return NextResponse.json({ error: "職種が正しくありません" }, { status: 400 });
  }
  const ref = getAdminDb().collection("users").doc(uid);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.organizationId !== auth.profile.organizationId) return notFound();
  await ref.update({ category: body.category });
  return NextResponse.json({ ok: true });
}
