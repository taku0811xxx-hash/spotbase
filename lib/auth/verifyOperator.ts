import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth/verifyRequest";

// 運営者あてのデータ(お問い合わせ・アンケート)の閲覧用。運営者の組織(CONTACT_ADMIN_ORG_ID)の管理者だけに許可する。
// 他の会社の管理者は 403。未設定なら全員 403。
export async function verifyOperator(req: NextRequest, rateKey: string, limit = 60) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: rateKey, limit } });
  if (!auth.ok) return auth;
  const operatorOrg = process.env.CONTACT_ADMIN_ORG_ID?.trim();
  if (!operatorOrg || auth.profile.organizationId !== operatorOrg) {
    return { ok: false as const, response: NextResponse.json({ error: "運営者の管理者のみ実行できます" }, { status: 403 }) };
  }
  return auth;
}
