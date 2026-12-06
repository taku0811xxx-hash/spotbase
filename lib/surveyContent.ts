// アンケート(/survey)の設定。質問や文言を直すときは、このファイルだけを編集する。
// 質問ID(id)は保存される回答のキーなので、公開後は変えない(文言や選択肢の追加は可)。
export type SurveyQuestion = {
  id: string;
  label: string;
  type: "single" | "multi" | "scale" | "text" | "email";
  required: boolean;
  options?: readonly string[]; // single / multi
  maxLength?: number; // text
  scaleLabels?: readonly [string, string]; // scale: 1 と 5 の説明
};

export const SURVEY_QUESTIONS: readonly SurveyQuestion[] = [
  { id: "work", label: "主なお仕事", type: "multi", required: true, options: ["報道", "中継", "ロケ", "ドラマ", "映画", "CM", "その他"] },
  { id: "role", label: "役割", type: "single", required: true, options: ["ディレクター", "カメラマン", "音声・技術", "AD・制作", "その他"] },
  { id: "org", label: "所属", type: "single", required: true, options: ["制作会社", "放送局", "フリーランス", "その他"] },
  { id: "trouble", label: "初めての現場で困ったこと", type: "multi", required: false,
    options: ["駐車場", "電源", "通信", "許可", "注意事項・危険", "周辺のホテル・飲食店", "現地の連絡先", "その他"] },
  { id: "share", label: "現場の情報を、いまどう共有していますか", type: "multi", required: false,
    options: ["チャット", "個人のメモ", "口頭", "共有ドライブ", "特にしていない", "その他"] },
  { id: "pain", label: "現場情報の記録・共有に、どのくらい困っていますか", type: "scale", required: true, scaleLabels: ["困っていない", "とても困っている"] },
  { id: "wish", label: "こんな機能があれば使いたい", type: "text", required: false, maxLength: 1000 },
  { id: "try", label: "spotbase を試してみたいですか", type: "single", required: false, options: ["ぜひ試したい", "内容次第", "いまは考えていない"] },
  { id: "email", label: "ご連絡が必要な場合のメールアドレス", type: "email", required: false },
];

export const SURVEY_TITLE = "現場の情報共有アンケート";
export const SURVEY_INTRO = [
  "放送・映像制作の現場での情報共有について、現場の声を聞かせてください。",
  "所要時間は3分ほどです。お名前は不要で、メールアドレスは任意です。",
];

// 空欄("")は運営者が入力する。SURVEY_ENABLED=true のとき、空欄が残っているとビルドが失敗する。
// 回答の保存日数。/api/survey が保存時に expireAt(保存時刻 + この日数)を付け、Firestore の TTL ポリシーで削除する。
export const SURVEY_RETENTION_DAYS = 365;
const retentionLabel = SURVEY_RETENTION_DAYS % 365 === 0 ? `${SURVEY_RETENTION_DAYS / 365}年` : `${SURVEY_RETENTION_DAYS}日`;

export const SURVEY_BLANKS = {
  retention: `回答から${retentionLabel}後に削除します(削除は、期限から数日かかる場合があります)。`, // 日数から作る
};
export const SURVEY_BLANK_LABELS: Record<keyof typeof SURVEY_BLANKS, string> = {
  retention: "回答の保存期間",
};
