import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { parseAccessLevel, ROLE_ERRORS } from "@/lib/memberModel";
import { changeAccessLevel } from "@/lib/memberServer";

// 管理者専用: 自組織のメンバーの権限を変える。他組織・存在しないuidはどちらも404。
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ uid: string }> }) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "member-role", limit: 20 } });
  if (!auth.ok) return auth.response;
  const { uid } = await ctx.params;
  const reply = (key: keyof typeof ROLE_ERRORS) =>
    NextResponse.json({ error: ROLE_ERRORS[key][1] }, { status: ROLE_ERRORS[key][0] });
  if (!uid || uid.length > 128 || uid.includes("/")) return reply("notfound");
  const next = parseAccessLevel((await req.json().catch(() => null))?.accessLevel);
  if (!next) return NextResponse.json({ error: "権限が正しくありません" }, { status: 400 });
  const result = await changeAccessLevel(auth, uid, next);
  return result === "ok" || result === "unchanged" ? NextResponse.json({ ok: true }) : reply(result);
}
