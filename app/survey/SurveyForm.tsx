"use client";

// アンケートフォーム。検証はサーバー側が正。失敗しても入力は消さない。回答は必ずテキストとして扱う。
import { useEffect, useRef, useState } from "react";
import { SURVEY_QUESTIONS, type SurveyQuestion } from "@/lib/surveyContent";
import { SURVEY_HONEYPOT } from "@/lib/surveyModel";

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

  useEffect(() => {
    shownAt.current = Date.now();
  }, []);

  const set = (id: string, v: Value) => setValues((prev) => ({ ...prev, [id]: v }));
  const toggle = (id: string, option: string) => {
    const cur = (values[id] as string[] | undefined) ?? [];
    set(id, cur.includes(option) ? cur.filter((o) => o !== option) : [...cur, option]);
  };

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sendingRef.current) return; // 二重送信を防ぐ
    const unanswered = SURVEY_QUESTIONS.find((q) => {
      const v = values[q.id];
      return q.required && (v === undefined || v === "" || (Array.isArray(v) && v.length === 0));
    });
    if (unanswered) return setError(`「${unanswered.label}」は必須です`);
    sendingRef.current = true;
    setSending(true);
    setError("");
    const hp = new FormData(e.currentTarget).get(SURVEY_HONEYPOT);
    try {
      const res = await fetch("/api/survey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: values, [SURVEY_HONEYPOT]: hp, elapsedMs: Date.now() - shownAt.current }),
      });
      if (res.ok) setDone(true);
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
  function renderField(q: SurveyQuestion, n: number) {
    const v = values[q.id];
    return (
      <fieldset key={q.id} data-reveal className="flex flex-col gap-2.5 border-0 p-0">
        <legend className="mb-1 text-[17px] font-bold">
          <span className="mr-2 text-accent-dark">Q{n}</span>{q.label}
          {q.required ? <span className="ml-2 text-sm text-accent-dark">必須</span> : <span className="ml-2 text-sm font-normal text-ink-sub">任意</span>}
        </legend>
        {q.type === "multi" && <p className="text-sm text-ink-sub">当てはまるものをすべて選んでください</p>}
        {(q.type === "multi" || q.type === "single") && (
          <div className="flex flex-wrap gap-2">
            {q.options?.map((o) => (
              <label key={o} className={choice}>
                <input
                  type={q.type === "multi" ? "checkbox" : "radio"} name={q.id} className="h-[18px] w-[18px]"
                  checked={q.type === "multi" ? ((v as string[] | undefined) ?? []).includes(o) : v === o}
                  onChange={() => (q.type === "multi" ? toggle(q.id, o) : set(q.id, o))}
                />
                <span>{o}</span>
              </label>
            ))}
          </div>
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
            <textarea name={q.id} rows={4} maxLength={q.maxLength} value={(v as string) ?? ""} onChange={(e) => set(q.id, e.target.value)} className={field} />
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
      {SURVEY_QUESTIONS.map((q, i) => renderField(q, i + 1))}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <input name={SURVEY_HONEYPOT} tabIndex={-1} autoComplete="off" />
      </div>
      <dl data-reveal className="grid gap-x-4 gap-y-1 border border-ink bg-wash p-4 text-sm sm:grid-cols-[8em_1fr]">
        <dt className="font-bold">取得する情報</dt><dd>回答の内容と、任意のメールアドレス</dd>
        <dt className="font-bold">利用目的</dt><dd>サービスの改善と、ご希望の方へのご連絡</dd>
        <dt className="font-bold">保存先</dt><dd>サーバー側のみ(ブラウザから直接は読めません)</dd>
        <dt className="font-bold">保存期間</dt><dd>{retention}</dd>
      </dl>
      {error && <p role="alert" className="border-2 border-accent-dark bg-paper px-3 py-2 font-bold text-accent-dark">{error}</p>}
      <button type="submit" disabled={sending} className="min-h-11 border-2 border-ink bg-ink px-6 py-3.5 text-[17px] font-bold text-paper disabled:opacity-50">
        {sending ? "送信中..." : "送信する"}
      </button>
    </form>
  );
}
