import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyOperator } from "@/lib/auth/verifyOperator";
import { isContactFormEnabled } from "@/lib/lpContent";

// お問い合わせの一覧と状態の切り替え(運営者の管理者だけ。lib/auth/verifyOperator.ts)。
async function verifyInquiryOperator(req: NextRequest) {
  if (!isContactFormEnabled()) return { ok: false as const, response: NextResponse.json({ error: "受け付けていません" }, { status: 404 }) };
  return verifyOperator(req, "inquiries");
}

export async function GET(req: NextRequest) {
  const auth = await verifyInquiryOperator(req);
  if (!auth.ok) return auth.response;
  const snap = await getAdminDb().collection("contact_inquiries").orderBy("createdAt", "desc").limit(200).get();
  return NextResponse.json({ inquiries: snap.docs.map((d) => ({ ...d.data(), id: d.id })) });
}

export async function PATCH(req: NextRequest) {
  const auth = await verifyInquiryOperator(req);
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
