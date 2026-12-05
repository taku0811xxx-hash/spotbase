// 場所の名寄せと統合の付け替えの単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { findSimilarPlaces, planMerge } from "../../lib/placeModel.ts";

const opts = { meters: 150, similarity: 0.6 };
const place = (id, name, lat, over = {}) => ({ id, name, lat, lng: 139, ...over });

test("候補: 150m以内か名前・別名が似ている場所。統合済みは出さない", () => {
  const list = [place("near", "無関係", 35.001), place("far", "中央公園 南口", 36), place("alias", "別の名", 36, { aliases: ["中央公園"] }),
    place("none", "駅前", 36), place("merged", "中央公園", 35, { mergedInto: "x" })];
  const got = findSimilarPlaces(list, { name: "中央公園", position: { lat: 35, lng: 139 } }, opts).map((c) => c.place.id);
  assert.deepEqual(got.sort(), ["alias", "far", "near"]);
  assert.deepEqual(findSimilarPlaces(list, { name: "", position: null }, opts), []);
});
test("統合: 記録と現場メモを付け替え、名前と住所を別名にし、元を論理削除する", () => {
  const plan = planMerge({
    sourceId: "b", targetId: "a",
    source: { name: "B", address: "住所B", aliases: ["旧B"] },
    target: { name: "A", address: "住所A", category: "c", aliases: ["B"] },
    sourceRecordIds: ["r1", "r2"], sourceAnnotationIds: ["n1"],
  });
  assert.deepEqual(plan.records, [{ id: "r1", patch: { siteId: "a" } }, { id: "r2", patch: { siteId: "a" } }]);
  assert.deepEqual(plan.annotations, [{ id: "n1", patch: { pinId: "a", category: "c" } }]);
  assert.deepEqual(plan.targetPatch.aliases, ["B", "住所B", "旧B"]);
  assert.deepEqual(plan.sourcePatch, { mergedInto: "a" });
});
