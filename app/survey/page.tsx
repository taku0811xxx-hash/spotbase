// pro: 公開のアンケート。SURVEY_ENABLED=true のときだけ有効(LP_ENABLED とは独立)。photo のビルドでは退避する。
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { APP_MODE } from "@/lib/config";
import { SURVEY_BLANKS, SURVEY_INTRO, SURVEY_TITLE } from "@/lib/surveyContent";
import { isSurveyEnabled } from "@/lib/surveyEnabled";
import J from "../lp/Phrases";
import Reveal from "../lp/Reveal";
import SiteFooter from "../lp/SiteFooter";
import SurveyForm from "./SurveyForm";

// タブの題名と説明にも、製品名を出さない
export const metadata: Metadata = { title: { absolute: SURVEY_TITLE }, description: SURVEY_INTRO[0], robots: { index: false, follow: false } };

export default function SurveyPage() {
  if (APP_MODE !== "pro" || !isSurveyEnabled()) notFound();
  return (
    <div className="w-full bg-ground text-base leading-[1.8] text-ink">
      {/* 製品のメニューは出さず、題名だけにする */}
      <header className="border-b-2 border-ink bg-paper">
        <div className="mx-auto w-full max-w-[760px] px-5 pt-2 pb-5 sm:px-8">
          <h1 className="font-display text-[22px] font-extrabold leading-snug sm:text-[28px]"><J>{SURVEY_TITLE}</J></h1>
        </div>
      </header>
      <Reveal />
      <main className="mx-auto w-full max-w-[760px] px-5 pt-10 pb-20 sm:px-8">
        {SURVEY_INTRO.map((t) => <p key={t} className="mb-2 text-pretty text-ink-sub">{t}</p>)}
        <div className="mt-10"><SurveyForm retention={SURVEY_BLANKS.retention} /></div>
      </main>
      <SiteFooter bordered neutral />
    </div>
  );
}
