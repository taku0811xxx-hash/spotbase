import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyReaction, canResolveOutdated, NO_REACTIONS, NOTE_MAX, parseReactionInput, reactionDenied, reactionId, summarizeReactions,
} from "../../lib/reactionModel.ts";
import { canReadRecord } from "../../lib/recordView.ts";

const who = { uid: "u1", organizationId: "orgA", isAdmin: false };
const record = { organizationId: "orgA", authorUid: "a", visibility: "org", deletedAt: null };
const denied = (r, w, type = "helpful", on = true) => reactionDenied(canReadRecord(r, w), r.authorUid, w.uid, { type, on });

test("アクション: IDは(記録・利用者・種類)で決まり、何度押しても同じ", () => {
  assert.equal(reactionId("r", "u", "helpful"), reactionId("r", "u", "helpful"));
  assert.notEqual(reactionId("r", "u", "helpful"), reactionId("r", "u", "outdated"));
  const once = applyReaction(NO_REACTIONS, "helpful", true);
  assert.deepEqual(applyReaction(once, "helpful", true), once);
  assert.deepEqual(applyReaction(once, "helpful", false), NO_REACTIONS);
  assert.deepEqual(applyReaction(NO_REACTIONS, "outdated", false), NO_REACTIONS);
});
test("アクション: 自分の記録には「役に立った」を押せない。指摘は押せる", () => {
  const own = { ...who, uid: "a" };
  assert.equal(denied(record, own), "own");
  assert.equal(denied(record, own, "outdated"), null);
  assert.equal(denied(record, own, "helpful", false), null);
  assert.equal(denied(record, who), null);
});
test("アクション: 秘匿の記録は作成者と管理者だけ", () => {
  const secret = { ...record, visibility: "secret" };
  assert.equal(denied(secret, who), "notfound");
  assert.equal(denied(secret, who, "outdated"), "notfound");
  assert.equal(denied(secret, { ...who, isAdmin: true }), null);
  assert.equal(denied(secret, { ...who, uid: "a" }, "outdated"), null);
});
test("アクション: 削除済みと他の組織の記録は不可(管理者でも)", () => {
  const admin = { ...who, isAdmin: true };
  assert.equal(denied({ ...record, deletedAt: 1 }, admin), "notfound");
  assert.equal(denied({ ...record, organizationId: "orgB" }, admin), "notfound");
});
test("アクション: 入力の検証(ひとことは指摘だけ・100文字まで)", () => {
  assert.deepEqual(parseReactionInput({ type: "outdated", on: true, note: " <b>古い</b>\n " }),
    { type: "outdated", on: true, note: "<b>古い</b>" });
  assert.ok(parseReactionInput({ type: "outdated", on: true, note: "𠮷".repeat(NOTE_MAX) }));
  for (const body of [null, {}, { type: "like", on: true }, { type: "helpful", on: "true" },
    { type: "helpful", on: true, note: "x" }, { type: "outdated", on: true, note: 1 },
    { type: "outdated", on: true, note: "あ".repeat(NOTE_MAX + 1) }]) {
    assert.equal(parseReactionInput(body), null, JSON.stringify(body));
  }
});
test("アクション: 集計と、指摘を消せる人", () => {
  const items = [{ uid: "u1", type: "helpful" }, { uid: "u2", type: "helpful" }, { uid: "u2", type: "outdated" }, { uid: "u3", type: "x" }];
  assert.deepEqual(summarizeReactions(items, "u1"), { helpful: 2, outdated: 1, myHelpful: true, myOutdated: false });
  assert.equal(canResolveOutdated("a", { uid: "a", isAdmin: false }), true);
  assert.equal(canResolveOutdated("a", { uid: "b", isAdmin: true }), true);
  assert.equal(canResolveOutdated("a", { uid: "b", isAdmin: false }), false);
});
