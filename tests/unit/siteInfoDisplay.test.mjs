import { test } from "node:test";
import assert from "node:assert/strict";
import { shortDate, shortName } from "../../lib/siteInfoDisplay.ts";

test("日付: 今年は月日だけ、それ以外は年も付ける", () => {
  const now = new Date(2026, 11, 7);
  assert.equal(shortDate("2026-07-10", now), "7/10");
  assert.equal(shortDate(new Date(2025, 11, 7).getTime(), now), "2025/12/7");
  assert.equal(shortDate(null, now), "");
  assert.equal(shortDate("不明", now), "");
});

test("名前: 組織名の接頭辞だけを外す", () => {
  assert.equal(shortName("A佐藤", "テスト放送A"), "佐藤");
  assert.equal(shortName("テスト放送A 佐藤", "テスト放送A"), "佐藤");
  assert.equal(shortName("Alice", "テスト放送A"), "Alice");
  assert.equal(shortName("佐藤", "テスト放送A"), "佐藤");
  assert.equal(shortName("A佐藤", "NHKA"), "A佐藤");
  assert.equal(shortName("テスト放送A", "テスト放送A"), "テスト放送A");
});
