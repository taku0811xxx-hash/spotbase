"use client";

// アンケートのリンクの共有エリア。回答前と回答後で説明文を変える。
// layout="inline": 本文の中(横幅いっぱい)。layout="panel": PCの左側のパネル(幅は呼び出し側が決める)。
import { Fragment, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { copyText, SURVEY_LINE_URL, SURVEY_SHARE_TEXT, SURVEY_SHARE_TITLE, SURVEY_SHARE_URL } from "@/lib/surveyShare";

// 見出しと説明文の折り返せる位置は「|」で指定する(文節の区切り)。文章を差し替えるときも「|」を入れる。
// 左のパネルは1行が約11字なので、1区切りはそれより短くする。
const TITLE = "この|アンケートを|知り合いに|送る";
const LEAD = {
  before: "周りの|制作・放送|関係の方にも、|よろしければ|送ってください",
  after: "ご協力|ありがとう|ございました。|周りの方にも、|よろしければ|共有してください",
};

// keep-all で文字の途中の折り返しを止め、<wbr> の位置だけで折り返す(iOS Safari でも効く。読み上げの文は分かれない)。
// 区切りが1行より長いときは、はみ出さないように、途中で折り返す。
const Phrased = ({ text }: { text: string }) => (
  <span className="break-keep [overflow-wrap:anywhere]">
    {text.split("|").map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>)}
  </span>
);
// "sb-" を含むクラスは、globals.css の操作要素の最小高さ(--sb-ctl-h)の対象から外れる
const button = "sb-share flex min-h-[52px] w-full items-center justify-center gap-2 border-2 border-ink bg-white px-4 py-2 text-base font-bold text-ink";
const noSubscribe = () => () => {};
const canShare = () => typeof navigator.share === "function";

const Icon = ({ d }: { d: string }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);
const LINK = "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7";
const SHARE = "M12 3v12M8 7l4-4 4 4M6 11H4v10h16V11h-2";
const CHAT = "M21 11c0 4.4-4 8-9 8a10 10 0 0 1-2.5-.3L4 21l1.4-3.8A7.6 7.6 0 0 1 3 11c0-4.4 4-8 9-8s9 3.6 9 8z";

export default function ShareSurvey({ when, layout }: { when: keyof typeof LEAD; layout: "inline" | "panel" }) {
  const shareable = useSyncExternalStore(noSubscribe, canShare, () => false);
  const [state, setState] = useState<"" | "ok" | "ng">("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    const ok = await copyText(SURVEY_SHARE_URL);
    clearTimeout(timer.current);
    setState(ok ? "ok" : "ng");
    if (ok) timer.current = setTimeout(() => setState(""), 2000);
  }

  async function share() {
    try {
      await navigator.share({ title: SURVEY_SHARE_TITLE, text: SURVEY_SHARE_TEXT, url: SURVEY_SHARE_URL });
    } catch {
      // キャンセルを含め、何もしない(コピーのボタンがある)
    }
  }

  const id = useId();
  return (
    <section aria-labelledby={id} className="border border-ink bg-wash p-4">
      <h2 id={id} className="text-[17px] font-bold"><Phrased text={TITLE} /></h2>
      <p className="mt-1 text-[15px] text-ink-sub"><Phrased text={LEAD[when]} /></p>
      <div className={`mt-3 flex flex-col gap-2 ${layout === "inline" ? "sm:flex-row sm:flex-wrap [&>*]:sm:w-auto [&>*]:sm:px-5" : ""}`}>
        <button type="button" onClick={copy} className={button}><Icon d={LINK} />リンクをコピー</button>
        {shareable && <button type="button" onClick={share} className={button}><Icon d={SHARE} />共有する</button>}
        <a href={SURVEY_LINE_URL} target="_blank" rel="noopener noreferrer" className={button}><Icon d={CHAT} />LINEで送る</a>
      </div>
      <p aria-live="polite" className={state === "" ? "sr-only" : "mt-2 text-base font-bold"}>
        {state === "ok" && "✓ コピーしました"}
        {state === "ng" && <>コピーできませんでした。次のURLを長押しでコピーしてください: <span className="select-all break-all">{SURVEY_SHARE_URL}</span></>}
      </p>
    </section>
  );
}
