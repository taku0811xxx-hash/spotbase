// 記録の読み取りAPIが返す内容と権限。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canReadRecord, changeVersion, MAX_COPY_CHOICES, recordTitles } from "../../lib/recordView.ts";

const member = { uid: "m", organizationId: "o", isAdmin: false };
const author = { ...member, uid: "a" };
const admin = { ...member, uid: "x", isAdmin: true };
const outsider = { uid: "a", organizationId: "p", isAdmin: true };
const doc = (id, over = {}) => ({ id, data: {
  organizationId: "o", authorUid: "a", visibility: "org", deletedAt: null, visitDate: "2026-01-01", kind: "news",
  productionName: "作品", authorName: "記録者", authorJobType: "職種",
  common: { memo: "本文の秘密" }, typeFields: { pressContact: "窓口の秘密" }, contacts: [{ name: "連絡先の秘密" }],
  schedule: [{ time: "09:00", text: "行程の秘密" }], photos: [{ path: "写真の秘密" }], drawings: [], ...over } });

test("一覧: タイトル行の項目だけを返し、詳細の項目は返さない", () => {
  const [row] = recordTitles([doc("1")], member);
  assert.deepEqual(Object.keys(row).sort(),
    ["authorJobType", "authorName", "id", "kind", "mine", "productionId", "productionName", "secret", "visitDate"]);
  assert.equal(JSON.stringify(row).includes("の秘密"), false);
});
test("コピーの選択肢: 秘匿は本人と管理者だけ。削除と他組織は出ない。新しい順", () => {
  const docs = [doc("old"), doc("secret", { visibility: "secret", visitDate: "2026-02-01" }),
    doc("gone", { deletedAt: 1 })];
  const ids = (who) => recordTitles(docs, who).map((r) => r.id);
  assert.deepEqual(ids(member), ["old"]);
  assert.deepEqual(ids(author), ["secret", "old"]);
  assert.deepEqual(ids(admin), ["secret", "old"]);
  assert.deepEqual(ids(outsider), []);
  assert.equal(recordTitles(docs, admin)[0].secret, true);
  assert.equal(canReadRecord(docs[1].data, member), false);
  assert.equal(MAX_COPY_CHOICES, 30);
});
test("変更判定: 別の組織には見えず、他人の秘匿の更新は一般の利用者に伝わらない", () => {
  const changes = { organizationId: "o", openAt: 10, ownAt: { a: 20 } };
  assert.equal(changeVersion(changes, outsider), 0);
  assert.equal(changeVersion(changes, { ...member, organizationId: "" }), 0);
  assert.equal(changeVersion(changes, member), 10);
  assert.equal(changeVersion(changes, author), 20);
  assert.equal(changeVersion(changes, admin), 20);
  assert.equal(changeVersion(undefined, admin), 0);
});
test("API: 読み取りは認証し、組織は認証済みプロフィールから決める", () => {
  for (const f of ["route.ts", "[recordId]/route.ts", "changes/route.ts"]) {
    const src = readFileSync(`app/api/records/${f}`, "utf8");
    assert.match(src, /export async function GET[\s\S]*?verifyRequest\(req/, f);
    assert.match(src, /viewerOf\(auth\)/, f);
    assert.doesNotMatch(src, /searchParams\.get\("organizationId"\)/, f);
  }
});
