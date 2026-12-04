"use client";

// pro(SpotBase)専用: 招待リンクから組織に参加する画面。
// 参加の可否(メール認証・メール一致・招待の有効性・未所属)はすべてサーバー(/api/join/accept)が判定する。
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { APP_MODE } from "@/lib/config";
import { useAuth } from "@/components/AuthProvider";
import { authFetch } from "@/lib/authFetch";
import { refreshEmailVerified, resendVerificationEmail } from "@/lib/auth";
import Logo from "@/components/Logo";

export default function JoinPage() {
  const router = useRouter();
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";
  const { user, profile, loading: authLoading } = useAuth();

  const [state, setState] = useState<"checking" | "valid" | "invalid">("checking");
  const [orgName, setOrgName] = useState("");
  const [emailHint, setEmailHint] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (APP_MODE !== "pro") {
      router.replace("/login");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/join/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok && data.valid) {
          setOrgName(data.organizationName ?? "");
          setEmailHint(data.emailHint ?? "");
          setState("valid");
        } else {
          setState("invalid");
        }
      } catch {
        if (!cancelled) setState("invalid");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, router]);

  if (APP_MODE !== "pro") return null;

  const nextParam = encodeURIComponent(`/join/${token}`);

  async function handleAccept() {
    setError("");
    setBusy(true);
    try {
      const res = await authFetch("/api/join/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "参加できませんでした");
        return;
      }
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
      if (!(await refreshEmailVerified())) setInfo("まだ認証が完了していません。メールのリンクを開いてから、もう一度押してください");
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

  const msg = (cls: string, text: string) => <div className={`${cls} text-sm rounded-lg px-3 py-2 border`}>{text}</div>;

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="bg-gray-900 sb-auth-band py-6 flex justify-center">
          <Logo className="text-white" size="lg" />
        </div>
        <div className="p-8 space-y-4">
          {(state === "checking" || authLoading) && <p className="text-sm text-gray-500 text-center">招待を確認しています...</p>}

          {state === "invalid" && !authLoading && (
            <div className="text-center space-y-3">
              <h1 className="font-semibold text-gray-900">この招待リンクは利用できません</h1>
              <p className="text-sm text-gray-600">
                期限切れ、使用済み、または取り消されている可能性があります。管理者に新しい招待の発行を依頼してください。
              </p>
              <Link href="/" className="block text-xs text-gray-500 hover:underline">トップへ</Link>
            </div>
          )}

          {state === "valid" && !authLoading && (
            <>
              <div>
                <h1 className="font-semibold text-gray-900">{orgName ? `${orgName}に参加` : "組織に参加"}</h1>
                {emailHint && (
                  <p className="text-xs text-gray-500 mt-1">
                    この招待は {emailHint} 宛てです。招待先と同じメールアドレスのアカウントでのみ参加できます。
                  </p>
                )}
              </div>

              {!user && (
                <div className="space-y-2">
                  <p className="text-sm text-gray-600">参加するには、ログインまたは新規登録をしてください。</p>
                  <Link href={`/login?next=${nextParam}`} className="block w-full text-center bg-blue-600 text-white rounded-lg py-2.5 font-medium hover:bg-blue-700">
                    ログイン
                  </Link>
                  <Link href={`/register?next=${nextParam}`} className="block w-full text-center border border-gray-300 rounded-lg py-2.5 text-sm text-gray-700 hover:bg-gray-50">
                    新規登録
                  </Link>
                </div>
              )}

              {user && profile && msg("bg-amber-50 border-amber-200 text-amber-800", "このアカウントはすでに組織に所属しているため、参加できません。")}

              {user && !profile && !user.emailVerified && (
                <div className="space-y-2">
                  {msg("bg-amber-50 border-amber-200 text-amber-800", "メールアドレスの認証が必要です。届いた確認メールのリンクを開いてください。")}
                  <button type="button" onClick={handleRefresh} className="w-full bg-blue-600 text-white rounded-lg py-2.5 font-medium hover:bg-blue-700">
                    認証が完了したら再読み込み
                  </button>
                  <button type="button" onClick={handleResend} className="w-full text-center text-xs text-gray-500 hover:underline">
                    確認メールを再送する
                  </button>
                </div>
              )}

              {user && !profile && user.emailVerified && (
                <button type="button" onClick={handleAccept} disabled={busy} className="w-full bg-blue-600 text-white rounded-lg py-2.5 font-medium hover:bg-blue-700 disabled:opacity-50">
                  {busy ? "参加中..." : "参加する"}
                </button>
              )}

              {info && msg("bg-blue-50 border-blue-200 text-blue-700", info)}
              {error && msg("bg-red-50 border-red-200 text-red-700", error)}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
