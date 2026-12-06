// アンケートが無効の間は、一覧も出さない
import { notFound } from "next/navigation";
import { isSurveyEnabled } from "@/lib/surveyEnabled";

export default function SurveysLayout({ children }: { children: React.ReactNode }) {
  if (!isSurveyEnabled()) notFound();
  return children;
}
