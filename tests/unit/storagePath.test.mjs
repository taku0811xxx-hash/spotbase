// Storage のパス生成と、旧ファイル削除の対象判定の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { siteFilePath, fileNameFromPath, ALLOWED_CONTENT_TYPE } from "../../lib/storagePath.ts";
import { isLegacyTarget } from "../../scripts/delete-legacy-storage.mjs";

test("パスは組織・現場・アップロードした人で分かれる", () => {
  assert.equal(siteFilePath("o1", "s1", "u1", "1-0-a.webp"), "orgs/o1/sites/s1/files/u1/1-0-a.webp");
});
test("区切り文字を含む値で、別のパスを作れない", () => {
  assert.equal(siteFilePath("o1", "s1", "u1", "../../x.pdf"), "orgs/o1/sites/s1/files/u1/.._.._x.pdf");
  for (const bad of ["", "a/b", ".."]) assert.throws(() => siteFilePath(bad, "s1", "u1", "a"));
});
test("添付名の表示と、許可する形式", () => {
  assert.equal(fileNameFromPath("orgs/o/sites/s/files/u/1-0-report-a.pdf"), "report-a.pdf");
  assert.ok(ALLOWED_CONTENT_TYPE.test("image/webp"));
  assert.ok(!ALLOWED_CONTENT_TYPE.test("image/svg+xml"));
});
test("削除対象は pro の旧パスだけ(photo と新パスは対象外)", () => {
  for (const n of ["pins/p/general/a", "pins/site_records/t/a", "dispatch_records/r/a", "spot_reports/o/p/a"]) {
    assert.ok(isLegacyTarget(n), n);
  }
  for (const n of ["photo_spots/s/a", "photo_around/a", "photo_quick_memos/u/a", "orgs/o/sites/s/files/u/a", "pinsX/a"]) {
    assert.ok(!isLegacyTarget(n), n);
  }
});
