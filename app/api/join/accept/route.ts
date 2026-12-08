import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { buildInvitedUserDoc, canAccept, parseMemberName, INVITE_NAME_MAX, type InvitationDoc } from "@/lib/invites";
import { INVITATIONS } from "@/lib/invitationServer";

// 参加用API: ログイン中の本人が、自分あての招待で組織に参加する。
// 組織・職種・権限は招待の値だけを使う。入力で使うのは、招待のIDと名前だけ。
// 失敗の理由は区別しない汎用メッセージにする。

const GENERIC = "参加できませんでした。招待の期限が切れているか、取り消された可能性があります";
const fail = (status = 400, error = GENERIC) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  const auth = await verifyRequest(req, { allowNoOrg: true, rateLimit: { key: "join-accept", limit: 10, windowMs: 10 * 60_000 } });
  if (!auth.ok) return auth.response;
  const { uid } = auth;

  const body = await req.json().catch(() => null);
  const id = body?.invitationId;
  if (typeof id !== "string" || !/^[0-9a-f]{64}$/.test(id)) return fail();
  const name = parseMemberName(body?.name);
  if (!name) return fail(400, `名前を${INVITE_NAME_MAX}文字以内で入力してください`);

  try {
    // emailVerified は、IDトークンの(古い可能性のある)値ではなく、Admin SDKで取得し直した値を使う
    const account = await getAdminAuth().getUser(uid);
    const db = getAdminDb();
    const inviteRef = db.collection(INVITATIONS).doc(id);
    const userRef = db.collection("users").doc(uid);

    // 1トランザクション: 招待を承認済みにし、users/{uid} を作る(二重の使用・二重参加を防ぐ)
    const ok = await db.runTransaction(async (tx) => {
      const [inviteSnap, userSnap] = await Promise.all([tx.get(inviteRef), tx.get(userRef)]);
      const invitation = inviteSnap.data() as InvitationDoc | undefined;
      const now = Date.now();
      const allowed = canAccept({
        invitation,
        accountEmail: account.email,
        emailVerified: account.emailVerified === true,
        userDocExists: userSnap.exists,
        nowMs: now,
      });
      if (!allowed || !invitation || !account.email) return false;
      tx.create(userRef, buildInvitedUserDoc(invitation, name, account.email, new Date(now)));
      tx.update(inviteRef, { status: "accepted", acceptedAtMs: now, acceptedBy: uid });
      return true;
    });
    if (!ok) return fail();
    // Auth の表示名は「ここトレ！」と共有のため、未設定のときだけ入れる
    if (!account.displayName) {
      await getAdminAuth().updateUser(uid, { displayName: name }).catch((err) => console.warn("displayName:", err));
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("join accept failed:", err instanceof Error ? err.message : err);
    return fail(500);
  }
}
