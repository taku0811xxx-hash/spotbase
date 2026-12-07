// 描き込みの読み込み時の防御の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAnnotationData } from "../../lib/siteAnnotationParse.ts";

const ts = { toMillis: () => 0, toDate: () => new Date(0) };
const p = (n) => Array.from({ length: n }, () => ({ lat: 35, lng: 139 }));
const ok = {
  kind: "power", shape: "point", points: p(1), label: "a", note: "", createdBy: "u",
  createdByName: "A", updatedByName: "A", lastConfirmedAt: ts, createdAt: ts, updatedAt: ts,
};

test("正常な点・範囲は受け付ける", () => {
  assert.ok(parseAnnotationData(ok));
  assert.ok(parseAnnotationData({ ...ok, shape: "polygon", points: p(3) }));
  assert.ok(parseAnnotationData({ ...ok, shape: "polygon", points: p(50) }));
});
test("壊れたデータは例外を出さずに無視する", () => {
  const bad = [
    { kind: "evil" }, { kind: "__proto__" }, { kind: null }, { shape: "line" },
    { points: null }, { points: "x" }, { points: [] }, { points: p(2) }, { points: [null] },
    { points: [{ lat: "35", lng: 139 }] }, { points: [{ lat: NaN, lng: 139 }] },
    { points: [{ lat: 35, lng: Infinity }] }, { points: [{ lat: 91, lng: 0 }] }, { points: [{ lat: 0, lng: -181 }] },
    { shape: "polygon", points: p(2) }, { shape: "polygon", points: p(51) },
    { shape: "polygon", points: [...p(3), { lat: "x", lng: 0 }] }, // ルールが検証しない4点目
    { label: { a: 1 } }, { note: 1 }, { createdBy: undefined },
    { lastConfirmedAt: null }, { createdAt: "2026-01-01" }, { updatedAt: {} },
  ];
  for (const over of bad) assert.equal(parseAnnotationData({ ...ok, ...over }), null, JSON.stringify(over));
  for (const v of [null, undefined, 1, "x", []]) assert.equal(parseAnnotationData(v), null);
});
test("名前が文字列でなければ空文字にし、座標の余分なキーは落とす", () => {
  const r = parseAnnotationData({ ...ok, createdByName: { x: 1 }, points: [{ lat: 1, lng: 2, z: 3 }] });
  assert.equal(r.createdByName, "");
  assert.deepEqual(r.points, [{ lat: 1, lng: 2 }]);
});
test("線・寸法・実測値", () => {
  const line = { ...ok, kind: "dimension", shape: "line", points: p(2), measured: { value: 6.8, unit: "m" } };
  assert.deepEqual(parseAnnotationData(line).measured, { value: 6.8, unit: "m" });
  assert.ok(parseAnnotationData({ ...line, points: p(50) }));
  for (const over of [{ points: p(1) }, { points: p(51) }, { shape: "point", points: p(1) }, { label: "" }])
    assert.equal(parseAnnotationData({ ...line, ...over }), null, JSON.stringify(over));
  // 実測値だけが壊れていれば、値だけを捨てる
  for (const measured of [{ value: -1, unit: "m" }, { value: "1", unit: "m" }, { value: 1, unit: "m2" }, { value: NaN, unit: "m" }, 5])
    assert.equal(parseAnnotationData({ ...line, measured }).measured, null, JSON.stringify(measured));
});
