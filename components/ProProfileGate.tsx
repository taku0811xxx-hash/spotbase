"use client";

// pro(SpotBase)専用: Firebase Authにはログインしているが、組織に属していない
// (users/{uid} が無い、または organizationId が空)アカウントの全画面表示。
// 本人あての招待があれば、名前を入力して参加する。無ければ「招待を待っています」。
// 参加の可否はすべてサーバー(/api/join/*)が判定する。photo / walk モードでは何もしない。
import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { logout, refreshEmailVerified, resendVerificationEmail } from "@/lib/auth";
import { authFetch } from "@/lib/authFetch";
import { APP_MODE } from "@/lib/config";
import { DISABLED_MESSAGE } from "@/lib/memberModel";
import { INVITE_NAME_MAX } from "@/lib/invites";

// /admin/surveys は公開ではないが、権限の有無を自分で表示するので、招待の画面を重ねない(データはAPIが守る)
const PUBLIC_PATHS = ["/terms", "/support", "/lp", "/privacy", "/survey", "/admin/surveys"];

type Invitation = { id: string; organizationName: string; category: string };
type Status = { verified: boolean; invitations: Invitation[] };

export default function ProProfileGate() {
  const { user, profile, loading, disabled } = useAuth();
  const pathname = usePathname();
  const active =
    APP_MODE === "pro" && !loading && !!user && !profile &&
    !PUBLIC_PATHS.some((p) => pathname === p || pathname?.startsWith(`${p}/`));

  const [status, setStatus] = useState<Status | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await authFetch("/api/join/invitations");
      if (!res.ok) throw new Error(String(res.status));
      setStatus(await res.json());
    } catch (err) {
      console.error(err);
      setStatus({ verified: !!user?.emailVerified, invitations: [] });
      setError("招待を確認できませんでした。しばらくしてから再読み込みしてください");
    }
  }, [user]);

  useEffect(() => {
    if (!active || disabled) return;
    setStatus(null);
    setError("");
    setInfo("");
    load();
  }, [active, disabled, load]);

  if (!active || !user) return null;

  if (disabled) {
    return (
      <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-gray-50 p-4 overflow-y-auto">
        <div className="sb-panel text-ink w-full max-w-sm p-6 space-y-4 my-auto text-center">
          <h1 className="text-xl font-extrabold">{DISABLED_MESSAGE}</h1>
          <p className="text-sm text-gray-700 break-all">{user.email}</p>
          <button onClick={() => logout()} className="sb-btn w-full">ログアウト</button>
        </div>
      </div>
    );
  }

  async function handleJoin(invitationId: string) {
    setError("");
    if (!name.trim()) return setError("名前を入力してください");
    setBusy(true);
    try {
      const res = await authFetch("/api/join/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitationId, name }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error || "参加できませんでした");
      // プロフィールを読み込み直すため、全体を再読み込みしてトップへ
      window.location.href = "/";
    } catch (err) {
      console.error(err);
      setError("参加できませんでした");
    } finally {
      setBusy(false);
    }
  }

  async function handleRefresh() {
    setError("");
    setInfo("");
    try {
      if (await refreshEmailVerified()) await load();
      else setInfo("まだ確認が完了していません。メールのリンクを開いてから、もう一度押してください");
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
      setInfo("確認メールを送りました");
    } catch (err) {
      console.error(err);
      setError("送れませんでした。しばらくしてからお試しください");
    }
  }

  const invited = !!status?.verified && status.invitations.length > 0;
  const title = !status
    ? "確認しています..."
    : !status.verified
      ? "メールアドレスの確認が必要です"
      : invited
        ? "招待が届いています"
        : "招待を待っています";

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-gray-50 p-4 overflow-y-auto">
      <div className="sb-panel text-ink w-full max-w-sm p-6 space-y-4 my-auto">
        <div className="text-center">
          <h1 className="mb-2 text-2xl font-extrabold">{title}</h1>
          <p className="text-sm text-gray-700 break-all">{user.email}</p>
        </div>

        {status && !status.verified && (
          <div className="space-y-2">
            <p className="text-sm text-gray-600">
              確認メールのリンクを開いてください(届いていない場合は再送できます)。確認が済むと、このメールアドレスあての招待を表示します。
            </p>
            <button type="button" onClick={handleResend} className="sb-btn-primary w-full">確認メールを再送</button>
            <button type="button" onClick={handleRefresh} className="sb-btn w-full">確認が済んだら更新</button>
          </div>
        )}

        {invited && (
          <div className="space-y-3">
            <label className="block text-sm font-medium text-gray-700">
              あなたの名前(必須・{INVITE_NAME_MAX}文字以内)
              <input
                value={name}
                maxLength={INVITE_NAME_MAX}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                className="sb-input mt-1"
              />
            </label>
            {status.invitations.map((i) => (
              <div key={i.id} className="rounded-lg border border-gray-200 bg-gray-50 p-3 space-y-2">
                <p className="text-sm text-gray-900 break-all">
                  <span className="font-bold">{i.organizationName}</span>
                  <span className="block text-gray-600">職種: {i.category}</span>
                </p>
                <button
                  type="button"
                  onClick={() => handleJoin(i.id)}
                  disabled={busy || !name.trim()}
                  className="sb-btn-primary w-full disabled:opacity-50"
                >
                  {busy ? "参加中..." : "参加する"}
                </button>
              </div>
            ))}
          </div>
        )}

        {status?.verified && !invited && (
          <p className="text-sm text-gray-600">
            このアカウントは、まだどの組織にも属していません。管理者に、このメールアドレスへの招待を依頼してください。
            (通信状況によって一時的に取得できない場合は、再読み込みしてください)
          </p>
        )}

        {info && <div className="bg-blue-50 border border-blue-200 text-blue-700 text-sm rounded-lg px-3 py-2">{info}</div>}
        {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-3 py-2">{error}</div>}

        <button onClick={() => logout()} className="sb-btn w-full">ログアウト</button>
      </div>
    </div>
  );
}
