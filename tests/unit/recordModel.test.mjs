// 現場記録の検証と集計の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { canModifyRecord, computeSiteStats, groupVisits, isVisitDate, parseRecordContent } from "../../lib/recordModel.ts";
import { canMergeProductions, canSeeProduction } from "../../lib/productionModel.ts";

const schema = { kinds: ["news", "other"], commonKeys: ["parking"], typeKeys: (k) => (k === "news" ? ["pressContact"] : []) };
const prefix = "orgs/o/sites/s/records/u/r/";
const base = { kind: "news", visitDate: "2026-02-28", visibility: "org" };

test("入力: 定義に無い項目は捨て、写真は記録のパスだけ", () => {
  const c = parseRecordContent(
    { ...base, common: { parking: "p", x: "y" }, typeFields: { pressContact: "c", other: "z" },
      photos: [{ path: `${prefix}a.webp`, caption: "<b>" }], organizationId: "evil", authorUid: "evil" },
    schema, prefix);
  assert.deepEqual(c.common, { parking: "p" });
  assert.deepEqual(c.typeFields, { pressContact: "c" });
  assert.equal("organizationId" in c, false);
  assert.equal("authorUid" in c, false);
  for (const path of ["orgs/o/sites/s/records/other/r/a.webp", `${prefix}x/a.webp`, prefix, "orgs/o/sites/s/files/u/a.webp"]) {
    assert.equal(parseRecordContent({ ...base, photos: [{ path }] }, schema, prefix), null);
  }
});
test("入力: 種別・日付・公開範囲の不正は拒否", () => {
  for (const over of [{ kind: "x" }, { visitDate: "2026-02-30" }, { visitDate: "" }, { visibility: "public" },
    { common: { parking: 1 } }, { common: { parking: "a".repeat(5001) } }, { productionId: "a/b" }]) {
    assert.equal(parseRecordContent({ ...base, ...over }, schema, prefix), null);
  }
  assert.equal(isVisitDate("2026-12-31"), true);
});
test("統計: 秘匿は件数・日付に含めず、有無だけ。削除は数えない", () => {
  assert.deepEqual(
    computeSiteStats([
      { visibility: "org", visitDate: "2026-01-01" },
      { visibility: "secret", visitDate: "2026-09-09" },
      { visibility: "org", visitDate: "2026-05-05", deletedAt: 1 },
    ]),
    { publicRecordCount: 1, lastPublicVisitAt: "2026-01-01", hasSecretRecords: true });
  assert.deepEqual(computeSiteStats([{ visibility: "secret", visitDate: "2026-09-09", deletedAt: 1 }]),
    { publicRecordCount: 0, lastPublicVisitAt: null, hasSecretRecords: false });
});
test("権限: 編集は本人と管理者だけ。他組織は不可", () => {
  const r = { organizationId: "o", authorUid: "u" };
  assert.equal(canModifyRecord(r, { uid: "u", organizationId: "o", isAdmin: false }), true);
  assert.equal(canModifyRecord(r, { uid: "v", organizationId: "o", isAdmin: false }), false);
  assert.equal(canModifyRecord(r, { uid: "v", organizationId: "o", isAdmin: true }), true);
  assert.equal(canModifyRecord(r, { uid: "u", organizationId: "p", isAdmin: true }), false);
});
test("訪問のまとめ: 同じ作品・日はひとつ。作品未選択は日付で、統合作品は統合先で。新しい順", () => {
  const r = (id, productionId, visitDate) => ({ id, productionId, visitDate });
  const groups = groupVisits(
    [r("1", "a", "2026-01-01"), r("2", "old", "2026-01-01"), r("3", null, "2026-01-01"), r("4", null, "2026-01-01"), r("5", "a", "2026-02-01")],
    (id) => (id === "old" ? "a" : null));
  assert.deepEqual(groups.map((g) => g.records.map((x) => x.id).join("")), ["5", "34", "12"]);
});
test("作品の秘匿: 閲覧と、名前が漏れない統合だけを許す", () => {
  const s = { secret: true, createdBy: "u" }, o = { secret: false, createdBy: "u" };
  assert.equal(canSeeProduction(s, { uid: "u", isAdmin: false }), true);
  assert.equal(canSeeProduction(s, { uid: "v", isAdmin: false }), false);
  assert.equal(canSeeProduction(s, { uid: "v", isAdmin: true }), true);
  assert.equal(canMergeProductions(o, o), true);
  assert.equal(canMergeProductions(s, o), true);
  assert.equal(canMergeProductions(o, s), false);
  assert.equal(canMergeProductions(s, s), true);
  assert.equal(canMergeProductions(s, { secret: true, createdBy: "v" }), false);
});
test("入力: すでに付いている写真は、場所の統合で前のパスでも残せる", () => {
  const old = "orgs/o/sites/old/records/u/r/a.webp";
  assert.equal(parseRecordContent({ ...base, photos: [{ path: old }] }, schema, prefix), null);
  assert.equal(parseRecordContent({ ...base, photos: [{ path: old }] }, schema, prefix, new Set([old])).photos.length, 1);
});
