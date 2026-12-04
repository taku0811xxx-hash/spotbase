"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { login, requestPasswordReset } from "@/lib/auth";
import { APP_MODE } from "@/lib/config";
import { isSafeJoinReturnPath } from "@/lib/invites";
import Logo from "@/components/Logo";
import PhotoBottomNav from "@/components/PhotoBottomNav";

function authErrorMessage(err: unknown): string {
  const code = (err as { code?: string })?.code ?? "";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "IDまたはパスワードが正しくありません";
  }
  if (code === "auth/too-many-requests") {
    return "試行回数が多すぎます。しばらくしてから再度お試しください";
  }
  return "ログインに失敗しました";
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [nextPath, setNextPath] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // 新規登録画面で「このメールアドレスは既に登録されています」となった場合に
  // /login?email=... で遷移してくることがあるため、その値をメール欄へ引き継ぐ。
  // useSearchParams()はSuspense境界が必要になるため、CSRのuseEffectで直接読み取る。
  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search);
    const emailFromQuery = q.get("email");
    if (emailFromQuery) setEmail(emailFromQuery);
    // 招待リンクから来た場合の戻り先(サイト内の /join/<トークン> だけを許可)
    const n = q.get("next");
    if (isSafeJoinReturnPath(n)) setNextPath(n);
  }, []);

  const [resetMode, setResetMode] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetMessage, setResetMessage] = useState("");
  const [resetError, setResetError] = useState("");
  const [resetSubmitting, setResetSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email, password);
      // 仮想キーボードを閉じてからメイン画面(地図)へ遷移する。
      // キーボード表示中にMap(Leaflet)を描画すると、iOS Safariの
      // ビューポート縮小状態を引きずってコンテナ幅がズレ、地図が
      // 拡大・はみ出して表示されることがあるための対策。
      (document.activeElement as HTMLElement)?.blur();
      router.push(nextPath ?? "/");
    } catch (err) {
      console.error(err);
      setError(authErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    setResetError("");
    setResetMessage("");
    setResetSubmitting(true);
    try {
      await requestPasswordReset(resetEmail);
      setResetMessage("パスワード再設定用のメールを送信しました。受信箱を確認してください。");
    } catch (err) {
      console.error(err);
      setResetError("送信に失敗しました。IDを確認してください");
    } finally {
      setResetSubmitting(false);
    }
  }

  return (
    <div
      className={`min-h-screen bg-gray-50 flex items-center justify-center p-4 ${
        APP_MODE === "photo" ? "pb-20" : ""
      }`}
    >
      <div className="w-full max-w-sm bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="bg-gray-900 sb-auth-band py-6 flex justify-center">
          <Logo className="text-white" size="lg" />
        </div>
        <div className="p-8">
          <p className="text-sm text-gray-500 text-center mb-6">
            {APP_MODE === "photo" ? "撮りたい写真が必ず見つかる" : "現場情報を蓄積、共有するアプリ"}
          </p>

          {!resetMode ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  ID(メールアドレス)
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  パスワード
                </label>
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
                />
              </div>
              {error && (
                <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-3 py-2">
                  {error}
                </div>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-blue-600 text-white rounded-lg py-2.5 font-medium shadow-sm hover:bg-blue-700 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] transition-all duration-150 disabled:opacity-50"
              >
                {submitting ? "ログイン中..." : "ログイン"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setResetMode(true);
                  setResetEmail(email);
                }}
                className="w-full text-center text-xs text-gray-500 hover:text-gray-700 hover:underline"
              >
                パスワードをお忘れの方はこちら
              </button>
              {/* 自己登録が可能なのは「ここトレ！」のみ。SpotBase本体(pro)は
                  組織管理者が発行するアカウントのみを使う招待制のため表示しない。 */}
              {APP_MODE === "pro" && (
                <div className="text-center text-xs text-gray-500 space-y-1">
                  <p>アカウントをお持ちでない方は、新規登録するか、管理者から届く招待リンクを開いてください。</p>
                  <Link
                    href={nextPath ? `/register?next=${encodeURIComponent(nextPath)}` : "/register"}
                    className="inline-block text-blue-600 hover:underline"
                  >
                    新規登録はこちら
                  </Link>
                </div>
              )}
              {APP_MODE === "photo" && (
                <Link
                  href="/signup"
                  className="block text-center text-xs text-gray-500 hover:text-gray-700 hover:underline"
                >
                  アカウントをお持ちでない方はこちら(新規会員登録)
                </Link>
              )}
            </form>
          ) : (
            <form onSubmit={handleResetSubmit} className="space-y-4">
              <p className="text-xs text-gray-500">
                登録済みのID(メールアドレス)を入力してください。パスワード再設定用のリンクを送ります。
              </p>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  ID(メールアドレス)
                </label>
                <input
                  required
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
                />
              </div>
              {resetMessage && (
                <div className="bg-green-50 border border-green-200 text-green-700 text-sm rounded-lg px-3 py-2">
                  {resetMessage}
                </div>
              )}
              {resetError && (
                <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-3 py-2">
                  {resetError}
                </div>
              )}
              <button
                type="submit"
                disabled={resetSubmitting}
                className="w-full bg-blue-600 text-white rounded-lg py-2.5 font-medium shadow-sm hover:bg-blue-700 hover:shadow-md transition-all duration-150 disabled:opacity-50"
              >
                {resetSubmitting ? "送信中..." : "再設定メールを送る"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setResetMode(false);
                  setResetMessage("");
                  setResetError("");
                }}
                className="w-full text-center text-xs text-gray-500 hover:text-gray-700 hover:underline"
              >
                ログイン画面に戻る
              </button>
            </form>
          )}
        </div>
      </div>
      {APP_MODE === "photo" && (
        <PhotoBottomNav
          onRequestUpload={() => {
            router.push("/");
            return false;
          }}
          onFilesSelected={() => {}}
        />
      )}
    </div>
  );
}
