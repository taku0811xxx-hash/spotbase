// 職種一覧の編集の純粋ロジックの単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanJobTypes, duplicateJobTypes, splitPastedJobTypes } from "../../lib/jobTypesEdit.ts";

test("空白と空の行を取り除き、順番は変えない", () => {
  assert.deepEqual(cleanJobTypes([" 音声 ", "", "　", "照明"]), ["音声", "照明"]);
});

test("重複は前後の空白を無視して判定し、空の行は重複にしない", () => {
  assert.deepEqual(duplicateJobTypes(["音声", " 音声", "音声", "", "", "照明"]), ["音声"]);
  assert.deepEqual(duplicateJobTypes(["音声", "照明"]), []);
});

test("貼り付けは改行(CRLF・CRを含む)で分け、前後の文字は先頭と末尾の行につく", () => {
  assert.deepEqual(splitPastedJobTypes("", 0, 0, "音声\r\n照明\r技術\n\n"), ["音声", "照明", "技術"]);
  assert.deepEqual(splitPastedJobTypes("前後", 1, 1, "A\nB"), ["前A", "B後"]);
  assert.deepEqual(splitPastedJobTypes("消す", 0, 2, "A\nB"), ["A", "B"]);
  assert.deepEqual(splitPastedJobTypes("", 0, 0, "\n\n"), [""]);
  assert.equal(splitPastedJobTypes("", 0, 0, "音声"), null);
});
