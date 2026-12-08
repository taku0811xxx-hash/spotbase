// AI要約の入力を、リアルなテストデータで確かめる(APIは呼ばない)。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSeed, siteIdOf, SECRET_WORD } from "../../scripts/seed-realistic-data.mjs";
import { seedSummaryInput } from "../../scripts/summary-input.mjs";
import { buildSummaryPrompt, countMaterials, parseSummary, selectMaterials } from "../../lib/siteSummaryModel.ts";

const seed = buildSeed(Date.parse("2027-03-01T03:00:00Z"));
const of = (name) => seed.docs.filter(([c]) => c === name).map(([, id, data]) => ({ id, ...data }));
const inputs = of("pins").map((pin) => ({ pin, ...seedSummaryInput(seed, pin.id) }));

test("秘匿の記録の内容は、どの場所の入力にも出ない", () => {
  const tower = inputs.find((x) => x.pin.id === siteIdOf("seed-org-a", "tower"));
  assert.equal(tower.includedIds.length, 10);
  const secrets = of("visit_records").filter((r) => r.visibility === "secret");
  assert.ok(secrets.some((r) => JSON.stringify(r.common).includes(SECRET_WORD)));
  for (const { prompt, includedIds } of inputs) {
    for (const s of [SECRET_WORD, "通用口", "警備の巡回", "出演者の動線"]) assert.equal(prompt.includes(s), false, s);
    for (const r of secrets) assert.equal(includedIds.includes(r.id), false, r.id);
  }
});

test("連絡先欄・電話番号・メール・緯度経度は入力に出ない", () => {
  const contacts = of("visit_records").flatMap((r) => r.contacts);
  assert.ok(contacts.length > 0);
  for (const { pin, prompt } of inputs) {
    for (const c of contacts) {
      for (const s of [c.name, c.phone, c.email]) if (s) assert.equal(prompt.includes(s), false, s);
    }
    for (const s of [pin.lat.toFixed(3), pin.lng.toFixed(3)]) assert.equal(prompt.includes(s), false, s);
  }
  const { prompt } = buildSummaryPrompt({
    siteName: "現場 090-1111-2222", address: "35.65861, 139.74543", confirmed: { parking: "b@example.com" },
    materials: [{ id: "a", visitDate: "2026-01-01", updatedAtMs: 0, common: { memo: "03-1234-5678 a@example.com 35.65861,139.74543" } }],
    sections: [{ key: "parking", label: "駐車場" }], fieldLabels: { memo: "メモ" }, maxFieldChars: 400, maxMaterialChars: 24000,
  });
  for (const s of ["1111-2222", "1234-5678", "@example.com", "35.65861", "139.74543"]) assert.equal(prompt.includes(s), false, s);
});

test("件数: 件数の上限と文字数の上限で外れた分が合う。本文の無い記録と秘匿は数えない", () => {
  const labels = { memo: "メモ" };
  const rec = (i, over = {}) => ({ id: `r${i}`, organizationId: "o", siteId: "s", visibility: "org", deletedAt: null,
    visitDate: `2026-01-${String(i).padStart(2, "0")}`, updatedAtMs: 0, common: { memo: "あ".repeat(100) }, ...over });
  const all = [...Array.from({ length: 8 }, (_, i) => rec(i + 1)), rec(9, { common: { memo: " " } }), rec(10, { visibility: "secret" })];
  const open = selectMaterials(all, "o", "s", all.length);
  const countWith = (maxRecords, maxMaterialChars) => {
    const { includedIds } = buildSummaryPrompt({ siteName: "", address: "", confirmed: {}, sections: [], fieldLabels: labels,
      materials: selectMaterials(all, "o", "s", maxRecords), maxFieldChars: 400, maxMaterialChars });
    return countMaterials(open, includedIds.length, labels);
  };
  assert.deepEqual(countWith(30, 24000), { used: 8, total: 8 });
  assert.deepEqual(countWith(5, 24000), { used: 4, total: 8 }); // 上位5件のうち1件は本文なし
  assert.deepEqual(countWith(30, 400), { used: 2, total: 8 });
});

test("出力の検証: 以前と同じ形の出力を受け付ける", () => {
  const materials = [{ id: "a", visitDate: "2026-01-01" }];
  const out = parseSummary('{"sections":{"parking":{"text":"p","sourceRecordIds":["a"],"note":""}}}', ["parking"], materials);
  assert.deepEqual(out, { parking: { text: "p", sourceRecordIds: ["a"], latestVisitDate: "2026-01-01", note: "" } });
});
