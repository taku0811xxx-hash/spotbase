import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { isContactFormEnabled } from "@/lib/lpContent";

// お問い合わせの一覧と状態の切り替え。問い合わせは運営者あてなので、
// 運営者の組織(CONTACT_ADMIN_ORG_ID)の管理者だけに許可する。他の会社の管理者は 403。未設定なら全員 403。
async function verifyOperator(req: NextRequest) {
  if (!isContactFormEnabled()) return { ok: false as const, response: NextResponse.json({ error: "受け付けていません" }, { status: 404 }) };
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "inquiries", limit: 60 } });
  if (!auth.ok) return auth;
  const operatorOrg = process.env.CONTACT_ADMIN_ORG_ID?.trim();
  if (!operatorOrg || auth.profile.organizationId !== operatorOrg) {
    return { ok: false as const, response: NextResponse.json({ error: "運営者の管理者のみ実行できます" }, { status: 403 }) };
  }
  return auth;
}

export async function GET(req: NextRequest) {
  const auth = await verifyOperator(req);
  if (!auth.ok) return auth.response;
  const snap = await getAdminDb().collection("contact_inquiries").orderBy("createdAt", "desc").limit(200).get();
  return NextResponse.json({ inquiries: snap.docs.map((d) => ({ ...d.data(), id: d.id })) });
}

export async function PATCH(req: NextRequest) {
  const auth = await verifyOperator(req);
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => null);
  const { id, status } = body ?? {};
  if (typeof id !== "string" || !/^[A-Za-z0-9]{1,64}$/.test(id) || (status !== "open" && status !== "done")) {
    return NextResponse.json({ error: "入力が正しくありません" }, { status: 400 });
  }
  const ref = getAdminDb().collection("contact_inquiries").doc(id);
  if (!(await ref.get()).exists) return NextResponse.json({ error: "見つかりません" }, { status: 404 });
  await ref.update({ status });
  return NextResponse.json({ ok: true });
}
