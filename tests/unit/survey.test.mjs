import assert from "node:assert/strict";
import { test } from "node:test";
import { SURVEY_AUDIENCE_LABELS, SURVEY_BLANKS, SURVEY_INTRO, SURVEY_RETENTION_DAYS, SURVEY_VERSION, SURVEY_VERSIONS } from "../../lib/surveyContent.ts";
import { aggregateSurvey, fallbackQuestions, filterSurveyRows, isLongAnswer, parseSurvey, roleOptions, summarizeSurvey, surveyExpireAt, toggleOption, visibleQuestions } from "../../lib/surveyModel.ts";

test("削除期限は、保存時刻の保存日数後(365日)", () => {
  assert.equal(SURVEY_RETENTION_DAYS, 365);
  const now = Date.UTC(2026, 11, 6, 3, 0, 0);
  assert.equal(surveyExpireAt(now, SURVEY_RETENTION_DAYS).getTime(), now + 365 * 86_400_000);
  assert.equal(surveyExpireAt(now, SURVEY_RETENTION_DAYS).toISOString(), "2027-12-06T03:00:00.000Z");
});

test("保存期間の説明文は、日数と食い違わない", () => {
  assert.equal(SURVEY_BLANKS.retention, "回答から1年後に削除します(削除は、期限から数日かかる場合があります)。");
});

test("冒頭の説明文", () => {
  assert.deepEqual(SURVEY_INTRO, ["制作の現場で、どんな課題やトラブルがあるかを教えてください。所要時間の目安は約5分です。必須は2問だけで、ほかは任意です。会社名・個人名は記載不要で、結果は統計やまとめた形でのみ使い、個別の回答を外部に出すことはありません。", "私自身、放送局で番組制作に携わっていました。そのときに困ったこと、大変だったことを解決できるツールを目指して、開発を進めています。現場の皆さんの困りごとを伺い、より使いやすいものにしていきたいと考えています。"]);
});

test("長い回答の判定", () => {
  assert.equal(isLongAnswer(["短い"]), false);
  assert.equal(isLongAnswer(["あ".repeat(201)]), true);
  assert.equal(isLongAnswer(["1\n2\n3\n4\n5\n6\n7"]), true);
});

// ---- 版4(回答があるので残す) ----
const V4 = SURVEY_VERSIONS[4];
const rows4 = [
  { id: "a", version: 4, audience: "field", createdAt: 10, answers: { q1: "制作会社", q2: "ディレクター", q3: "11〜50件", a1: "電源が足りない。LINEで共有", interview: "はい" } },
  { id: "b", version: 4, audience: "manager", createdAt: 20, answers: { q1: "その他", q1_other: "配信会社", q2: "管理職・決済に関わる立場", m1: "遅延した" } },
  { id: "c", version: 4, audience: "field", createdAt: 30, answers: { q1: "制作会社" } },
];
const pick = (o) => filterSurveyRows(rows4, o, V4).map((r) => r.id);

test("定義があるのは版4と版8だけ。版4の設問の形は変えていない", () => {
  assert.deepEqual(Object.keys(SURVEY_VERSIONS), ["4", "8"]);
  assert.equal(V4.map((q) => q.id).join(), "q1,q2,q3,a1,a2,a3,a4,a5,a6,a7,m1,m2,m3,m4,m5,interview,contact");
  assert.deepEqual(V4.filter((q) => q.audience === "manager").map((q) => q.no), ["B1", "B2", "B3", "B4", "B5"]);
  assert.ok(V4.find((q) => q.id === "q2").options.includes("管理職・決済に関わる立場"));
  assert.equal(SURVEY_AUDIENCE_LABELS.manager, "決済管理者");
});

test("版4: 絞り込みとキーワード(自由記述だけ、全角半角・大小を区別しない)、並び順", () => {
  assert.deepEqual(pick({ version: 4 }), ["c", "b", "a"]);
  assert.deepEqual(pick({ version: 4, order: "old" }), ["a", "b", "c"]);
  assert.deepEqual(pick({ version: 4, keyword: "ｌｉｎｅ" }), ["a"]);
  assert.deepEqual(pick({ version: 4, keyword: "配信" }), ["b"]);
  assert.deepEqual(pick({ version: 4, keyword: "制作会社" }), []);
  assert.deepEqual(pick({ version: 4, audience: "manager" }), ["b"]);
  assert.deepEqual(pick({ version: 4, interview: "yes" }), ["a"]);
  assert.deepEqual(pick({ version: 8 }), []);
});

test("版4: 集計とまとめ。割合は答えた人に対するもの。0件でも落ちない", () => {
  const s = Object.fromEntries(aggregateSurvey(rows4, V4).map((x) => [x.id, x]));
  assert.equal(s.q1.answered, 3);
  assert.equal(s.q1.counts.find((c) => c.option === "制作会社").pct, 66.7);
  assert.equal(s.q3.answered, 1);
  assert.deepEqual(summarizeSurvey(rows4), { total: 3, field: 2, manager: 1, interview: 1, latestAt: 30 });
  assert.deepEqual(summarizeSurvey([]), { total: 0, field: 0, manager: 0, interview: 0, latestAt: null });
});

test("定義の無い版: 保存された項目名で仮の定義を作る。answers が無くても落ちない", () => {
  const rows = [{ version: 7, answers: { q2: "記者", use: "使ってみたい" } }, { answers: { role: "カメラマン" } }, {}];
  assert.deepEqual(fallbackQuestions(rows).map((q) => [q.id, q.type]), [["q2", "text"], ["use", "text"], ["role", "text"]]);
  assert.equal(filterSurveyRows(rows, { version: 7, keyword: "使って" }, fallbackQuestions(rows)).length, 1);
  assert.equal(filterSurveyRows(rows, { version: 1 }).length, 2);
});

// ---- 版8(現行) ----
const V8 = SURVEY_VERSIONS[8];
const base8 = { q2: "記者", q3: "11〜50件" };
const p8 = (answers) => parseSurvey({ answers }, V8);
const ids8 = (answers) => visibleQuestions(answers, V8).map((q) => q.id).join();
const s1 = V8.find((q) => q.id === "s1");

test("版8が現行。質問の形と順番。分岐と後出しはない", () => {
  assert.equal(SURVEY_VERSION, 8);
  assert.deepEqual(V8.map((q) => [q.id, q.no, q.type, q.required]), [
    ["q2", "Q1", "single", true], ["q3", "Q2", "single", true], ["s1", "Q3", "multi", false], ["s2", "Q4", "text", false],
    ["s3", "Q5", "multi", false], ["s4", "Q6", "text", false], ["s5", "Q7", "text", false], ["interview", "Q8", "single", false],
    ["contact", undefined, "contact", false],
  ]);
  assert.ok(V8.every((q) => !q.audience));
  assert.ok(V8.filter((q) => q.type === "text").every((q) => q.maxLength === 1000));
  assert.equal(ids8({}), "q2,q3,s1,s2,s3,s4,s5,interview");
  assert.equal(ids8({ q2: "管理職", interview: "はい" }), "q2,q3,s1,s2,s3,s4,s5,interview,contact");
  const oldIds = new Set(SURVEY_VERSIONS[4].map((q) => q.id));
  for (const id of ["s1", "s2", "s3", "s4", "s5"]) assert.equal(oldIds.has(id), false, id);
  const q2 = V8[0];
  assert.deepEqual(q2.options, ["ディレクター", "記者", "アナウンサー", "技術", "編集", "管理職", "その他"]);
  assert.equal(V8[1].options[0], "0件(現場に出ない)");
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

test("版8: 集計と絞り込みは版ごと。版4の回答と混ぜない", () => {
  const rows = [
    { id: 1, version: 8, createdAt: 2, answers: { ...base8, s1: [s1.options[0]], s3: ["LINE", "紙"], s2: "電源", interview: "はい" } },
    { id: 2, version: 8, createdAt: 1, answers: { ...base8, q2: "技術", s3: ["LINE"] } },
    { id: 3, version: 4, createdAt: 3, audience: "field", answers: { q1: "制作会社", q2: "ディレクター", q3: "〜10件" } },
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
  assert.deepEqual(filterSurveyRows(rows, { version: 4 }).map((r) => r.id), [3]);
});
