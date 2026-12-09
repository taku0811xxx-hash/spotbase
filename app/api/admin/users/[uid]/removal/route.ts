import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { LIFECYCLE_ERRORS } from "@/lib/memberModel";
import { previewRemoval, runRemoval } from "@/lib/removalServer";

// 管理者専用: 無効のメンバーの削除。GET は書き換わる件数の見込み、POST は実行(残りがあれば done: false)。
type Ctx = { params: Promise<{ uid: string }> };

const reply = (key: keyof typeof LIFECYCLE_ERRORS) =>
  NextResponse.json({ error: LIFECYCLE_ERRORS[key][1] }, { status: LIFECYCLE_ERRORS[key][0] });

async function handle(req: NextRequest, ctx: Ctx, rateKey: string, limit: number, run: typeof previewRemoval | typeof runRemoval) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: rateKey, limit } });
  if (!auth.ok) return auth.response;
  const { uid } = await ctx.params;
  if (!uid || uid.length > 128 || uid.includes("/")) return reply("notfound");
  try {
    const { decision, ...result } = await run(auth, uid);
    return decision === "ok" ? NextResponse.json(result) : reply(decision);
  } catch (err) {
    console.error("member removal failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "処理できませんでした。もう一度実行してください" }, { status: 500 });
  }
}

export const GET = (req: NextRequest, ctx: Ctx) => handle(req, ctx, "member-removal-preview", 20, previewRemoval);
export const POST = (req: NextRequest, ctx: Ctx) => handle(req, ctx, "member-removal", 30, runRemoval);
