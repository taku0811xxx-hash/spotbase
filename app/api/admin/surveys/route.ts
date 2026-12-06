import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyOperator } from "@/lib/auth/verifyOperator";
import { isSurveyEnabled } from "@/lib/surveyEnabled";

// アンケート回答の一覧(運営者の管理者だけ)。新しい順に最大500件。集計は画面側で行う。
export async function GET(req: NextRequest) {
  if (!isSurveyEnabled()) return NextResponse.json({ error: "受け付けていません" }, { status: 404 });
  const auth = await verifyOperator(req, "surveys");
  if (!auth.ok) return auth.response;
  const snap = await getAdminDb().collection("survey_responses").orderBy("createdAt", "desc").limit(500).get();
  return NextResponse.json({ responses: snap.docs.map((d) => ({ ...d.data(), id: d.id })) });
}
