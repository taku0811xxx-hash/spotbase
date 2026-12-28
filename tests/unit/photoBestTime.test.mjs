// ベストタイム・季節の導出の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  deriveBestTime, hmToMinutes, isBestNow, matchesSlot, matchesWeekend, minutesToHm, sanitizeBestTime,
  sanitizeMonths, seasonMonths,
} from "../../lib/photoBestTime.ts";

const sun = { sunrise: new Date(2026, 11, 18, 6, 47), sunset: new Date(2026, 11, 18, 16, 32) };
const at = (h, m = 0) => new Date(2026, 5, 1, h, m).toISOString();

test("時刻の変換", () => {
  assert.equal(hmToMinutes("16:30"), 990);
  assert.equal(hmToMinutes("24:00"), null);
  assert.equal(hmToMinutes("9:5"), null);
  assert.equal(minutesToHm(990), "16:30");
});
test("入力の検査: 開始<終了だけ通す / 月は1〜12の重複なし", () => {
  assert.deepEqual(sanitizeBestTime({ start: "16:00", end: "17:30" }), { start: "16:00", end: "17:30" });
  assert.equal(sanitizeBestTime({ start: "17:30", end: "16:00" }), undefined);
  assert.equal(sanitizeBestTime({ start: "16:00", end: "16:00" }), undefined);
  assert.equal(sanitizeBestTime({ start: "x", end: "y" }), undefined);
  assert.deepEqual(sanitizeMonths([11, 10, 11, 13, 0, 1.5]), [10, 11]);
  assert.equal(sanitizeMonths([]), undefined);
});
test("ベストタイム: 投稿者の入力が最優先", () => {
  const b = deriveBestTime({ bestTime: { start: "16:00", end: "17:30" }, exif: { shotAt: at(5) } }, sun);
  assert.deepEqual(b, { start: "16:00", end: "17:30", source: "author" });
});
test("ベストタイム: 撮影時刻の集まりから(最頻の1時間)", () => {
  const photos = [{ exif: { shotAt: at(16, 20) } }, { exif: { shotAt: at(16, 41) } }, { exif: { shotAt: at(9, 0) } }];
  const b = deriveBestTime({ photos }, sun);
  assert.equal(b.source, "photos");
  assert.ok(hmToMinutes(b.start) <= 16 * 60 + 20 && hmToMinutes(b.end) >= 16 * 60 + 41);
});
test("ベストタイム: 写真1枚なら前後30分", () => {
  const b = deriveBestTime({ exif: { shotAt: at(16, 40) } }, sun);
  assert.deepEqual(b, { start: "16:10", end: "17:10", source: "photos" });
});
test("ベストタイム: 時刻が無ければ時間帯から目安(昼は出さない)", () => {
  assert.deepEqual(deriveBestTime({ exif: { timeOfDay: "夕景" } }, sun), { start: "15:32", end: "16:52", source: "estimate" });
  assert.equal(deriveBestTime({ exif: { timeOfDay: "昼" } }, sun), null);
  assert.equal(deriveBestTime({}, sun), null);
  assert.equal(deriveBestTime({ exif: { timeOfDay: "夕景" } }, null), null);
});
test("いま・朝焼け・夕景・夜景の判定", () => {
  const best = { start: "16:00", end: "17:30", source: "author" };
  assert.equal(isBestNow(best, 16 * 60 + 40), true);
  assert.equal(isBestNow(best, 15 * 60 + 20), false);
  assert.equal(isBestNow(null, 600), false);
  const dusk = { bestTime: { start: "16:00", end: "17:30" } };
  assert.equal(matchesSlot("sunset", dusk, sun), true);
  assert.equal(matchesSlot("sunrise", dusk, sun), false);
  assert.equal(matchesSlot("sunrise", { bestTime: { start: "05:30", end: "07:30" } }, sun), true);
  assert.equal(matchesSlot("night", { bestTime: { start: "19:00", end: "21:00" } }, sun), true);
  assert.equal(matchesSlot("night", { exif: { timeOfDay: "夜景" } }, null), true);
});
test("季節: 投稿者の入力 → 撮影月 → 投稿月", () => {
  assert.deepEqual(seasonMonths({ bestMonths: [11, 4] }), [4, 11]);
  assert.deepEqual(seasonMonths({ exif: { shotAt: new Date(2026, 9, 5).toISOString() } }), [10]);
  assert.deepEqual(seasonMonths({ postedAt: new Date(2026, 2, 5).toISOString() }), [3]);
  assert.deepEqual(seasonMonths({}), []);
});
test("今週末: 次の土日が属する月で判定する", () => {
  const fri = new Date(2026, 11, 18); // 2026-12-18 は金曜
  assert.equal(matchesWeekend({ bestMonths: [12] }, fri), true);
  assert.equal(matchesWeekend({ bestMonths: [4] }, fri), false);
  const thu = new Date(2026, 4, 28); // 5/28(木) → 土曜は 5/30
  assert.equal(matchesWeekend({ bestMonths: [5] }, thu), true);
  const wed = new Date(2026, 4, 27); // 土曜 5/30
  assert.equal(matchesWeekend({ bestMonths: [6] }, wed), false);
});
