// ゴミ箱(削除済みの除外・復元の権限・30日)と統合の取り消し。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canRestore, canUndoMerge, elapsedDays, filesToDelete, isExpired, isListedPlace, isLiveSite, mergeWrites, planUndo,
} from "../../lib/trashModel.ts";
import { findSimilarPlaces, mergeablePlaces, relatedPlaces } from "../../lib/placeModel.ts";
import { selectMaterials } from "../../lib/siteSummaryModel.ts";
import { sheetVisits } from "../../lib/sheetModel.ts";
import { computeSiteStats } from "../../lib/recordModel.ts";
import { contactHistory } from "../../lib/contactModel.ts";
import { canReadRecord, recordTitles } from "../../lib/recordView.ts";

const DAY = 86_400_000;
const NOW = Date.parse("2027-01-01T00:00:00Z");
const who = { uid: "u1", organizationId: "o1", isAdmin: false };

test("削除済みの場所: 一覧・検索・地図・統合の候補に出さず、記録もまとめて見せない", () => {
  const p = (id, extra = {}) => ({ id, name: "中央公園", lat: 35, lng: 139, organizationId: "o1", ...extra });
  const all = [p("a"), p("b"), p("gone", { deletedAt: NOW }), p("merged", { mergedInto: "a" })];
  assert.deepEqual(all.filter(isListedPlace).map((x) => x.id), ["a", "b"]);
  assert.deepEqual(mergeablePlaces(all, "o1").map((x) => x.id).sort(), ["a", "b"]);
  const opts = { meters: 150, similarity: 0.6 };
  assert.deepEqual(relatedPlaces(all, all[0], opts).map((o) => o.place.id), ["b"]);
  assert.deepEqual(findSimilarPlaces(all, { id: "a", name: "中央公園", position: all[0] }, opts).map((o) => o.place.id), ["b"]);
  assert.equal(isLiveSite(all[0], "o1"), true);
  for (const [pin, org] of [[all[2], "o1"], [undefined, "o1"], [all[0], "o2"], [all[0], ""]]) assert.equal(isLiveSite(pin, org), false);
});

test("削除済みの記録: AI要約・下見シート・統計・連絡先・一覧に出さない。復元すると戻る", () => {
  const record = {
    id: "r1", organizationId: "o1", siteId: "s", authorUid: "u1", visibility: "org", visitDate: "2026-05-01", updatedAtMs: 1,
    common: { memo: "m" }, typeFields: {}, kind: "news", contacts: [{ name: "n", role: "", phone: "", email: "", memo: "" }],
    createdAt: { toMillis: () => 1 },
  };
  for (const [deletedAt, n] of [[NOW, 0], [null, 1]]) {
    const r = { ...record, deletedAt };
    assert.equal(selectMaterials([r], "o1", "s", 30).length, n);
    assert.equal(sheetVisits([r]).length, n);
    assert.equal(computeSiteStats([r]).publicRecordCount, n);
    assert.equal(contactHistory([r]).length, n);
    assert.equal(canReadRecord(r, who), n === 1);
    assert.equal(recordTitles([{ id: "r1", data: r }], who).length, n);
  }
});

test("復元の権限: 記録は本人か管理者、場所と作品は管理者。他の組織は不可", () => {
  const item = { organizationId: "o1", authorUid: "u1" };
  assert.equal(canRestore("record", item, who), true);
  assert.equal(canRestore("record", item, { ...who, uid: "u2" }), false);
  assert.equal(canRestore("pin", item, who), false);
  assert.equal(canRestore("production", item, { ...who, isAdmin: true }), true);
  assert.equal(canRestore("record", item, { ...who, organizationId: "o2", isAdmin: true }), false);
});

test("30日の判定と、完全削除で消すファイル", () => {
  assert.equal(isExpired(NOW - 30 * DAY, NOW), false);
  assert.equal(isExpired(NOW - 30 * DAY - 1, NOW), true);
  assert.equal(elapsedDays(NOW - 2.5 * DAY, NOW), 2);
  const files = filesToDelete([{ photos: [{ path: "orgs/o1/a" }, { path: "orgs/o2/b" }], photoPaths: ["orgs/o1/c", "x"] }], "o1");
  assert.deepEqual(files, ["orgs/o1/a", "orgs/o1/c"]);
});

test("統合の取り消し: 30日以内で未取り消しだけ。移したものだけが戻り、追加した別名を除く", () => {
  assert.equal(canUndoMerge({ mergedAt: NOW - DAY, undoneAt: null }, NOW), true);
  assert.equal(canUndoMerge({ mergedAt: NOW - 31 * DAY, undoneAt: null }, NOW), false);
  assert.equal(canUndoMerge({ mergedAt: NOW - DAY, undoneAt: NOW }, NOW), false);
  const log = { targetId: "t", recordIds: ["moved", "movedThenDeleted", "purged"], annotationIds: ["an"], addedAliases: ["旧名"] };
  const plan = planUndo(log, {
    records: [{ id: "moved", siteId: "t" }, { id: "movedThenDeleted", siteId: "t" }, { id: "newAfterMerge", siteId: "t" }],
    annotations: [{ id: "an", pinId: "t" }, { id: "other", pinId: "t" }],
    targetAliases: ["元からの別名", "旧名"],
  });
  assert.deepEqual(plan, { recordIds: ["moved", "movedThenDeleted"], annotationIds: ["an"], targetAliases: ["元からの別名"] });
  assert.equal(mergeWrites(220, 0, 0), 450);
});
