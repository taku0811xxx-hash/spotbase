// Overpass のフォールバックと失敗分類の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchOverpass, OVERPASS_ATTEMPTS, OVERPASS_BUDGET_MS, ELEMENT_LIMIT } from "../../lib/siteOverview/fetchOverpass.ts";

const ok = (n = 1, extra = {}) => ({ status: 200, truncated: false, body: JSON.stringify({ elements: Array(n).fill({}), ...extra }) });
const status = (s) => ({ status: s, truncated: false, body: "" });
// 順に応答を返し、呼ばれたホストと待ち時間を記録する。elapse は各回で進める時間
function fake(responses, elapse = []) {
  const calls = [];
  let t = 0;
  return {
    calls,
    now: () => t,
    fetcher: async (url, timeoutMs) => {
      const i = calls.length;
      calls.push({ host: new URL(url).hostname, timeoutMs });
      t += elapse[i] ?? 0;
      const r = responses[i];
      if (r instanceof Error) throw r;
      return r;
    },
  };
}
const run = (f) => fetchOverpass("q", f.fetcher, f.now);

test("本家が成功すれば1回だけ", async () => {
  const f = fake([ok()]);
  assert.equal((await run(f)).ok, true);
  assert.deepEqual(f.calls.map((c) => c.host), ["overpass-api.de"]);
});
test("順序: 本家 → ミラー → 本家の再試行", async () => {
  const f = fake([status(502), new Error("timeout"), ok()], [1000, 8000]);
  assert.equal((await run(f)).ok, true);
  assert.deepEqual(f.calls.map((c) => c.host), ["overpass-api.de", "overpass.private.coffee", "overpass-api.de"]);
});
test("全体の持ち時間を超えない / 使い切ったら次を試さない", async () => {
  const total = OVERPASS_ATTEMPTS.reduce((s, a) => s + a.timeoutMs, 0);
  assert.ok(total > OVERPASS_BUDGET_MS && OVERPASS_BUDGET_MS < 60_000);
  const f = fake([new Error("timeout"), new Error("timeout")], [45_000, 8_000]);
  const r = await run(f);
  assert.equal(r.kind, "busy");
  assert.equal(f.calls.length, 2);
});
test("失敗の分類: 混雑 / その他", async () => {
  for (const s of [429, 502, 503, 504]) assert.equal((await run(fake([status(s), status(s), status(s)]))).kind, "busy");
  assert.equal((await run(fake([status(400), status(400), status(400)]))).kind, "unavailable");
  const bad = { status: 200, truncated: false, body: "<html>" };
  assert.equal((await run(fake([bad, bad, bad]))).kind, "unavailable");
});
test("サイズ超過・メモリ不足は too_large で打ち切る", async () => {
  for (const res of [{ status: 200, truncated: true, body: "{" }, ok(0, { remark: "runtime error: Query run out of memory" })]) {
    const f = fake([res]);
    assert.equal((await run(f)).kind, "too_large");
    assert.equal(f.calls.length, 1);
  }
});
test("200でも実行時エラーなら欠けた結果を使わず次へ", async () => {
  const f = fake([ok(3, { remark: "runtime error: Query timed out" }), ok(2)]);
  const r = await run(f);
  assert.equal(r.data.elements.length, 2);
});
test("件数が上限に達したら partial", async () => {
  assert.equal((await run(fake([ok(ELEMENT_LIMIT)]))).partial, true);
  assert.equal((await run(fake([ok(ELEMENT_LIMIT - 1)]))).partial, false);
});
