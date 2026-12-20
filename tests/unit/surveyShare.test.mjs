import assert from "node:assert/strict";
import { test } from "node:test";
import { SURVEY_INTRO } from "../../lib/surveyContent.ts";
import { copyText, SURVEY_LINE_URL, SURVEY_SHARE_TEXT, SURVEY_SHARE_URL } from "../../lib/surveyShare.ts";

// execCommand の経路を確かめるための、最小の document
const fakeDoc = (result) => {
  const log = { copied: null, removed: false };
  let area;
  return {
    log,
    createElement: () => (area = { style: {}, select() {}, setSelectionRange() {}, remove() { log.removed = true; } }),
    body: { appendChild() {} },
    execCommand: () => {
      if (result instanceof Error) throw result;
      log.copied = area.value;
      return result;
    },
  };
};

test("共有するURLは固定の公開URLで、クエリを含まない", () => {
  assert.equal(SURVEY_SHARE_URL, "https://spotbase.jp/survey");
  const sent = decodeURIComponent(SURVEY_LINE_URL.replace("https://line.me/R/msg/text/?", ""));
  assert.equal(sent, `${SURVEY_SHARE_TEXT}\n${SURVEY_SHARE_URL}`);
});

test("共有文面の所要時間は、アンケートの説明文と同じ", () => {
  assert.match(SURVEY_INTRO[0], /約5分/);
  assert.match(SURVEY_SHARE_TEXT, /約5分/);
});

test("コピー: クリップボードが使えれば、それだけを使う", async () => {
  let got;
  const doc = fakeDoc(true);
  assert.equal(await copyText("u", { writeText: async (t) => { got = t; } }, doc), true);
  assert.equal(got, "u");
  assert.equal(doc.log.copied, null);
});

test("コピー: 未対応・失敗のときは execCommand に切り替え、textarea を消す", async () => {
  for (const clipboard of [null, { writeText: async () => { throw new Error("denied"); } }]) {
    const doc = fakeDoc(true);
    assert.equal(await copyText("u", clipboard, doc), true);
    assert.deepEqual(doc.log, { copied: "u", removed: true });
  }
});

test("コピー: どちらも失敗したら false", async () => {
  for (const result of [false, new Error("x")]) {
    const doc = fakeDoc(result);
    assert.equal(await copyText("u", null, doc), false);
    assert.equal(doc.log.removed, true);
  }
});
