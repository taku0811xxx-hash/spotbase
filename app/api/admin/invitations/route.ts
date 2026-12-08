import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { getOrgJobTypes } from "@/lib/jobTypesServer";
import {
  buildInvitation, canSendNow, effectiveStatus, isAlreadyMember, validateInvitationInput,
  INVITE_SEND_LIMIT, type InvitationDoc,
} from "@/lib/invites";
import { INVITATIONS, deliverInvitation, findAccount, invitationId, recordSent } from "@/lib/invitationServer";

// 管理者専用: 招待の作成(POST。保留中があれば更新して再送)と一覧(GET)。組織IDは認証済みプロフィールから決める。

export async function POST(req: NextRequest) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: INVITE_SEND_LIMIT });
  if (!auth.ok) return auth.response;
  const { uid, profile } = auth;

  const body = (await req.json().catch(() => null)) ?? {};
  const input = validateInvitationInput(body, await getOrgJobTypes(profile.organizationId));
  if (!input.ok) return NextResponse.json({ error: input.error }, { status: 400 });

  try {
    const db = getAdminDb();
    const account = await findAccount(input.email);
    if (account) {
      const user = await db.collection("users").doc(account.uid).get();
      if (isAlreadyMember(user.data(), profile.organizationId)) {
        return NextResponse.json({ error: "このメールアドレスは、すでにメンバーです" }, { status: 409 });
      }
    }

    const id = invitationId(profile.organizationId, input.email);
    const ref = db.collection(INVITATIONS).doc(id);
    const accepted = await db.runTransaction(async (tx) => {
      const existing = (await tx.get(ref)).data() as InvitationDoc | undefined;
      const now = Date.now();
      if (existing && !canSendNow(existing.lastAttemptAtMs, now)) return false;
      tx.set(ref, buildInvitation({
        ...input,
        organizationId: profile.organizationId,
        organizationName: profile.organizationName ?? "",
        invitedBy: uid,
        nowMs: now,
        existing,
      }));
      return true;
    });
    if (!accepted) {
      return NextResponse.json({ error: "直前に送信しています。1分ほど待ってからお試しください" }, { status: 429 });
    }

    const delivery = await deliverInvitation(input.email, `${req.nextUrl.origin}/login`);
    if (delivery === "sent") await recordSent(id);
    return NextResponse.json({ id, delivery });
  } catch (err) {
    console.error("invitation create failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "招待に失敗しました" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const auth = await verifyRequest(req, { admin: true });
  if (!auth.ok) return auth.response;
  try {
    const snap = await getAdminDb()
      .collection(INVITATIONS)
      .where("organizationId", "==", auth.profile.organizationId)
      .get();
    const now = Date.now();
    const invitations = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as InvitationDoc) }))
      .map((i) => ({
        id: i.id,
        email: i.email,
        category: i.category,
        accessLevel: i.accessLevel,
        status: effectiveStatus(i, now),
        createdAtMs: i.createdAtMs,
        lastSentAtMs: i.lastSentAtMs,
        expiresAtMs: i.expiresAtMs,
      }))
      .filter((i) => i.status === "pending" || i.status === "expired")
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 100);
    return NextResponse.json({ invitations });
  } catch (err) {
    console.error("invitation list failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "招待の取得に失敗しました" }, { status: 500 });
  }
}
