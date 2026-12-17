"use client";

// アンケート回答の閲覧(運営者向け)。目的は「現場の課題や需要を知ること」と「面談してくれる人を見つけること」。
// 上から: 全体のまとめ → 絞り込み → 「設問ごと」「回答者ごと」の2つの表示。
// 版ごとに設問が違うので、必ず選んだ版の設問の定義で表示する。回答はすべてテキストとして描画する(HTMLとして解釈しない)。
import { useMemo, useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { authFetch } from "@/lib/authFetch";
import {
  SURVEY_AUDIENCE_LABELS, SURVEY_PROFILE_IDS, SURVEY_VERSION, SURVEY_VERSIONS,
  type SurveyAudience, type SurveyQuestion,
} from "@/lib/surveyContent";
import {
  aggregateSurvey, fallbackQuestions, filterSurveyRows, includesKeyword, isLongAnswer, roleOptions, summarizeSurvey,
  surveyVersionOf, wantsInterview, type OptionCount, type SurveyFilter, type SurveyRow,
} from "@/lib/surveyModel";

export type Row = SurveyRow & { id: string; answers: Record<string, unknown>; createdAt: number };

const control = "min-h-11 w-full rounded border border-gray-400 bg-white px-2 text-sm text-gray-900";
const chip = "inline-block rounded border border-gray-400 px-2 py-0.5 text-xs";
const prose = "max-w-[42em] whitespace-pre-wrap break-words text-[15px] leading-7";

const show = (v: unknown) => (Array.isArray(v) ? v.join("、") : String(v));
const answerOf = (r: Row, id: string) => {
  const other = r.answers?.[`${id}_other`];
  return other ? `${show(r.answers[id])}(${show(other)})` : show(r.answers[id]);
};
const when = (t: number) => new Date(t).toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" });
// 区分があるのは版4だけ(削除した版の回答には出さない)
const audienceLabel = (r: Row) => (SURVEY_VERSIONS[surveyVersionOf(r)] ? SURVEY_AUDIENCE_LABELS[r.audience as SurveyAudience] : undefined);
const label = (q: SurveyQuestion) => (q.no ? `${q.no} ${q.label}` : q.label);

// 回答者の属性のラベル(所属の種類・役割・年間の件数)
function profileChips(r: Row): string[] {
  return (SURVEY_PROFILE_IDS[surveyVersionOf(r)] ?? []).filter((id) => r.answers?.[id] !== undefined).map((id) => answerOf(r, id));
}

function Bar({ pct }: { pct: number }) {
  return (
    <div className="h-2.5 rounded border border-gray-300 bg-white" role="presentation">
      <div className="h-full rounded-sm bg-ink" style={{ width: `${pct}%` }} />
    </div>
  );
}

function Distribution({ title, counts, answered }: { title: string; counts: OptionCount[]; answered: number }) {
  return (
    <div className="sb-card space-y-2 p-3">
      <h3 className="text-sm font-bold">{title}<span className="ml-2 text-xs font-normal opacity-70">回答 {answered} 件</span></h3>
      {answered === 0 ? <p className="text-xs opacity-70">回答なし</p> : (
        <ul className="space-y-1.5">
          {counts.map((c) => (
            <li key={c.option}>
              <div className="flex justify-between gap-2 text-sm"><span>{c.option}</span><span className="shrink-0">{c.count} 件({c.pct}%)</span></div>
              <Bar pct={c.pct} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CopyButton({ value }: { value: string }) {
  const [state, setState] = useState<"" | "ok" | "ng">("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("ok");
    } catch {
      setState("ng");
    }
    setTimeout(() => setState(""), 2500);
  }
  return (
    <button type="button" onClick={copy} className="sb-btn min-h-11 px-3 text-sm">
      {state === "ok" ? "コピーしました" : state === "ng" ? "コピーできませんでした" : "コピー"}
    </button>
  );
}

// 面談の希望者と連絡先(分岐のない版。連絡先は任意なので、無い人もいる)
function Interviewees({ rows }: { rows: Row[] }) {
  if (rows.length === 0) return <p className="sb-card p-3 text-sm opacity-70">面談を希望した人はいません</p>;
  return (
    <ul aria-label="面談を希望した人" className="space-y-2">
      {rows.map((r) => (
        <li key={r.id} className="sb-card flex flex-wrap items-center justify-between gap-2 p-3">
          <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm">
            {profileChips(r).map((c, i) => <span key={i} className={chip}>{c}</span>)}
            <span className="break-all font-bold">{r.contact || "連絡先の入力なし"}</span>
            <span className="text-xs opacity-70">{when(r.createdAt)}</span>
          </p>
          {r.contact && <CopyButton value={r.contact} />}
        </li>
      ))}
    </ul>
  );
}

function Respondent({ r, questions, keyword, onDelete }: { r: Row; questions: readonly SurveyQuestion[]; keyword: string; onDelete: () => void }) {
  const profile = new Set(SURVEY_PROFILE_IDS[surveyVersionOf(r)] ?? []);
  const body = questions.filter((q) => q.type !== "contact" && q.id !== "interview" && !profile.has(q.id) && r.answers?.[q.id] !== undefined);
  const contact = r.contact || r.email;
  const yes = wantsInterview(r);
  const long = isLongAnswer(body.map((q) => show(r.answers[q.id])));
  const [open, setOpen] = useState(false);
  const collapsed = long && !open && !keyword.trim(); // 検索中は全文を出す(どこに一致したか分かるように)
  return (
    <article className={`sb-card space-y-3 p-4 ${yes ? "!border-2 !border-ink" : ""}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        {yes && <span className="rounded bg-ink px-2 py-0.5 text-xs font-bold text-paper">面談の希望あり</span>}
        {audienceLabel(r) && <span className={`${chip} font-bold`}>{audienceLabel(r)}</span>}
        {profileChips(r).map((c, i) => <span key={i} className={chip}>{c}</span>)}
        {r.answers?.interview === "いいえ" && <span className={chip}>面談 いいえ</span>}
        <span className="ml-auto text-xs opacity-70">{when(r.createdAt)}</span>
      </div>
      {contact && (
        <div className={`flex flex-wrap items-center justify-between gap-2 rounded px-3 py-2 ${yes ? "bg-ink text-paper" : "bg-white"}`}>
          <p className="min-w-0 break-all text-sm"><span className="mr-2 text-xs opacity-80">連絡先</span><span className="font-bold">{contact}</span></p>
          <CopyButton value={contact} />
        </div>
      )}
      <div className={`relative space-y-3 ${collapsed ? "max-h-52 overflow-hidden" : ""}`}>
        {body.length === 0 && <p className="text-sm opacity-70">属性以外の回答はありません</p>}
        {body.map((q) => (
          <div key={q.id}>
            <p className="text-xs font-bold opacity-80">{label(q)}</p>
            <p className={prose}>{answerOf(r, q.id)}</p>
          </div>
        ))}
        {collapsed && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-paper to-transparent" />}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {long && !keyword.trim() ? (
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="sb-btn min-h-11 px-3 text-sm">{open ? "折りたたむ" : "全文を表示"}</button>
        ) : <span />}
        <button type="button" onClick={onDelete} className="min-h-11 px-3 text-sm text-red-700 underline">この回答を削除</button>
      </div>
    </article>
  );
}

export default function SurveyViewer({ rows, onDeleted }: { rows: Row[]; onDeleted: (id: string) => void }) {
  const initial: SurveyFilter = { version: SURVEY_VERSION, audience: "", role: "", interview: "", keyword: "", order: "new" };
  const [f, setF] = useState<SurveyFilter>(initial);
  const [tab, setTab] = useState<"question" | "person">("question");
  const [target, setTarget] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const version = f.version;
  const defined = !!SURVEY_VERSIONS[version];
  const inVersion = useMemo(() => rows.filter((r) => surveyVersionOf(r) === version), [rows, version]);
  const questions = useMemo(() => SURVEY_VERSIONS[version] ?? fallbackQuestions(inVersion), [version, inVersion]);
  // 定義のある版と、回答だけが残っている版
  const versions = [...new Set([...Object.keys(SURVEY_VERSIONS).map(Number), ...rows.map(surveyVersionOf)])].sort((a, b) => b - a);
  const branched = questions.some((q) => q.audience); // 区分の絞り込みは、分岐のある版だけ
  const hasInterview = questions.some((q) => q.id === "interview");
  const audienceLabels = SURVEY_AUDIENCE_LABELS;
  const keyword = f.keyword ?? "";
  const set = (patch: Partial<SurveyFilter>) => setF((prev) => ({ ...prev, ...patch }));
  const effective = useMemo<SurveyFilter>(() => ({ ...f, audience: branched ? f.audience : "", interview: hasInterview ? f.interview : "" }), [branched, hasInterview, f]);

  const filtered = useMemo(() => filterSurveyRows(rows, effective, questions), [rows, effective, questions]);
  const summary = useMemo(() => summarizeSurvey(filtered), [filtered]);
  const profileIds = SURVEY_PROFILE_IDS[version] ?? [];
  const profileStats = useMemo(() => aggregateSurvey(filtered, questions.filter((q) => profileIds.includes(q.id))), [filtered, questions]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);

  // 「設問ごと」: プロフィール以外の質問。自由記述は回答のある設問だけを出し、ないものは末尾にまとめる
  const perQuestion = useMemo(() => {
    const stats = new Map(aggregateSurvey(filtered, questions).map((s) => [s.id, s]));
    return questions.filter((q) => q.type !== "contact" && !profileIds.includes(q.id)).map((q) => {
      if (q.type === "text") {
        const items = filtered
          .filter((r) => r.answers?.[q.id] !== undefined && (!keyword.trim() || includesKeyword(show(r.answers[q.id]), keyword)))
          .map((r) => ({ r, value: show(r.answers[q.id]) }));
        return { q, items, stat: undefined, answered: items.length };
      }
      const stat = stats.get(q.id);
      const others = q.otherOption ? filtered.map((r) => ({ r, value: r.answers[`${q.id}_other`] })).filter((x): x is { r: Row; value: string } => typeof x.value === "string" && !!x.value) : [];
      return { q, items: others, stat, answered: stat?.answered ?? 0 };
    });
  }, [filtered, questions, keyword]); // eslint-disable-line react-hooks/exhaustive-deps
  const answeredQs = perQuestion.filter((x) => x.answered > 0);
  const emptyQs = perQuestion.filter((x) => x.answered === 0);

  async function confirmDelete() {
    if (!target) return;
    setBusy(true);
    setDeleteError("");
    try {
      const res = await authFetch(`/api/admin/surveys/${encodeURIComponent(target.id)}`, { method: "DELETE" });
      if (res.ok || res.status === 404) { // 404 は、すでに削除済み
        onDeleted(target.id);
        setTarget(null);
      } else {
        setDeleteError((await res.json().catch(() => null))?.error ?? "削除できませんでした");
      }
    } catch {
      setDeleteError("通信に失敗しました");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section aria-label="全体のまとめ" className="space-y-3">
        <h2 className="text-lg font-bold">全体のまとめ<span className="ml-2 text-xs font-normal opacity-70">絞り込みの条件に連動します</span></h2>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            ["回答", `${summary.total} 件`],
            ...(branched ? [[audienceLabels.field, `${summary.field} 件`], [audienceLabels.manager, `${summary.manager} 件`]] : []),
            ...(hasInterview ? [["面談の希望あり", `${summary.interview} 件`]] : []),
            ["最新の回答", summary.latestAt ? when(summary.latestAt) : "—"],
          ].map(([k, v]) => (
            <div key={k} className="sb-card p-3">
              <dt className="text-xs opacity-70">{k}</dt>
              <dd className="mt-1 text-lg font-bold leading-tight">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="grid gap-2 md:grid-cols-3">
          {profileStats.map((s) => <Distribution key={s.id} title={s.label} counts={s.counts} answered={s.answered} />)}
        </div>
      </section>

      <section aria-label="絞り込み" className="sb-card space-y-3 p-3">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <label className="text-xs font-bold">版
            <select value={version} onChange={(e) => set({ version: Number(e.target.value), role: "" })} className={control}>
              {versions.map((v) => (
                <option key={v} value={v}>版{v}{v === SURVEY_VERSION ? "(現行)" : SURVEY_VERSIONS[v] ? "(旧)" : "(定義なし)"} {rows.filter((r) => surveyVersionOf(r) === v).length}件</option>
              ))}
            </select>
          </label>
          {branched && (
            <label className="text-xs font-bold">回答者
              <select value={f.audience} onChange={(e) => set({ audience: e.target.value })} className={control}>
                <option value="">すべて</option>
                {Object.entries(audienceLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
          )}
          {hasInterview && (
            <label className="text-xs font-bold">面談の希望
              <select value={f.interview} onChange={(e) => set({ interview: e.target.value as SurveyFilter["interview"] })} className={control}>
                <option value="">すべて</option>
                <option value="yes">「はい」だけ</option>
                <option value="no">「はい」以外</option>
              </select>
            </label>
          )}
          <label className="text-xs font-bold">役割
            <select value={f.role} onChange={(e) => set({ role: e.target.value })} className={control}>
              <option value="">すべて</option>
              {roleOptions(inVersion, questions).map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>
          <label className="col-span-2 text-xs font-bold">キーワード(自由記述)
            <input type="search" value={keyword} onChange={(e) => set({ keyword: e.target.value })} placeholder="例: 駐車場" className={control} />
          </label>
          <label className="text-xs font-bold">並び順
            <select value={f.order} onChange={(e) => set({ order: e.target.value as "new" | "old" })} className={control}>
              <option value="new">新しい順</option>
              <option value="old">古い順</option>
            </select>
          </label>
          <div className="flex items-end">
            <button type="button" onClick={() => setF(initial)} disabled={!dirty} className="sb-btn min-h-11 w-full px-3 text-sm disabled:opacity-40">条件をリセット</button>
          </div>
        </div>
        <p className="text-sm font-bold" role="status">表示中 {filtered.length} 件<span className="font-normal opacity-70">(この版の回答 {inVersion.length} 件のうち。新しい順に最大500件を取得)</span></p>
      </section>

      <div role="tablist" aria-label="表示の切り替え" className="flex gap-2">
        {([["question", "設問ごと"], ["person", "回答者ごと"]] as const).map(([k, l]) => (
          <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`min-h-11 flex-1 rounded border-2 border-ink px-4 text-[15px] font-bold sm:flex-none ${tab === k ? "bg-ink text-paper" : "bg-white text-ink"}`}>{l}</button>
        ))}
      </div>

      {!defined && <p role="status" className="sb-card p-4 text-sm">版{version}は設問の定義なし。保存されている項目名と値を、そのまま表示します。</p>}

      {filtered.length === 0 && <p className="sb-card p-4">該当する回答はありません</p>}

      {filtered.length > 0 && tab === "question" && (
        <section className="space-y-5">
          {defined && <p className="text-xs opacity-70">{profileIds.includes("q1") ? "所属・" : ""}役割・年間の件数の分布は、上のまとめにあります。</p>}
          {answeredQs.map(({ q, items, stat, answered }) => (
            <div key={q.id} className="space-y-2">
              <h3 className="text-base font-bold leading-snug">{label(q)}<span className="ml-2 text-xs font-normal opacity-70">回答 {answered} 件</span></h3>
              {stat && <Distribution title="集計" counts={stat.counts} answered={stat.answered} />}
              {q.type === "text" || items.length > 0 ? (
                <ul className="space-y-2">
                  {items.map(({ r, value }) => (
                    <li key={r.id} className="sb-card space-y-2 p-3">
                      <p className={prose}>{value}</p>
                      <p className="flex flex-wrap gap-1.5">
                        {audienceLabel(r) && <span className={chip}>{audienceLabel(r)}</span>}
                        {profileChips(r).slice(0, 2).map((c, i) => <span key={i} className={chip}>{c}</span>)}
                        <span className="text-xs opacity-70">{when(r.createdAt)}</span>
                      </p>
                    </li>
                  ))}
                </ul>
              ) : null}
              {q.id === "interview" && !branched && <Interviewees rows={filtered.filter(wantsInterview)} />}
            </div>
          ))}
          {emptyQs.length > 0 && (
            <details className="sb-card p-3">
              <summary className="min-h-11 cursor-pointer py-2 text-sm font-bold">回答のない設問({emptyQs.length})</summary>
              <ul className="mt-1 space-y-1 text-sm opacity-80">{emptyQs.map(({ q }) => <li key={q.id}>{label(q)}</li>)}</ul>
            </details>
          )}
        </section>
      )}

      {filtered.length > 0 && tab === "person" && (
        <section className="space-y-3">
          {filtered.map((r) => (
            <Respondent key={r.id} r={r} questions={questions} keyword={keyword}
              onDelete={() => { setDeleteError(""); setTarget(r); }} />
          ))}
        </section>
      )}

      <ConfirmDialog
        open={!!target}
        title="この回答を削除しますか"
        summary={[
          { label: "注意", value: "元に戻せません。回答の内容と連絡先が、完全に削除されます。" },
          { label: "回答日時", value: target ? when(target.createdAt) : "" },
          { label: "回答者", value: target ? [audienceLabel(target), ...profileChips(target)].filter(Boolean).join(" / ") : "" },
          ...(deleteError ? [{ label: "エラー", value: deleteError }] : []),
        ]}
        confirmLabel="削除する"
        submitting={busy}
        onCancel={() => setTarget(null)}
        onConfirm={confirmDelete}
      />
    </>
  );
}
