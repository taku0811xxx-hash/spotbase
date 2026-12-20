"use client";

// アンケートのリンクの共有。開始画面はコピーだけ(compact)、完了画面はコピー・共有シート・LINE。
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { copyText, SURVEY_LINE_URL, SURVEY_SHARE_TEXT, SURVEY_SHARE_TITLE, SURVEY_SHARE_URL } from "@/lib/surveyShare";

const button = "inline-flex min-h-11 items-center justify-center border-2 border-ink px-5 py-2 font-bold";
const noSubscribe = () => () => {};
const canShare = () => typeof navigator.share === "function";

function CopyLink({ label, className }: { label: string; className: string }) {
  const [state, setState] = useState<"" | "ok" | "ng">("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    const ok = await copyText(SURVEY_SHARE_URL);
    clearTimeout(timer.current);
    setState(ok ? "ok" : "ng");
    if (ok) timer.current = setTimeout(() => setState(""), 2000);
  }

  return (
    <>
      <button type="button" onClick={copy} className={className}>{state === "ok" ? "コピーしました" : label}</button>
      <span aria-live="polite" className={state === "ng" ? "w-full text-sm" : "sr-only"}>
        {state === "ok" && "コピーしました"}
        {state === "ng" && <>コピーできませんでした。次のURLを長押しでコピーしてください: <span className="select-all break-all font-bold">{SURVEY_SHARE_URL}</span></>}
      </span>
    </>
  );
}

export default function ShareSurvey({ compact }: { compact?: boolean }) {
  const shareable = useSyncExternalStore(noSubscribe, canShare, () => false);

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 text-sm">
        <CopyLink label="アンケートのリンクをコピー" className="min-h-11 text-ink-sub underline" />
      </div>
    );
  }

  async function share() {
    try {
      await navigator.share({ title: SURVEY_SHARE_TITLE, text: SURVEY_SHARE_TEXT, url: SURVEY_SHARE_URL });
    } catch {
      // キャンセルを含め、何もしない(コピーのボタンがある)
    }
  }

  return (
    <section aria-labelledby="share-heading" className="mt-6 border-t border-ink pt-4">
      <h2 id="share-heading" className="text-[17px] font-bold">知り合いにも共有する</h2>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <CopyLink label="リンクをコピー" className={`${button} bg-ink text-paper`} />
        {shareable && <button type="button" onClick={share} className={`${button} bg-white text-ink`}>共有する</button>}
        <a href={SURVEY_LINE_URL} target="_blank" rel="noopener noreferrer" className={`${button} bg-white text-ink`}>LINEで送る</a>
      </div>
    </section>
  );
}
