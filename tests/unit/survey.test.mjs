import assert from "node:assert/strict";
import { test } from "node:test";
import { SURVEY_BRANCH, SURVEY_INTRO, SURVEY_VERSION, SURVEY_VERSIONS, surveyAudienceLabels } from "../../lib/surveyContent.ts";
import { SURVEY_BLANKS, SURVEY_RETENTION_DAYS } from "../../lib/surveyContent.ts";
import { aggregateSurvey, filterSurveyRows, isLongAnswer, parseSurvey, roleOptions, summarizeSurvey, surveyExpireAt, toggleOption, usesRetiredOption, visibleQuestions } from "../../lib/surveyModel.ts";

const SURVEY_QUESTIONS = SURVEY_VERSIONS[1]; // 以下の前半は版1(保存済みの回答の形)の確認
const ok = { work: ["CM", "報道"], role: "カメラマン", org: "フリーランス", pain: 4 };
const parse = (patch = {}, drop = []) => {
  const answers = { ...ok, ...patch };
  for (const k of drop) delete answers[k];
  return parseSurvey({ answers }, SURVEY_QUESTIONS);
};

test("必須だけの回答が通り、選択肢の順に並ぶ。任意は保存しない", () => {
  const r = parse();
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.answers, { work: ["報道", "CM"], role: "カメラマン", org: "フリーランス", pain: 4 });
  assert.equal(r.data.email, undefined);
});

test("必須の欠落(未入力・空配列・空白)は拒否", () => {
  for (const id of ["work", "role", "org", "pain"]) assert.equal(parse({}, [id]).ok, false, id);
  assert.equal(parse({ work: [] }).ok, false);
  assert.equal(parse({ role: "  " }).ok, false);
});

test("選択肢にない値・型違い・範囲外は拒否", () => {
  const bad = [
    { role: "社長" }, { role: ["ディレクター"] }, { work: "報道" }, { work: ["報道", "宇宙"] }, { work: [1] },
    { pain: 0 }, { pain: 6 }, { pain: 3.5 }, { pain: "3" }, { try: "はい" }, { trouble: ["電源", {}] },
  ];
  for (const patch of bad) assert.equal(parse(patch).ok, false, JSON.stringify(patch));
});

test("複数選択の重複は1つにまとめる", () => {
  assert.deepEqual(parse({ work: ["CM", "CM", "報道"] }).data.answers.work, ["報道", "CM"]);
});

test("自由記述は1000文字まで。改行をそろえて前後の空白を除く。空なら保存しない", () => {
  assert.equal(parse({ wish: "あ".repeat(1000) }).ok, true);
  assert.equal(parse({ wish: "あ".repeat(1001) }).ok, false);
  assert.equal(parse({ wish: " 1行目\r\n2行目 " }).data.answers.wish, "1行目\n2行目");
  assert.equal("wish" in parse({ wish: "   " }).data.answers, false);
  assert.equal(parse({ wish: 5 }).ok, false);
});

test("メールは任意。形式を確認し、回答とは分けて持つ", () => {
  const r = parse({ email: " a@example.com " });
  assert.equal(r.data.email, "a@example.com");
  assert.equal("email" in r.data.answers, false);
  for (const email of ["a@b", "a b@example.com", "あ@example.com", "a@example.com\nb", ["a@example.com"], 1]) {
    assert.equal(parse({ email }).ok, false, JSON.stringify(email));
  }
  assert.equal(parse({ email: "" }).ok, true);
});

test("未知の質問IDは捨てる。answers が壊れていても落ちない", () => {
  assert.deepEqual(Object.keys(parse({ evil: "x" }).data.answers).sort(), ["org", "pain", "role", "work"]);
  for (const body of [null, undefined, "x", 1, [], { answers: null }, { answers: [] }, { answers: "x" }]) {
    assert.equal(parseSurvey(body, SURVEY_QUESTIONS).ok, false);
  }
});

test("集計: 選択式は人数と割合、5段階は平均", () => {
  const rows = [
    { answers: { work: ["報道", "CM"], role: "カメラマン", pain: 5 } },
    { answers: { work: ["報道"], role: "ディレクター", pain: 3 } },
    { answers: { role: "カメラマン" } },
    { answers: { work: ["宇宙"], pain: 9 } }, // 選択肢にない値は数えない
  ];
  const stats = Object.fromEntries(aggregateSurvey(rows, SURVEY_QUESTIONS).map((s) => [s.id, s]));
  assert.equal(stats.work.answered, 2);
  assert.deepEqual(stats.work.counts.filter((c) => c.count).map((c) => [c.option, c.count, c.pct]), [["報道", 2, 100], ["CM", 1, 50]]);
  assert.equal(stats.role.answered, 3);
  assert.equal(stats.role.counts.find((c) => c.option === "カメラマン").pct, 66.7);
  assert.equal(stats.pain.average, 4);
  assert.equal(stats.pain.answered, 2);
  assert.equal(aggregateSurvey([], SURVEY_QUESTIONS).find((s) => s.id === "pain").average, null);
  assert.equal(aggregateSurvey([], SURVEY_QUESTIONS).length, SURVEY_QUESTIONS.filter((q) => q.type !== "text" && q.type !== "email").length);
});

test("削除期限は、保存時刻の保存日数後(365日)", () => {
  assert.equal(SURVEY_RETENTION_DAYS, 365);
  const now = Date.UTC(2026, 11, 6, 3, 0, 0);
  assert.equal(surveyExpireAt(now, SURVEY_RETENTION_DAYS).getTime(), now + 365 * 86_400_000);
  assert.equal(surveyExpireAt(now, SURVEY_RETENTION_DAYS).toISOString(), "2027-12-06T03:00:00.000Z");
});

test("保存期間の説明文は、日数と食い違わない", () => {
  assert.equal(SURVEY_BLANKS.retention, "回答から1年後に削除します(削除は、期限から数日かかる場合があります)。");
});

// ---- 版2〜4 ----
const V2 = SURVEY_VERSIONS[4]; // 版4(以下の v2〜v4 の確認に使う)
const OLD_BRANCH = { id: "q2", managerValue: "管理職・決済に関わる立場" }; // 版2〜4の分岐
const V3 = SURVEY_VERSIONS[3];
const base = { q1: "制作会社", q2: "ディレクター", q3: "11〜50件" };
const manager = { ...base, q2: OLD_BRANCH.managerValue };
const p2 = (answers) => parseSurvey({ answers }, V2, { branch: OLD_BRANCH });
const ids = (answers) => visibleQuestions(answers, V2, OLD_BRANCH).map((q) => q.id).join();

test("版4に「結果の共有」はない。版1〜版3の設問は残る。IDは重複せず、製品名を含まない", () => {
  assert.equal(V2.some((q) => q.id === "result"), false);
  assert.equal(SURVEY_VERSIONS[2].some((q) => q.id === "result"), true);
  assert.deepEqual(SURVEY_VERSIONS[1].map((q) => q.id), ["work", "role", "org", "trouble", "share", "pain", "wish", "try", "email"]);
  assert.equal(new Set(V2.map((q) => q.id)).size, V2.length);
  assert.doesNotMatch(JSON.stringify(V2), /spotbase|ここトレ/i);
  assert.ok(V2.filter((q) => q.type === "text").every((q) => q.maxLength === 1000 && !q.required));
});

test("分岐: 役割でどちらかのセクションだけ。連絡先は面談「はい」だけ", () => {
  assert.equal(ids({}), "q1,q2,q3,interview");
  assert.equal(ids(base), "q1,q2,q3,a1,a2,a3,a4,a5,a6,a7,interview");
  assert.equal(ids(manager), "q1,q2,q3,m1,m2,m3,m4,m5,interview");
  assert.equal(ids({ interview: "はい" }), "q1,q2,q3,interview,contact");
});

test("版2: 必須は Q1〜Q3 だけ。区分を記録する", () => {
  assert.deepEqual(p2(base).data, { answers: base, audience: "field" });
  assert.equal(p2(manager).data.audience, "manager");
  for (const k of ["q1", "q2", "q3"]) assert.equal(p2({ ...base, [k]: "" }).ok, false, k);
});

test("版2: 分岐と合わない回答、不正な選択肢、上限超過は拒否", () => {
  const bad = [
    { ...base, m1: "x" }, { ...manager, a1: "x" }, { ...base, contact: "a@example.com" },
    { ...base, interview: "いいえ", contact: "a@example.com" }, { ...base, q2: "社長" }, { ...base, q3: "100件" },
    { ...base, interview: "たぶん" }, { ...base, a1: "あ".repeat(1001) }, { ...manager, m5: "あ".repeat(1001) },
    { ...base, interview: "はい", contact: "a".repeat(201) }, { ...base, interview: "はい", contact: "a\nb" },
    { ...base, q1_other: "x" }, { ...base, q1: "その他", q1_other: "あ".repeat(201) }, { ...base, q1: "その他", q1_other: ["x"] },
  ];
  for (const answers of bad) assert.equal(p2(answers).ok, false, JSON.stringify(answers).slice(0, 80));
  assert.equal(p2({ ...base, a1: "あ".repeat(1000), m1: "" }).ok, true);
});

test("版2: その他の自由記述と連絡先。連絡先は回答と分けて持つ", () => {
  const r = p2({ ...base, q1: "その他", q1_other: " 配信会社 ", interview: "はい", contact: " 090-0000-0000 " });
  assert.equal(r.data.answers.q1_other, "配信会社");
  assert.equal(r.data.contact, "090-0000-0000");
  assert.equal("contact" in r.data.answers, false);
  assert.equal(p2({ ...base, interview: "はい" }).ok, true);
});

test("絞り込み: version の無い回答は版1。区分と面談希望で絞る", () => {
  const rows = [
    { id: 1, answers: {} },
    { id: 2, version: 2, audience: "field", answers: { interview: "はい" } },
    { id: 3, version: 2, audience: "manager", answers: {} },
  ];
  const got = (o) => filterSurveyRows(rows, o).map((r) => r.id);
  assert.deepEqual(got({ version: 1 }), [1]);
  assert.deepEqual(got({ version: 2 }), [2, 3]);
  assert.deepEqual(got({ version: 2, audience: "manager" }), [3]);
  assert.deepEqual(got({ version: 2, interview: "yes" }), [2]);
  assert.deepEqual(got({ version: 2, interview: "no" }), [3]);
});

test("版3: 削除した「結果の共有」は送られても保存しない", () => {
  assert.deepEqual(p2({ ...base, result: "はい" }).data.answers, base);
});

test("冒頭の説明文", () => {
  assert.deepEqual(SURVEY_INTRO, ["制作の現場で、どんな課題やトラブルがあるかを教えてください。所要時間の目安は約5分です。必須は2問だけで、ほかは任意です。会社名・個人名は記載不要で、結果は統計やまとめた形でのみ使い、個別の回答を外部に出すことはありません。", "私自身、放送局で番組制作に携わっていました。そのときに困ったこと、大変だったことを解決できるツールを目指して、開発を進めています。現場の皆さんの困りごとを伺い、より使いやすいものにしていきたいと考えています。"]);
});

test("版4: 担当者向けの設問・最後の設問は版3のまま。管理者向けだけ差し替わる", () => {
  const same = (qs) => qs.filter((q) => q.audience !== "manager");
  assert.deepEqual(same(V2), same(V3));
  const m = V2.filter((q) => q.audience === "manager");
  assert.deepEqual(m.map((q) => [q.id, q.no, q.type, q.required, q.maxLength]), ["m1", "m2", "m3", "m4", "m5"].map((id, i) => [id, `B${i + 1}`, "text", false, 1000]));
  assert.match(m[0].label, /^現場の運用で、管理する立場として/);
  assert.match(m[4].label, /見送ったものと、その理由を教えてください。$/);
  assert.doesNotMatch(m.map((q) => q.label).join(""), /いくら|金額|承認/); // 金額と承認の手順は聞かない
  assert.equal(V3.filter((q) => q.audience === "manager").map((q) => q.id).join(), "b1,b2,b3,b4,b5"); // 版3は残る
});

test("版4: 管理者向けの回答の保存。版3の質問IDは保存しない", () => {
  const r = p2({ ...manager, m1: " 許可の不備で遅れた ", m5: "見送った。理由は運用負荷", b1: "旧ID" });
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.answers, { ...manager, m1: "許可の不備で遅れた", m5: "見送った。理由は運用負荷" });
  assert.equal(r.data.audience, "manager");
  assert.equal(p2({ ...base, m3: "x" }).ok, false); // 担当者には管理者向けの設問を出さない
});

test("旧版(版3)の回答は、版3の定義で検証でき、集計もできる", () => {
  const old = parseSurvey({ answers: { ...manager, b5: "月1万円まで" } }, V3, { branch: OLD_BRANCH });
  assert.equal(old.ok, true);
  assert.equal(old.data.answers.b5, "月1万円まで");
  const rows = [{ version: 3, audience: "manager", answers: { ...manager, b5: "x" } }];
  assert.equal(aggregateSurvey(rows, V3).find((s) => s.id === "q2").answered, 1);
});

const mixed = [
  { id: "old", createdAt: 1, answers: { wish: "電源の場所", role: "カメラマン" } },
  { id: "a", version: 3, audience: "field", createdAt: 10, answers: { q1: "制作会社", a1: "電源が足りない。LINEで共有", interview: "はい" } },
  { id: "b", version: 3, audience: "manager", createdAt: 20, answers: { q1: "その他", q1_other: "配信会社", b1: "遅延した" } },
  { id: "c", version: 3, audience: "field", createdAt: 30, answers: { q1: "制作会社" } },
];
const pick = (o) => filterSurveyRows(mixed, o, SURVEY_VERSIONS[o.version]).map((r) => r.id);

test("絞り込み: キーワードは自由記述だけが対象。全角半角・大小を区別しない。並び順", () => {
  assert.deepEqual(pick({ version: 3 }), ["c", "b", "a"]);
  assert.deepEqual(pick({ version: 3, order: "old" }), ["a", "b", "c"]);
  assert.deepEqual(pick({ version: 3, keyword: "ｌｉｎｅ" }), ["a"]);
  assert.deepEqual(pick({ version: 3, keyword: "配信" }), ["b"]);
  assert.deepEqual(pick({ version: 3, keyword: "制作会社" }), []); // 選択式は対象外
  assert.deepEqual(pick({ version: 1, keyword: "電源" }), ["old"]); // 版を混ぜない
  assert.deepEqual(pick({ version: 3, keyword: "電源", audience: "manager" }), []);
});

test("まとめ: 件数・区分・面談希望・最新日時。0件でも落ちない", () => {
  assert.deepEqual(summarizeSurvey(filterSurveyRows(mixed, { version: 3 })), { total: 3, field: 2, manager: 1, interview: 1, latestAt: 30 });
  assert.deepEqual(summarizeSurvey([]), { total: 0, field: 0, manager: 0, interview: 0, latestAt: null });
});

test("集計は版ごとの設問で行い、割合は答えた人に対するもの。未回答は数えない", () => {
  const v3 = aggregateSurvey(filterSurveyRows(mixed, { version: 3 }), SURVEY_VERSIONS[3]);
  const q1 = v3.find((s) => s.id === "q1");
  assert.equal(q1.answered, 3);
  assert.equal(q1.counts.find((c) => c.option === "制作会社").pct, 66.7);
  assert.equal(v3.find((s) => s.id === "q3").answered, 0);
  assert.equal(v3.find((s) => s.id === "interview").answered, 1);
  assert.equal(v3.some((s) => s.id === "role"), false);
  assert.equal(aggregateSurvey(filterSurveyRows(mixed, { version: 1 }), SURVEY_VERSIONS[1]).find((s) => s.id === "role").answered, 1);
});

test("長い回答の判定", () => {
  assert.equal(isLongAnswer(["短い"]), false);
  assert.equal(isLongAnswer(["あ".repeat(201)]), true);
  assert.equal(isLongAnswer(["1\n2\n3\n4\n5\n6\n7"]), true);
});

// ---- 版5 ----
const V4 = SURVEY_VERSIONS[4];
const V5 = SURVEY_VERSIONS[5];
const base5 = { q1: "制作会社", q2: "ディレクター", q3: "11〜50件" };
const manager5 = { ...base5, q2: "管理職" };
const p5 = (answers) => parseSurvey({ answers }, V5, { branch: SURVEY_BRANCH });
const ids5 = (answers) => visibleQuestions(answers, V5, SURVEY_BRANCH).map((q) => q.id).join();

test("版5で追加した設問はすべて任意で、IDは旧版で使っていない", () => {
  const oldIds = new Set([1, 2, 3, 4].flatMap((v) => SURVEY_VERSIONS[v].map((q) => q.id)));
  const added = V5.filter((q) => ["q4", "q5", "f1", "f2", "f3"].includes(q.id));
  assert.equal(added.length, 5);
  assert.ok(added.every((q) => !q.required && !oldIds.has(q.id)));
  assert.equal(new Set(V5.map((q) => q.id)).size, V5.length);
  assert.equal(ids5(base5), "q1,q2,q3,q4,q5,f1,f2,f3,a1,a2,a3,a4,a5,a6,a7,interview");
  assert.equal(ids5(manager5), "q1,q2,q3,q4,q5,m1,m2,m3,m4,m5,interview");
});

test("版5: A1〜A10 の番号。版4の担当者向けは文言そのまま、管理職向けは版4と同じ", () => {
  const field = V5.filter((q) => q.audience === "field");
  assert.deepEqual(field.map((q) => q.no), Array.from({ length: 10 }, (_, i) => `A${i + 1}`));
  const strip = (qs) => qs.map(({ no, ...q }) => q);
  assert.deepEqual(strip(field.slice(3)), strip(V4.filter((q) => q.audience === "field")));
  assert.deepEqual(V5.filter((q) => q.audience === "manager"), V4.filter((q) => q.audience === "manager"));
  assert.doesNotMatch(JSON.stringify(V5), /決済|spotbase|ここトレ/i);
});

test("「管理職」の分岐と表示名。版4までは元の表示名", () => {
  assert.equal(p5(manager5).data.audience, "manager");
  assert.equal(p5(manager5).data.answers.q2, "管理職");
  assert.equal(p5({ ...base5, q2: "管理職・決済に関わる立場" }).ok, false);
  assert.equal(p5({ ...manager5, f1: ["電源"] }).ok, false);
  assert.equal(surveyAudienceLabels(5).manager, "管理職");
  assert.equal(surveyAudienceLabels(4).manager, "決済管理者");
  assert.ok(V4.find((q) => q.id === "q2").options.includes("管理職・決済に関わる立場"));
});

test("版5: 単一選択・複数選択・5段階の検証と、複数選択の「その他」", () => {
  const r = p5({ ...base5, q4: "関西圏", q5: "わからない", f1: ["その他", "電源", "電源"], f1_other: " 虫 ", f2: "場合による", f3: 4 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.answers, { ...base5, q4: "関西圏", q5: "わからない", f1: ["電源", "その他"], f1_other: "虫", f2: "場合による", f3: 4 });
  const bad = [
    { q4: "北海道" }, { q5: ["〜10人"] }, { f1: "電源" }, { f1: ["宇宙"] }, { f2: "2時間" }, { f3: 0 }, { f3: 6 }, { f3: "3" },
    { f1: ["電源"], f1_other: "x" }, { f1_other: "x" }, { f1: ["その他"], f1_other: "あ".repeat(201) },
  ];
  for (const patch of bad) assert.equal(p5({ ...base5, ...patch }).ok, false, JSON.stringify(patch).slice(0, 80));
  assert.equal(p5({ ...base5, f1: ["その他"], f1_other: "あ".repeat(200) }).ok, true);
});

test("版5: 集計。複数選択は割合、時間は分布、5段階は平均。版4の回答と混ぜない", () => {
  const rows = [
    { id: 1, version: 5, audience: "field", answers: { ...base5, f1: ["電源", "通信(電波・回線)"], f2: "〜15分", f3: 5 } },
    { id: 2, version: 5, audience: "field", answers: { ...base5, f1: ["電源"], f2: "1〜3時間", f3: 2 } },
    { id: 3, version: 4, audience: "manager", answers: { q2: "管理職・決済に関わる立場" } },
  ];
  const s = Object.fromEntries(aggregateSurvey(filterSurveyRows(rows, { version: 5 }), V5).map((x) => [x.id, x]));
  assert.equal(s.f1.counts.find((c) => c.option === "電源").pct, 100);
  assert.equal(s.f1.counts.find((c) => c.option === "通信(電波・回線)").pct, 50);
  assert.equal(s.f2.counts.find((c) => c.option === "1〜3時間").count, 1);
  assert.equal(s.f3.average, 3.5);
  assert.equal(s.q2.answered, 2);
  const v4 = aggregateSurvey(filterSurveyRows(rows, { version: 4 }), V4).find((x) => x.id === "q2");
  assert.equal(v4.counts.find((c) => c.option === "管理職・決済に関わる立場").count, 1);
});

const f1 = V5.find((q) => q.id === "f1");

test("版5の f1: 新しい選択肢。見出しは選択肢に含めず、見出しは保存できない", () => {
  assert.deepEqual(f1.optionGroups.map((g) => g.title), ["移動・到着", "現場の環境", "撮影・機材", "手続き・連絡", "周辺", undefined]);
  assert.equal(f1.options.length, 16);
  assert.deepEqual(f1.options.slice(-2), ["特になし", "その他"]);
  assert.equal(p5({ ...base5, f1: f1.options.filter((o) => o !== "特になし") }).ok, true);
  assert.equal(p5({ ...base5, f1: ["移動・到着"] }).ok, false);
  for (const old of f1.retiredOptions) {
    assert.equal(f1.options.includes(old), false, old);
    assert.equal(p5({ ...base5, f1: [old] }).ok, false, old);
    assert.equal(usesRetiredOption({ f1: ["駐車場", old] }, V5), true, old);
  }
  assert.equal(usesRetiredOption({ f1: ["駐車場"] }, V5), false);
  assert.equal(usesRetiredOption(null, V5), false);
});

test("「特になし」は排他(画面の切り替えとサーバーの検証)", () => {
  assert.equal(p5({ ...base5, f1: ["特になし"] }).ok, true);
  assert.equal(p5({ ...base5, f1: ["電源", "特になし"] }).ok, false);
  assert.equal(p5({ ...base5, f1: ["特になし", "その他"], f1_other: "x" }).ok, false);
  assert.deepEqual(toggleOption(["電源", "その他"], "特になし", "特になし"), ["特になし"]);
  assert.deepEqual(toggleOption(["特になし"], "電源", "特になし"), ["電源"]);
  assert.deepEqual(toggleOption(["特になし"], "特になし", "特になし"), []);
  assert.deepEqual(toggleOption(["電源"], "駐車場"), ["電源", "駐車場"]);
});

test("外した選択肢の値が保存されていても、そのまま集計に出る(回答があるものだけ)", () => {
  const rows = [
    { version: 5, answers: { f1: ["通信", "電源"] } },
    { version: 5, answers: { f1: ["通信(電波・回線)", "特になし"] } },
  ];
  const s = aggregateSurvey(rows, V5).find((x) => x.id === "f1");
  assert.equal(s.answered, 2);
  assert.deepEqual(s.counts.find((c) => c.option === "通信"), { option: "通信", count: 1, pct: 50, group: "以前の選択肢" });
  assert.equal(s.counts.some((c) => c.option === "天候"), false);
  assert.equal(s.counts.length, f1.options.length + 1);
  assert.equal(s.counts.find((c) => c.option === "電源").group, "現場の環境");
  assert.equal(s.counts.find((c) => c.option === "特になし").group, "");
  assert.deepEqual(filterSurveyRows(rows, { version: 5 }, V5).length, 2);
});

// ---- 版6 ----
const V6 = SURVEY_VERSIONS[6];
const p6 = (answers) => parseSurvey({ answers }, V6, { branch: SURVEY_BRANCH });
const ids6 = (answers) => visibleQuestions(answers, V6, SURVEY_BRANCH).map((q) => q.id).join();

test("版6の役割の選択肢と補足。補足は保存できない", () => {
  const q2 = V6.find((q) => q.id === "q2");
  assert.deepEqual(q2.options, ["ディレクター", "記者", "アナウンサー", "技術", "管理職", "その他"]);
  assert.deepEqual(Object.keys(q2.optionHints), ["ディレクター", "技術", "管理職"]);
  for (const role of q2.options) {
    const r = p6({ ...base5, q2: role });
    assert.equal(r.data.answers.q2, role);
    assert.equal(r.data.audience, role === "管理職" ? "manager" : "field", role);
  }
  for (const old of ["カメラ・技術", "制作進行", "ADを含む"]) assert.equal(p6({ ...base5, q2: old }).ok, false, old);
});

test("版6: 使いたいかと理由は、全員に出る任意の設問で、面談の希望の直前", () => {
  const oldIds = new Set([1, 2, 3, 4, 5].flatMap((v) => SURVEY_VERSIONS[v].map((q) => q.id)));
  for (const id of ["use", "use_reason"]) assert.equal(oldIds.has(id), false, id);
  assert.match(ids6(base5), /,a7,use,use_reason,interview$/);
  assert.match(ids6(manager5), /,m5,use,use_reason,interview$/);
  assert.equal(p6(base5).ok, true);
  const r = p6({ ...manager5, use: "どちらとも言えない", use_reason: "あ".repeat(300) });
  assert.equal(r.data.answers.use, "どちらとも言えない");
  assert.equal(r.data.answers.use_reason.length, 300);
  assert.equal(p6({ ...base5, use: "使う" }).ok, false);
  assert.equal(p6({ ...base5, use_reason: "あ".repeat(301) }).ok, false);
  const s = aggregateSurvey([{ answers: r.data.answers }], V6).find((x) => x.id === "use");
  assert.equal(s.counts.find((c) => c.option === "どちらとも言えない").count, 1);
});

test("役割の絞り込み: 版の選択肢と、リストに無い値も出る。そのまま数える", () => {
  const rows = [
    { id: 1, version: 5, answers: { q2: "カメラ・技術" } },
    { id: 2, version: 5, answers: { q2: "昔の役割" } },
    { id: 3, version: 6, answers: { q2: "記者" } },
  ];
  const v5 = filterSurveyRows(rows, { version: 5 });
  assert.deepEqual(roleOptions(v5, V5), [...V5.find((q) => q.id === "q2").options, "昔の役割"]);
  assert.ok(roleOptions([], V6).includes("アナウンサー"));
  assert.deepEqual(filterSurveyRows(rows, { version: 5, role: "昔の役割" }).map((r) => r.id), [2]);
  assert.equal(aggregateSurvey(v5, V5).find((s) => s.id === "q2").counts.find((c) => c.option === "昔の役割").count, 1);
  assert.deepEqual(filterSurveyRows([{ id: 9, answers: { role: "カメラマン" } }], { version: 1, role: "カメラマン" }).map((r) => r.id), [9]);
});

// ---- 版7 ----
const V7 = SURVEY_VERSIONS[7];
const p7 = (answers) => parseSurvey({ answers }, V7, { branch: SURVEY_BRANCH });
const ids7 = (answers) => visibleQuestions(answers, V7, SURVEY_BRANCH).map((q) => q.id).join();

test("版7: 役割に「編集」。補足と分岐", () => {
  const q2 = V7.find((q) => q.id === "q2");
  assert.deepEqual(q2.options, ["ディレクター", "記者", "アナウンサー", "技術", "編集", "管理職", "その他"]);
  assert.equal(q2.optionHints["技術"], "カメラ・音声・中継など");
  assert.equal(q2.optionHints["編集"], "映像編集など");
  for (const role of q2.options) assert.equal(p7({ ...base5, q2: role }).data.audience, role === "管理職" ? "manager" : "field", role);
});

test("版7: 件数に0件。版6までには無い", () => {
  const q3 = V7.find((q) => q.id === "q3");
  assert.equal(q3.options[0], "0件(現場に出ない)");
  assert.equal(q3.required, true);
  assert.equal(p7({ ...base5, q2: "編集", q3: "0件(現場に出ない)" }).ok, true);
  assert.equal(SURVEY_VERSIONS[6].find((q) => q.id === "q3").options.includes("0件(現場に出ない)"), false);
});

test("版7: 「最後に」の設問は、役割を選ぶと役割別の質問と一緒に出る。版6の定義は変えない", () => {
  assert.equal(ids7({}), "q1,q2,q3,q4,q5");
  assert.equal(ids7({ interview: "はい" }), "q1,q2,q3,q4,q5");
  assert.match(ids7({ q2: "編集" }), /^q1,q2,q3,q4,q5,f1,f2,f3,a1,.*,a7,use,use_reason,interview$/);
  assert.match(ids7({ q2: "管理職" }), /^q1,q2,q3,q4,q5,m1,.*,m5,use,use_reason,interview$/);
  assert.match(ids7({ q2: "記者", interview: "はい" }), /,interview,contact$/);
  assert.match(ids6({}), /,use,use_reason,interview$/);
  assert.equal(p7(base5).ok, true); // 必須は最初の3問だけ
  assert.equal(p7({ q1: "制作会社", q3: "わからない", use: "ぜひ使いたい" }).ok, false);
});

// ---- 版8(現行) ----
const V8 = SURVEY_VERSIONS[8];
const base8 = { q2: "記者", q3: "11〜50件" };
const p8 = (answers) => parseSurvey({ answers }, V8, { branch: SURVEY_BRANCH });
const ids8 = (answers) => visibleQuestions(answers, V8, SURVEY_BRANCH).map((q) => q.id).join();
const s1 = V8.find((q) => q.id === "s1");

test("版8が現行。質問の形と順番。分岐と後出しはない", () => {
  assert.equal(SURVEY_VERSION, 8);
  assert.deepEqual(V8.map((q) => [q.id, q.no, q.type, q.required]), [
    ["q2", "Q1", "single", true], ["q3", "Q2", "single", true], ["s1", "Q3", "multi", false], ["s2", "Q4", "text", false],
    ["s3", "Q5", "multi", false], ["s4", "Q6", "text", false], ["s5", "Q7", "text", false], ["interview", "Q8", "single", false],
    ["contact", undefined, "contact", false],
  ]);
  assert.ok(V8.every((q) => !q.audience && !q.afterBranch));
  assert.ok(V8.filter((q) => q.type === "text").every((q) => q.maxLength === 1000));
  assert.equal(ids8({}), "q2,q3,s1,s2,s3,s4,s5,interview");
  assert.equal(ids8({ q2: "管理職", interview: "はい" }), "q2,q3,s1,s2,s3,s4,s5,interview,contact");
  const oldIds = new Set([1, 2, 3, 4, 5, 6, 7].flatMap((v) => SURVEY_VERSIONS[v].map((q) => q.id)));
  for (const id of ["s1", "s2", "s3", "s4", "s5"]) assert.equal(oldIds.has(id), false, id);
  const V7 = SURVEY_VERSIONS[7];
  for (const id of ["q2", "q3", "interview", "contact"]) {
    const strip = ({ no, afterBranch, ...q }) => q;
    assert.deepEqual(strip(V8.find((q) => q.id === id)), strip(V7.find((q) => q.id === id)), id);
  }
});

test("版8: 必須2問だけで通り、区分は持たない", () => {
  assert.deepEqual(p8(base8).data, { answers: base8 });
  assert.deepEqual(p8({ ...base8, q2: "管理職", q3: "0件(現場に出ない)" }).data, { answers: { q2: "管理職", q3: "0件(現場に出ない)" } });
  for (const k of ["q2", "q3"]) assert.equal(p8({ ...base8, [k]: "" }).ok, false, k);
});

test("版8: 全項目の保存の形", () => {
  const r = p8({ ...base8, s1: ["編集", "企画・リサーチ"], s2: " 駐車場 ", s3: ["口頭", "LINE"], s4: "a\r\nb", s5: "自動化", interview: "はい", contact: " a@example.com " });
  assert.deepEqual(r.data, {
    answers: { ...base8, s1: ["企画・リサーチ", "編集"], s2: "駐車場", s3: ["LINE", "口頭"], s4: "a\nb", s5: "自動化", interview: "はい" },
    contact: "a@example.com",
  });
  for (const patch of [{ q1: "制作会社" }, { s2: "あ".repeat(1001) }, { s3: ["FAX"] }, { contact: "a@example.com" }, { interview: "いいえ", contact: "x" }, { interview: "はい", contact: "a\nb" }]) {
    const res = p8({ ...base8, ...patch });
    if ("q1" in patch) assert.equal("q1" in res.data.answers, false); // この版に無い項目は保存しない
    else assert.equal(res.ok, false, JSON.stringify(patch).slice(0, 80));
  }
});

test("版8: 段階は3つまで。「その他・特にない」と「特になし」は排他", () => {
  const [a, b, c, d] = s1.options;
  assert.deepEqual(s1.options, ["企画・リサーチ", "ロケハン・事前準備", "移動・現場への到着", "現場での取材・撮影", "素材の整理・受け渡し", "編集", "チェック・確認(試写、修正対応、関係者の確認など)", "納品・放送・公開", "その他・特にない"]);
  assert.deepEqual([s1.label, s1.hint, s1.maxSelections], ["制作の流れのうち、あなた(または周りの人)が困りやすい段階はどこですか", "最大3つまで", 3]);
  assert.equal(V8.find((q) => q.id === "s2").label, "選んだ段階で、具体的にどんなことに困りますか");
  assert.equal(p8({ ...base8, s1: [a, b, c] }).ok, true);
  assert.equal(p8({ ...base8, s1: [a, b, c, d] }).ok, false);
  assert.equal(p8({ ...base8, s1: [a, "その他・特にない"] }).ok, false);
  assert.equal(p8({ ...base8, s3: ["LINE", "特になし"] }).ok, false);
  assert.equal(p8({ ...base8, s3: ["特になし"] }).ok, true);
  const t = (cur, o) => toggleOption(cur, o, s1.exclusiveOption, s1.maxSelections);
  assert.deepEqual(t([a, b], c), [a, b, c]);
  assert.deepEqual(t([a, b, c], d), [a, b, c]);
  assert.deepEqual(t([a, b, c], a), [b, c]);
  assert.deepEqual(t([b, c], d), [b, c, d]);
  assert.deepEqual(t([a, b], "その他・特にない"), ["その他・特にない"]);
  assert.deepEqual(t(["その他・特にない"], a), [a]);
  assert.deepEqual(toggleOption(["LINE", "メール"], "特になし", "特になし"), ["特になし"]);
});

test("版8: 集計と絞り込みは版ごと。版7の回答と混ぜない", () => {
  const rows = [
    { id: 1, version: 8, createdAt: 2, answers: { ...base8, s1: [s1.options[0]], s3: ["LINE", "紙"], s2: "電源", interview: "はい" } },
    { id: 2, version: 8, createdAt: 1, answers: { ...base8, q2: "技術", s3: ["LINE"] } },
    { id: 3, version: 7, createdAt: 3, audience: "field", answers: { q1: "制作会社", q2: "記者", q3: "〜10件" } },
  ];
  const v8 = filterSurveyRows(rows, { version: 8 }, V8);
  const s = Object.fromEntries(aggregateSurvey(v8, V8).map((x) => [x.id, x]));
  assert.deepEqual(Object.keys(s), ["q2", "q3", "s1", "s3", "interview"]);
  assert.equal(s.q2.answered, 2);
  assert.equal(s.s3.counts.find((x) => x.option === "LINE").count, 2);
  assert.equal(s.s3.counts.find((x) => x.option === "紙").pct, 50);
  assert.deepEqual(filterSurveyRows(rows, { version: 8, interview: "yes" }, V8).map((r) => r.id), [1]);
  assert.deepEqual(filterSurveyRows(rows, { version: 8, keyword: "電源" }, V8).map((r) => r.id), [1]);
  assert.deepEqual(roleOptions(v8, V8), V8[0].options);
  assert.deepEqual(filterSurveyRows(rows, { version: 7 }).map((r) => r.id), [3]);
});
