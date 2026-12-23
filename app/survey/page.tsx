// pro: 公開のアンケート。SURVEY_ENABLED=true のときだけ有効(LP_ENABLED とは独立)。photo のビルドでは退避する。
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { APP_MODE } from "@/lib/config";
import { SURVEY_BLANKS, SURVEY_INTRO, SURVEY_TITLE } from "@/lib/surveyContent";
import { isSurveyEnabled } from "@/lib/surveyEnabled";
import { SITE_URL } from "@/lib/siteUrl";
import J from "../lp/Phrases";
import Reveal from "../lp/Reveal";
import SiteFooter from "../lp/SiteFooter";
import SiteHeader from "../lp/SiteHeader";
import SurveyForm from "./SurveyForm";

// タブの題名と説明には、製品名を出さない。OGP の画像は opengraph-image.tsx
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { absolute: SURVEY_TITLE },
  description: SURVEY_INTRO[0],
  alternates: { canonical: "/survey" },
  robots: { index: false, follow: false },
  openGraph: { title: SURVEY_TITLE, description: SURVEY_INTRO[0], url: "/survey", type: "website", locale: "ja_JP" },
  twitter: { card: "summary_large_image" },
};

// 末尾は分けない(最後の行に1〜2文字と句点だけが落ちないように)
const paragraph = (t: string) => <p key={t} className="mb-4 text-pretty text-ink-sub">{t.slice(0, -8)}<span className="whitespace-nowrap">{t.slice(-8)}</span></p>;

export default function SurveyPage() {
  if (APP_MODE !== "pro" || !isSurveyEnabled()) notFound();
  return (
    <div className="w-full bg-ground text-base leading-[1.8] text-ink">
      <SiteHeader onLp={false} />
      <Reveal />
      <main className="sb-survey-page relative mx-auto w-full max-w-[760px] px-5 pt-10 pb-20 sm:px-8">
        <h1 className="mb-4 font-display text-[26px] font-extrabold leading-snug sm:text-4xl"><J>{SURVEY_TITLE}</J></h1>
        {/* 末尾は分けない(最後の行に1〜2文字と句点だけが落ちないように) */}
        {paragraph(SURVEY_INTRO[0])}
        <SurveyForm retention={SURVEY_BLANKS.retention} about={SURVEY_INTRO.slice(1).map(paragraph)} />
      </main>
      <SiteFooter bordered neutral />
    </div>
  );
}
