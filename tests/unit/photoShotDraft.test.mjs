// 撮影ポイントの下書き(EXIF からの自動入力・保存用への変換)の単体テスト。
import { test } from "node:test";
import assert from "node:assert/strict";
import { bearingToSpot, draftFromExif, draftToShot } from "../../lib/photoShot.ts";

const spot = { lat: 35.0, lng: 139.0 };

test("EXIF に位置と方向があれば、そのまま初期値にする", () => {
  const { draft, auto } = draftFromExif(
    { position: { lat: 35.0, lng: 138.99 }, bearing: 80, focalLengthMm: 16, focalLength35mm: 24, fNumber: 8, exposureTime: "1/250", iso: 100 },
    spot
  );
  assert.deepEqual(draft.position, { lat: 35.0, lng: 138.99 });
  assert.equal(draft.bearing, 80);
  assert.equal(auto.bearing, "exif");
  assert.equal(draft.focalLength35mm, "24");
  assert.equal(auto.position, true);
});
test("方向が無ければ、撮影位置からスポットへの方向を初期値にする", () => {
  const { draft, auto } = draftFromExif({ position: { lat: 35.0, lng: 138.99 } }, spot);
  assert.ok(Math.abs(draft.bearing - 90) <= 1);
  assert.equal(auto.bearing, "spot");
});
test("位置が無ければ位置も向きも空(地図にピンを置いてもらう)", () => {
  const { draft, auto } = draftFromExif({ focalLength35mm: 35 }, spot);
  assert.equal(draft.position, null);
  assert.equal(draft.bearing, null);
  assert.equal(auto.position, false);
  assert.equal(auto.bearing, null);
});
test("撮影位置とスポットがほぼ同じなら、方向は決めない", () => {
  assert.equal(bearingToSpot({ lat: 35.0, lng: 139.00001 }, spot), null);
  const { draft } = draftFromExif({ position: { lat: 35.0, lng: 139.00001 } }, spot);
  assert.equal(draft.bearing, null);
});
test("保存用: 画角は換算焦点距離から計算し、向きは位置があるときだけ保存する", () => {
  const { draft } = draftFromExif({ position: { lat: 35.0, lng: 138.99 }, bearing: 80, focalLength35mm: 24, fNumber: 8 }, spot);
  const shot = draftToShot({ ...draft, note: " 橋の北側の歩道 " });
  assert.equal(shot.fovHorizontalDeg, 73.7);
  assert.equal(shot.bearing, 80);
  assert.equal(shot.note, "橋の北側の歩道");
  assert.equal(shot.aperture, 8);
  const noPos = draftToShot({ ...draft, position: null });
  assert.equal("bearing" in noPos, false);
  assert.equal("position" in noPos, false);
});
test("保存用: 何も入っていなければ undefined", () => {
  assert.equal(draftToShot(draftFromExif({}, spot).draft), undefined);
});
