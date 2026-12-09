// アンケートが無効の間は、一覧も出さない
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isSurveyEnabled } from "@/lib/surveyEnabled";

export const metadata: Metadata = { title: { absolute: "アンケートの回答" }, robots: { index: false, follow: false } };

export default function SurveysLayout({ children }: { children: React.ReactNode }) {
  if (!isSurveyEnabled()) notFound();
  return children;
}
