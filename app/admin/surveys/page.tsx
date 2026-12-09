"use client";

// 運営者向け: アンケート回答の集計と一覧。このページでログインできる。権限の判定はAPI側(回答は権限のある人にしか返らない)。回答は必ずテキストとして描画する。連絡先は回答ごとの一覧にだけ出す。
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { authErrorMessage, login, logout } from "@/lib/auth";
import { authFetch } from "@/lib/authFetch";
import { SURVEY_AUDIENCE_LABELS, SURVEY_VERSION, SURVEY_VERSIONS, type SurveyAudience } from "@/lib/surveyContent";
import { aggregateSurvey, filterSurveyRows, surveyVersionOf, type SurveyRow } from "@/lib/surveyModel";

type Row = SurveyRow & { id: string; answers: Record<string, unknown>; createdAt: number };
const show = (v: unknown) => (Array.isArray(v) ? v.join("、") : String(v));
const answer = (r: Row, id: string) => {
  const other = r.answers?.[`${id}_other`];
  return other ? `${show(r.answers[id])}(${show(other)})` : show(r.answers[id]);
};
const when = (r: Row) => new Date(r.createdAt).toLocaleString("ja-JP");
const audienceLabel = (r: Row) => SURVEY_AUDIENCE_LABELS[r.audience as SurveyAudience];
const control = "min-h-11 rounded border border-gray-400 bg-white px-2 text-sm text-gray-900";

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
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3">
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
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-4">{children}</main>
    </div>
  );
}

// 取得の結果は、取得した人の uid と一緒に持つ(ログアウトや切り替えの後に、前の人の回答を出さない)
type Result = { uid: string } & ({ rows: Row[] } | { denied: true } | { error: string });

export default function SurveysPage() {
  const { user, loading } = useAuth();
  const [result, setResult] = useState<Result | null>(null);
  const [version, setVersion] = useState(SURVEY_VERSION);
  const [audience, setAudience] = useState("");
  const [interviewOnly, setInterviewOnly] = useState(false);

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

  const questions = SURVEY_VERSIONS[version];
  const branched = questions.some((q) => q.audience); // 区分と面談の絞り込みは、分岐のある版だけ
  const filtered = useMemo(
    () => filterSurveyRows(rows ?? [], { version, audience: branched ? audience : "", interview: branched && interviewOnly ? "yes" : "" }),
    [rows, version, audience, interviewOnly, branched]
  );
  const stats = useMemo(() => aggregateSurvey(filtered, questions), [filtered, questions]);
  const texts = questions.filter((q) => q.type === "text" && (!audience || !q.audience || q.audience === audience));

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

  return (
    <Frame back>
      <>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1 text-sm font-bold">版
            <select value={version} onChange={(e) => setVersion(Number(e.target.value))} className={control}>
              {Object.keys(SURVEY_VERSIONS).map(Number).reverse().map((v) => (
                <option key={v} value={v}>版{v}{v === SURVEY_VERSION ? "(現行)" : "(旧)"} {rows.filter((r) => surveyVersionOf(r) === v).length}件</option>
              ))}
            </select>
          </label>
          {branched && (
            <>
              <label className="flex items-center gap-1 text-sm font-bold">回答者
                <select value={audience} onChange={(e) => setAudience(e.target.value)} className={control}>
                  <option value="">すべて</option>
                  {Object.entries(SURVEY_AUDIENCE_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm font-bold">
                <input type="checkbox" checked={interviewOnly} onChange={(e) => setInterviewOnly(e.target.checked)} />面談の希望「はい」だけ
              </label>
            </>
          )}
        </div>
        <p className="font-bold">表示中 {filtered.length} 件(新しい順に最大500件を取得し、その中を絞り込みます)</p>
        <section className="space-y-4">
          <h2 className="text-lg font-bold">集計</h2>
          {stats.map((s) => (
            <div key={s.id} className="sb-card space-y-1 p-3">
              <p className="font-bold">{s.label}(回答 {s.answered} 件{s.kind === "scale" && s.average !== null ? `、平均 ${s.average}` : ""})</p>
              <ul className="text-sm">
                {s.counts.map((c) => <li key={c.option}>{c.option}: {c.count} 件({c.pct}%)</li>)}
              </ul>
            </div>
          ))}
          <p className="text-sm">割合は、その質問に答えた人に対するものです(複数選択は、合計が100%を超えます)。</p>
        </section>
        <section className="space-y-3">
          <h2 className="text-lg font-bold">自由記述(設問ごと)</h2>
          {texts.map((q) => {
            const list = filtered.filter((r) => r.answers?.[q.id] !== undefined);
            return (
              <div key={q.id} className="sb-card space-y-2 p-3">
                <h3 className="font-bold">{q.no ? `${q.no} ` : ""}{q.label}(回答 {list.length} 件)</h3>
                <ul className="divide-y divide-gray-300">
                  {list.map((r) => (
                    <li key={r.id} className="py-2">
                      <p className="whitespace-pre-wrap break-words text-sm">{show(r.answers[q.id])}</p>
                      <p className="text-xs opacity-70">{[audienceLabel(r), r.answers.q1 && answer(r, "q1"), when(r)].filter(Boolean).join(" / ")}</p>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>
        <section className="space-y-3">
          <h2 className="text-lg font-bold">回答ごとの一覧</h2>
          {filtered.length === 0 && <p>該当する回答はありません</p>}
          {filtered.map((r) => (
            <article key={r.id} className="sb-card space-y-1 p-3">
              <p className="text-sm">{[when(r), audienceLabel(r)].filter(Boolean).join(" / ")}</p>
              {(r.contact || r.email) && <p className="break-all text-sm font-bold">連絡先: {r.contact || r.email}</p>}
              {questions.filter((q) => r.answers?.[q.id] !== undefined).map((q) => (
                <p key={q.id} className="whitespace-pre-wrap break-words text-sm"><span className="font-bold">{q.no ? `${q.no} ` : ""}{q.label}: </span>{answer(r, q.id)}</p>
              ))}
            </article>
          ))}
        </section>
      </>
    </Frame>
  );
}
