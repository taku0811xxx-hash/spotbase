// 連絡先の検証と履歴の集計。実行: npm run test:unit
import { test } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { contactHistory } from "../../lib/contactModel.ts";
import { computeSiteStats, parseRecordContent } from "../../lib/recordModel.ts";
import { sheetVisits } from "../../lib/sheetModel.ts";
import { buildSummaryPrompt } from "../../lib/siteSummaryModel.ts";

const schema = { kinds: ["other"], commonKeys: [], typeKeys: () => [] };
const parse = (contacts) => parseRecordContent(
  { kind: "other", visitDate: "2026-01-01", visibility: "org", contacts }, schema, "orgs/o/");
const c = (over) => ({ name: "", role: "", phone: "", email: "", memo: "", ...over });

test("入力: 空の行は捨て、定義に無い項目は持たない", () => {
  assert.deepEqual(parse(undefined).contacts, []);
  assert.deepEqual(parse([{}, { name: " 山田 ", x: 1 }]).contacts, [c({ name: "山田" })]);
});
test("入力: 件数・長さ・形が不正なものは拒否", () => {
  for (const bad of [
    Array(11).fill({ name: "a" }), "x", [null], [{ name: 1 }], [{ name: "a".repeat(51) }], [{ role: "a".repeat(51) }], [{ memo: "a".repeat(201) }],
    [{ phone: "電話して" }], [{ phone: "0".repeat(31) }], [{ email: "a" }], [{ email: "a b@c" }], [{ email: `${"a".repeat(99)}@b` }],
  ]) assert.equal(parse(bad), null, JSON.stringify(bad).slice(0, 60));
});
const r = (visitDate, contacts, over = {}) => ({ visitDate, visibility: "org", contacts, ...over });
test("履歴: 新しい順。同じ電話かメールは1件にまとめ、最終使用日を出す。削除は外す", () => {
  const now = Date.parse("2026-06-01T00:00:00+09:00");
  const out = contactHistory([
    r("2025-01-01", [c({ name: "旧", phone: "090-1234-5678" }), c({ name: "別", email: "B@example.com" })]),
    r("2026-05-01", [c({ name: "新", phone: "+81 90 1234 5678" })]),
    r("2026-05-02", [c({ name: "消", phone: "03-0000-0000" })], { deletedAt: 1 }),
  ], now);
  assert.deepEqual(out.map((e) => [e.name, e.lastUsed, e.stale]), [["新", "2026-05-01", false], ["別", "2025-01-01", true]]);
});
test("連絡先は、site_stats にも AI の入力にも入らない", () => {
  const secret = r("2026-01-01", [c({ name: "秘密の担当", phone: "090-9999-0000" })], { visibility: "secret" });
  assert.equal(JSON.stringify(computeSiteStats([secret])).includes("秘密の担当"), false);
  const { prompt } = buildSummaryPrompt({
    siteName: "s", address: "a", confirmed: {}, sections: [], fieldLabels: { memo: "メモ" },
    maxFieldChars: 100, maxMaterialChars: 1000,
    materials: [{ ...secret, id: "x", updatedAtMs: 1, visibility: "org", common: { memo: "m" } }],
  });
  assert.equal(prompt.includes("秘密の担当"), false);
});
test("下見シート: 秘匿・削除の記録と、連絡先は含めない", () => {
  const contacts = [c({ name: "担当者X", phone: "090-1111-2222" })];
  const out = sheetVisits([
    { ...r("2026-01-02", contacts), id: "open" },
    { ...r("2026-01-03", contacts, { visibility: "secret" }), id: "secret" },
    { ...r("2026-01-04", contacts, { deletedAt: 1 }), id: "gone" },
  ]);
  assert.deepEqual(out.map((v) => v.id), ["open"]);
  assert.equal(JSON.stringify(out).includes("担当者X"), false);
  assert.doesNotMatch(readFileSync("app/pin/[pinId]/sheet/page.tsx", "utf8"), /contact/i);
});
// API の応答から漏れないこと: 記録を読むサーバーコードを固定し、増えたら確認を促す
test("API: 記録を読むサーバーコードは確認済みのものだけで、連絡先を応答に載せない", () => {
  const files = readdirSync("app/api", { recursive: true })
    .filter((f) => f.endsWith("route.ts") && readFileSync(`app/api/${f}`, "utf8").includes("visit_records"))
    .sort();
  assert.deepEqual(files, [
    "admin/backup/route.ts", // 管理者だけ(管理者は秘匿も読める)
    "admin/places/merge/route.ts",
    "admin/places/merges/route.ts", // 統合の取り消し。応答は件数だけ
    "records/[recordId]/route.ts",
    "site-summary/[siteId]/route.ts",
  ]);
  for (const f of files.slice(1)) assert.doesNotMatch(readFileSync(`app/api/${f}`, "utf8"), /contacts/, f);
  assert.match(readFileSync("app/api/admin/backup/route.ts", "utf8"), /accessLevel|requireAdmin/);
});
