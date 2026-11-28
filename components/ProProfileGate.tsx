"use client";

// pro(SpotBase)専用: Firebase Authにはログインしているが、組織に属していない
// (users/{uid} が無い、または organizationId が空)アカウントの待機画面。
// 例: 新規登録したばかりのアカウント、「ここトレ！」で作ったアカウント。
// APIは403、画面も空になるため、案内・メール認証の状態・招待リンクの貼り付け欄・ログアウトだけを全画面で表示する。
// photo / walk モードでは何もしない。公開パス(規約・サポート・登録・招待参加)は除外する。
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { logout, refreshEmailVerified, resendVerificationEmail } from "@/lib/auth";
import { APP_MODE } from "@/lib/config";
import { extractInviteToken } from "@/lib/invites";

const PUBLIC_PATHS = ["/terms", "/support", "/register", "/join"];

export default function ProProfileGate() {
  const { user, profile, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [, setTick] = useState(0);

  if (APP_MODE !== "pro" || loading || !user || profile) return null;
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname?.startsWith(`${p}/`))) return null;

  function handleGo(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const token = extractInviteToken(link);
    if (!token) {
      // 想定外の文字列は移動しない(外部サイトへ飛ばさない)
      setError("招待リンクの形式が正しくありません。管理者から届いたリンクをそのまま貼り付けてください");
      return;
    }
    // 移動先は常にサイト内の /join/<トークン> に組み立てる(貼り付けたURLのホストは使わない)
    router.push(`/join/${token}`);
  }

  async function handleRefresh() {
    setError("");
    setInfo("");
    try {
      if (!(await refreshEmailVerified())) setInfo("まだ認証が完了していません");
      setTick((n) => n + 1);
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
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-gray-50 p-4 overflow-y-auto">
      <div className="w-full max-w-sm rounded-lg border border-gray-200 bg-white p-6 shadow space-y-4">
        <div className="text-center">
          <h1 className="mb-2 text-lg font-bold">招待を待っています</h1>
          <p className="text-sm text-gray-600">
            このアカウントは、まだどの組織にも属していません。管理者から届く招待リンクを開くか、下の欄に貼り付けてください。
            (通信状況によって一時的に取得できない場合は、再読み込みしてください)
          </p>
        </div>

        <div className="rounded-lg bg-gray-50 border border-gray-200 px-3 py-2 text-sm">
          <p className="text-gray-700 break-all">{user.email}</p>
          {user.emailVerified ? (
            <p className="text-green-700 text-xs mt-1">メールアドレスは認証済みです</p>
          ) : (
            <div className="mt-1 space-y-1">
              <p className="text-amber-700 text-xs">メールアドレスが未認証です。届いた確認メールのリンクを開いてください(参加には認証が必要です)。</p>
              <div className="flex gap-3 text-xs">
                <button type="button" onClick={handleRefresh} className="text-blue-600 hover:underline">認証状態を更新</button>
                <button type="button" onClick={handleResend} className="text-blue-600 hover:underline">確認メールを再送</button>
              </div>
            </div>
          )}
        </div>

        <form onSubmit={handleGo} className="space-y-2">
          <label className="block text-sm font-medium text-gray-700">招待リンク</label>
          <input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://…/join/…"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button type="submit" disabled={!link.trim()} className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            招待を開く
          </button>
        </form>

        {info && <div className="bg-blue-50 border border-blue-200 text-blue-700 text-sm rounded-lg px-3 py-2">{info}</div>}
        {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-3 py-2">{error}</div>}

        <button onClick={() => logout()} className="w-full rounded-lg border border-gray-300 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
          ログアウト
        </button>
      </div>
    </div>
  );
}
