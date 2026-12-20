// pro: 公開のアンケート。SURVEY_ENABLED=true のときだけ有効(LP_ENABLED とは独立)。photo のビルドでは退避する。
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { APP_MODE } from "@/lib/config";
import { SURVEY_BLANKS, SURVEY_INTRO, SURVEY_TITLE } from "@/lib/surveyContent";
import { isSurveyEnabled } from "@/lib/surveyEnabled";
import J from "../lp/Phrases";
import Reveal from "../lp/Reveal";
import SiteFooter from "../lp/SiteFooter";
import SiteHeader from "../lp/SiteHeader";
import ShareSurvey from "./ShareSurvey";
import SurveyForm from "./SurveyForm";

// タブの題名と説明には、製品名を出さない
export const metadata: Metadata = { title: { absolute: SURVEY_TITLE }, description: SURVEY_INTRO[0], robots: { index: false, follow: false } };

export default function SurveyPage() {
  if (APP_MODE !== "pro" || !isSurveyEnabled()) notFound();
  return (
    <div className="w-full bg-ground text-base leading-[1.8] text-ink">
      <SiteHeader onLp={false} />
      <Reveal />
      <main className="mx-auto w-full max-w-[760px] px-5 pt-10 pb-20 sm:px-8">
        <h1 className="mb-4 font-display text-[26px] font-extrabold leading-snug sm:text-4xl"><J>{SURVEY_TITLE}</J></h1>
        {/* 末尾は分けない(最後の行に1〜2文字と句点だけが落ちないように) */}
        {SURVEY_INTRO.map((t) => <p key={t} className="mb-4 text-pretty text-ink-sub">{t.slice(0, -8)}<span className="whitespace-nowrap">{t.slice(-8)}</span></p>)}
        <ShareSurvey compact />
        <div className="mt-6"><SurveyForm retention={SURVEY_BLANKS.retention} /></div>
      </main>
      <SiteFooter bordered neutral />
    </div>
  );
}
