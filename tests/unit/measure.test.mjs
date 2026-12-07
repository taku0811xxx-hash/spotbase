// 測定の計算の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { areaM2, distanceM, formatArea, formatLength, lengthM, segmentLengthsM } from "../../lib/measure.ts";

const M = 6371008.8 * Math.PI / 180; // 緯度1度の長さ(m)
const o = { lat: 35.681, lng: 139.767 };
// o から北へ n m、東へ e m の点
const at = (n, e) => ({ lat: o.lat + n / M, lng: o.lng + e / (M * Math.cos(o.lat * Math.PI / 180)) });
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

test("距離: 数メートル〜数百メートル", () => {
  near(distanceM({ lat: 0, lng: 0 }, { lat: 0.001, lng: 0 }), 111.195, 0.001);
  near(distanceM(o, at(7.2, 0)), 7.2, 0.001);
  near(distanceM(o, at(0, 300)), 300, 0.01);
  near(distanceM(o, at(30, 40)), 50, 0.01);
});
test("折れ線は区間の合計", () => {
  const pts = [o, at(10, 0), at(10, 20)];
  assert.equal(segmentLengthsM(pts).length, 2);
  near(lengthM(pts), 30, 0.001);
  assert.equal(lengthM([o]), 0);
  assert.equal(lengthM([]), 0);
});
test("面積: 長方形と三角形(向きに依存しない)", () => {
  const sq = [o, at(0, 100), at(100, 100), at(100, 0)];
  near(areaM2(sq), 10000, 10);
  near(areaM2([...sq].reverse()), 10000, 10);
  near(areaM2([o, at(0, 6), at(8, 0)]), 24, 0.05);
  assert.equal(areaM2(sq.slice(0, 2)), 0);
});
test("表示: 100未満は小数1桁、以上は整数", () => {
  assert.equal(formatLength(7.24), "7.2 m");
  assert.equal(formatLength(99.94), "99.9 m");
  assert.equal(formatLength(99.96), "100 m");
  assert.equal(formatArea(1234.5), "1235 m²");
  assert.equal(formatArea(24), "24.0 m²");
});
