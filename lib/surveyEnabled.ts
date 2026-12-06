import { LP_BLANKS } from "@/lib/lpContent";
import { SURVEY_BLANK_LABELS, SURVEY_BLANKS } from "@/lib/surveyContent";

// サーバー側だけで使う。リンクの出し分けなど、空欄を問わない判定
export const isSurveyOn = () => process.env.SURVEY_ENABLED === "true";

// アンケートの画面・API・管理一覧の判定。有効なのに空欄が残っていれば、項目名を出して失敗する(ビルドも失敗する)。
// フッターに運営者名を出すので、運営者名も必須にする。LP_ENABLED とは独立。
export function isSurveyEnabled(): boolean {
  if (!isSurveyOn()) return false;
  const missing = [
    ...(Object.keys(SURVEY_BLANKS) as (keyof typeof SURVEY_BLANKS)[])
      .filter((k) => !SURVEY_BLANKS[k].trim())
      .map((k) => `lib/surveyContent.ts の SURVEY_BLANKS.${k}(${SURVEY_BLANK_LABELS[k]})`),
    ...(LP_BLANKS.operatorName.trim() ? [] : ["lib/lpContent.ts の LP_BLANKS.operatorName(運営者名)"]),
  ];
  if (missing.length > 0) throw new Error("SURVEY_ENABLED=true ですが、未入力の項目があります:\n" + missing.map((m) => `  - ${m}`).join("\n"));
  return true;
}
