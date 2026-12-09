import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyOperator } from "@/lib/auth/verifyOperator";
import { isSurveyEnabled } from "@/lib/surveyEnabled";

// アンケート回答の削除(運営者の管理者だけ。試験の回答を消すため。元に戻せない)。
// 記録(survey_deletions)に残すのは、回答IDと日時だけ。回答の内容と連絡先は残さない。
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ responseId: string }> }) {
  if (!isSurveyEnabled()) return NextResponse.json({ error: "受け付けていません" }, { status: 404 });
  const auth = await verifyOperator(req, "surveys-delete", 20);
  if (!auth.ok) return auth.response;
  const notFound = () => NextResponse.json({ error: "回答が見つかりません(削除済みの可能性があります)" }, { status: 404 });
  const { responseId } = await params;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(responseId)) return notFound();

  const db = getAdminDb();
  const ref = db.collection("survey_responses").doc(responseId);
  const deleted = await db.runTransaction(async (tx) => {
    if (!(await tx.get(ref)).exists) return false;
    tx.delete(ref);
    tx.create(db.collection("survey_deletions").doc(), { responseId, deletedAt: Date.now() });
    return true;
  });
  return deleted ? NextResponse.json({ ok: true }) : notFound();
}
