// 撮影のルールの検査の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeShootingRule } from "../../lib/photoRule.ts";

test("未選択・不正なルールは、メモがあっても何も返さない", () => {
  assert.deepEqual(sanitizeShootingRule(undefined, "メモ"), {});
  assert.deepEqual(sanitizeShootingRule("maybe", "メモ"), {});
});
test("ルールとメモ(空白は捨てる。80字まで)", () => {
  assert.deepEqual(sanitizeShootingRule("ok", "  "), { shootingRule: "ok" });
  assert.deepEqual(sanitizeShootingRule("permission", " 申請が必要 "), { shootingRule: "permission", ruleNote: "申請が必要" });
  assert.equal(sanitizeShootingRule("permission", "あ".repeat(100)).ruleNote.length, 80);
});
