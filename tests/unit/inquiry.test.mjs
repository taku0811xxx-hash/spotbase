import assert from "node:assert/strict";
import { test } from "node:test";
import { nextSendCounter, parseInquiry, SEND_INTERVAL_MS, SEND_LIMIT_PER_DAY } from "../../lib/inquiryModel.ts";

const ok = { name: "テスト太郎", company: "テスト社", email: "a@example.com", subject: "その他", message: "1行目\r\n2行目", agreed: true };

test("正しい入力は通り、余分なキーは捨てる", () => {
  const r = parseInquiry({ ...ok, extra: "x", status: "done" });
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.data).sort(), ["company", "email", "message", "name", "subject"]);
  assert.equal(r.data.message, "1行目\n2行目");
});

test("型・長さ・形式・同意の誤りは拒否", () => {
  const bad = [
    { name: "" }, { name: "   " }, { name: 1 }, { name: "あ".repeat(51) }, { name: "a\nb" },
    { company: "あ".repeat(101) }, { email: "a@b" }, { email: "a b@example.com" }, { email: ["a@example.com"] },
    { subject: "営業" }, { message: "あ".repeat(2001) }, { agreed: "true" }, { agreed: false },
  ];
  for (const patch of bad) assert.equal(parseInquiry({ ...ok, ...patch }).ok, false, JSON.stringify(patch).slice(0, 60));
  assert.equal(parseInquiry(null).ok, false);
  assert.equal(parseInquiry({ ...ok, name: "あ".repeat(50), message: "あ".repeat(2000) }).ok, true);
});

test("送信間隔と1日の上限", () => {
  let c = nextSendCounter(undefined, 1000);
  assert.equal(nextSendCounter(c, 1000 + SEND_INTERVAL_MS - 1), null);
  let now = 1000;
  for (let i = 1; i < SEND_LIMIT_PER_DAY; i++) c = nextSendCounter(c, (now += SEND_INTERVAL_MS));
  assert.equal(c.count, SEND_LIMIT_PER_DAY);
  assert.equal(nextSendCounter(c, now + SEND_INTERVAL_MS), null);
  assert.equal(nextSendCounter(c, 1000 + 86_400_000).count, 1);
});
