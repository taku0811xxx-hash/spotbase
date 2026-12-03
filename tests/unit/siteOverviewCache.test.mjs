// 見取り図キャッシュの単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  cacheDocId, cacheTarget, getCachedOverview, prefetchOverview,
  CACHE_TTL_MS, FETCH_MARGIN_M, PREFETCH_COOLDOWN_MS, REFRESH_MIN_AGE_MS,
} from "../../lib/siteOverview/cache.ts";

const target = { lat: 35.62341, lng: 139.74789, radius: 250 };
function setup({ results = [] } = {}) {
  const docs = new Map();
  const calls = [];
  const clock = { t: 1_000_000 };
  const options = {
    store: {
      get: async (id) => docs.get(id) ?? null,
      merge: async (id, d) => { docs.set(id, { ...docs.get(id), ...d }); },
    },
    organizationId: "orgA",
    target,
    now: () => clock.t,
    fetchLive: async (t) => {
      calls.push(t);
      return results[calls.length - 1] ?? { ok: true, geojson: { n: calls.length }, partial: false };
    },
  };
  return { docs, calls, clock, options };
}
const fail = { ok: false, kind: "busy" };

test("キー: 組織・丸めた座標・半径を含み、組織をまたがない", () => {
  assert.equal(cacheDocId("orgA", target), "orgA_35.623_139.748_250");
  assert.notEqual(cacheDocId("orgA", target), cacheDocId("orgB", target));
  assert.ok(!cacheDocId("a/b", target).includes("/"));
  assert.deepEqual(cacheTarget(target), { lat: 35.623, lng: 139.748, radius: 250 });
});
test("2回目はキャッシュから返し、取得は丸めた座標と余白つき半径", async () => {
  const s = setup();
  const a = await getCachedOverview(s.options);
  const b = await getCachedOverview(s.options);
  assert.deepEqual(b.geojson, a.geojson);
  assert.equal(b.fetchedAt, a.fetchedAt);
  assert.deepEqual(s.calls, [{ lat: 35.623, lng: 139.748, radius: 250 + FETCH_MARGIN_M }]);
  const doc = s.docs.get(cacheDocId("orgA", target));
  assert.equal(doc.expiresAt - doc.fetchedAt, CACHE_TTL_MS);
  assert.equal(doc.data[0], 0x1f); // gzip
});
test("他組織のキャッシュは使わない", async () => {
  const s = setup();
  await getCachedOverview(s.options);
  await getCachedOverview({ ...s.options, organizationId: "orgB" });
  assert.equal(s.calls.length, 2);
});
test("失敗はキャッシュしない", async () => {
  const s = setup({ results: [fail] });
  assert.deepEqual(await getCachedOverview(s.options), fail);
  assert.equal(s.docs.size, 0);
  assert.equal((await getCachedOverview(s.options)).ok, true);
});
test("期限切れは取り直し、失敗したら古い情報として返す", async () => {
  const s = setup({ results: [undefined, fail] });
  await getCachedOverview(s.options);
  s.clock.t += CACHE_TTL_MS + 1;
  const r = await getCachedOverview(s.options);
  assert.equal(r.stale, true);
  assert.deepEqual(r.geojson, { n: 1 });
  assert.equal((await getCachedOverview(s.options)).stale, false);
  assert.equal(s.calls.length, 3);
});
test("更新: 取得直後は取り直さず、時間が経てば取り直す。失敗は前回分を返す", async () => {
  const s = setup({ results: [undefined, undefined, fail] });
  await getCachedOverview(s.options);
  await getCachedOverview({ ...s.options, refresh: true });
  assert.equal(s.calls.length, 1);
  s.clock.t += REFRESH_MIN_AGE_MS;
  assert.deepEqual((await getCachedOverview({ ...s.options, refresh: true })).geojson, { n: 2 });
  s.clock.t += REFRESH_MIN_AGE_MS;
  const r = await getCachedOverview({ ...s.options, refresh: true });
  assert.equal(r.refreshFailed, true);
  assert.equal(r.stale, false);
});
test("大きすぎる結果はキャッシュしない", async () => {
  const big = { ok: true, geojson: { s: randomBytes(1_500_000).toString("base64") }, partial: false };
  const s = setup({ results: [big] });
  assert.equal((await getCachedOverview(s.options)).ok, true);
  assert.equal(s.docs.size, 0);
});
test("保存先が壊れていても取得結果は返す", async () => {
  const s = setup();
  const broken = async () => { throw new Error("down"); };
  const r = await getCachedOverview({ ...s.options, store: { get: broken, merge: broken } });
  assert.equal(r.ok, true);
});
test("事前取得: 失敗しても短時間は再取得せず、有効なキャッシュがあれば何もしない", async () => {
  const s = setup({ results: [fail] });
  assert.equal(await prefetchOverview(s.options), "failed");
  assert.equal(await prefetchOverview(s.options), "cooldown");
  s.clock.t += PREFETCH_COOLDOWN_MS;
  assert.equal(await prefetchOverview(s.options), "fetched");
  assert.equal(await prefetchOverview(s.options), "cached");
  assert.equal(s.calls.length, 2);
});
test("同時の要求は1回の取得にまとめる", async () => {
  const s = setup();
  await Promise.all([getCachedOverview(s.options), getCachedOverview(s.options)]);
  assert.equal(s.calls.length, 1);
});
