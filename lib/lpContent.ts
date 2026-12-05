// LP(/lp)と /privacy の公開情報。空欄("")は運営者が入力する。
// 公開の切り替えはサーバー側の環境変数 LP_ENABLED=true。空欄が残ったまま有効にすると、ビルドが失敗する。
export const LP_BLANKS = {
  freePlanShort: "", // ヒーロー下: 無料で使える範囲・期間
  freePlanFaq: "", // FAQ: 無料の範囲・期間・有料プランの案内
  replyEstimate: "", // お問い合わせ: 返信の目安
  operatorName: "", // フッター: 運営者名
  contactAddress: "", // フッターと /privacy: お問い合わせ先(メールアドレスなど)
  retentionPeriod: "", // /privacy: お問い合わせ内容の保存期間(例: 受付から1年間)
};

export const LP_BLANK_LABELS: Record<keyof typeof LP_BLANKS, string> = {
  freePlanShort: "無料で使える範囲・期間をここに記載",
  freePlanFaq: "無料の範囲・期間・有料プランの案内を記載",
  replyEstimate: "返信の目安を記載",
  operatorName: "運営者名",
  contactAddress: "お問い合わせ先",
  retentionPeriod: "保存期間",
};

// 利用規約のページは未作成。URLを入れるとフッターに出る(空なら出さない)。
export const LP_TERMS_URL = "";

export const LP_SITE_URL = "https://spotbase-theta.vercel.app";
export const LP_SIGNUP_PATH = "/register";
export const LP_TITLE = "spotbase — ノウハウを、組織の資産にする。";
export const LP_DESCRIPTION =
  "放送・映像制作の現場情報アプリ。ロケ・中継・ドラマ・CM・映画の現場で得た知見を、個人のメモで終わらせず、次に行く人へ。";

export const missingLpFields = () =>
  (Object.keys(LP_BLANKS) as (keyof typeof LP_BLANKS)[]).filter((k) => !LP_BLANKS[k].trim());

// サーバー側だけで使う。本番では LP_ENABLED=true のときだけ公開し、開発サーバーでは常に表示する。
export function isLpVisible(): boolean {
  const enabled = process.env.LP_ENABLED === "true";
  const missing = missingLpFields();
  if (enabled && missing.length > 0) {
    throw new Error(
      "LP_ENABLED=true ですが、lib/lpContent.ts の LP_BLANKS に未入力の項目があります:\n" +
        missing.map((k) => `  - ${k}(${LP_BLANK_LABELS[k]})`).join("\n")
    );
  }
  return enabled || process.env.NODE_ENV === "development";
}
