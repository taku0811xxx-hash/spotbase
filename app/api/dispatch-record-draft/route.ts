import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { callAnthropicWithHaikuFallback } from "@/lib/anthropicModel";
import { COMMON_FIELDS } from "@/lib/recordKinds";
import { buildDispatchDraftPrompt, parseDispatchDraft, type DispatchSource } from "@/lib/dispatchDraftModel";
import { cleanForAi } from "@/lib/siteSummaryModel";

// 出動記録1件の本文から、現場記録の共通項目の下書きを作る。保存はしない
// (本人が記録フォームで確認して保存する)。座標は受け取っても使わない。
const ENDPOINT = "/api/dispatch-record-draft";
const DRAFT_KEYS = ["cautions", "nearMiss", "parking", "power", "comms", "permit", "logistics", "memo"];

export async function POST(req: NextRequest) {
  const auth = await verifyRequest(req, { rateLimit: { key: "ai", limit: 10 } });
  if (!auth.ok) return auth.response;
  const fail = (status: number, error: string) => NextResponse.json({ error }, { status });
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return fail(500, "AIの設定がありません。管理者にご連絡ください。");

  const source = (await req.json().catch(() => null)) as DispatchSource | null;
  if (!source || typeof source !== "object") return fail(400, "入力が正しくありません");
  const prompt = buildDispatchDraftPrompt(source, COMMON_FIELDS.filter((f) => DRAFT_KEYS.includes(f.key)), cleanForAi);
  if (!prompt) return fail(400, "出動記録に下書きの材料になる本文がありません");

  const result = await callAnthropicWithHaikuFallback({ apiKey, prompt, maxTokens: 2000, endpoint: ENDPOINT });
  if (!result.success) return fail(502, result.error);
  const common = parseDispatchDraft(result.data, DRAFT_KEYS);
  if (!common) return fail(502, "AIの応答を読み取れませんでした。もう一度お試しください");
  return NextResponse.json({ common });
}
