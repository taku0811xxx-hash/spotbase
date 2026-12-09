// アンケート(/survey)の設定。質問や文言を直すときは、このファイルだけを編集する。
// 設問は「版」で持つ。回答には版を保存するので、公開した版の設問は消さず、質問IDも変えない。
// 大きく差し替えるときは、新しい版を足して SURVEY_VERSION を上げる。
export type SurveyAudience = "field" | "manager";
export type SurveyQuestion = {
  id: string;
  label: string;
  type: "single" | "multi" | "scale" | "text" | "email" | "contact";
  required: boolean;
  options?: readonly string[]; // single / multi
  maxLength?: number; // text / contact
  scaleLabels?: readonly [string, string]; // scale: 1 と 5 の説明
  no?: string; // 画面に出す番号(Q1、A1 など)。無ければ番号を付けない
  otherOption?: string; // single: この選択肢を選ぶと自由記述欄を出す(回答は `${id}_other`)
  audience?: SurveyAudience; // この区分の人にだけ出す。無ければ全員
  showIf?: { id: string; value: string }; // 別の質問がこの値のときだけ出す
};

export const SURVEY_AUDIENCE_LABELS: Record<SurveyAudience, string> = { field: "現場の担当者", manager: "決済管理者" };
// この質問でこの値を選んだ人は決済管理者向け、それ以外は現場の担当者向け
export const SURVEY_BRANCH = { id: "q2", managerValue: "管理職・決済に関わる立場" };
export const SURVEY_OTHER_MAX = 200;

// 版1(最初の版)。保存済みの回答の表示に使う。version の無い回答はこの版。
const QUESTIONS_V1: readonly SurveyQuestion[] = [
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

// 版2: 現場課題のヒアリング。製品名・機能名は出さない。
const QUESTIONS_V2: readonly SurveyQuestion[] = [
  { id: "q1", no: "Q1", label: "所属の種類", type: "single", required: true, otherOption: "その他",
    options: ["テレビ局", "制作会社", "中継・技術会社", "その他"] },
  { id: "q2", no: "Q2", label: "役割", type: "single", required: true, otherOption: "その他",
    options: ["ディレクター", "カメラ・技術", "制作進行", SURVEY_BRANCH.managerValue, "その他"] },
  { id: "q3", no: "Q3", label: "ロケ・中継・取材の年間のおおよその件数", type: "single", required: true,
    options: ["〜10件", "11〜50件", "51〜200件", "201件以上", "わからない"] },
  { id: "a1", no: "A1", audience: "field", type: "text", required: false, maxLength: 1000,
    label: "直近1年で、現場に着いてから「事前に知っておきたかった」と思った情報は何でしたか。具体的な場面を教えてください。" },
  { id: "a2", no: "A2", audience: "field", type: "text", required: false, maxLength: 1000,
    label: "現場でのトラブルやヒヤリハットで、印象に残っているものはありますか。何が原因で、どう対処しましたか。" },
  { id: "a3", no: "A3", audience: "field", type: "text", required: false, maxLength: 1000,
    label: "初めての現場の下見や準備は、今どうやっていますか。使っているもの(紙、メモ、LINE、表計算など)と、手間に感じる点を教えてください。" },
  { id: "a4", no: "A4", audience: "field", type: "text", required: false, maxLength: 1000,
    label: "過去の現場の情報(駐車場、電源、許可、通信など)を、どこで探しますか。見つからなかったことはありますか。" },
  { id: "a5", no: "A5", audience: "field", type: "text", required: false, maxLength: 1000,
    label: "情報が古くて困ったことはありますか。誰かに聞いて解決することが多いですか。" },
  { id: "a6", no: "A6", audience: "field", type: "text", required: false, maxLength: 1000,
    label: "現場の情報を、チーム内(他部署や外部のスタッフを含む)で共有するときに、困ることはありますか。" },
  { id: "a7", no: "A7", audience: "field", type: "text", required: false, maxLength: 1000,
    label: "ほかに、制作の現場で「もっとこうなればいい」と思うことがあれば、自由にお書きください。" },
  { id: "b1", no: "B1", audience: "manager", type: "text", required: false, maxLength: 1000,
    label: "現場まわりの課題で、費用や時間の損失につながった例はありますか(再撮影、遅延、許可の取り直し、事故など)。" },
  { id: "b2", no: "B2", audience: "manager", type: "text", required: false, maxLength: 1000,
    label: "現場の情報管理や共有に、今かけている費用やツールはありますか。" },
  { id: "b3", no: "B3", audience: "manager", type: "text", required: false, maxLength: 1000,
    label: "新しいツールを導入するとき、誰がどういう手順で決めますか(担当者の判断 / 上長の承認 / 情報システム部門の確認など)。" },
  { id: "b4", no: "B4", audience: "manager", type: "text", required: false, maxLength: 1000,
    label: "導入の際に、特に気にする点は何ですか(セキュリティ、社外のクラウドの利用可否、費用、既存の運用との相性など)。" },
  { id: "b5", no: "B5", audience: "manager", type: "text", required: false, maxLength: 1000,
    label: "同じような用途のサービスに、月にいくらまで払えますか。社内でどの程度の金額から、承認が必要になりますか。" },
  { id: "interview", label: "後日、10〜15分ほどお話を伺えますか", type: "single", required: false, options: ["はい", "いいえ"] },
  { id: "contact", label: "ご連絡先(メールアドレスなど)", type: "contact", required: false, maxLength: 200,
    showIf: { id: "interview", value: "はい" } },
  { id: "result", label: "結果の共有を希望しますか", type: "single", required: false, options: ["はい", "いいえ"] },
];

// 版3: 版2から「結果の共有を希望するか」を除いたもの
const QUESTIONS_V3 = QUESTIONS_V2.filter((q) => q.id !== "result");

// 版4: 決済管理者向けのセクション(B1〜B5)だけを差し替えたもの。金額と導入の承認の手順は聞かない(面談で聞く)。
// 版3の b1〜b5 とは別の質問なので、質問IDは m1〜m5 にする(版を見ない集計で混ざらないように)。
const QUESTIONS_V4: readonly SurveyQuestion[] = [
  ...QUESTIONS_V3.filter((q) => q.audience !== "manager" && q.id !== "interview" && q.id !== "contact"),
  { id: "m1", no: "B1", audience: "manager", type: "text", required: false, maxLength: 1000,
    label: "現場の運用で、管理する立場として「事前に、あるいはその場で把握できていなくて困った」ことはありますか。事故、遅延、許可の不備、想定外の費用、引き継ぎ漏れなどの具体的な場面を教えてください。" },
  { id: "m2", no: "B2", audience: "manager", type: "text", required: false, maxLength: 1000,
    label: "現場の情報(下見の結果、許可、安全面の注意、過去の事例など)を、チームや部署で管理・共有する仕組みは、今どうなっていますか。使っているツールやルールと、不便な点を教えてください。" },
  { id: "m3", no: "B3", audience: "manager", type: "text", required: false, maxLength: 1000,
    label: "担当者が変わったり、新しい人が入ったりしたとき、現場のノウハウはどう引き継いでいますか。うまくいかなかった例はありますか。" },
  { id: "m4", no: "B4", audience: "manager", type: "text", required: false, maxLength: 1000,
    label: "管理する立場で、「現場について、これが分かれば判断しやすい」と感じる情報は何ですか(安全、コスト、実施状況など)。" },
  { id: "m5", no: "B5", audience: "manager", type: "text", required: false, maxLength: 1000,
    label: "現場まわりの課題のために、これまで導入した、あるいは検討したツールや仕組みはありますか。使い続けているもの、やめたもの、見送ったものと、その理由を教えてください。" },
  ...QUESTIONS_V3.filter((q) => q.id === "interview" || q.id === "contact"),
];

export const SURVEY_VERSION = 4; // 現行の版
export const SURVEY_VERSIONS: Record<number, readonly SurveyQuestion[]> = { 1: QUESTIONS_V1, 2: QUESTIONS_V2, 3: QUESTIONS_V3, 4: QUESTIONS_V4 };
export const SURVEY_QUESTIONS = SURVEY_VERSIONS[SURVEY_VERSION];

// 回答者の属性を表す質問(閲覧画面のまとめの分布と、回答に添えるラベル)
export const SURVEY_PROFILE_IDS: Record<number, readonly string[]> = { 1: ["org", "role", "work"], 2: ["q1", "q2", "q3"], 3: ["q1", "q2", "q3"], 4: ["q1", "q2", "q3"] };

export const SURVEY_TITLE = "制作の現場についてのアンケート";
export const SURVEY_INTRO = [
  "制作の現場で、どんな課題やトラブルがあるかを教えてください。所要時間は3〜5分です。会社名・個人名は記載不要で、結果は統計やまとめた形でのみ使い、個別の回答を外部に出すことはありません。必須の3問以外は、答えられるものだけで構いません。",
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
