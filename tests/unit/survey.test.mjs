import assert from "node:assert/strict";
import { test } from "node:test";
import { SURVEY_QUESTIONS } from "../../lib/surveyContent.ts";
import { SURVEY_BLANKS, SURVEY_RETENTION_DAYS } from "../../lib/surveyContent.ts";
import { aggregateSurvey, parseSurvey, surveyExpireAt } from "../../lib/surveyModel.ts";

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
