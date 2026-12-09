import {
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
} from "firebase/auth";
import { auth } from "./firebase";
import { clearAllDrafts } from "./recordDraft";

export async function login(email: string, password: string) {
  await signInWithEmailAndPassword(auth, email, password);
}

export async function logout() {
  // 端末内の記録の下書きを消す(共用の端末で次の人に残さない)
  if (typeof window !== "undefined") clearAllDrafts(window.localStorage);
  await signOut(auth);
}

export async function requestPasswordReset(email: string) {
  await sendPasswordResetEmail(auth, email);
}

// 確認メールの再送(未ログインなら何もしない)
export async function resendVerificationEmail() {
  if (!auth.currentUser) return;
  await sendEmailVerification(auth.currentUser);
}

// メール認証が済んだかをサーバーから取り直して返す
export async function refreshEmailVerified(): Promise<boolean> {
  const u = auth.currentUser;
  if (!u) return false;
  await u.reload();
  if (u.emailVerified) await u.getIdToken(true);
  return u.emailVerified;
}

// ログイン失敗の表示文(/login と /admin/surveys で共通)
export function authErrorMessage(err: unknown): string {
  const code = (err as { code?: string })?.code ?? "";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "IDまたはパスワードが正しくありません";
  }
  if (code === "auth/too-many-requests") {
    return "試行回数が多すぎます。しばらくしてから再度お試しください";
  }
  return "ログインに失敗しました";
}
