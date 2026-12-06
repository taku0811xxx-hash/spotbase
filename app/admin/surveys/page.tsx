"use client";

// 運営者向け: アンケート回答の一覧と集計。権限の判定はAPI側。回答は必ずテキストとして描画する。メールは一覧にだけ出す。
import { useEffect, useMemo, useState } from "react";
import PageHeader from "@/components/PageHeader";
import { useAuth } from "@/components/AuthProvider";
import { authFetch } from "@/lib/authFetch";
import { SURVEY_QUESTIONS } from "@/lib/surveyContent";
import { aggregateSurvey } from "@/lib/surveyModel";

type Row = { id: string; answers: Record<string, unknown>; email?: string; createdAt: number };
const show = (v: unknown) => (Array.isArray(v) ? v.join("、") : String(v));

export default function SurveysPage() {
  const { user, loading } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (loading) return;
    if (!user) return setError("ログインしてください");
    authFetch("/api/admin/surveys")
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) return setError(body.error ?? "取得できませんでした");
        setRows(body.responses);
      })
      .catch(() => setError("通信に失敗しました"));
  }, [loading, user]);

  const stats = useMemo(() => aggregateSurvey(rows ?? [], SURVEY_QUESTIONS), [rows]);

  return (
    <div className="min-h-screen">
      <PageHeader title="アンケート" />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-4">
        {error && <p role="alert" className="font-bold text-red-700">{error}</p>}
        {!error && rows === null && <p>読み込み中...</p>}
        {rows && (
          <>
            <p className="font-bold">回答 {rows.length} 件(新しい順に最大500件。集計もこの範囲)</p>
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
              <h2 className="text-lg font-bold">回答の一覧</h2>
              {rows.length === 0 && <p>回答はまだありません</p>}
              {rows.map((r) => (
                <article key={r.id} className="sb-card space-y-1 p-3">
                  <p className="text-sm">{new Date(r.createdAt).toLocaleString("ja-JP")}{r.email ? ` / ${r.email}` : ""}</p>
                  {SURVEY_QUESTIONS.filter((q) => q.type !== "email" && r.answers?.[q.id] !== undefined).map((q) => (
                    <p key={q.id} className="whitespace-pre-wrap break-words text-sm"><span className="font-bold">{q.label}: </span>{show(r.answers[q.id])}</p>
                  ))}
                </article>
              ))}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
