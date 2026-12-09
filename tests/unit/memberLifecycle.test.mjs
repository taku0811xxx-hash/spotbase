import { test } from "node:test";
import assert from "node:assert/strict";
import { decideRemoval, decideRoleChange, decideStatusChange, isDisabled } from "../../lib/memberModel.ts";
import { buildRetired, nameByName, nameByUid, planRewrite, REWRITE_COLLECTIONS, RETIRED_NAME } from "../../lib/retiredModel.ts";

const admin = { organizationId: "orgA", accessLevel: "admin" };
const member = { organizationId: "orgA", accessLevel: "member" };
const off = { ...member, status: "disabled" };
const base = { actor: admin, actorUid: "a", targetUid: "t", otherAdmins: 1 };
const status = (o) => decideStatusChange({ ...base, target: member, disable: true, removing: false, ...o });
const removal = (o) => decideRemoval({ ...base, target: off, ...o });

test("無効の判定: status が無ければ有効", () => {
  assert.equal(isDisabled({}), false);
  assert.equal(isDisabled(undefined), false);
  assert.equal(isDisabled({ status: "active" }), false);
  assert.equal(isDisabled(off), true);
});
test("無効化と復帰: 管理者のみ・同じ組織のみ", () => {
  assert.equal(status({}), "ok");
  assert.equal(status({ target: off, disable: false }), "ok");
  assert.equal(status({ target: off }), "unchanged");
  assert.equal(status({ actor: member }), "forbidden");
  assert.equal(status({ actor: { ...admin, status: "disabled" } }), "forbidden");
  assert.equal(status({ target: { ...member, organizationId: "orgB" } }), "notfound");
  assert.equal(status({ target: undefined }), "notfound");
});
test("無効化: 自分自身と最後の管理者は不可。削除の処理中は変えられない", () => {
  assert.equal(status({ targetUid: "a", target: admin }), "self");
  assert.equal(status({ target: admin, otherAdmins: 0 }), "lastadmin");
  assert.equal(status({ target: off, disable: false, removing: true }), "removing");
  assert.equal(decideRoleChange({ actor: { ...admin, status: "disabled" }, target: member, next: "admin", otherAdmins: 1 }), "forbidden");
});
test("削除: 無効のメンバーだけ。自分自身と最後の管理者は不可", () => {
  assert.equal(removal({}), "ok");
  assert.equal(removal({ target: member }), "active");
  assert.equal(removal({ actor: member }), "forbidden");
  assert.equal(removal({ target: { ...off, organizationId: "orgB" } }), "notfound");
  assert.equal(removal({ targetUid: "a" }), "self");
  assert.equal(removal({ target: { ...off, accessLevel: "admin" }, otherAdmins: 0 }), "lastadmin");
});

const members = [
  { uid: "t", name: "山田", status: "disabled" },
  { uid: "d2", name: "佐藤", status: "disabled" },
  { uid: "x", name: "佐藤" },
  { uid: "a", name: "管理" },
];
test("表示: uid があれば uid で、無ければ同名がいない名前だけを置き換える", () => {
  const r = buildRetired(members);
  assert.equal(nameByUid(r, "t", "山田"), RETIRED_NAME);
  assert.equal(nameByUid(r, "x", "佐藤"), "佐藤");
  assert.equal(nameByUid(r, "other", "山田"), "山田");
  assert.equal(nameByName(r, "山田"), RETIRED_NAME);
  assert.equal(nameByName(r, "佐藤"), "佐藤");
  assert.equal(nameByName(buildRetired([{ uid: "t", name: "山田" }]), "山田"), "山田"); // 復帰すれば元の名前
});

const target = { uid: "t", name: "山田", nameMatch: true };
const dispatch = {
  recordedBy: "山田", createdBy: "別人", dispatcherName: "山田", siteManagerName: "山田",
  history: [{ editedBy: "山田", changedFields: [] }],
  chatMessages: [{ sender: "山田", text: "山田です", reactions: [{ emoji: "👍", users: ["山田", "別人"] }] }],
};
test("匿名化: uid がある項目は uid で書き換え、同名の別人は変えない", () => {
  const p = planRewrite("visit_records", { authorUid: "t", authorName: "山田", deletedBy: "x", deletedByName: "山田" }, target);
  assert.deepEqual(p.patch, { authorName: RETIRED_NAME });
  assert.equal(planRewrite("visit_records", { authorUid: "x", authorName: "山田" }, target), null);
  const info = planRewrite("site_info", { sections: { parking: { confirmedBy: "t", confirmedByName: "山田", verifiedBy: "x", verifiedByName: "別" } } }, target);
  assert.deepEqual(info.patch, { "sections.parking.confirmedByName": RETIRED_NAME });
  const rev = planRewrite("record_revisions", { editedBy: "x", editedByName: "別", before: { authorUid: "t", authorName: "山田" } }, target);
  assert.deepEqual(rev.patch, { "before.authorName": RETIRED_NAME });
});
test("匿名化: 名前だけの項目は完全一致。自由入力の欄と本文は変えない", () => {
  const p = planRewrite("dispatch_records", dispatch, target);
  assert.deepEqual(Object.keys(p.patch).sort(), ["chatMessages", "history", "recordedBy"]);
  assert.equal(p.byName, 4);
  assert.equal(p.patch.chatMessages[0].text, "山田です");
  assert.deepEqual(p.patch.chatMessages[0].reactions[0].users, [RETIRED_NAME, "別人"]);
});
test("匿名化: 同名がいれば名前だけの項目は書き換えず、数える", () => {
  const p = planRewrite("dispatch_records", dispatch, { ...target, nameMatch: false });
  assert.deepEqual(p.patch, {});
  assert.equal(p.skipped, 4);
});
test("匿名化: 再実行しても、同じ箇所は二度書き換えない", () => {
  const first = planRewrite("dispatch_records", dispatch, target);
  assert.equal(planRewrite("dispatch_records", { ...dispatch, ...first.patch }, target), null);
  assert.equal(planRewrite("record_reactions", { uid: "t", name: RETIRED_NAME }, target), null);
});
test("匿名化: 削除の記録のように名前を持たないものには、名前を足さない", () => {
  assert.equal(planRewrite("member_changes", { actorUid: "t", targetUid: "t", field: "removed" }, target), null);
  assert.ok(REWRITE_COLLECTIONS.includes("member_changes"));
});
