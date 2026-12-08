// 場所の統合のプルダウンの絞り込み。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_MERGE_SELECTION as EMPTY, mergeablePlaces, mergeOptions, relatedPlaces, selectMergePlace, setMergeShowFar,
} from "../../lib/placeModel.ts";

const opts = { meters: 150, similarity: 0.6 };
const p = (id, name, north, extra = {}) =>
  ({ id, name, lat: 35 + north / 111320, lng: 139, organizationId: "o1", ...extra });
const all = [
  p("base", "中央公園", 0),
  p("near", "駐車場北", 100),
  p("name", "中央公園 西口", 5000),
  p("alias", "旧館", 9000, { aliases: ["中央公園"] }),
  p("far", "河川敷", 20000),
  p("lone", "灯台", 40000),
  p("merged", "中央公園", 1, { mergedInto: "base" }),
  p("otherOrg", "中央公園", 0, { organizationId: "o2" }),
];
const places = mergeablePlaces(all, "o1");
const ids = (r) => r.options.map((o) => o.place.id).sort();
const pick = (s, side, id) => selectMergePlace(places, s, side, id, opts);

test("未選択は、自分の組織の統合されていない場所を名前順に全部出す", () => {
  assert.deepEqual(places.map((x) => x.name), [...places.map((x) => x.name)].sort((a, b) => a.localeCompare(b, "ja")));
  assert.deepEqual(ids(mergeOptions(places, EMPTY, "source", opts)), ["alias", "base", "far", "lone", "name", "near"]);
});

test("関連: 距離・名前・別名。自分自身と他の組織は出ない", () => {
  const related = relatedPlaces(places, places.find((x) => x.id === "base"), opts);
  assert.deepEqual(related.map((o) => [o.place.id, o.reasons.join()]), [["near", "距離"], ["name", "名前"], ["alias", "名前"]]);
  // 別名を持つ側を先に選んでも、同じペアになる
  assert.ok(relatedPlaces(places, places.find((x) => x.id === "alias"), opts).some((o) => o.place.id === "base"));
});

test("どちらを先に選んでも、もう片方が絞られる", () => {
  for (const [first, second] of [["target", "source"], ["source", "target"]]) {
    const s = pick(EMPTY, first, "base");
    assert.deepEqual(ids(mergeOptions(places, s, second, opts)), ["alias", "name", "near"]);
    const own = ids(mergeOptions(places, pick(s, second, "near"), first, opts));
    assert.ok(own.includes("far") && !own.includes("near"));
  }
});

test("組み合わせが外れたら、もう片方をクリアする", () => {
  const both = pick(pick(EMPTY, "target", "base"), "source", "near");
  assert.equal(pick(both, "target", "far").source, "");
  assert.equal(pick(both, "target", "near").source, "");
  assert.equal(pick(both, "target", "name").source, "");
  // 基準を外すと、残った側が基準になる
  const left = pick(both, "target", "");
  assert.deepEqual([left.anchor, left.source], ["source", "near"]);
  assert.deepEqual(pick(left, "source", ""), EMPTY);
});

test("関連が無いときだけ、遠い場所も表示できる(初期はオフ)", () => {
  const s = pick(EMPTY, "target", "lone");
  const off = mergeOptions(places, s, "source", opts);
  assert.deepEqual([off.noRelated, s.showFar, off.options.length], [true, false, 0]);
  const on = setMergeShowFar(places, s, true, opts);
  assert.deepEqual(ids(mergeOptions(places, on, "source", opts)), ["alias", "base", "far", "name", "near"]);
  const chosen = pick(on, "source", "far");
  assert.deepEqual([chosen.source, chosen.showFar], ["far", true]);
  assert.equal(setMergeShowFar(places, chosen, false, opts).source, "");
  const moved = pick(chosen, "target", "base");
  assert.deepEqual([moved.showFar, moved.source], [false, ""]);
});
