"use client";

// pro(SpotBase)専用: 招待リンクからのユーザー登録画面。
// 権限・組織・分類は招待側(サーバー)で決まっており、ここでは選べない。
// photo(ここトレ！)の /signup とは別パス・別実装。
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { APP_MODE } from "@/lib/config";
import { login } from "@/lib/auth";
import { passwordProblem } from "@/lib/invites";
import Logo from "@/components/Logo";

const inputClass =
  "w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent";

export default function JoinPage() {
  const router = useRouter();
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";

  const [state, setState] = useState<"checking" | "valid" | "invalid">("checking");
  const [orgName, setOrgName] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const problem = passwordProblem(password);
    if (problem) return setError(problem);
    if (password !== passwordConfirm) return setError("パスワードと確認用パスワードが一致しません");
    setSubmitting(true);
    try {
      const res = await fetch("/api/join/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, email, password, name }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "登録できませんでした");
        return;
      }
      await login(email, password);
      (document.activeElement as HTMLElement)?.blur();
      router.push("/");
    } catch (err) {
      console.error(err);
      setError("登録できませんでした。登録済みの場合はログイン画面からお試しください");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="bg-gray-900 py-6 flex justify-center">
          <Logo className="text-white" size="lg" />
        </div>
        <div className="p-8">
          {state === "checking" && <p className="text-sm text-gray-500 text-center">招待を確認しています...</p>}
          {state === "invalid" && (
            <div className="text-center space-y-3">
              <h1 className="font-semibold text-gray-900">この招待リンクは利用できません</h1>
              <p className="text-sm text-gray-600">
                期限切れ、使用済み、または取り消されている可能性があります。管理者に新しい招待リンクの発行を依頼してください。
              </p>
              <a href="/login" className="block text-xs text-gray-500 hover:underline">
                ログイン画面へ
              </a>
            </div>
          )}
          {state === "valid" && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <h1 className="font-semibold text-gray-900">アカウント登録</h1>
                {orgName && <p className="text-xs text-gray-500 mt-1">{orgName}に招待されています</p>}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">表示名</label>
                <input required maxLength={50} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">ID(メールアドレス)</label>
                <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">パスワード(8文字以上)</label>
                <input required type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">パスワード(確認)</label>
                <input required type="password" autoComplete="new-password" value={passwordConfirm} onChange={(e) => setPasswordConfirm(e.target.value)} className={inputClass} />
              </div>
              {error && (
                <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-3 py-2">{error}</div>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-blue-600 text-white rounded-lg py-2.5 font-medium hover:bg-blue-700 transition-colors disabled:opacity-50"
              >
                {submitting ? "登録中..." : "登録する"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
