import assert from "node:assert/strict";
import { test } from "node:test";
import { SURVEY_BRANCH, SURVEY_INTRO, SURVEY_VERSION, SURVEY_VERSIONS } from "../../lib/surveyContent.ts";
import { SURVEY_BLANKS, SURVEY_RETENTION_DAYS } from "../../lib/surveyContent.ts";
import { aggregateSurvey, filterSurveyRows, isLongAnswer, parseSurvey, summarizeSurvey, surveyExpireAt, visibleQuestions } from "../../lib/surveyModel.ts";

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

// ---- 版3(現行) ----
const V2 = SURVEY_VERSIONS[SURVEY_VERSION]; // 現行の版(版4)
const V3 = SURVEY_VERSIONS[3];
const base = { q1: "制作会社", q2: "ディレクター", q3: "11〜50件" };
const manager = { ...base, q2: SURVEY_BRANCH.managerValue };
const p2 = (answers) => parseSurvey({ answers }, V2, { branch: SURVEY_BRANCH });
const ids = (answers) => visibleQuestions(answers, V2, SURVEY_BRANCH).map((q) => q.id).join();

test("版4が現行で「結果の共有」はない。版1〜版3の設問は残る。IDは重複せず、製品名を含まない", () => {
  assert.equal(SURVEY_VERSION, 4);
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
  assert.deepEqual(SURVEY_INTRO, ["制作の現場で、どんな課題やトラブルがあるかを教えてください。所要時間は3〜5分です。会社名・個人名は記載不要で、結果は統計やまとめた形でのみ使い、個別の回答を外部に出すことはありません。必須の3問以外は、答えられるものだけで構いません。"]);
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
  const old = parseSurvey({ answers: { ...manager, b5: "月1万円まで" } }, V3, { branch: SURVEY_BRANCH });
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
