"use client";

// アンケートフォーム。検証はサーバー側が正。失敗しても入力は消さない。回答は必ずテキストとして扱う。
import { Fragment, useEffect, useRef, useState } from "react";
import { SURVEY_BRANCH, SURVEY_OTHER_MAX, SURVEY_QUESTIONS, SURVEY_VERSION, surveyAudienceLabels, type SurveyQuestion } from "@/lib/surveyContent";
import { SURVEY_HONEYPOT, surveyAudience, toggleOption, visibleQuestions } from "@/lib/surveyModel";

type Value = string | string[] | number;
const field = "w-full border border-ink bg-white px-3.5 py-3 text-base text-ink";
const choice = "flex min-h-11 items-center gap-2.5 border border-chip-line bg-white px-3 py-2 text-[15px]";

export default function SurveyForm({ retention }: { retention: string }) {
  const shownAt = useRef(0);
  const sendingRef = useRef(false);
  const [values, setValues] = useState<Record<string, Value>>({});
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false); // 古い版の画面のまま送信した

  useEffect(() => {
    shownAt.current = Date.now();
  }, []);

  const set = (id: string, v: Value) => setValues((prev) => ({ ...prev, [id]: v }));
  const toggle = (q: SurveyQuestion, option: string) =>
    set(q.id, toggleOption((values[q.id] as string[] | undefined) ?? [], option, q.exclusiveOption, q.maxSelections));

  const shown = visibleQuestions(values, SURVEY_QUESTIONS, SURVEY_BRANCH);
  const audience = surveyAudience(values, SURVEY_BRANCH);

  const otherPicked = (q: SurveyQuestion) => {
    const v = values[q.id];
    return !!q.otherOption && (Array.isArray(v) ? v.includes(q.otherOption) : v === q.otherOption);
  };

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sendingRef.current) return; // 二重送信を防ぐ
    const unanswered = shown.find((q) => {
      const v = values[q.id];
      return q.required && (v === undefined || v === "" || (Array.isArray(v) && v.length === 0));
    });
    if (unanswered) return setError(`「${unanswered.label}」は必須です`);
    sendingRef.current = true;
    setSending(true);
    setError("");
    // 表示中の質問だけを送る(分岐を切り替える前に書いた内容は、画面には残すが送らない)
    const answers = Object.fromEntries(shown.flatMap((q) => [
      [q.id, values[q.id]],
      ...(otherPicked(q) ? [[`${q.id}_other`, values[`${q.id}_other`]]] : []),
    ]));
    const hp = new FormData(e.currentTarget).get(SURVEY_HONEYPOT);
    try {
      const res = await fetch("/api/survey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: SURVEY_VERSION, answers, [SURVEY_HONEYPOT]: hp, elapsedMs: Date.now() - shownAt.current }),
      });
      if (res.ok) setDone(true);
      else if (res.status === 409) setStale(true);
      else setError((await res.json().catch(() => null))?.error ?? "送信できませんでした");
    } catch {
      setError("通信に失敗しました。接続を確認して、もう一度お試しください");
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="border-2 border-ink bg-ground p-6">
        <p className="text-lg font-bold">ご回答ありがとうございました。</p>
        <p className="mt-2 text-ink-sub">送信が完了しました。</p>
      </div>
    );
  }

  // コンポーネントにしない(描画のたびに作り直され、入力欄のフォーカスが外れるため)
  function renderField(q: SurveyQuestion) {
    const v = values[q.id];
    const full = !!q.maxSelections && Array.isArray(v) && v.length >= q.maxSelections;
    return (
      <fieldset key={q.id} className="flex flex-col gap-2.5 border-0 p-0">
        <legend className="mb-1 text-[17px] font-bold">
          {q.no && <span className="mr-2 text-accent-dark">{q.no}</span>}{q.label}
          {q.required && <span className="ml-2 text-sm text-accent-dark">必須</span>}
        </legend>
        {q.hint && <p className="text-sm text-ink-sub">{q.hint}</p>}
        {q.type === "multi" && !q.hint && <p className="text-sm text-ink-sub">当てはまるものをすべて選んでください</p>}
        {full && <p role="status" className="text-sm text-ink-sub">{q.maxSelections}つ選んでいます。変えるときは、どれかの選択を外してください</p>}
        {(q.type === "multi" || q.type === "single") && (q.optionGroups ?? [{ title: undefined, options: q.options ?? [] }]).map((g, i) => (
          <div key={g.title ?? i} role={g.title ? "group" : undefined} aria-label={g.title} className={g.title || i === 0 ? "" : "mt-2"}>
            {g.title && <p className="mb-1.5 text-sm font-bold text-ink-sub">{g.title}</p>}
            <div className="flex flex-wrap gap-2">
              {g.options.map((o) => {
                const hint = q.optionHints?.[o];
                const hintId = `${q.id}-${q.options?.indexOf(o)}`;
                return (
                <label key={o} className={`${choice} has-[:disabled]:opacity-40`}>
                  <input
                    type={q.type === "multi" ? "checkbox" : "radio"} name={q.id} className="h-[18px] w-[18px] shrink-0"
                    aria-labelledby={hint ? `${hintId}-label` : undefined} aria-describedby={hint ? `${hintId}-hint` : undefined}
                    checked={q.type === "multi" ? ((v as string[] | undefined) ?? []).includes(o) : v === o}
                    disabled={full && o !== q.exclusiveOption && !(v as string[]).includes(o)}
                    onChange={() => (q.type === "multi" ? toggle(q, o) : set(q.id, o))}
                  />
                  <span>
                    <span id={hint ? `${hintId}-label` : undefined}>{o}</span>
                    {hint && <span id={`${hintId}-hint`} className="block text-xs text-ink-sub">{hint}</span>}
                  </span>
                </label>
                );
              })}
            </div>
          </div>
        ))}
        {otherPicked(q) && (
          <input aria-label={`${q.label}(その他の内容)`} placeholder="差し支えなければ、内容を教えてください" maxLength={SURVEY_OTHER_MAX}
            value={(values[`${q.id}_other`] as string) ?? ""} onChange={(e) => set(`${q.id}_other`, e.target.value)} className={field} />
        )}
        {q.type === "contact" && (
          <>
            <input name={q.id} aria-label={q.label} maxLength={q.maxLength} value={(v as string) ?? ""} onChange={(e) => set(q.id, e.target.value)} className={field} />
            <p className="text-sm text-ink-sub">お話を伺うご連絡にだけ使います。閲覧できるのは運営者の管理者だけです。</p>
          </>
        )}
        {q.type === "scale" && (
          <>
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4, 5].map((n2) => (
                <label key={n2} className={`${choice} min-w-14 justify-center`}>
                  <input type="radio" name={q.id} className="h-[18px] w-[18px]" checked={v === n2} onChange={() => set(q.id, n2)} />
                  <span>{n2}</span>
                </label>
              ))}
            </div>
            <p className="text-sm text-ink-sub">1 = {q.scaleLabels?.[0]}　〜　5 = {q.scaleLabels?.[1]}</p>
          </>
        )}
        {q.type === "text" && (
          <>
            <textarea name={q.id} aria-label={q.label} rows={4} maxLength={q.maxLength} value={(v as string) ?? ""} onChange={(e) => set(q.id, e.target.value)} className={field} />
            <p className="text-right text-sm text-ink-sub">{((v as string) ?? "").length} / {q.maxLength}</p>
          </>
        )}
        {q.type === "email" && (
          <input name={q.id} type="email" maxLength={254} autoComplete="email" value={(v as string) ?? ""} onChange={(e) => set(q.id, e.target.value)} className={field} />
        )}
      </fieldset>
    );
  }

  return (
    // method="post": スクリプトの読み込み前に押されても、入力内容をURLに載せない
    <form method="post" onSubmit={submit} className="flex flex-col gap-8">
      {shown.map((q, i) => (
        <Fragment key={q.id}>
          {q.audience && q.audience !== shown[i - 1]?.audience && audience && (
            <h2 className="border-b-2 border-ink pb-1 text-xl font-bold">{surveyAudienceLabels(SURVEY_VERSION)[audience]}の方への質問</h2>
          )}
          {q.id === "use" && <h2 className="border-b-2 border-ink pb-1 text-xl font-bold">最後に</h2>}
          {renderField(q)}
        </Fragment>
      ))}
      {!audience && SURVEY_QUESTIONS.some((q) => q.audience) && <p className="text-ink-sub">Q2(役割)を選ぶと、続きの質問が表示されます。</p>}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <input name={SURVEY_HONEYPOT} tabIndex={-1} autoComplete="off" />
      </div>
      <dl data-reveal className="grid gap-x-4 gap-y-1 border border-ink bg-wash p-4 text-sm sm:grid-cols-[8em_1fr]">
        <dt className="font-bold">取得する情報</dt><dd>回答の内容と、ご連絡先(入力した場合)</dd>
        <dt className="font-bold">利用目的</dt><dd>現場の課題の把握と、ご希望の方へのご連絡</dd>
        <dt className="font-bold">保存先</dt><dd>サーバー側のみ(ブラウザから直接は読めません)</dd>
        <dt className="font-bold">保存期間</dt><dd>{retention}</dd>
      </dl>
      {stale && (
        <div role="alert" className="border-2 border-accent-dark bg-paper px-3 py-3">
          <p className="font-bold text-accent-dark">アンケートが更新されました。ページを再読み込みしてから、もう一度ご回答ください。</p>
          <p className="mt-1 text-sm">再読み込みすると、入力した内容は消えます。</p>
          <button type="button" onClick={() => window.location.reload()} className="mt-3 min-h-11 border-2 border-ink bg-ink px-5 py-2 font-bold text-paper">再読み込みする</button>
        </div>
      )}
      {error && <p role="alert" className="border-2 border-accent-dark bg-paper px-3 py-2 font-bold text-accent-dark">{error}</p>}
      <button type="submit" disabled={sending} className="min-h-11 border-2 border-ink bg-ink px-6 py-3.5 text-[17px] font-bold text-paper disabled:opacity-50">
        {sending ? "送信中..." : "送信する"}
      </button>
    </form>
  );
}
