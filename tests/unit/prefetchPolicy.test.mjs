// 見取り図の事前取得を行う経路の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shouldPrefetch } from "../../lib/siteOverview/prefetchPolicy.ts";

const read = (f) => readFileSync(f, "utf8");

test("手動の登録・位置を変えた編集は実行する", () => {
  assert.equal(shouldPrefetch("manual-register", true), true);
  assert.equal(shouldPrefetch("manual-edit", true), true);
});
test("位置が変わらない編集は実行しない", () => {
  assert.equal(shouldPrefetch("manual-edit", false), false);
});
for (const route of ["dispatch-prefill", "dispatch-sync", "quick", undefined]) {
  test(`${route ?? "経路の指定なし"} は実行しない`, () => {
    assert.equal(shouldPrefetch(route, true), false);
  });
}
// pins.ts は Firebase を読み込むため直接実行できないので、呼び出し側の指定をソースで確認する
test("呼び出し側: 入力画面は経路を指定し、自動生成と簡易登録は取得しない", () => {
  const form = read("components/PinForm.tsx");
  assert.match(form, /"manual-edit"\)/);
  assert.match(form, /initialPosition \? "dispatch-prefill" : "manual-register"/);
  const sync = read("lib/pinSync.ts");
  assert.equal(sync.match(/"dispatch-sync"\)/g)?.length, 1);
  assert.doesNotMatch(sync, /"manual-/);
  const pins = read("lib/pins.ts");
  const quick = pins.slice(pins.indexOf("function createQuickPin"), pins.indexOf("export type UpdatePinInput"));
  assert.doesNotMatch(quick, /prefetchSiteOverview/);
  const calls = pins.split("\n").filter((l) => l.includes("prefetchSiteOverview(input"));
  assert.equal(calls.length, 2); // createPin と updatePin(どちらも判定を通す)
  assert.equal(pins.match(/shouldPrefetch\(route,/g)?.length, 2);
});
