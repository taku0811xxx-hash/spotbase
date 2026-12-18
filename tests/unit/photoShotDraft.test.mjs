// 撮影ポイントの下書き(EXIF からの自動入力・保存用への変換)の単体テスト。
import { test } from "node:test";
import assert from "node:assert/strict";
import { hasShotExif, correctBearingToTrue, bearingToSpot, draftFromExif, draftToShot } from "../../lib/photoShot.ts";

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

test("方位の補正: T は そのまま / M は 西偏 7.5° を引く / Ref なしは真北として扱う", () => {
  assert.deepEqual(correctBearingToTrue(90, "T"), { bearing: 90, corrected: false });
  assert.deepEqual(correctBearingToTrue(90, "M"), { bearing: 83, corrected: true }); // 82.5 → 83
  assert.deepEqual(correctBearingToTrue(90, undefined), { bearing: 90, corrected: false });
  assert.deepEqual(correctBearingToTrue(3, "M"), { bearing: 356, corrected: true }); // 北をまたぐ
});
test("下書き: 磁北の方位は真北に補正して入れ、補正した印を持つ", () => {
  const m = draftFromExif({ position: { lat: 35, lng: 138.99 }, bearing: 90, bearingRef: "M" }, spot);
  assert.equal(m.draft.bearing, 83);
  assert.equal(m.auto.bearingFromMagnetic, true);
  const t = draftFromExif({ position: { lat: 35, lng: 138.99 }, bearing: 90, bearingRef: "T" }, spot);
  assert.equal(t.draft.bearing, 90);
  assert.equal(t.auto.bearingFromMagnetic, false);
  const n = draftFromExif({ position: { lat: 35, lng: 138.99 }, bearing: 90 }, spot);
  assert.equal(n.draft.bearing, 90);
  assert.equal(n.auto.bearingFromMagnetic, false);
});

test("撮影ポイントの元になる EXIF が 1 つでもあれば true(確認を必須にする)", () => {
  assert.equal(hasShotExif(null), false);
  assert.equal(hasShotExif({}), false);
  assert.equal(hasShotExif({ camera: "X", shotAt: "2026-01-01T00:00:00Z" }), false); // 機種・日時だけでは撮影ポイントにならない
  assert.equal(hasShotExif({ focalLengthMm: 24 }), true);
  assert.equal(hasShotExif({ position: { lat: 35, lng: 139 } }), true);
  assert.equal(hasShotExif({ bearing: 0 }), true);
  assert.equal(hasShotExif({ iso: 100 }), true);
});
