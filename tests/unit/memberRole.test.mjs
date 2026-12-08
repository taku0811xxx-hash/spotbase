import { test } from "node:test";
import assert from "node:assert/strict";
import { decideRoleChange, parseAccessLevel } from "../../lib/memberModel.ts";

const admin = { organizationId: "orgA", accessLevel: "admin" };
const member = { organizationId: "orgA", accessLevel: "member" };
const decide = (o) => decideRoleChange({ actor: admin, target: member, next: "admin", otherAdmins: 1, ...o });

test("権限: 管理者は同じ組織のメンバーを変更できる", () => {
  assert.equal(decide({}), "ok");
  assert.equal(decide({ target: admin, next: "member" }), "ok");
  assert.equal(decide({ target: admin, next: "admin" }), "unchanged");
});
test("権限: 管理者でない人・組織なしは変更できない", () => {
  assert.equal(decide({ actor: member }), "forbidden");
  assert.equal(decide({ actor: undefined }), "forbidden");
  assert.equal(decide({ actor: { organizationId: "", accessLevel: "admin" } }), "forbidden");
});
test("権限: 他の組織・存在しない相手は変更できない", () => {
  assert.equal(decide({ target: { organizationId: "orgB", accessLevel: "member" } }), "notfound");
  assert.equal(decide({ target: undefined }), "notfound");
});
test("権限: 最後の管理者は下げられない(自分自身も同じ)", () => {
  assert.equal(decide({ target: admin, next: "member", otherAdmins: 0 }), "lastadmin");
});
test("権限: 許可した値だけ", () => {
  assert.equal(parseAccessLevel("admin"), "admin");
  assert.equal(parseAccessLevel("member"), "member");
  for (const v of ["owner", "Admin", "", null, undefined, 1, ["admin"]]) assert.equal(parseAccessLevel(v), null);
});
