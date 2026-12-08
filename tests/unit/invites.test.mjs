// メンバー招待の純粋ロジックの単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isValidEmail, normalizeEmail, emailsMatch, validateInvitationInput, parseMemberName, effectiveStatus,
  belongsToOrg, isAlreadyMember, canSendNow, needsPasswordMail, buildInvitation, canAccept,
  buildInvitedUserDoc, invitationGuide, INVITATION_DAYS, RESEND_INTERVAL_MS,
} from "../../lib/invites.ts";

const NOW = 1_800_000_000_000;
const JOBS = ["記者", "カメラマン"];
const args = {
  email: " Invitee@Example.COM ", category: "記者", accessLevel: "member",
  organizationId: "orgA", organizationName: "A社", invitedBy: "admin1", nowMs: NOW,
};
const inv = buildInvitation(args);
const ok = { invitation: inv, accountEmail: "invitee@example.com", emailVerified: true, userDocExists: false, nowMs: NOW };

test("メールの正規化: 大文字・小文字と前後の空白", () => {
  assert.equal(normalizeEmail("  A.B@Example.COM "), "a.b@example.com");
  assert.equal(emailsMatch("A@x.jp ", "a@X.JP"), true);
  assert.equal(emailsMatch("", ""), false);
  assert.equal(emailsMatch(undefined, "a@x.jp"), false);
});

test("招待の検証: メールの形式・職種・権限", () => {
  const good = { email: " A@x.jp ", category: "記者", accessLevel: "admin" };
  assert.deepEqual(validateInvitationInput(good, JOBS), { ok: true, email: "a@x.jp", category: "記者", accessLevel: "admin" });
  for (const bad of [
    { email: "nope" }, { email: `${"a".repeat(250)}@x.jp` }, { email: 1 },
    { category: "社長" }, { category: undefined }, { accessLevel: "owner" }, { accessLevel: undefined },
  ]) {
    assert.equal(validateInvitationInput({ ...good, ...bad }, JOBS).ok, false, JSON.stringify(bad));
  }
  assert.equal(isValidEmail("a@b.co"), true);
});

test("すでにその組織のメンバーは招待できない。別の組織は拒否しない", () => {
  assert.equal(isAlreadyMember({ organizationId: "orgA" }, "orgA"), true);
  assert.equal(isAlreadyMember({ organizationId: "orgB" }, "orgA"), false);
  assert.equal(isAlreadyMember(undefined, "orgA"), false);
  assert.equal(belongsToOrg({ organizationId: "" }, ""), false);
});

test("重複: 保留中は更新(作成日時と送信回数を引き継ぎ、期限を延ばす)。取り消し後は作り直す", () => {
  assert.equal(inv.email, "invitee@example.com");
  assert.equal(inv.expiresAtMs, NOW + INVITATION_DAYS * 86_400_000);
  const existing = { ...inv, sendCount: 2, lastSentAtMs: NOW };
  const again = buildInvitation({ ...args, category: "カメラマン", nowMs: NOW + 1000, existing });
  assert.deepEqual([again.createdAtMs, again.sendCount, again.category], [NOW, 2, "カメラマン"]);
  assert.equal(again.expiresAtMs, inv.expiresAtMs + 1000);
  const fresh = buildInvitation({ ...args, nowMs: NOW + 1000, existing: { ...existing, status: "revoked" } });
  assert.deepEqual([fresh.createdAtMs, fresh.sendCount, fresh.status], [NOW + 1000, 0, "pending"]);
  assert.throws(() => buildInvitation({ ...args, organizationId: "" }));
});

test("再送の間隔と、パスワードのメールを送る相手", () => {
  assert.equal(canSendNow(undefined, NOW), true);
  assert.equal(canSendNow(NOW, NOW + RESEND_INTERVAL_MS - 1), false);
  assert.equal(canSendNow(NOW, NOW + RESEND_INTERVAL_MS), true);
  const ours = { customClaims: { sbInvited: true }, emailVerified: false };
  assert.equal(needsPasswordMail(ours), true);
  assert.equal(needsPasswordMail({ ...ours, emailVerified: true }), false); // 設定済み
  assert.equal(needsPasswordMail({ ...ours, disabled: true }), false);
  assert.equal(needsPasswordMail({ emailVerified: false }), false); // 本人が作ったアカウント
});

test("参加の判定: 一致する場合だけ通す", () => {
  assert.equal(canAccept(ok), true);
  assert.equal(canAccept({ ...ok, accountEmail: "INVITEE@example.com" }), true);
  for (const bad of [
    { invitation: undefined }, { emailVerified: false }, { userDocExists: true },
    { accountEmail: "other@example.com" }, { accountEmail: undefined },
    { nowMs: inv.expiresAtMs }, { invitation: { ...inv, status: "revoked" } },
    { invitation: { ...inv, status: "accepted" } }, { invitation: { ...inv, status: "???" } },
    { invitation: { ...inv, accessLevel: "owner" } }, { invitation: { ...inv, organizationId: " " } },
  ]) {
    assert.equal(canAccept({ ...ok, ...bad }), false, JSON.stringify(bad));
  }
  assert.equal(effectiveStatus(inv, inv.expiresAtMs), "expired");
});

test("二重の使用の防止: 承認済みになった招待は、別のアカウントでも使えない", () => {
  const used = { ...inv, status: "accepted" };
  assert.equal(canAccept({ ...ok, invitation: used }), false);
});

test("参加で作る users: 組織・職種・権限は招待から。名前だけが入力", () => {
  const u = buildInvitedUserDoc({ ...inv, accessLevel: "admin" }, "山田", "invitee@example.com", new Date(0));
  assert.deepEqual(u, {
    name: "山田", email: "invitee@example.com", organizationId: "orgA", organizationName: "A社",
    category: "記者", accessLevel: "admin", createdAt: new Date(0), createdBy: "admin1",
  });
  assert.equal(parseMemberName("  山田 "), "山田");
  for (const bad of ["", "   ", "あ".repeat(51), 1, undefined]) assert.equal(parseMemberName(bad), null);
});

test("案内文: URLと宛先を含み、秘密の値を含まない", () => {
  const text = invitationGuide("https://app.example.com", "a@x.jp");
  assert.match(text, /https:\/\/app\.example\.com\/login/);
  assert.match(text, /a@x\.jp/);
  assert.doesNotMatch(text, /oobCode|token/i);
});
