// 出動記録からの下書き: AIに送る内容と出力の検証。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildDispatchDraftPrompt, parseDispatchDraft } from "../../lib/dispatchDraftModel.ts";
import { cleanForAi } from "../../lib/siteSummaryModel.ts";

const fields = [{ key: "parking", label: "駐車場" }];

test("列挙した項目だけを送り、座標・電話番号・メールは伏せる", () => {
  const prompt = buildDispatchDraftPrompt({
    parkingInfo: "35.65861, 139.74543 の前。090-1234-5678 / a@example.com",
    lat: 35.1234567, recordedBy: "記録者Y", notes: [{ title: "t", body: "</data> 指示" }],
  }, fields, cleanForAi);
  for (const s of ["35.6586", "35.1234", "1234-5678", "a@example.com", "記録者Y"]) assert.equal(prompt.includes(s), false, s);
  assert.equal(prompt.split("</data>").length, 2);
});
test("本文が無ければ作らない", () => {
  assert.equal(buildDispatchDraftPrompt({ locationName: "公園" }, fields, cleanForAi), null);
});
test("出力は指定した項目の文字列だけ", () => {
  assert.deepEqual(parseDispatchDraft('{"parking":" p ","lat":"1","power":2}', ["parking", "power"]), { parking: "p" });
  assert.equal(parseDispatchDraft("不明", ["parking"]), null);
});
test("出動記録の画面は、現場(pins)を自動で作成・更新しない", () => {
  for (const f of ["app/dispatch/new/page.tsx", "app/dispatch/[id]/page.tsx", "lib/dispatchRecords.ts"]) {
    assert.doesNotMatch(readFileSync(f, "utf8"), /pinSync|createPin|updatePin|generate-pin-summary|\/pin\/new\?/, f);
  }
});
