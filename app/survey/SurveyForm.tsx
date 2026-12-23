"use client";

// アンケートフォーム。検証はサーバー側が正。失敗しても入力は消さない。回答は必ずテキストとして扱う。
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { SURVEY_OTHER_MAX, SURVEY_QUESTIONS, SURVEY_VERSION, type SurveyQuestion } from "@/lib/surveyContent";
import { SURVEY_HONEYPOT, toggleOption, visibleQuestions } from "@/lib/surveyModel";
import ShareSurvey from "./ShareSurvey";

type Value = string | string[];
const field = "w-full border border-ink bg-white px-3.5 py-3 text-base text-ink";
const choice = "flex min-h-11 items-center gap-2.5 border border-chip-line bg-white px-3 py-2 text-[15px]";

// about: 説明文の続き。回答前は、共有エリアをこの上に置く
export default function SurveyForm({ retention, about }: { retention: string; about: React.ReactNode }) {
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

  // 本文の中の共有エリアは、回答を始めたら外す(回答の邪魔にしない)。PCの左のパネルは、いつでも出す
  const answering = Object.keys(values).length > 0;
  const inlineRef = useRef<HTMLDivElement>(null);
  const inlineHeight = useRef(0);
  useLayoutEffect(() => {
    // 外れた分だけ、スクロールを戻す(iOS Safari には、位置を保つ仕組みがなく、質問が上へ跳ねる)
    if (inlineRef.current) inlineHeight.current = inlineRef.current.offsetHeight;
    else if (inlineHeight.current && !done) window.scrollBy(0, -inlineHeight.current);
    if (!inlineRef.current) inlineHeight.current = 0;
  }, [answering, done]);

  const set = (id: string, v: Value) => setValues((prev) => ({ ...prev, [id]: v }));
  const toggle = (q: SurveyQuestion, option: string) =>
    set(q.id, toggleOption((values[q.id] as string[] | undefined) ?? [], option, q.exclusiveOption, q.maxSelections));

  const shown = visibleQuestions(values, SURVEY_QUESTIONS);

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
    // 表示中の質問だけを送る(面談の希望を変える前に書いた連絡先は、画面には残すが送らない)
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

  // PCの左のパネル(1280px以上)。本文は中央のまま、左の余白に置く。幅は、余白に収まるように決める
  const panel = (when: "before" | "after") => (
    <aside aria-label="共有" className="absolute top-10 right-full bottom-0 mr-6 hidden xl:block" style={{ width: "min(260px, calc((100vw - 760px) / 2 - 48px))" }}>
      <div className="sticky top-6"><ShareSurvey when={when} layout="panel" /></div>
    </aside>
  );

  if (done) {
    return (
      <>
        {panel("after")}
        {about}
        <div role="status" className="mt-6 mb-6 border-2 border-ink bg-ground p-6">
          <p className="text-lg font-bold">ご回答ありがとうございました。</p>
          <p className="mt-2 text-ink-sub">送信が完了しました。</p>
        </div>
        <div className="xl:hidden"><ShareSurvey when="after" layout="inline" /></div>
      </>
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
        {(q.type === "multi" || q.type === "single") && (
          <div className="flex flex-wrap gap-2">
            {(q.options ?? []).map((o) => {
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
        )}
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
        {q.type === "text" && (
          <>
            <textarea name={q.id} aria-label={q.label} rows={4} maxLength={q.maxLength} value={(v as string) ?? ""} onChange={(e) => set(q.id, e.target.value)} className={field} />
            <p className="text-right text-sm text-ink-sub">{((v as string) ?? "").length} / {q.maxLength}</p>
          </>
        )}
      </fieldset>
    );
  }

  return (
    <>
    {panel("before")}
    {!answering && <div ref={inlineRef} className="pb-4 xl:hidden"><ShareSurvey when="before" layout="inline" /></div>}
    <div>{about}</div>
    {/* method="post": スクリプトの読み込み前に押されても、入力内容をURLに載せない */}
    <form method="post" onSubmit={submit} className="mt-6 flex flex-col gap-8">
      {shown.map(renderField)}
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
    </>
  );
}
