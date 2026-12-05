// LP(/lp)の公開情報。空欄は運営者が入力する。
// どれか1つでも "" の間は、本番(VERCEL_ENV=production)では LP もお問い合わせの受付も公開しない。
export const LP_BLANKS = {
  freePlanShort: "", // ヒーロー下: 無料で使える範囲・期間
  freePlanFaq: "", // FAQ: 無料の範囲・期間・有料プランの案内
  replyEstimate: "", // お問い合わせ: 返信の目安
  operatorName: "", // フッター: 運営者名
  contactAddress: "", // フッター: お問い合わせ先(メールアドレスなど)
  privacyPolicyUrl: "", // プライバシーポリシーのURL(https://… または /で始まるパス)
  termsUrl: "", // 利用規約のURL
};

export const LP_BLANK_LABELS: Record<keyof typeof LP_BLANKS, string> = {
  freePlanShort: "無料で使える範囲・期間をここに記載",
  freePlanFaq: "無料の範囲・期間・有料プランの案内を記載",
  replyEstimate: "返信の目安を記載",
  operatorName: "運営者名",
  contactAddress: "お問い合わせ先",
  privacyPolicyUrl: "プライバシーポリシー",
  termsUrl: "利用規約",
};

export const LP_SITE_URL = "https://spotbase-theta.vercel.app";
export const LP_SIGNUP_PATH = "/register";
export const LP_TITLE = "spotbase — ノウハウを、組織の資産にする。";
export const LP_DESCRIPTION =
  "放送・映像制作の現場情報アプリ。ロケ・中継・ドラマ・CM・映画の現場で得た知見を、個人のメモで終わらせず、次に行く人へ。";

export const missingLpFields = () =>
  (Object.keys(LP_BLANKS) as (keyof typeof LP_BLANKS)[]).filter((k) => !LP_BLANKS[k].trim());

// 空欄があっても、本番以外(ローカル・プレビュー)では確認のために表示する
export const isLpPublished = () => missingLpFields().length === 0 || process.env.VERCEL_ENV !== "production";
