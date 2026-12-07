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
import SurveyForm from "./SurveyForm";

export const metadata: Metadata = { title: SURVEY_TITLE, robots: { index: false, follow: false } };

export default function SurveyPage() {
  if (APP_MODE !== "pro" || !isSurveyEnabled()) notFound();
  return (
    <div className="w-full bg-ground text-base leading-[1.8] text-ink">
      <SiteHeader onLp={false} />
      <Reveal />
      <main className="mx-auto w-full max-w-[760px] px-5 pt-10 pb-20 sm:px-8">
        <h1 className="mb-4 font-display text-[26px] font-extrabold leading-snug sm:text-4xl"><J>{SURVEY_TITLE}</J></h1>
        {SURVEY_INTRO.map((t) => <p key={t} className="mb-2 text-ink-sub"><J>{t}</J></p>)}
        <div className="mt-10"><SurveyForm retention={SURVEY_BLANKS.retention} /></div>
      </main>
      <SiteFooter bordered />
    </div>
  );
}
