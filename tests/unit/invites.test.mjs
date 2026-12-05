// 招待による参加の純粋ロジックの単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isValidTokenFormat, effectiveStatus, canClaim, belongsToOrg, buildInviteDoc, buildInvitedUserDoc,
  parseExpiryDays, isInviteCategory, normalizeEmail, emailsMatch, maskEmail, isValidEmail, canAccept,
  isSafeJoinReturnPath, extractInviteToken, passwordProblem,
} from "../../lib/invites.ts";
import { generateInviteToken, hashInviteToken } from "../../lib/inviteToken.ts";
import { checkIpRateLimit, resetIpRateLimitForTest } from "../../lib/rateLimitIp.ts";

const NOW = 1_800_000_000_000;
const base = {
  tokenHash: "h", email: "invitee@example.com", organizationId: "orgA", organizationName: "A", category: "記者",
  accessLevel: "member", status: "pending", createdAtMs: NOW - 1000, createdBy: "adminUid", expiresAtMs: NOW + 60_000,
};
const okCtx = { invite: base, accountEmail: "invitee@example.com", emailVerified: true, userDocExists: false, nowMs: NOW };

test("トークン: 43文字のURLセーフ文字・毎回異なる・形式不正は拒否", () => {
  const a = generateInviteToken();
  assert.ok(isValidTokenFormat(a));
  assert.equal(a.length, 43);
  assert.notEqual(a, generateInviteToken());
  for (const t of ["", "short", "a".repeat(44), "a".repeat(42) + "!", null, undefined, 123]) {
    assert.equal(isValidTokenFormat(t), false);
  }
});
test("ハッシュ: SHA-256 hex・決定的・トークンを含まない", () => {
  const t = generateInviteToken();
  const h = hashInviteToken(t);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(h, hashInviteToken(t));
  assert.ok(!h.includes(t));
  assert.equal(hashInviteToken("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});
test("メール: 小文字化・空白除去で比較(Gmailのドットは正規化しない)", () => {
  assert.equal(normalizeEmail("  A.B@Example.COM "), "a.b@example.com");
  assert.equal(emailsMatch("Invitee@Example.com", " invitee@example.com "), true);
  assert.equal(emailsMatch("a.b@gmail.com", "ab@gmail.com"), false);
  assert.equal(emailsMatch("a@x.com", "b@x.com"), false);
  for (const v of [null, undefined, "", 1]) {
    assert.equal(emailsMatch(v, "a@x.com"), false);
    assert.equal(emailsMatch(v, v), false);
  }
  assert.equal(isValidEmail("a@b.co"), true);
  for (const v of ["a", "a@b", "a b@c.com", "", null, "a@b.com" + "x".repeat(260)]) assert.equal(isValidEmail(v), false);
});
test("メールのヒント: 先頭1文字と@以降だけ見せる", () => {
  assert.equal(maskEmail("alice@gmail.com"), "a***@gmail.com");
  assert.equal(maskEmail("x@y.jp"), "x***@y.jp");
  assert.equal(maskEmail("@y.jp"), "***");
  assert.equal(maskEmail("nomail"), "***");
  assert.ok(!maskEmail("alice@gmail.com").includes("lice"));
});
test("状態: pending / 期限切れ / 使用済み / 取り消し(使用済み・取り消しは期限より優先)", () => {
  assert.equal(effectiveStatus(base, NOW), "pending");
  assert.equal(effectiveStatus({ ...base, expiresAtMs: NOW }, NOW), "expired");
  assert.equal(effectiveStatus({ ...base, status: "used" }, NOW), "used");
  assert.equal(effectiveStatus({ ...base, status: "revoked" }, NOW), "revoked");
  assert.equal(effectiveStatus({ ...base, status: "used", expiresAtMs: NOW - 1 }, NOW), "used");
  assert.equal(effectiveStatus({ ...base, status: "revoked", expiresAtMs: NOW - 1 }, NOW), "revoked");
  // 廃止した claiming など想定外の値は使えない側に倒す
  assert.equal(effectiveStatus({ ...base, status: "claiming" }, NOW), "revoked");
  assert.equal(canClaim(base, NOW), true);
  assert.equal(canClaim({ ...base, status: "claiming" }, NOW), false);
});
test("組織スコープ: 自組織のみ操作可(他組織・空は不可)", () => {
  assert.equal(belongsToOrg(base, "orgA"), true);
  assert.equal(belongsToOrg(base, "orgB"), false);
  assert.equal(belongsToOrg(base, ""), false);
  assert.equal(belongsToOrg({}, ""), false);
  assert.equal(belongsToOrg({ organizationId: undefined }, "orgA"), false);
});
test("発行入力: 期限は許可値のみ・職種は会社の一覧のみ", () => {
  assert.equal(parseExpiryDays(undefined), 7);
  assert.equal(parseExpiryDays(3), 3);
  for (const d of [0, 2, 365, "7", -1, 1.5]) assert.equal(parseExpiryDays(d), null);
  assert.equal(isInviteCategory("音声", ["音声", "照明"]), true);
  assert.equal(isInviteCategory("管理", ["音声", "照明"]), false);
  assert.equal(isInviteCategory(1, ["音声"]), false);
});
test("発行: メールは小文字化して保存・createdBy・組織・member固定、メール不正や createdBy 空は拒否", () => {
  const d = buildInviteDoc({ tokenHash: "h", email: " Invitee@Example.COM ", organizationId: "orgA", organizationName: "A",
    category: "記者", createdBy: "adminUid", nowMs: NOW, expiryDays: 7 });
  assert.equal(d.email, "invitee@example.com");
  assert.equal(d.createdBy, "adminUid");
  assert.equal(d.accessLevel, "member");
  assert.equal(d.status, "pending");
  assert.equal(d.expiresAtMs, NOW + 7 * 86400000);
  const args = { tokenHash: "h", email: "a@b.co", organizationId: "orgA", organizationName: "A", category: "記者", createdBy: "u", nowMs: NOW, expiryDays: 7 };
  assert.throws(() => buildInviteDoc({ ...args, createdBy: "" }));
  assert.throws(() => buildInviteDoc({ ...args, email: "nope" }));
});
test("参加の判定: 正常系", () => {
  assert.equal(canAccept(okCtx), true);
  assert.equal(canAccept({ ...okCtx, accountEmail: "INVITEE@example.com" }), true); // 大文字小文字は区別しない
});
test("参加の判定: 各条件が欠けると拒否", () => {
  const ng = (patch) => assert.equal(canAccept({ ...okCtx, ...patch }), false, JSON.stringify(patch));
  ng({ invite: undefined });
  ng({ emailVerified: false });
  ng({ userDocExists: true }); // すでに組織に所属(1人1組織)
  ng({ accountEmail: "other@example.com" });
  ng({ accountEmail: undefined });
  ng({ accountEmail: null });
  ng({ invite: { ...base, status: "used" } });
  ng({ invite: { ...base, status: "revoked" } });
  ng({ invite: { ...base, expiresAtMs: NOW } });
  ng({ invite: { ...base, accessLevel: "admin" } }); // member 以外は参加させない
  ng({ invite: { ...base, organizationId: "" } });
  ng({ invite: { ...base, organizationId: "  " } });
  ng({ invite: { ...base, organizationId: undefined } });
});
test("参加で作る users: 組織・分類・member・createdBy は招待から、名前とメールはアカウントから。入力で上書きできない", () => {
  const inv = { organizationId: "orgA", organizationName: "A", category: "技術", createdBy: "adminUid" };
  const evil = { displayName: "山田", email: "a@example.com", accessLevel: "admin", organizationId: "orgX", category: "記者", createdBy: "evil" };
  const u = buildInvitedUserDoc(inv, evil, new Date(0));
  assert.equal(u.organizationId, "orgA");
  assert.equal(u.organizationName, "A");
  assert.equal(u.category, "技術");
  assert.equal(u.accessLevel, "member");
  assert.equal(u.createdBy, "adminUid");
  assert.equal(u.name, "山田");
  assert.equal(u.email, "a@example.com");
  assert.deepEqual(Object.keys(u).sort(), ["accessLevel", "category", "createdAt", "createdBy", "email", "name", "organizationId", "organizationName"]);
});
test("参加で作る users: 表示名が空ならメールのローカル部、長すぎれば50文字に切る", () => {
  const inv = { organizationId: "orgA", organizationName: "A", category: "記者", createdBy: "u" };
  assert.equal(buildInvitedUserDoc(inv, { displayName: "", email: "taro@example.com" }, new Date(0)).name, "taro");
  assert.equal(buildInvitedUserDoc(inv, { displayName: null, email: "taro@example.com" }, new Date(0)).name, "taro");
  assert.equal(buildInvitedUserDoc(inv, { displayName: "あ".repeat(80), email: "t@e.com" }, new Date(0)).name.length, 50);
});
const T = generateInviteToken();
test("戻り先: サイト内の /join/<トークン> だけ許可(外部URL・他パス・細工は拒否)", () => {
  assert.equal(isSafeJoinReturnPath(`/join/${T}`), true);
  for (const p of [
    null, undefined, "", "/", "/admin/users", `/join/${T}/x`, `/join/${T}?x=1`, `/join/${T}#a`, `//evil.com/join/${T}`,
    `https://evil.com/join/${T}`, `/join/${T}/../..`, `/join//evil.com`, `\\join\\${T}`, "/join/short", `/join/${T}\n`,
    `/join/${T.slice(0, 42)}!`, "javascript:alert(1)",
  ]) assert.equal(isSafeJoinReturnPath(p), false, String(p));
});
test("貼り付け: トークンそのもの/ /join/<トークン> のURLだけ受け付け、取り出すのはトークンのみ", () => {
  assert.equal(extractInviteToken(T), T);
  assert.equal(extractInviteToken(`  ${T}  `), T);
  assert.equal(extractInviteToken(`https://spotbase.example.com/join/${T}`), T);
  assert.equal(extractInviteToken(`http://localhost:3000/join/${T}/`), T);
  for (const s of ["", "hello", "https://evil.com/", `https://evil.com/other/${T}`, `javascript:alert(1)//join/${T}`,
    `ftp://x.com/join/${T}`, `https://x.com/join/${T}/extra`, `https://x.com/join/short`, `/join/${T}`, T + "x"]) {
    assert.equal(extractInviteToken(s), null, s);
  }
});
test("パスワード(登録画面): 8〜128文字", () => {
  assert.equal(passwordProblem("1234567") !== null, true);
  assert.equal(passwordProblem("12345678"), null);
  assert.equal(passwordProblem("a".repeat(128)), null);
  assert.equal(passwordProblem("a".repeat(129)) !== null, true);
});
test("IPレート制限: 上限超過で拒否、ウィンドウ経過で復帰、IPごとに独立", () => {
  resetIpRateLimitForTest();
  for (let i = 0; i < 3; i++) assert.equal(checkIpRateLimit("t", "1.1.1.1", 3, 1000, 0), true);
  assert.equal(checkIpRateLimit("t", "1.1.1.1", 3, 1000, 10), false);
  assert.equal(checkIpRateLimit("t", "2.2.2.2", 3, 1000, 10), true);
  assert.equal(checkIpRateLimit("t", "1.1.1.1", 3, 1000, 1000), true);
});
