import { test } from "node:test";
import assert from "node:assert/strict";
import { parseOverviewParams, cacheKey, MAX_RADIUS_M } from "../../lib/siteOverview/validate.ts";
import { overpassToGeoJson, isSparse, buildOverpassQuery } from "../../lib/siteOverview/toGeoJson.ts";

test("入力検証: 正常値と既定半径", () => {
  const r = parseOverviewParams({ lat: "35.68", lng: "139.76" });
  assert.equal(r.ok, true);
  assert.equal(r.value.radius, 200);
});
test("入力検証: 緯度経度の範囲外・非数は拒否", () => {
  for (const [lat, lng] of [[91, 0], [-91, 0], [0, 181], [0, -181], ["abc", 0], [null, 0], [0, undefined], [NaN, 0]]) {
    assert.equal(parseOverviewParams({ lat, lng }).ok, false, `${lat},${lng}`);
  }
});
test("入力検証: 半径の上限・下限", () => {
  assert.equal(parseOverviewParams({ lat: 35, lng: 139, radius: MAX_RADIUS_M }).ok, true);
  assert.equal(parseOverviewParams({ lat: 35, lng: 139, radius: MAX_RADIUS_M + 1 }).ok, false);
  assert.equal(parseOverviewParams({ lat: 35, lng: 139, radius: 10 }).ok, false);
  assert.equal(parseOverviewParams({ lat: 35, lng: 139, radius: "x" }).ok, false);
});
test("キャッシュキー: 近い座標は同じキー", () => {
  assert.equal(cacheKey({ lat: 35.681201, lng: 139.7671, radius: 210 }), cacheKey({ lat: 35.68122, lng: 139.76712, radius: 250 }));
});
test("クエリは数値のみを埋め込む", () => {
  assert.match(buildOverpassQuery(35.1, 139.2, 200), /around:200,35.1,139.2/);
});

const sq = [[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]].map(([a, b]) => ({ lat: 35 + a / 1000, lon: 139 + b / 1000 }));
const sample = {
  elements: [
    { type: "way", id: 1, tags: { building: "yes", name: "A棟" }, geometry: sq },
    { type: "way", id: 2, tags: { building: "yes" }, geometry: sq.slice(0, 3) }, // 閉じていない→除外
    { type: "way", id: 3, tags: { highway: "primary" }, geometry: sq.slice(0, 2) },
    { type: "way", id: 4, tags: { highway: "footway" }, geometry: sq.slice(0, 2) },
    { type: "way", id: 5, tags: { highway: "proposed" }, geometry: sq.slice(0, 2) }, // 未知種別→除外
    { type: "way", id: 6, tags: { amenity: "parking" }, geometry: sq },
    { type: "way", id: 7, tags: { natural: "water" }, geometry: sq },
    { type: "node", id: 8, lat: 35, lon: 139, tags: { entrance: "main" } },
    { type: "node", id: 9, lat: 35, lon: 139, tags: { barrier: "gate" } },
    { type: "node", id: 10, lat: 35, lon: 139, tags: { name: "駅前交番", amenity: "police" } },
    { type: "way", id: 11, tags: { barrier: "fence" }, geometry: sq.slice(0, 2) },
  ],
};
test("変換: 種別ごとに分類される", () => {
  const fc = overpassToGeoJson(sample);
  const kinds = fc.features.map((f) => f.properties.kind).sort();
  assert.deepEqual(kinds, ["barrier", "barrier", "building", "entrance", "facility", "parking", "road", "road", "water"]);
  const roads = fc.features.filter((f) => f.properties.kind === "road").map((f) => f.properties.roadClass).sort();
  assert.deepEqual(roads, ["major", "path"]);
  const b = fc.features.find((f) => f.properties.kind === "building");
  assert.equal(b.geometry.type, "Polygon");
  assert.deepEqual(b.geometry.coordinates[0][0], [139, 35]); // [lng, lat]
});
test("変換: 空・不正入力でも落ちない / データ乏しさ判定", () => {
  assert.deepEqual(overpassToGeoJson({}).features, []);
  assert.equal(isSparse(overpassToGeoJson({})), true);
  assert.equal(isSparse(overpassToGeoJson(sample)), true); // 建物1+道路2=3件
});
