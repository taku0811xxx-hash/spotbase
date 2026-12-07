// 現場記録の検証と集計の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { canModifyRecord, computeSiteStats, draftScheduleRows, isVisitDate, normalizeTime, parseRecordContent, parseSchedule, scheduleRows, scheduleToSave } from "../../lib/recordModel.ts";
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
test("スケジュール: 時刻は HH:MM にそろえ、時刻でないものは拒否", () => {
  for (const v of ["9:00", "0900", "900", "09:00", "９：００", " 9:00 "]) assert.equal(normalizeTime(v), "09:00", v);
  assert.equal(normalizeTime(""), "");
  for (const v of ["24:00", "9:60", "9時", "9", "12345", "9:0"]) assert.equal(normalizeTime(v), null, v);
});
test("スケジュール: 30行・100文字まで。空の行は捨てる", () => {
  assert.deepEqual(parseSchedule([{ time: "900", text: " 出発 " }, { time: "", text: "" }]), [{ time: "09:00", text: "出発" }]);
  assert.equal(parseSchedule(Array(30).fill({ time: "9:00", text: "a".repeat(100) })).length, 30);
  for (const bad of [Array(31).fill({ text: "a" }), [{ text: "a".repeat(101) }], [{ time: "x", text: "a" }], [null], [{ text: 1 }], "9:00 出発"]) {
    assert.equal(parseSchedule(bad), null, JSON.stringify(bad).slice(0, 40));
  }
});
test("スケジュール: 表があれば文章形式は残さない。送られなければ項目を持たない", () => {
  const s = { ...schema, commonKeys: ["schedule"] };
  const c = parseRecordContent({ ...base, common: { schedule: "旧" }, schedule: [{ time: "9:00", text: "出発" }] }, s, prefix);
  assert.equal(c.common.schedule, undefined);
  const old = parseRecordContent({ ...base, common: { schedule: "旧\n2行目" } }, s, prefix);
  assert.equal(old.common.schedule, "旧\n2行目");
  assert.equal("schedule" in old, false);
  assert.equal(parseRecordContent({ ...base, schedule: [{ time: "25:00" }] }, s, prefix), null);
});
test("スケジュール: 以前の文章は1行目に入り、直さなければそのまま、直せば表になる", () => {
  const common = { schedule: "9時出発\n" + "長".repeat(200), memo: "m" };
  const rows = scheduleRows({ common });
  assert.deepEqual(rows, [{ time: "", text: common.schedule }]);
  assert.deepEqual(scheduleToSave(common, rows), { common, schedule: [] });
  assert.equal(scheduleToSave(common, [{ time: "9:00", text: common.schedule }]), null);
  assert.deepEqual(scheduleToSave(common, [{ time: "900", text: "出発" }]),
    { common: { memo: "m" }, schedule: [{ time: "09:00", text: "出発" }] });
  assert.deepEqual(scheduleToSave(common, []), { common: { memo: "m" }, schedule: [] });
});

test("スケジュールの初期値は空の5行。保存済みの行には足さない", () => {
  const blank = { time: "", text: "" };
  assert.deepEqual(scheduleRows(), Array(5).fill(blank));
  assert.deepEqual(scheduleRows({ schedule: [], common: {} }), Array(5).fill(blank));
  assert.deepEqual(scheduleRows({ schedule: [{ time: "09:00", text: "出発" }] }), [{ time: "09:00", text: "出発" }]);
});

test("空の行は除いて保存し、全部空なら未設定にする", () => {
  const rows = scheduleRows();
  assert.deepEqual(scheduleToSave({}, rows), { common: {}, schedule: [] });
  rows[1] = { time: "900", text: "" };
  rows[3] = { time: "", text: "撤収" };
  assert.deepEqual(scheduleToSave({}, rows).schedule, [{ time: "09:00", text: "" }, { time: "", text: "撤収" }]);
});

test("下書きを復元しても行が増えない", () => {
  for (const schedule of [scheduleRows(), [{ time: "09:00", text: "出発" }], []]) {
    const draft = JSON.parse(JSON.stringify({ schedule, common: {} }));
    assert.deepEqual(draftScheduleRows(draft), schedule);
  }
});
