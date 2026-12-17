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
  optionHints?: Readonly<Record<string, string>>; // 選択肢の下に小さく出す補足(回答には含めない)
  otherOption?: string; // single / multi: この選択肢を選ぶと自由記述欄を出す(回答は `${id}_other`)
  optionGroups?: readonly { title?: string; options: readonly string[] }[]; // 見出しを付けて出す(見出しは保存しない)
  exclusiveOption?: string; // multi: この選択肢は、ほかと同時に選べない
  maxSelections?: number; // multi: 選べる数の上限
  hint?: string; // 質問文の下に小さく出す補足
  retiredOptions?: readonly string[]; // 同じ版のまま外した選択肢。新しい回答では受け付けず、保存済みの回答の集計には出す
  audience?: SurveyAudience; // この区分の人にだけ出す。無ければ全員
  afterBranch?: boolean; // 全員向けだが、区分が決まる(役割を選ぶ)まで出さない
  showIf?: { id: string; value: string }; // 別の質問がこの値のときだけ出す
};

// 回答者の区分の表示名。区分の値(field / manager)は版が違っても同じで、表示名だけが版5から変わる
export const surveyAudienceLabels = (version: number): Record<SurveyAudience, string> =>
  ({ field: "現場の担当者", manager: version >= 5 ? "管理職" : "決済管理者" });
// この質問でこの値を選んだ人は管理職向け、それ以外は現場の担当者向け(現行の版の値。版2〜4は「管理職・決済に関わる立場」)
export const SURVEY_BRANCH = { id: "q2", managerValue: "管理職" };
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

// 版5: 共通に地域と規模(q4, q5)、担当者向けの最初に3問(f1〜f3)を追加し、役割の「管理職・決済に関わる立場」を「管理職」にした。
// 担当者向けの番号は画面の並び順(A1〜A10)。版4の A1〜A7 は、質問IDと文言を変えずに A4〜A10 になる。
const ADDED_COMMON_V5: readonly SurveyQuestion[] = [
  { id: "q4", no: "Q4", label: "活動の中心地域", type: "single", required: false,
    options: ["首都圏", "関西圏", "その他の地方", "全国・海外にまたがる"] },
  { id: "q5", no: "Q5", label: "所属する組織の規模", type: "single", required: false,
    options: ["〜10人", "11〜50人", "51〜300人", "301人以上", "わからない"] },
];
const F1_GROUPS = [
  { title: "移動・到着", options: ["移動・ルート・到着時間(遅れを含む)", "駐車場"] },
  { title: "現場の環境", options: ["電源", "通信(電波・回線)", "天候・日照", "危険箇所・安全面", "騒音・人通り・周辺への配慮", "トイレ・待機場所"] },
  { title: "撮影・機材", options: ["カメラの位置・撮影ポジション", "機材・荷物の搬入経路(重い荷物の運搬)"] },
  { title: "手続き・連絡", options: ["許可・届出(誰に、いつ、何を)", "現場の管理者・関係者の連絡先", "出演者・関係者への対応"] },
  { title: "周辺", options: ["周辺の飲食店や宿泊施設"] },
  { options: ["特になし", "その他"] },
];
const ADDED_FIELD_V5: readonly SurveyQuestion[] = [
  { id: "f1", no: "A1", audience: "field", type: "multi", required: false, otherOption: "その他",
    label: "現場で困った経験があるものを、すべて選んでください",
    optionGroups: F1_GROUPS, options: F1_GROUPS.flatMap((g) => g.options), exclusiveOption: "特になし",
    retiredOptions: ["車のルート・到着時間", "通信", "許可・届出", "天候", "足場・安全", "周辺の飲食店(昼食の店)", "買い出し・店探し", "荷物の運搬", "遅延・スケジュール", "関係者との連絡・調整"] },
  { id: "f2", no: "A2", audience: "field", type: "single", required: false,
    label: "ロケ先の下見・情報収集に、1件あたり、おおよそどれくらいの時間をかけていますか",
    options: ["〜15分", "15〜30分", "30分〜1時間", "1〜3時間", "3時間以上", "事前には調べない", "場合による"] },
  { id: "f3", no: "A3", audience: "field", type: "scale", required: false, scaleLabels: ["ほとんど感じない", "とても感じる"],
    label: "その情報収集の負担を、どれくらい感じていますか" },
];
const QUESTIONS_V5: readonly SurveyQuestion[] = QUESTIONS_V4.flatMap((q): SurveyQuestion[] => {
  if (q.id === "q2") return [{ ...q, options: q.options!.map((o) => (o === "管理職・決済に関わる立場" ? SURVEY_BRANCH.managerValue : o)) }];
  if (q.id === "q3") return [q, ...ADDED_COMMON_V5];
  if (q.audience !== "field") return [q];
  const renumbered = { ...q, no: `A${Number(q.no!.slice(1)) + ADDED_FIELD_V5.length}` };
  return q.id === "a1" ? [...ADDED_FIELD_V5, renumbered] : [renumbered];
});

// 版6: 役割の選択肢を差し替え、共通部分の最後(面談の希望の直前)に「使いたいか」と理由を追加した
const ROLE_V6 = {
  options: ["ディレクター", "記者", "アナウンサー", "技術", SURVEY_BRANCH.managerValue, "その他"],
  optionHints: { ディレクター: "ADを含む", 技術: "カメラ・音声・中継・編集など", 管理職: "部長・デスク・プロデューサーなど" },
};
const ADDED_COMMON_V6: readonly SurveyQuestion[] = [
  { id: "use", label: "社内で現場の情報を共有できるアプリがあれば、使いたいと思いますか?", type: "single", required: false,
    options: ["ぜひ使いたい", "使ってみたい", "どちらとも言えない", "あまり使いたくない", "使いたくない"] },
  { id: "use_reason", type: "text", required: false, maxLength: 300,
    label: "理由もお聞かせください。使うとしたら何が決め手になるか、使いたくない場合はその理由も、書いてください。" },
];
const QUESTIONS_V6: readonly SurveyQuestion[] = QUESTIONS_V5.flatMap((q): SurveyQuestion[] => {
  if (q.id === "q2") return [{ ...q, ...ROLE_V6 }];
  return q.id === "interview" ? [...ADDED_COMMON_V6, q] : [q];
});

// 版7: 役割に「編集」を足し、件数に「0件」を足し、「最後に」の設問を役割を選んでから出すようにした
const ROLE_V7 = {
  options: ["ディレクター", "記者", "アナウンサー", "技術", "編集", SURVEY_BRANCH.managerValue, "その他"],
  optionHints: { ディレクター: "ADを含む", 技術: "カメラ・音声・中継など", 編集: "映像編集など", 管理職: "部長・デスク・プロデューサーなど" },
};
const ENDING_IDS_V7 = ["use", "use_reason", "interview", "contact"];
const QUESTIONS_V7: readonly SurveyQuestion[] = QUESTIONS_V6.map((q) => {
  if (q.id === "q2") return { ...q, ...ROLE_V7 };
  if (q.id === "q3") return { ...q, options: ["0件(現場に出ない)", ...q.options!] };
  return ENDING_IDS_V7.includes(q.id) ? { ...q, afterBranch: true } : q;
});

// 版8: 現場の課題の棚卸しを中心にした短い構成。分岐はなく、全員に同じ質問を最初から出す。
// 役割(q2)・件数(q3)・面談(interview, contact)は版7と同じ文言と選択肢。番号は画面の並び順なので、質問IDとは一致しない。
const fromV7 = (id: string, patch: Partial<SurveyQuestion>): SurveyQuestion =>
  ({ ...QUESTIONS_V7.find((q) => q.id === id)!, afterBranch: undefined, ...patch });
const STAGES_V8 = ["企画・リサーチ", "ロケハン・事前準備", "移動・現場への到着", "現場での取材・撮影", "素材の整理・受け渡し", "編集",
  "チェック・確認(試写、修正対応、関係者の確認など)", "納品・放送・公開", "その他・特にない"];
const QUESTIONS_V8: readonly SurveyQuestion[] = [
  fromV7("q2", { no: "Q1" }),
  fromV7("q3", { no: "Q2" }),
  { id: "s1", no: "Q3", type: "multi", required: false, options: STAGES_V8, maxSelections: 3, hint: "最大3つまで", exclusiveOption: "その他・特にない",
    label: "制作の流れのうち、あなた(または周りの人)が困りやすい段階はどこですか" },
  { id: "s2", no: "Q4", type: "text", required: false, maxLength: 1000, label: "選んだ段階で、具体的にどんなことに困りますか" },
  { id: "s3", no: "Q5", type: "multi", required: false, exclusiveOption: "特になし",
    options: ["LINE", "メール", "紙", "Excel・スプレッドシート", "口頭", "社内システム", "その他", "特になし"],
    label: "現場の情報を、いまどうやって共有していますか(複数選択可)" },
  { id: "s4", no: "Q6", type: "text", required: false, maxLength: 1000, label: "最近の現場で、想定外だったことやヒヤッとしたことがあれば教えてください" },
  { id: "s5", no: "Q7", type: "text", required: false, maxLength: 1000,
    label: "業務の中で、「こうなったらいいな」「ここが改善されれば楽なのに」と思うことがあれば教えてください(現場に限らず、業務全体で構いません)" },
  fromV7("interview", { no: "Q8" }),
  fromV7("contact", {}),
];

export const SURVEY_VERSION = 8; // 現行の版
export const SURVEY_VERSIONS: Record<number, readonly SurveyQuestion[]> = { 1: QUESTIONS_V1, 2: QUESTIONS_V2, 3: QUESTIONS_V3, 4: QUESTIONS_V4, 5: QUESTIONS_V5, 6: QUESTIONS_V6, 7: QUESTIONS_V7, 8: QUESTIONS_V8 };
export const SURVEY_QUESTIONS = SURVEY_VERSIONS[SURVEY_VERSION];

// 回答者の属性を表す質問(閲覧画面のまとめの分布と、回答に添えるラベル)
export const SURVEY_PROFILE_IDS: Record<number, readonly string[]> = { 1: ["org", "role", "work"], 2: ["q1", "q2", "q3"], 3: ["q1", "q2", "q3"], 4: ["q1", "q2", "q3"], 5: ["q1", "q2", "q3"], 6: ["q1", "q2", "q3"], 7: ["q1", "q2", "q3"], 8: ["q2", "q3"] };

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
