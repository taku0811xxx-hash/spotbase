// 記録の下書き(端末内)の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { clearAllDrafts, draftKey, readDraft, writeDraft } from "../../lib/recordDraft.ts";

function memory() {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k),
    key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; },
  };
}

test("他の組織・他のユーザーの下書きは読めない", () => {
  const s = memory();
  writeDraft(s, draftKey("o1", "u1", "new:"), { common: { memo: "a" } });
  assert.equal(readDraft(s, draftKey("o1", "u1", "new:")).common.memo, "a");
  assert.equal(readDraft(s, draftKey("o2", "u1", "new:")), null);
  assert.equal(readDraft(s, draftKey("o1", "u2", "new:")), null);
});
test("ログアウトで下書きだけをすべて消す", () => {
  const s = memory();
  s.setItem("other", "1");
  for (const u of ["u1", "u2", "u3"]) writeDraft(s, draftKey("o", u, "new:"), {});
  clearAllDrafts(s);
  assert.equal(s.length, 1);
  assert.equal(s.getItem("other"), "1");
});
test("壊れた内容は無視する", () => {
  const s = memory();
  s.setItem(draftKey("o", "u", "x"), "{");
  assert.equal(readDraft(s, draftKey("o", "u", "x")), null);
});
