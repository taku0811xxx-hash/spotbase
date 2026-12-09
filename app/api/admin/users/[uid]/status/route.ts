import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { LIFECYCLE_ERRORS } from "@/lib/memberModel";
import { setMemberDisabled } from "@/lib/memberServer";

// 管理者専用: 自組織のメンバーの無効化と復帰。Firebase Auth のアカウントには触らない。
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ uid: string }> }) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "member-status", limit: 20 } });
  if (!auth.ok) return auth.response;
  const { uid } = await ctx.params;
  const reply = (key: keyof typeof LIFECYCLE_ERRORS) =>
    NextResponse.json({ error: LIFECYCLE_ERRORS[key][1] }, { status: LIFECYCLE_ERRORS[key][0] });
  if (!uid || uid.length > 128 || uid.includes("/")) return reply("notfound");
  const disabled = (await req.json().catch(() => null))?.disabled;
  if (typeof disabled !== "boolean") return NextResponse.json({ error: "指定が正しくありません" }, { status: 400 });
  const result = await setMemberDisabled(auth, uid, disabled);
  return result === "ok" || result === "unchanged" ? NextResponse.json({ ok: true }) : reply(result);
}
