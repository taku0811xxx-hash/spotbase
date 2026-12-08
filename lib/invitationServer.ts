// 招待のサーバー専用処理(Admin SDK・node:crypto)。クライアントから import しない。
import { createHash, randomBytes } from "node:crypto";
import type { UserRecord } from "firebase-admin/auth";
import { getAdminAuth, getAdminDb } from "@/lib/firebaseAdmin";
import { needsPasswordMail } from "@/lib/invites";

export const INVITATIONS = "invitations";

// 組織+メールアドレスで1件に決まるID(保留中の招待が重複しない)
export function invitationId(organizationId: string, email: string): string {
  return createHash("sha256").update(`${organizationId}\n${email}`).digest("hex");
}

export async function findAccount(email: string): Promise<UserRecord | null> {
  try {
    return await getAdminAuth().getUserByEmail(email);
  } catch (err) {
    if ((err as { code?: string }).code === "auth/user-not-found") return null;
    throw err;
  }
}

// Firebase Auth の標準のパスワード再設定メール(Identity Toolkit REST)。
async function sendPasswordSetupMail(email: string, continueUrl: string): Promise<void> {
  const emulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const base = emulator ? `http://${emulator}/identitytoolkit.googleapis.com` : "https://identitytoolkit.googleapis.com";
  const key = process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "";
  const send = (extra: Record<string, string>) =>
    fetch(`${base}/v1/accounts:sendOobCode?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Firebase-Locale": "ja" },
      body: JSON.stringify({ requestType: "PASSWORD_RESET", email, ...extra }),
      signal: AbortSignal.timeout(10_000),
    });
  let res = await send({ continueUrl });
  if (!res.ok) {
    const message: string = (await res.json().catch(() => null))?.error?.message ?? String(res.status);
    // 承認済みドメインに無いURL(プレビュー環境など)は、戻り先なしで送る
    if (!/UNAUTHORIZED_DOMAIN|INVALID_CONTINUE_URI/.test(message)) throw new Error(message);
    console.warn("invite mail: continueUrl が承認されていません:", message);
    res = await send({});
    if (!res.ok) throw new Error(String(res.status));
  }
}

export type DeliveryResult = "sent" | "existing" | "failed";

// アカウントが無ければ作ってパスワード設定メールを送る。使われているアカウントには何もしない。
export async function deliverInvitation(email: string, continueUrl: string): Promise<DeliveryResult> {
  try {
    let account = await findAccount(email);
    if (!account) {
      try {
        // パスワードは誰にも見せない使い捨ての値。本人がメールから設定する。
        account = await getAdminAuth().createUser({ email, password: randomBytes(32).toString("base64url") });
      } catch (err) {
        if ((err as { code?: string }).code !== "auth/email-already-exists") throw err;
        account = await getAdminAuth().getUserByEmail(email);
      }
    }
    if (!needsPasswordMail({ lastSignInTime: account.metadata.lastSignInTime, disabled: account.disabled })) {
      return "existing";
    }
    await sendPasswordSetupMail(email, continueUrl);
    return "sent";
  } catch (err) {
    console.error("invite mail failed:", err instanceof Error ? err.message : err);
    return "failed";
  }
}

export async function recordSent(id: string): Promise<void> {
  const ref = getAdminDb().collection(INVITATIONS).doc(id);
  await getAdminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) tx.update(ref, { lastSentAtMs: Date.now(), sendCount: (snap.data()?.sendCount ?? 0) + 1 });
  });
}
