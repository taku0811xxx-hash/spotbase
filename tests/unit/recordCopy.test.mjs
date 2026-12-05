// 秘匿の記録からのコピー。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterCopy, nextSecret } from "../../lib/recordCopy.ts";

test("コピー元が秘匿なら秘匿にする。秘匿でなければ今の設定のまま", () => {
  assert.deepEqual(afterCopy({ visibility: "secret" }, false), { secret: true, fromSecret: true });
  assert.deepEqual(afterCopy({ visibility: "org" }, false), { secret: false, fromSecret: false });
  assert.deepEqual(afterCopy({ visibility: "org" }, true), { secret: true, fromSecret: false });
});
test("公開への切り替えは確認する。断ると秘匿のまま", () => {
  let asked = "";
  assert.equal(nextSecret(false, true, (m) => { asked = m; return false; }), true);
  assert.match(asked, /会社の全員に見える/);
  assert.equal(nextSecret(false, true, () => true), false);
});
test("コピー元が秘匿でないときと、秘匿にする操作では確認しない", () => {
  const never = () => assert.fail("確認しない");
  assert.equal(nextSecret(false, false, never), false);
  assert.equal(nextSecret(true, true, never), true);
});
test("フォーム: コピーと切り替えで使い、下書きにも引き継ぐ", () => {
  const form = readFileSync("components/records/RecordForm.tsx", "utf8");
  assert.match(form, /afterCopy\(from, secret\)/);
  assert.match(form, /nextSecret\(e\.target\.checked, fromSecret/);
  assert.match(form, /setFromSecret\(!!v\.fromSecret\)/);
});
