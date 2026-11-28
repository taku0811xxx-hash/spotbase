// 招待リンク登録の純粋ロジックの単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isValidTokenFormat, effectiveStatus, canClaim,
  belongsToOrg, buildInviteDoc, buildInvitedUserDoc, parseRegisterInput, parseExpiryDays, isInviteCategory, CLAIM_TIMEOUT_MS,
} from "../../lib/invites.ts";
import { generateInviteToken, hashInviteToken } from "../../lib/inviteToken.ts";
import { checkIpRateLimit, resetIpRateLimitForTest } from "../../lib/rateLimitIp.ts";

const NOW = 1_800_000_000_000;
const base = {
  tokenHash: "h", organizationId: "orgA", organizationName: "A", category: "記者", accessLevel: "member",
  status: "pending", createdAtMs: NOW - 1000, createdBy: "u", expiresAtMs: NOW + 60_000,
};

test("トークン: 43文字のURLセーフ文字・毎回異なる", () => {
  const a = generateInviteToken();
  const b = generateInviteToken();
  assert.ok(isValidTokenFormat(a));
  assert.equal(a.length, 43);
  assert.notEqual(a, b);
});
test("トークン形式: 不正値は拒否", () => {
  for (const t of ["", "short", "a".repeat(44), "a".repeat(42) + "!", null, undefined, 123]) {
    assert.equal(isValidTokenFormat(t), false);
  }
});
test("ハッシュ: SHA-256 hex(64文字)で決定的、トークンそのものは含まない", () => {
  const t = generateInviteToken();
  const h = hashInviteToken(t);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(h, hashInviteToken(t));
  assert.notEqual(h, hashInviteToken(t + "x"));
  assert.ok(!h.includes(t));
  assert.equal(hashInviteToken("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});
test("状態: pending / 期限切れ / 使用済み / 取り消し", () => {
  assert.equal(effectiveStatus(base, NOW), "pending");
  assert.equal(effectiveStatus({ ...base, expiresAtMs: NOW }, NOW), "expired");
  assert.equal(effectiveStatus({ ...base, status: "used" }, NOW), "used");
  assert.equal(effectiveStatus({ ...base, status: "revoked" }, NOW), "revoked");
  // 期限切れでも used/revoked は優先
  assert.equal(effectiveStatus({ ...base, status: "used", expiresAtMs: NOW - 1 }, NOW), "used");
  assert.equal(effectiveStatus({ ...base, status: "revoked", expiresAtMs: NOW - 1 }, NOW), "revoked");
});
test("claiming: 2分以内は処理中(登録不可)、2分超は pending として扱い直す", () => {
  const c = (ago) => ({ ...base, status: "claiming", claimingAtMs: NOW - ago });
  assert.equal(effectiveStatus(c(1000), NOW), "claiming");
  assert.equal(canClaim(c(1000), NOW), false);
  assert.equal(effectiveStatus(c(CLAIM_TIMEOUT_MS - 1), NOW), "claiming");
  assert.equal(effectiveStatus(c(CLAIM_TIMEOUT_MS), NOW), "pending");
  assert.equal(canClaim(c(CLAIM_TIMEOUT_MS + 1), NOW), true);
  // 固着した claiming でも期限切れなら登録不可
  assert.equal(canClaim({ ...c(CLAIM_TIMEOUT_MS + 1), expiresAtMs: NOW - 1 }, NOW), false);
  // claimingAt が無い異常データは固着扱い(pending)
  assert.equal(effectiveStatus({ ...base, status: "claiming" }, NOW), "pending");
});
test("canClaim: pendingのみ可", () => {
  assert.equal(canClaim(base, NOW), true);
  for (const s of ["used", "revoked"]) assert.equal(canClaim({ ...base, status: s }, NOW), false);
  assert.equal(canClaim({ ...base, expiresAtMs: NOW - 1 }, NOW), false);
});
test("組織スコープ: 自組織のみ操作可(他組織・空は不可)", () => {
  assert.equal(belongsToOrg(base, "orgA"), true);
  assert.equal(belongsToOrg(base, "orgB"), false);
  assert.equal(belongsToOrg(base, ""), false);
  assert.equal(belongsToOrg({}, ""), false);
  assert.equal(belongsToOrg({ organizationId: undefined }, "orgA"), false);
});
test("発行入力: 期限は許可値のみ・分類は4種のみ", () => {
  assert.equal(parseExpiryDays(undefined), 7);
  assert.equal(parseExpiryDays(3), 3);
  for (const d of [0, 2, 365, "7", -1, 1.5]) assert.equal(parseExpiryDays(d), null);
  assert.equal(isInviteCategory("記者"), true);
  assert.equal(isInviteCategory("管理"), false);
});
const tok = generateInviteToken();
const ok = { token: tok, email: "a@example.com", password: "12345678", name: "山田" };
test("登録入力: 正常値", () => {
  assert.deepEqual(parseRegisterInput({ ...ok, email: " a@example.com ", name: " 山田 " }), ok);
});
test("登録入力: 不正値は null", () => {
  const bad = [
    null, "x", {}, { ...ok, token: "short" }, { ...ok, email: "nope" }, { ...ok, email: undefined },
    { ...ok, password: "1234567" }, { ...ok, password: "a".repeat(129) }, { ...ok, password: 12345678 },
    { ...ok, name: "" }, { ...ok, name: "   " }, { ...ok, name: "a".repeat(51) },
  ];
  for (const b of bad) assert.equal(parseRegisterInput(b), null, JSON.stringify(b));
  assert.notEqual(parseRegisterInput({ ...ok, password: "a".repeat(128) }), null);
  assert.notEqual(parseRegisterInput({ ...ok, password: "a".repeat(8) }), null);
});
test("登録入力: クライアントが権限・組織を指定しても無視される", () => {
  const r = parseRegisterInput({ ...ok, accessLevel: "admin", organizationId: "orgX", category: "技術" });
  assert.deepEqual(Object.keys(r).sort(), ["email", "name", "password", "token"]);
});
test("IPレート制限: 上限超過で拒否、ウィンドウ経過で復帰、IPごとに独立", () => {
  resetIpRateLimitForTest();
  for (let i = 0; i < 3; i++) assert.equal(checkIpRateLimit("t", "1.1.1.1", 3, 1000, 0), true);
  assert.equal(checkIpRateLimit("t", "1.1.1.1", 3, 1000, 10), false);
  assert.equal(checkIpRateLimit("t", "2.2.2.2", 3, 1000, 10), true);
  assert.equal(checkIpRateLimit("t", "1.1.1.1", 3, 1000, 1000), true);
});

test("発行: createdBy(発行した管理者uid)・組織・member固定が招待に入る", () => {
  const d = buildInviteDoc({ tokenHash: "h", organizationId: "orgA", organizationName: "A", category: "記者",
    createdBy: "adminUid", nowMs: NOW, expiryDays: 7 });
  assert.equal(d.createdBy, "adminUid");
  assert.equal(d.organizationId, "orgA");
  assert.equal(d.accessLevel, "member");
  assert.equal(d.status, "pending");
  assert.equal(d.expiresAtMs, NOW + 7 * 86400000);
  assert.throws(() => buildInviteDoc({ tokenHash: "h", organizationId: "orgA", organizationName: "A",
    category: "記者", createdBy: "", nowMs: NOW, expiryDays: 7 }));
});
test("登録: users に招待の createdBy・組織・分類・member が引き継がれ、入力で上書きできない", () => {
  const inv = { organizationId: "orgA", organizationName: "A", category: "技術", createdBy: "adminUid" };
  const u = buildInvitedUserDoc(inv, { name: "山田", email: "a@example.com", accessLevel: "admin", organizationId: "x", createdBy: "evil" }, new Date(0));
  assert.equal(u.createdBy, "adminUid");
  assert.equal(u.organizationId, "orgA");
  assert.equal(u.category, "技術");
  assert.equal(u.accessLevel, "member");
  assert.equal(u.name, "山田");
});
