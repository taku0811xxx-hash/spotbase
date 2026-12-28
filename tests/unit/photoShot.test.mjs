// 撮影ポイント(shot)の計算・検査の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bearingBetween, compassLabel, destinationPoint, fanPolygon, fovFromFocal35, normalizeBearing, sanitizeShot,
} from "../../lib/photoShot.ts";

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

test("画角: 35mm換算の焦点距離から水平画角を計算する", () => {
  near(fovFromFocal35(24), 73.7, 0.1);
  near(fovFromFocal35(35), 54.4, 0.1);
  near(fovFromFocal35(50), 39.6, 0.1);
  near(fovFromFocal35(200), 10.3, 0.1);
});
test("画角: 焦点距離が無い・不正なら出さない", () => {
  assert.equal(fovFromFocal35(undefined), undefined);
  assert.equal(fovFromFocal35(0), undefined);
  assert.equal(fovFromFocal35(-5), undefined);
  assert.equal(fovFromFocal35(NaN), undefined);
});
test("方位の正規化と文字", () => {
  assert.equal(normalizeBearing(-90), 270);
  assert.equal(normalizeBearing(360), 0);
  assert.equal(compassLabel(0), "北");
  assert.equal(compassLabel(45), "北東");
  assert.equal(compassLabel(200), "南");
  assert.equal(compassLabel(350), "北");
  assert.equal(compassLabel(-45), "北西");
});
test("2点間の方角", () => {
  const o = { lat: 35, lng: 139 };
  near(bearingBetween(o, { lat: 36, lng: 139 }), 0, 0.01);
  near(bearingBetween(o, { lat: 35, lng: 140 }), 90, 0.5);
  near(bearingBetween(o, { lat: 34, lng: 139 }), 180, 0.01);
  near(bearingBetween(o, { lat: 35, lng: 138 }), 270, 0.5);
});
test("扇形: 中心から指定の向き・距離に広がる", () => {
  const c = { lat: 35, lng: 139 };
  const p = destinationPoint(c, 90, 1000);
  near(p.lat, 35, 0.001);
  near(p.lng, 139.011, 0.001);
  const fan = fanPolygon(c, 0, 60, 500, 8);
  assert.equal(fan.length, 11); // 中心 + 弧(9点) + 中心
  assert.deepEqual(fan[0], c);
  assert.deepEqual(fan.at(-1), c);
  // 弧の両端は、向き±画角/2
  near(bearingBetween(c, fan[1]), 330, 0.1);
  near(bearingBetween(c, fan[9]), 30, 0.1);
});
test("shot の検査: 画角は換算焦点距離から計算し直し、不正な値は捨てる", () => {
  const s = sanitizeShot({
    position: { lat: 35.1, lng: 139.2 }, bearing: 400, focalLengthMm: 16, focalLength35mm: 24,
    fovHorizontalDeg: 999, aperture: 8, shutter: "1/250", iso: 100, note: "あ".repeat(100), junk: 1,
  });
  assert.deepEqual(s.position, { lat: 35.1, lng: 139.2 });
  assert.equal(s.bearing, 40);
  assert.equal(s.fovHorizontalDeg, 73.7);
  assert.equal(s.note.length, 80);
  assert.equal("junk" in s, false);
});
test("shot の検査: 換算が無ければ画角を出さない / 空は undefined / 範囲外は捨てる", () => {
  const s = sanitizeShot({ focalLengthMm: 35 });
  assert.equal(s.focalLengthMm, 35);
  assert.equal("fovHorizontalDeg" in s, false);
  assert.equal(sanitizeShot({}), undefined);
  assert.equal(sanitizeShot(null), undefined);
  assert.equal(sanitizeShot({ position: { lat: 200, lng: 0 }, shutter: "abc", iso: -1, note: "  " }), undefined);
});
