import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebaseAdmin";
import { checkIpRateLimit, getClientIp } from "@/lib/rateLimitIp";
import { hashInviteToken } from "@/lib/inviteToken";
import { canClaim, parseRegisterInput, type InviteDoc } from "@/lib/invites";

// 未認証(例外的に verifyRequest を使わない): 招待リンクからのユーザー登録。
// 権限・組織・分類は招待ドキュメントの値だけを使い、クライアント入力は使わない。
// 失敗時は理由を区別しない汎用メッセージにする(メール登録済み・トークンの有無を推測させない)。

const GENERIC = "登録できませんでした。招待リンクと入力内容をご確認ください";
const fail = (status = 400) => NextResponse.json({ error: GENERIC }, { status });

export async function POST(req: NextRequest) {
  if (!checkIpRateLimit("join-register", getClientIp(req), 10, 10 * 60_000)) {
    return NextResponse.json({ error: "リクエストが多すぎます。しばらく待ってからお試しください" }, { status: 429 });
  }
  const input = parseRegisterInput(await req.json().catch(() => null));
  if (!input) return fail();

  const db = getAdminDb();
  const adminAuth = getAdminAuth();
  let inviteId: string;
  let claimedAtMs = 0;
  let inv: InviteDoc;

  try {
    const q = await db.collection("invites").where("tokenHash", "==", hashInviteToken(input.token)).limit(1).get();
    if (q.empty) return fail();
    inviteId = q.docs[0].id;
    const ref = db.collection("invites").doc(inviteId);

    // 1) トランザクションで pending → claiming(同時に2人が通ることを防ぐ)
    const claimed = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const cur = snap.data() as InviteDoc | undefined;
      if (!snap.exists || !cur || !canClaim(cur, Date.now())) return null;
      const at = Date.now();
      tx.update(ref, { status: "claiming", claimingAtMs: at });
      return { cur, at };
    });
    if (!claimed) return fail();
    inv = claimed.cur;
    claimedAtMs = claimed.at;
  } catch (err) {
    console.error("join claim failed:", err instanceof Error ? err.message : err);
    return fail(500);
  }

  const ref = db.collection("invites").doc(inviteId);
  // 自分のclaimingだけを pending に戻す(失敗時の解放)
  const release = async () => {
    try {
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const cur = snap.data() as InviteDoc | undefined;
        if (cur?.status === "claiming" && cur.claimingAtMs === claimedAtMs) {
          tx.update(ref, { status: "pending", claimingAtMs: null });
        }
      });
    } catch (e) {
      // 戻せなくても、claimingは2分で pending として扱い直される
      console.error("invite release failed:", e instanceof Error ? e.message : e);
    }
  };

  // 2) Authユーザー作成(メール登録済み等の失敗は、理由を出さず解放して汎用エラー)
  let newUid: string;
  try {
    const u = await adminAuth.createUser({ email: input.email, password: input.password, displayName: input.name });
    newUid = u.uid;
  } catch (err) {
    const code = (err as { code?: string })?.code ?? "";
    console.error("join createUser failed:", code);
    await release();
    return fail(code === "auth/email-already-exists" ? 400 : 500);
  }

  // 3) users書き込みと招待の使用済み更新を1トランザクションで(自分のclaimingのままである場合のみ)
  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const cur = snap.data() as InviteDoc | undefined;
      if (!cur || cur.status !== "claiming" || cur.claimingAtMs !== claimedAtMs) {
        throw new Error("invite no longer claimable");
      }
      tx.set(db.collection("users").doc(newUid), {
        name: input.name,
        email: input.email,
        organizationId: inv.organizationId,
        organizationName: inv.organizationName,
        category: inv.category,
        accessLevel: "member",
        createdAt: new Date(),
        invitedBy: "invite",
      });
      tx.update(ref, { status: "used", usedAtMs: Date.now(), usedBy: newUid, claimingAtMs: null });
    });
  } catch (err) {
    // 補償処理: 作成済みのAuthユーザーを削除して元に戻す(create-userと同じ考え方)
    console.error("join users write failed. Authユーザーを削除します:", err instanceof Error ? err.message : err);
    try {
      await adminAuth.deleteUser(newUid);
    } catch (delErr) {
      console.error(`Authのみ残存、uid=${newUid}`, delErr);
    }
    await release();
    return fail(500);
  }

  return NextResponse.json({ ok: true });
}
