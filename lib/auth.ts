import {
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  createUserWithEmailAndPassword,
  updateProfile,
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

// pro(SpotBase)の自己登録: アカウント作成 → 表示名の設定 → 確認メール送信。
// この時点ではどの組織にも属さない(users は作らない。参加は招待の /api/join/accept で行う)。
export async function registerProAccount(email: string, password: string, displayName: string) {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(cred.user, { displayName });
  await sendEmailVerification(cred.user);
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
