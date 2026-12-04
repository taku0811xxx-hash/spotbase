// 道路検索のサーバー経由化の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { parseRoadParams, buildRoadQuery, cachedRoads } from "../../lib/roadsQuery.ts";
import { fetchOverpass } from "../../lib/siteOverview/fetchOverpass.ts";

const sp = (o) => new URLSearchParams({ type: "wide", lat: "35.6231234", lng: "139.748", radius: "600", ...o });
const read = (f) => readFileSync(f, "utf8");
const sources = (dir) =>
  readdirSync(dir, { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => `${dir}/${f}`);

test("入力検証: 緯度経度の範囲・半径の上限・種類", () => {
  assert.equal(parseRoadParams(sp({})).lat, 35.6231);
  for (const bad of [{ lat: "91" }, { lat: "" }, { lat: "x" }, { lng: "181" }, { radius: "601" }, { radius: "49" }, { type: "all" }, { lat: "35);node(1" }]) {
    assert.equal(parseRoadParams(sp(bad)), null, JSON.stringify(bad));
  }
});
test("ミラーは呼ばれない(失敗しても本家だけ)", async () => {
  const hosts = [];
  await fetchOverpass(buildRoadQuery(parseRoadParams(sp({}))),
    async (url) => { hosts.push(new URL(url).hostname); return { status: 502, body: "", truncated: false }; },
    Date.now, async () => {});
  assert.deepEqual(hosts, ["overpass-api.de", "overpass-api.de"]);
  for (const f of [...sources("app"), ...sources("components"), ...sources("lib")]) {
    assert.doesNotMatch(read(f), /kumi\.systems|maps\.mail\.ru|overpass\.private\.coffee\/api/, f);
  }
});
test("ブラウザ側は Overpass を直接呼ばず authFetch を使う", () => {
  const src = read("lib/roads.ts");
  assert.doesNotMatch(src, /https:\/\//);
  assert.match(src, /authFetch\(`\/api\/roads/);
});
test("API は認証を通ってから入力と外部取得を扱う", () => {
  const src = read("app/api/roads/route.ts");
  const guard = src.indexOf("if (!auth.ok) return auth.response;");
  assert.ok(src.includes("verifyRequest(req, { rateLimit:") && guard > 0);
  assert.ok(guard < src.indexOf("parseRoadParams(req") && guard < src.indexOf("cachedRoads(auth"));
});
test("キャッシュ: 組織ごと。失敗は保存しない", async () => {
  const p = parseRoadParams(sp({ lat: "35.1" }));
  let n = 0;
  const ok = async () => ++n;
  assert.equal(await cachedRoads("a", p, async () => null), null);
  assert.equal(await cachedRoads("a", p, ok), 1);
  assert.equal(await cachedRoads("a", p, ok), 1);
  assert.equal(await cachedRoads("b", p, ok), 2);
  assert.equal(await cachedRoads("a", p, ok, () => Date.now() + 11 * 60_000), 3);
});
test("逆ジオコーディング: pro は自社API、APIは認証が先", () => {
  const client = read("lib/geocode.ts");
  assert.ok(client.indexOf('APP_MODE === "pro"') < client.indexOf("nominatim.openstreetmap.org/reverse"));
  const route = read("app/api/geocode/route.ts");
  assert.ok(route.indexOf("if (!auth.ok) return auth.response;") < route.indexOf("return reverse(sp)"));
});
