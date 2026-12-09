"use client";

// 運営者向け: アンケート回答の閲覧。このページでログインできる。権限の判定はAPI側(回答は権限のある人にしか返らない)。
// 表示そのものは SurveyViewer。回答は必ずテキストとして描画する。
import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { authErrorMessage, login, logout } from "@/lib/auth";
import { authFetch } from "@/lib/authFetch";
import SurveyViewer, { type Row } from "./SurveyViewer";

function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login(email, password); // 成功すると認証状態が変わり、同じページのまま切り替わる
    } catch (err) {
      setError(authErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    // method="post": スクリプトの読み込み前に押されても、入力内容をURLに載せない
    <form method="post" onSubmit={submit} className="sb-card mx-auto w-full max-w-sm space-y-4 p-5">
      <label className="block text-sm font-bold">メールアドレス
        <input required type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="sb-input mt-1" />
      </label>
      <label className="block text-sm font-bold">パスワード
        <input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="sb-input mt-1" />
      </label>
      {error && <p role="alert" className="text-sm font-bold text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className="sb-btn-primary w-full disabled:opacity-50">{busy ? "ログイン中..." : "ログイン"}</button>
      <Link href="/login?reset=1" prefetch={false} className="block text-center text-sm underline">パスワードをお忘れの方はこちら</Link>
    </form>
  );
}

// ログアウトすると、同じページがログインフォームに変わる。Auth はアプリ本体と共通
const switchAccount = () => logout();
const SWITCH_NOTE = "このブラウザの spotbase のログインも切り替わります";

function Frame({ back, children }: { back?: boolean; children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b-[1.5px] border-ink bg-paper text-ink">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <h1 className="font-display text-xl font-bold">アンケートの回答</h1>
          {back && (
            <div className="flex flex-col items-end gap-1">
              <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
                <button type="button" onClick={switchAccount} className="text-sm underline">アカウントを切り替える</button>
                <Link href="/" className="text-sm underline">トップページに戻る</Link>
              </div>
              <p className="text-xs opacity-70">{SWITCH_NOTE}</p>
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-4">{children}</main>
    </div>
  );
}

// 取得の結果は、取得した人の uid と一緒に持つ(ログアウトや切り替えの後に、前の人の回答を出さない)
type Result = { uid: string } & ({ rows: Row[] } | { denied: true } | { error: string });

export default function SurveysPage() {
  const { user, loading } = useAuth();
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    setResult(null);
    if (!user) return;
    let stale = false;
    const done = (r: Result) => { if (!stale) setResult(r); };
    const uid = user.uid;
    authFetch("/api/admin/surveys")
      .then(async (res) => {
        if (res.status === 403) return done({ uid, denied: true });
        const body = await res.json().catch(() => ({}));
        done(res.ok ? { uid, rows: body.responses } : { uid, error: body.error ?? "取得できませんでした" });
      })
      .catch(() => done({ uid, error: "通信に失敗しました" }));
    return () => { stale = true; };
  }, [user]);

  const current = user && result?.uid === user.uid ? result : null;
  const rows = current && "rows" in current ? current.rows : null;

  if (loading) return <Frame><p role="status">確認中...</p></Frame>;
  if (!user) return <Frame><LoginForm /></Frame>;
  if (!current) return <Frame><p role="status">確認中...</p></Frame>;
  if (!rows) {
    return (
      <Frame>
        <div className="sb-card mx-auto w-full max-w-sm space-y-4 p-5 text-center">
          <p role="alert" className="font-bold">{"error" in current ? current.error : "このアカウントには閲覧の権限がありません"}</p>
          <p className="break-all text-sm">{user.email} でログインしています</p>
          <button type="button" onClick={switchAccount} className="sb-btn w-full">別のアカウントでログインする</button>
          <p className="text-xs opacity-70">{SWITCH_NOTE}</p>
        </div>
      </Frame>
    );
  }

  const uid = user.uid;
  const removeRow = (id: string) => setResult((r) => (r && r.uid === uid && "rows" in r ? { uid, rows: r.rows.filter((x) => x.id !== id) } : r));
  return (
    <Frame back>
      <SurveyViewer rows={rows} onDeleted={removeRow} />
    </Frame>
  );
}
