import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { checkIpRateLimit, getClientIp } from "@/lib/rateLimitIp";
import { hashInviteToken } from "@/lib/inviteToken";
import { buildInvitedUserDoc, canAccept, isValidTokenFormat, type InviteDoc } from "@/lib/invites";

// ログイン済みのアカウントが、招待を受けて組織に参加する。
// 組織なしのアカウントが呼ぶ唯一のAPI(allowNoOrg: true を明示)。
// 失敗の理由(招待なし/期限切れ/使用済み/メール不一致/未認証/すでに所属)は区別しない汎用メッセージにする。
// 組織・分類・権限(member固定)・createdBy は招待から決め、リクエストのトークン以外の入力は使わない。

const GENERIC = "参加できませんでした。招待リンクとアカウントのメール認証をご確認ください";
const fail = (status = 400) => NextResponse.json({ error: GENERIC }, { status });

export async function POST(req: NextRequest) {
  if (!checkIpRateLimit("join-accept", getClientIp(req), 20, 10 * 60_000)) {
    return NextResponse.json({ error: "リクエストが多すぎます。しばらく待ってからお試しください" }, { status: 429 });
  }
  const auth = await verifyRequest(req, { allowNoOrg: true, rateLimit: { key: "join-accept", limit: 10, windowMs: 10 * 60_000 } });
  if (!auth.ok) return auth.response;
  const { uid } = auth;

  const body = await req.json().catch(() => null);
  const token = body?.token;
  if (!isValidTokenFormat(token)) return fail();

  try {
    // emailVerified は、IDトークンの(古い可能性のある)値ではなく、Admin SDKで取得し直した値を使う
    const account = await getAdminAuth().getUser(uid);
    const db = getAdminDb();
    const q = await db.collection("invites").where("tokenHash", "==", hashInviteToken(token)).limit(1).get();
    if (q.empty) return fail();
    const inviteRef = q.docs[0].ref;
    const userRef = db.collection("users").doc(uid);

    // 1トランザクション: 招待を使用済みにし、users/{uid} を作成する(二重参加・二重使用を防ぐ)
    const ok = await db.runTransaction(async (tx) => {
      const [inviteSnap, userSnap] = await Promise.all([tx.get(inviteRef), tx.get(userRef)]);
      const invite = inviteSnap.data() as InviteDoc | undefined;
      const now = Date.now();
      if (
        !canAccept({
          invite,
          accountEmail: account.email,
          emailVerified: account.emailVerified === true,
          userDocExists: userSnap.exists, // すでにusersがある=組織に所属済み(1人1組織)
          nowMs: now,
        }) ||
        !invite ||
        !account.email
      ) {
        return false;
      }
      tx.create(
        userRef,
        buildInvitedUserDoc(invite, { displayName: account.displayName, email: account.email }, new Date(now))
      );
      tx.update(inviteRef, { status: "used", usedAtMs: now, usedBy: uid });
      return true;
    });
    if (!ok) return fail();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("join accept failed:", err instanceof Error ? err.message : err);
    return fail(500);
  }
}
