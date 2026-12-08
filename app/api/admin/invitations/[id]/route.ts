import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import {
  belongsToOrg, canSendNow, INVITATION_DAYS, INVITE_SEND_LIMIT, type InvitationDoc,
} from "@/lib/invites";
import { INVITATIONS, deliverInvitation, recordSent } from "@/lib/invitationServer";

// 管理者専用: 招待の再送(POST。期限も更新)と取り消し(DELETE)。他組織・存在しないIDはどちらも404。

type Ctx = { params: Promise<{ id: string }> };
const ID_RE = /^[0-9a-f]{64}$/;
const error = (message: string, status: number) => NextResponse.json({ error: message }, { status });
const notFound = () => error("招待が見つかりません", 404);

export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: INVITE_SEND_LIMIT });
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;
  if (!ID_RE.test(id)) return notFound();
  try {
    const db = getAdminDb();
    const ref = db.collection(INVITATIONS).doc(id);
    const result = await db.runTransaction(async (tx) => {
      const inv = (await tx.get(ref)).data() as InvitationDoc | undefined;
      if (!inv || !belongsToOrg(inv, auth.profile.organizationId) || inv.status !== "pending") return "notfound" as const;
      const now = Date.now();
      if (!canSendNow(inv.lastAttemptAtMs, now)) return "soon" as const;
      tx.update(ref, { lastAttemptAtMs: now, expiresAtMs: now + INVITATION_DAYS * 86_400_000 });
      return { email: inv.email };
    });
    if (result === "notfound") return notFound();
    if (result === "soon") return error("直前に送信しています。1分ほど待ってからお試しください", 429);
    const delivery = await deliverInvitation(result.email, `${req.nextUrl.origin}/login`);
    if (delivery === "sent") await recordSent(id);
    return NextResponse.json({ delivery });
  } catch (err) {
    console.error("invitation resend failed:", err instanceof Error ? err.message : err);
    return error("再送に失敗しました", 500);
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "invite-revoke", limit: 30 } });
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;
  if (!ID_RE.test(id)) return notFound();
  try {
    const db = getAdminDb();
    const ref = db.collection(INVITATIONS).doc(id);
    const ok = await db.runTransaction(async (tx) => {
      const inv = (await tx.get(ref)).data() as InvitationDoc | undefined;
      if (!inv || !belongsToOrg(inv, auth.profile.organizationId) || inv.status !== "pending") return false;
      tx.update(ref, { status: "revoked", revokedAtMs: Date.now() });
      return true;
    });
    return ok ? NextResponse.json({ ok: true }) : notFound();
  } catch (err) {
    console.error("invitation revoke failed:", err instanceof Error ? err.message : err);
    return error("取り消しに失敗しました", 500);
  }
}
