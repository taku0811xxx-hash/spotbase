// 削除スクリプトの対象判定の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { isSeedDocument, isSeedEmail, unmarkedUsers } from "../../scripts/seed-marks.mjs";

test("削除対象: テスト用の組織のドキュメントと、印のあるメールだけ。photo_* は対象外", () => {
  assert.equal(isSeedDocument("pins", { organizationId: "seed-org-a" }), true);
  for (const data of [{ organizationId: "orgA" }, { organizationId: "seed-org-a2" }, {}, undefined]) {
    assert.equal(isSeedDocument("pins", data), false);
  }
  assert.equal(isSeedDocument("photo_spots", { organizationId: "seed-org-a" }), false);
  assert.equal(isSeedEmail("x@seed.example.com"), true);
  for (const email of ["x@example.com", "x@seed.example.com.evil", undefined]) assert.equal(isSeedEmail(email), false);
  assert.equal(unmarkedUsers([{ email: "x@seed.example.com" }, { email: "real@x.jp" }]).length, 1);
});
