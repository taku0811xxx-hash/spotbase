import { test } from "node:test";
import assert from "node:assert/strict";
import { decideWithdraw, withdrawNotice } from "../../lib/withdrawModel.ts";

// readProProfile と同じ形に、users/{uid} の中身を写す
const read = (doc) => ({ ok: true, exists: doc !== undefined });

test("退会: users があれば、組織や権限に関係なく Auth を残す", () => {
  for (const doc of [{ organizationId: "orgA", accessLevel: "admin" }, { organizationId: "orgA" }, { organizationId: "" }, {}]) {
    assert.equal(decideWithdraw(read(doc)), "keep");
  }
});
test("退会: users が無ければ Auth も削除する", () => {
  assert.equal(decideWithdraw(read(undefined)), "delete");
});
test("退会: 読めなかったときは中止する(無いこととは区別する)", () => {
  assert.equal(decideWithdraw({ ok: false }), "abort");
});
test("退会: 案内文は動きに合わせる", () => {
  assert.match(withdrawNotice(true), /アカウントを削除しました/);
  assert.match(withdrawNotice(false), /SpotBase にログインできます/);
});
