import assert from "node:assert/strict";
import { test } from "node:test";
import { splitPhrases } from "../../lib/phrases.ts";

test("句読点は直前の塊に付く", () => {
  assert.deepEqual(splitPhrases("人が確認して確定するまで、現場情報は書き換わりません。履歴も残ります。"),
    ["人が確認して確定するまで、", "現場情報は書き換わりません。", "履歴も残ります。"]);
});
test("句読点がない文は、1つの塊", () => {
  assert.deepEqual(splitPhrases("毎回ゼロから下調べ"), ["毎回ゼロから下調べ"]);
});
test("末尾に句読点がない場合も、残りが塊になる", () => {
  assert.deepEqual(splitPhrases("まず、確認する"), ["まず、", "確認する"]);
});
test("末尾の句読点", () => {
  assert.deepEqual(splitPhrases("確認します。"), ["確認します。"]);
});
test("連続する句読点は、直前の塊にまとめる", () => {
  assert.deepEqual(splitPhrases("えっ、。次へ。。"), ["えっ、。", "次へ。。"]);
});
test("先頭の句読点は、それだけの塊になる", () => {
  assert.deepEqual(splitPhrases("、はじめに。"), ["、", "はじめに。"]);
});
test("空文字は塊なし。結合すると元の文に戻る", () => {
  assert.deepEqual(splitPhrases(""), []);
  const s = "ロケ・中継・ドラマ。現場で得た知見を、次に行く人へ。abc, def";
  assert.equal(splitPhrases(s).join(""), s);
});
