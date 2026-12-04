"use client";

// pro(SpotBase)専用: 新規アカウント登録。この時点ではどの組織にも属さない
// (管理者の招待を受けて /join/<トークン> から参加する)。photo(ここトレ！)の /signup とは別画面。
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { APP_MODE } from "@/lib/config";
import { registerProAccount, refreshEmailVerified, resendVerificationEmail } from "@/lib/auth";
import { INVITE_NAME_MAX, isSafeJoinReturnPath, passwordProblem } from "@/lib/invites";
import Logo from "@/components/Logo";

const inputClass =
  "w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent";

export default function RegisterPage() {
  const router = useRouter();
  const [next, setNext] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (APP_MODE !== "pro") {
      router.replace("/login");
      return;
    }
    // 戻り先は、このサイト内の /join/<トークン> だけを許可する(他は無視)
    const n = new URLSearchParams(window.location.search).get("next");
    if (isSafeJoinReturnPath(n)) setNext(n);
  }, [router]);

  if (APP_MODE !== "pro") return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const problem = passwordProblem(password);
    if (problem) return setError(problem);
    if (password !== passwordConfirm) return setError("パスワードと確認用パスワードが一致しません");
    setSubmitting(true);
    try {
      await registerProAccount(email.trim(), password, name.trim());
      setSent(true);
    } catch (err) {
      console.error(err);
      // 登録済みメールかどうかを推測されないよう、理由は出さない汎用メッセージにする
      setError("登録できませんでした。入力内容をご確認ください。すでに登録済みの場合はログインしてください");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReload() {
    setError("");
    setInfo("");
    try {
      if (await refreshEmailVerified()) {
        router.push(next ?? "/");
      } else {
        setInfo("まだ認証が完了していません。メールのリンクを開いてから、もう一度押してください");
      }
    } catch (err) {
      console.error(err);
      setError("確認できませんでした。しばらくしてからお試しください");
    }
  }

  async function handleResend() {
    setError("");
    setInfo("");
    try {
      await resendVerificationEmail();
      setInfo("確認メールを再送しました");
    } catch (err) {
      console.error(err);
      setError("再送できませんでした。しばらくしてからお試しください");
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="bg-gray-900 sb-auth-band py-6 flex justify-center">
          <Logo className="text-white" size="lg" />
        </div>
        <div className="p-8">
          {!sent ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <h1 className="font-semibold text-gray-900">新規アカウント登録</h1>
                <p className="text-xs text-gray-500 mt-1">
                  登録後、管理者から届く招待リンクを開くと組織に参加できます。
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">表示名</label>
                <input required maxLength={INVITE_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">ID(メールアドレス)</label>
                <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">パスワード(8〜128文字)</label>
                <input required type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">パスワード(確認)</label>
                <input required type="password" autoComplete="new-password" value={passwordConfirm} onChange={(e) => setPasswordConfirm(e.target.value)} className={inputClass} />
              </div>
              {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-3 py-2">{error}</div>}
              <button type="submit" disabled={submitting} className="w-full bg-blue-600 text-white rounded-lg py-2.5 font-medium hover:bg-blue-700 transition-colors disabled:opacity-50">
                {submitting ? "登録中..." : "登録する"}
              </button>
              <Link href="/login" className="block text-center text-xs text-gray-500 hover:underline">
                ログイン画面へ
              </Link>
            </form>
          ) : (
            <div className="space-y-4">
              <h1 className="font-semibold text-gray-900">確認メールを送りました</h1>
              <p className="text-sm text-gray-600">
                メールに記載のリンクを開いて、メールアドレスの認証を完了してください。迷惑メールフォルダも確認してください。
              </p>
              {info && <div className="bg-blue-50 border border-blue-200 text-blue-700 text-sm rounded-lg px-3 py-2">{info}</div>}
              {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-3 py-2">{error}</div>}
              <button type="button" onClick={handleReload} className="w-full bg-blue-600 text-white rounded-lg py-2.5 font-medium hover:bg-blue-700">
                認証が完了したら再読み込み
              </button>
              <button type="button" onClick={handleResend} className="w-full text-center text-xs text-gray-500 hover:underline">
                確認メールを再送する
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
