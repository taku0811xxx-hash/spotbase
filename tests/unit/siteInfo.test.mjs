// 現場情報の同時編集(版番号)と鮮度の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { applySectionChange, isStaleSection } from "../../lib/siteInfoModel.ts";

const a = { uid: "a", name: "A" }, b = { uid: "b", name: "B" };

test("同時編集: 古い版からの保存は競合になり、内容を変えない", () => {
  const first = applySectionChange(undefined, { action: "save", text: "x" }, 0, a, 1).section;
  assert.equal(first.version, 1);
  assert.equal(first.status, "confirmed");
  assert.deepEqual(applySectionChange(first, { action: "save", text: "y" }, 0, b, 2), { ok: false, reason: "conflict" });
  assert.deepEqual(applySectionChange(first, { action: "verify" }, 0, b, 2), { ok: false, reason: "conflict" });
  const second = applySectionChange(first, { action: "save", text: "y" }, 1, b, 3).section;
  assert.equal(second.version, 2);
  assert.equal(second.confirmedBy, "b");
});
test("確認しました: 本文と版を変えず、確認者と日時だけ。空の項目は確認できない", () => {
  const s = applySectionChange(undefined, { action: "save", text: "x" }, 0, a, 1).section;
  const v = applySectionChange(s, { action: "verify" }, 1, b, 100).section;
  assert.deepEqual([v.text, v.version, v.confirmedBy, v.verifiedBy, v.lastVerifiedAt], ["x", 1, "a", "b", 100]);
  assert.equal(applySectionChange(undefined, { action: "verify" }, 0, b, 1).reason, "empty");
});
test("鮮度: 期限を過ぎた確定項目だけ要再確認", () => {
  const day = 86400000;
  assert.equal(isStaleSection({ status: "confirmed", lastVerifiedAt: day }, 365, 367 * day), true);
  assert.equal(isStaleSection({ status: "confirmed", lastVerifiedAt: day }, 365, 100 * day), false);
  assert.equal(isStaleSection({ status: "unconfirmed", lastVerifiedAt: null }, 365, 1e15), false);
});
