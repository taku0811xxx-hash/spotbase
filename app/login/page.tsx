"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { authErrorMessage, login, requestPasswordReset } from "@/lib/auth";
import { APP_MODE } from "@/lib/config";
import Logo from "@/components/Logo";
import PhotoHeader from "@/components/PhotoHeader";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // 新規登録画面で「このメールアドレスは既に登録されています」となった場合に
  // /login?email=... で遷移してくることがあるため、その値をメール欄へ引き継ぐ。
  // useSearchParams()はSuspense境界が必要になるため、CSRのuseEffectで直接読み取る。
  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search);
    const emailFromQuery = q.get("email");
    if (emailFromQuery) setEmail(emailFromQuery);
    if (q.has("reset")) setResetMode(true); // ほかの画面の「パスワードをお忘れの方」から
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
      router.push("/");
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

  // pro のログインは従来どおり青のフォーカス色。photo は photo-input(orange)
  const inputClass =
    APP_MODE === "photo"
      ? "photo-input"
      : "w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow";

  const card = (
      <div className="w-full max-w-sm bg-photo-surface rounded-photo-card border border-photo-line shadow-photo-card overflow-hidden">
        <div className="bg-gray-900 sb-auth-band py-6 flex justify-center">
          <Logo className="text-photo-on-accent" size="lg" />
        </div>
        <div className="p-8">
          <p className="text-sm text-photo-muted text-center mb-6">
            {APP_MODE === "photo" ? "撮りたい写真が必ず見つかる" : "現場情報を蓄積、共有するアプリ"}
          </p>

          {!resetMode ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="photo-label">
                  ID(メールアドレス)
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="photo-label">
                  パスワード
                </label>
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
              {error && (
                <div className="bg-photo-danger-soft border border-photo-danger-line text-photo-danger-strong text-sm rounded-photo-control px-3 py-2">
                  {error}
                </div>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-photo-link text-photo-on-accent rounded-photo-control py-2.5 font-medium shadow-photo-card hover:bg-blue-700 hover:shadow-photo-float hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] transition-all duration-150 disabled:opacity-50"
              >
                {submitting ? "ログイン中..." : "ログイン"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setResetMode(true);
                  setResetEmail(email);
                }}
                className="w-full text-center text-xs text-photo-muted hover:text-photo-body hover:underline"
              >
                パスワードをお忘れの方はこちら
              </button>
              {/* 自己登録が可能なのは「ここトレ！」のみ。SpotBase本体(pro)は招待制。 */}
              {APP_MODE === "pro" && (
                <p className="text-center text-xs text-photo-muted">
                  はじめての方は、招待のメールからパスワードを設定してログインしてください。
                </p>
              )}
              {APP_MODE === "photo" && (
                <Link
                  href="/signup"
                  className="block text-center text-xs text-photo-muted hover:text-photo-body hover:underline"
                >
                  アカウントをお持ちでない方はこちら(新規会員登録)
                </Link>
              )}
            </form>
          ) : (
            <form onSubmit={handleResetSubmit} className="space-y-4">
              <p className="text-xs text-photo-muted">
                登録済みのID(メールアドレス)を入力してください。パスワード再設定用のリンクを送ります。
              </p>
              <div>
                <label className="photo-label">
                  ID(メールアドレス)
                </label>
                <input
                  required
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  className={inputClass}
                />
              </div>
              {resetMessage && (
                <div className="bg-green-50 border border-green-200 text-green-700 text-sm rounded-photo-control px-3 py-2">
                  {resetMessage}
                </div>
              )}
              {resetError && (
                <div className="bg-photo-danger-soft border border-photo-danger-line text-photo-danger-strong text-sm rounded-photo-control px-3 py-2">
                  {resetError}
                </div>
              )}
              <button
                type="submit"
                disabled={resetSubmitting}
                className="w-full bg-photo-link text-photo-on-accent rounded-photo-control py-2.5 font-medium shadow-photo-card hover:bg-blue-700 hover:shadow-photo-float transition-all duration-150 disabled:opacity-50"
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
                className="w-full text-center text-xs text-photo-muted hover:text-photo-body hover:underline"
              >
                ログイン画面に戻る
              </button>
            </form>
          )}
        </div>
      </div>
  );

  // photo: 下部ナビは出さず、ヘッダーからホーム(/)へ戻れるようにする
  if (APP_MODE === "photo") {
    return (
      <div className="min-h-screen bg-photo-surface-sub flex flex-col">
        <PhotoHeader backHref="/" />
        <div className="flex-1 flex items-center justify-center p-4">{card}</div>
      </div>
    );
  }

  return <div className="min-h-screen bg-photo-surface-sub flex items-center justify-center p-4">{card}</div>;
}
