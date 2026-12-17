// アンケート(/survey)の設定。質問や文言を直すときは、このファイルだけを編集する。
// 設問は「版」で持ち、回答には版を保存する。回答が1件でもある版の定義は、変更も削除もしない(質問IDも変えない)。
// 回答が0件の版は、上書き・削除してよい。大きく差し替えるときは、新しい版を足して SURVEY_VERSION を上げる。
export type SurveyAudience = "field" | "manager";
export type SurveyQuestion = {
  id: string;
  label: string;
  type: "single" | "multi" | "text" | "contact";
  required: boolean;
  options?: readonly string[]; // single / multi
  maxLength?: number; // text / contact
  no?: string; // 画面に出す番号(Q1、A1 など)。無ければ番号を付けない
  optionHints?: Readonly<Record<string, string>>; // 選択肢の下に小さく出す補足(回答には含めない)
  otherOption?: string; // single / multi: この選択肢を選ぶと自由記述欄を出す(回答は `${id}_other`)
  exclusiveOption?: string; // multi: この選択肢は、ほかと同時に選べない
  maxSelections?: number; // multi: 選べる数の上限
  hint?: string; // 質問文の下に小さく出す補足
  audience?: SurveyAudience; // 版4: この区分の人に出した質問
  showIf?: { id: string; value: string }; // 別の質問がこの値のときだけ出す
};

// 版4の回答者の区分の表示名
export const SURVEY_AUDIENCE_LABELS: Record<SurveyAudience, string> = { field: "現場の担当者", manager: "決済管理者" };
export const SURVEY_OTHER_MAX = 200;

// 版4: 回答があるので残す(閲覧画面の表示と集計に使う。文言と質問IDは変えない)。区分(audience)は、保存済みの回答にある値で見る。
const QUESTIONS_V4: readonly SurveyQuestion[] = [
  { id: "q1", no: "Q1", label: "所属の種類", type: "single", required: true, otherOption: "その他",
    options: ["テレビ局", "制作会社", "中継・技術会社", "その他"] },
  { id: "q2", no: "Q2", label: "役割", type: "single", required: true, otherOption: "その他",
    options: ["ディレクター", "カメラ・技術", "制作進行", "管理職・決済に関わる立場", "その他"] },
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
  { id: "interview", label: "後日、10〜15分ほどお話を伺えますか", type: "single", required: false, options: ["はい", "いいえ"] },
  { id: "contact", label: "ご連絡先(メールアドレスなど)", type: "contact", required: false, maxLength: 200,
    showIf: { id: "interview", value: "はい" } },
];

// 版8: 現場の課題の棚卸しを中心にした短い構成。分岐はなく、全員に同じ質問を最初から出す。番号は画面の並び順なので、質問IDとは一致しない。
const STAGES_V8 = ["企画・リサーチ", "ロケハン・事前準備", "移動・現場への到着", "現場での取材・撮影", "素材の整理・受け渡し", "編集",
  "チェック・確認(試写、修正対応、関係者の確認など)", "納品・放送・公開", "その他・特にない"];
const QUESTIONS_V8: readonly SurveyQuestion[] = [
  { id: "q2", no: "Q1", label: "役割", type: "single", required: true, otherOption: "その他",
    options: ["ディレクター", "記者", "アナウンサー", "技術", "編集", "管理職", "その他"],
    optionHints: { ディレクター: "ADを含む", 技術: "カメラ・音声・中継など", 編集: "映像編集など", 管理職: "部長・デスク・プロデューサーなど" } },
  { id: "q3", no: "Q2", label: "ロケ・中継・取材の年間のおおよその件数", type: "single", required: true,
    options: ["0件(現場に出ない)", "〜10件", "11〜50件", "51〜200件", "201件以上", "わからない"] },
  { id: "s1", no: "Q3", type: "multi", required: false, options: STAGES_V8, maxSelections: 3, hint: "最大3つまで", exclusiveOption: "その他・特にない",
    label: "制作の流れのうち、あなた(または周りの人)が困りやすい段階はどこですか" },
  { id: "s2", no: "Q4", type: "text", required: false, maxLength: 1000, label: "選んだ段階で、具体的にどんなことに困りますか" },
  { id: "s3", no: "Q5", type: "multi", required: false, exclusiveOption: "特になし",
    options: ["LINE", "メール", "紙", "Excel・スプレッドシート", "口頭", "社内システム", "その他", "特になし"],
    label: "現場の情報を、いまどうやって共有していますか(複数選択可)" },
  { id: "s4", no: "Q6", type: "text", required: false, maxLength: 1000, label: "最近の現場で、想定外だったことやヒヤッとしたことがあれば教えてください" },
  { id: "s5", no: "Q7", type: "text", required: false, maxLength: 1000,
    label: "業務の中で、「こうなったらいいな」「ここが改善されれば楽なのに」と思うことがあれば教えてください(現場に限らず、業務全体で構いません)" },
  { id: "interview", no: "Q8", label: "後日、10〜15分ほどお話を伺えますか", type: "single", required: false, options: ["はい", "いいえ"] },
  { id: "contact", label: "ご連絡先(メールアドレスなど)", type: "contact", required: false, maxLength: 200,
    showIf: { id: "interview", value: "はい" } },
];

export const SURVEY_VERSION = 8; // 現行の版
export const SURVEY_VERSIONS: Record<number, readonly SurveyQuestion[]> = { 4: QUESTIONS_V4, 8: QUESTIONS_V8 };
export const SURVEY_QUESTIONS = SURVEY_VERSIONS[SURVEY_VERSION];

// 回答者の属性を表す質問(閲覧画面のまとめの分布と、回答に添えるラベル)
export const SURVEY_PROFILE_IDS: Record<number, readonly string[]> = { 4: ["q1", "q2", "q3"], 8: ["q2", "q3"] };

export const SURVEY_TITLE = "制作の現場についてのアンケート";
export const SURVEY_INTRO = [
  "制作の現場で、どんな課題やトラブルがあるかを教えてください。所要時間の目安は約5分です。必須は2問だけで、ほかは任意です。会社名・個人名は記載不要で、結果は統計やまとめた形でのみ使い、個別の回答を外部に出すことはありません。",
  "私自身、放送局で番組制作に携わっていました。そのときに困ったこと、大変だったことを解決できるツールを目指して、開発を進めています。現場の皆さんの困りごとを伺い、より使いやすいものにしていきたいと考えています。",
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
