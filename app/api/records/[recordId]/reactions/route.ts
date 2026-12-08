import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { viewerOf } from "@/lib/recordsRead";
import { parseReactionInput } from "@/lib/reactionModel";
import { dismissOutdated, listReactions, setReaction } from "@/lib/reactionServer";

// 現場記録へのアクション。GET: 一覧、PUT: 押す・取り消す({type, on, note})、DELETE ?uid=: 指摘を消す。
// どれも、処理後の一覧を返す。
type Ctx = { params: Promise<{ recordId: string }> };
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status });
const notFound = () => fail(404, "対象が見つかりません");

async function open(req: NextRequest, ctx: Ctx, key: string, limit: number) {
  const auth = await verifyRequest(req, { rateLimit: { key, limit } });
  if (!auth.ok) return { response: auth.response };
  const { recordId } = await ctx.params;
  if (!ID_RE.test(recordId)) return { response: notFound() };
  return { auth, who: viewerOf(auth), recordId };
}

async function current(who: ReturnType<typeof viewerOf>, recordId: string) {
  const list = await listReactions(who, recordId);
  return list ? NextResponse.json(list) : notFound();
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const c = await open(req, ctx, "record-read", 120);
  return c.response ?? current(c.who, c.recordId);
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const c = await open(req, ctx, "record-reaction", 30);
  if (c.response) return c.response;
  const input = parseReactionInput(await req.json().catch(() => null));
  if (!input) return fail(400, "入力が正しくありません");
  const result = await setReaction(c.who, c.auth.profile, c.recordId, input);
  if (result === "own") return fail(403, "自分の記録には「役に立った」を押せません");
  return result === "ok" ? current(c.who, c.recordId) : notFound();
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const c = await open(req, ctx, "record-reaction", 30);
  if (c.response) return c.response;
  const uid = req.nextUrl.searchParams.get("uid") ?? "";
  if (!uid || uid.length > 128 || uid.includes("/")) return notFound();
  const result = await dismissOutdated(c.who, c.recordId, uid);
  if (result === "forbidden") return fail(403, "指摘を消せるのは、記録した本人と管理者だけです");
  return result === "ok" ? current(c.who, c.recordId) : notFound();
}
