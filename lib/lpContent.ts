// LP(/lp)と /privacy の公開情報。空欄("")は運営者が入力する。
// 公開の切り替えはサーバー側の環境変数 LP_ENABLED=true。必須の空欄が残ったまま有効にすると、ビルドが失敗する。
// 必須は operatorName。お問い合わせフォーム(CONTACT_FORM_ENABLED=true)を使うときは、全項目が必須。
export const LP_BLANKS = {
  replyEstimate: "", // お問い合わせ: 返信の目安
  operatorName: "林拓海", // フッター: 運営者名
  contactAddress: "", // フッターと /privacy: お問い合わせ先(メールアドレスなど)
  retentionPeriod: "", // /privacy: お問い合わせ内容の保存期間(例: 受付から1年間)
};

export const LP_BLANK_LABELS: Record<keyof typeof LP_BLANKS, string> = {
  replyEstimate: "返信の目安を記載",
  operatorName: "運営者名",
  contactAddress: "お問い合わせ先",
  retentionPeriod: "保存期間",
};

// 利用規約のページは未作成。URLを入れるとフッターに出る(空なら出さない)。
export const LP_TERMS_URL = "";

export const LP_SITE_URL = "https://spotbase-theta.vercel.app";
export const LP_TITLE = "spotbase — ノウハウを、組織の資産にする。";
export const LP_DESCRIPTION =
  "放送・映像制作の現場情報アプリ。ロケ・中継・ドラマ・CM・映画の現場で得た知見を、個人のメモで終わらせず、次に行く人へ。";

// 任意の連絡先。"mailto:…" か "https://…"。空欄なら、相談・問い合わせのボタンと案内を出さない。
export const contactLink: string = "";
if (contactLink && !/^(mailto:|https:\/\/)./.test(contactLink)) {
  throw new Error("lib/lpContent.ts の contactLink は、mailto: か https:// で始めてください(使わないときは空欄)");
}

// サーバー側だけで使う
export const isContactFormEnabled = () => process.env.CONTACT_FORM_ENABLED === "true";

// 相談ボタンのリンク先。連絡先があればそれ、なければフォーム。どちらもなければ ""(ボタンを出さない)
export const contactHref = () => contactLink || (isContactFormEnabled() ? "#contact" : "");

export const missingLpFields = () =>
  (isContactFormEnabled() ? (Object.keys(LP_BLANKS) as (keyof typeof LP_BLANKS)[]) : (["operatorName"] as const))
    .filter((k) => !LP_BLANKS[k].trim());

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

// LPのページが開けるか(空欄を問わない軽い判定)。アンケートページからLPへ戻るリンクの出し分けに使う。
export const isLpPublished = () => process.env.LP_ENABLED === "true" || process.env.NODE_ENV === "development";
