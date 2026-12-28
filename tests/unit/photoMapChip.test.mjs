// 地図のチップとおすすめの時間帯の判定の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  authorBestTime, distanceKm, matchesMapChip, sortByDistance, timeBand, timeOfDayLabel,
} from "../../lib/photoBestTime.ts";

const at = (start, end = "23:59") => ({ bestTime: { start, end } });
const now = new Date(2026, 11, 28, 12, 0);

test("おすすめの時間帯: 投稿者の入力だけ(撮影時刻から推定しない)", () => {
  assert.deepEqual(authorBestTime(at("16:00", "17:30")), { start: "16:00", end: "17:30" });
  assert.equal(authorBestTime({ exif: { shotAt: new Date(2026, 0, 1, 16).toISOString() } }), null);
  assert.equal(authorBestTime(at("17:30", "16:00")), null);
});

test("時間帯の区分は開始時刻で決める(境界)", () => {
  const cases = [
    ["04:00", "morning"], ["08:59", "morning"], ["09:00", "day"], ["14:59", "day"],
    ["15:00", "evening"], ["18:59", "evening"], ["19:00", "night"], ["23:00", "night"],
    ["00:00", "night"], ["03:59", "night"],
  ];
  for (const [start, band] of cases) assert.equal(timeBand(at(start)), band, start);
  assert.equal(timeBand({}), null);
});

test("チップ: 未入力は時間帯・季節に出ない。近くは絞り込まない", () => {
  for (const c of ["morning", "day", "evening", "night", "season"]) assert.equal(matchesMapChip(c, {}, now), false, c);
  assert.equal(matchesMapChip("near", {}, now), true);
  assert.equal(matchesMapChip("evening", at("16:00"), now), true);
  assert.equal(matchesMapChip("morning", at("16:00"), now), false);
  assert.equal(matchesMapChip("season", { bestMonths: [11, 12] }, now), true);
  assert.equal(matchesMapChip("season", { bestMonths: [1] }, now), false);
});

test("近い順に並べる(元の配列は変えない)", () => {
  const tokyo = { lat: 35.681, lng: 139.767 };
  const list = [{ id: "yokohama", lat: 35.454, lng: 139.638 }, { id: "shiba", lat: 35.656, lng: 139.748 }];
  assert.deepEqual(sortByDistance(list, tokyo).map((s) => s.id), ["shiba", "yokohama"]);
  assert.equal(list[0].id, "yokohama");
  assert.ok(Math.abs(distanceKm(tokyo, list[1]) - 3.3) < 0.3);
});

test("撮影時刻の区分の表示名", () => {
  assert.deepEqual(["早朝", "昼", "夕景", "夜景"].map(timeOfDayLabel), ["朝", "日中", "夕方", "夜"]);
});
