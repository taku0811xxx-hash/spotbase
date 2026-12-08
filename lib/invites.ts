// メンバー招待(pro専用)の純粋ロジック。
// Firebase・node:crypto に依存しない(クライアントからも import でき、単体テストを node --test で直接実行できる)。

export const INVITATION_DAYS = 7;
export const INVITE_NAME_MAX = 50;
// 同じ招待への送信は、この間隔を空ける(連打・大量送信の防止)
export const RESEND_INTERVAL_MS = 60_000;
// 招待の作成と再送の合計の上限(管理者ごと・1時間)
export const INVITE_SEND_LIMIT = { key: "invite-send", limit: 20, windowMs: 60 * 60_000 };

export const ACCESS_LEVELS = ["member", "admin"] as const;
export type InviteAccessLevel = (typeof ACCESS_LEVELS)[number];

// 保存される状態。"expired" は保存せず、時刻から導出する。
export type StoredInviteStatus = "pending" | "accepted" | "revoked";
export type InviteStatus = StoredInviteStatus | "expired";

export type InvitationDoc = {
  email: string; // 小文字に正規化して保存
  organizationId: string;
  organizationName: string;
  category: string;
  accessLevel: InviteAccessLevel;
  invitedBy: string; // 招待した管理者のuid
  createdAtMs: number;
  expiresAtMs: number;
  status: StoredInviteStatus;
  lastAttemptAtMs: number; // 最後に招待・再送を受け付けた時刻(間隔の制限用)
  lastSentAtMs: number | null; // 最後にメールを送った時刻(送っていなければ null)
  sendCount: number;
  acceptedAtMs?: number;
  acceptedBy?: string;
  revokedAtMs?: number;
};

// ---- メールアドレス ----
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(v: unknown): v is string {
  return typeof v === "string" && v.trim().length <= 254 && EMAIL_RE.test(v.trim());
}

// 前後の空白を除き、小文字化するだけ(Gmailのドット等の正規化はしない)。
export function normalizeEmail(v: string): string {
  return v.trim().toLowerCase();
}

export function emailsMatch(a: unknown, b: unknown): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = normalizeEmail(a);
  return x.length > 0 && x === normalizeEmail(b);
}

// ---- 入力の検証 ----
export function validateInvitationInput(
  body: { email?: unknown; category?: unknown; accessLevel?: unknown },
  jobTypes: readonly string[]
): { ok: true; email: string; category: string; accessLevel: InviteAccessLevel } | { ok: false; error: string } {
  if (!isValidEmail(body.email)) return { ok: false, error: "メールアドレスが正しくありません" };
  if (typeof body.category !== "string" || !jobTypes.includes(body.category)) {
    return { ok: false, error: "職種が正しくありません" };
  }
  if (!(ACCESS_LEVELS as readonly unknown[]).includes(body.accessLevel)) {
    return { ok: false, error: "権限が正しくありません" };
  }
  return {
    ok: true,
    email: normalizeEmail(body.email),
    category: body.category,
    accessLevel: body.accessLevel as InviteAccessLevel,
  };
}

export function parseMemberName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const name = v.trim();
  return name.length > 0 && name.length <= INVITE_NAME_MAX ? name : null;
}

// ---- 状態 ----
// 想定外の保存値は安全側(使えない)に倒す。
export function effectiveStatus(inv: InvitationDoc, nowMs: number): InviteStatus {
  if (inv.status === "accepted") return "accepted";
  if (inv.status !== "pending") return "revoked";
  return nowMs < inv.expiresAtMs ? "pending" : "expired";
}

// 管理者が操作できるのは自組織の招待のみ
export function belongsToOrg(inv: { organizationId?: unknown }, organizationId: string): boolean {
  return typeof organizationId === "string" && organizationId.length > 0 && inv.organizationId === organizationId;
}

// その組織のメンバーなら招待できない(別の組織の所属はここでは拒否しない=管理者に知らせない)
export function isAlreadyMember(userDoc: { organizationId?: unknown } | undefined, organizationId: string): boolean {
  return !!userDoc && belongsToOrg(userDoc, organizationId);
}

export function canSendNow(lastAttemptAtMs: number | undefined, nowMs: number): boolean {
  return !lastAttemptAtMs || nowMs - lastAttemptAtMs >= RESEND_INTERVAL_MS;
}

// 招待で作ったアカウントに付ける目印(Auth のカスタムクレーム)。
// 最終ログイン日時は作成しただけで入ることがあるため、判定に使わない。
export const INVITE_ACCOUNT_CLAIM = "sbInvited";

// 招待で作り、まだメールの確認(=パスワードの設定)が済んでいないアカウントにだけ送る。
// 本人が自分で作ったアカウント(ここトレ！など)には送らない。
export function needsPasswordMail(account: {
  customClaims?: Record<string, unknown>;
  emailVerified?: boolean;
  disabled?: boolean;
}): boolean {
  return !account.disabled && !account.emailVerified && account.customClaims?.[INVITE_ACCOUNT_CLAIM] === true;
}

// ---- 招待の組み立て ----
// 組織・招待した人はサーバー側の値だけから決める。同じ組織・メールの招待は1件で、保留中なら更新する。
export function buildInvitation(args: {
  email: string;
  category: string;
  accessLevel: InviteAccessLevel;
  organizationId: string;
  organizationName: string;
  invitedBy: string;
  nowMs: number;
  existing?: InvitationDoc;
}): InvitationDoc {
  if (!args.invitedBy || !args.organizationId) throw new Error("invitedBy and organizationId are required");
  const keep = args.existing?.status === "pending" ? args.existing : undefined;
  return {
    email: normalizeEmail(args.email),
    organizationId: args.organizationId,
    organizationName: args.organizationName,
    category: args.category,
    accessLevel: args.accessLevel,
    invitedBy: args.invitedBy,
    createdAtMs: keep?.createdAtMs ?? args.nowMs,
    expiresAtMs: args.nowMs + INVITATION_DAYS * 86_400_000,
    status: "pending",
    lastAttemptAtMs: args.nowMs,
    lastSentAtMs: keep?.lastSentAtMs ?? null,
    sendCount: keep?.sendCount ?? 0,
  };
}

// ---- 参加の判定 ----
export type AcceptContext = {
  invitation: InvitationDoc | undefined;
  accountEmail: string | undefined | null; // Admin SDK getUser のメール
  emailVerified: boolean; // Admin SDK getUser の値(トークンの古い値は使わない)
  userDocExists: boolean; // すでに users/{uid} がある=組織に属している(1人1組織)
  nowMs: number;
};

export function canAccept(ctx: AcceptContext): boolean {
  const inv = ctx.invitation;
  if (!inv || !ctx.emailVerified || ctx.userDocExists) return false;
  if (effectiveStatus(inv, ctx.nowMs) !== "pending") return false;
  if (!emailsMatch(ctx.accountEmail, inv.email)) return false;
  if (!(ACCESS_LEVELS as readonly string[]).includes(inv.accessLevel)) return false;
  return typeof inv.organizationId === "string" && inv.organizationId.trim() !== "";
}

// 参加で作る users ドキュメント。組織・職種・権限は招待の値だけ。本人の入力は名前だけ。
export function buildInvitedUserDoc(inv: InvitationDoc, name: string, email: string, now: Date) {
  return {
    name,
    email,
    organizationId: inv.organizationId,
    organizationName: inv.organizationName,
    category: inv.category,
    accessLevel: inv.accessLevel,
    createdAt: now,
    createdBy: inv.invitedBy,
  };
}

// 管理者がコピーして本人に送る案内文。秘密の値(パスワード・トークン)は含めない。
export function invitationGuide(appUrl: string, email: string): string {
  return [
    "SpotBase に招待しました。",
    "",
    `アプリ: ${appUrl}/login`,
    `ログインに使うメールアドレス: ${email}`,
    "",
    "手順:",
    "1. 初めての方は、届いたメールのリンクからパスワードを設定してください。",
    "2. 上のアドレスを開いて、このメールアドレスでログインしてください。",
    "3. 「招待が届いています」の画面で名前を入力し、「参加する」を押してください。",
    "",
    "メールが届かない場合や、パスワードが分からない場合は、ログイン画面の「パスワードをお忘れの方はこちら」から、このメールアドレスでパスワードを再設定してください(迷惑メールフォルダもご確認ください)。",
  ].join("\n");
}
