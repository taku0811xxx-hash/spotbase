// 移動経路の座標を pro で外部へ送らないことの単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fetchRoadRoute } from "../../lib/osrmRoute.ts";

const a = { lat: 35.1, lng: 139.1 };
const b = { lat: 35.2, lng: 139.2 };
const fake = () => {
  const calls = [];
  const fetcher = async (url) => {
    calls.push(url);
    return { ok: true, json: async () => ({ code: "Ok", routes: [{ geometry: { coordinates: [[139.1, 35.1], [139.2, 35.2]] } }] }) };
  };
  return { calls, fetcher };
};

test("pro は外部に問い合わせず null(直線表示)", async () => {
  const f = fake();
  assert.equal(await fetchRoadRoute("pro", a, b, f.fetcher), null);
  assert.equal(f.calls.length, 0);
});
test("pro 以外は従来どおり問い合わせる", async () => {
  const f = fake();
  assert.deepEqual(await fetchRoadRoute("photo", a, b, f.fetcher), [[35.1, 139.1], [35.2, 139.2]]);
  assert.equal(f.calls.length, 1);
});
test("OSRM への問い合わせは1か所だけで、モードを渡している", () => {
  const hits = ["app", "components", "lib"]
    .flatMap((d) => readdirSync(d, { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => `${d}/${f}`))
    .filter((f) => readFileSync(f, "utf8").includes("https://router.project-osrm.org"));
  assert.deepEqual(hits, ["lib/osrmRoute.ts"]);
  assert.match(readFileSync("lib/routeInterpolation.ts", "utf8"), /fetchRoadRoute\(APP_MODE, prev, cur\)/);
});
