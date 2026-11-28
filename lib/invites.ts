// 招待による組織への参加(pro専用)の純粋ロジック。
// Firebase・node:crypto に依存しない(クライアントからも import でき、単体テストを node --test で直接実行できる)。
// トークン生成・ハッシュ化は lib/inviteToken.ts(サーバー専用)。

export const INVITE_CATEGORIES = ["記者", "技術", "カメラマン", "ディレクター"] as const;
export type InviteCategory = (typeof INVITE_CATEGORIES)[number];

// 発行時に選べる有効期限(日)
export const INVITE_EXPIRY_DAYS = [1, 3, 7, 14, 30] as const;
export const DEFAULT_INVITE_EXPIRY_DAYS = 7;

// アカウント登録(/register)のパスワード長
export const INVITE_PASSWORD_MIN = 8;
export const INVITE_PASSWORD_MAX = 128;
export const INVITE_NAME_MAX = 50;

// 保存される状態。"expired" は保存せず、時刻から導出する。
export type StoredInviteStatus = "pending" | "used" | "revoked";
export type InviteStatus = StoredInviteStatus | "expired";

export type InviteDoc = {
  tokenHash: string;
  email: string; // 招待先(小文字化して保存)
  organizationId: string;
  organizationName: string;
  category: InviteCategory;
  accessLevel: "member"; // 招待で作れるのは member のみ
  status: StoredInviteStatus;
  createdAtMs: number;
  createdBy: string; // 発行した管理者のuid
  expiresAtMs: number;
  usedAtMs?: number;
  usedBy?: string;
  revokedAtMs?: number;
};

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export function isValidTokenFormat(token: unknown): token is string {
  return typeof token === "string" && TOKEN_RE.test(token);
}

// ---- メールアドレス ----
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(v: unknown): v is string {
  return typeof v === "string" && v.length <= 254 && EMAIL_RE.test(v.trim());
}

// 比較用の正規化: 前後の空白を除き、小文字化するだけ(Gmailのドット等の正規化はしない)。
export function normalizeEmail(v: string): string {
  return v.trim().toLowerCase();
}

export function emailsMatch(a: unknown, b: unknown): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = normalizeEmail(a);
  const y = normalizeEmail(b);
  return x.length > 0 && x === y;
}

// 招待先の一部を伏せたヒント(例: a***@gmail.com)
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "***";
  return `${email[0]}***${email.slice(at)}`;
}

// ---- 状態 ----
// 優先順: revoked > used > expired > pending。想定外の保存値は安全側(使えない)に倒す。
export function effectiveStatus(inv: InviteDoc, nowMs: number): InviteStatus {
  if (inv.status === "revoked") return "revoked";
  if (inv.status === "used") return "used";
  if (inv.status !== "pending") return "revoked";
  if (nowMs >= inv.expiresAtMs) return "expired";
  return "pending";
}

export function canClaim(inv: InviteDoc, nowMs: number): boolean {
  return effectiveStatus(inv, nowMs) === "pending";
}

// 管理者が操作(一覧・取り消し)できるのは自組織の招待のみ
export function belongsToOrg(inv: { organizationId?: unknown }, organizationId: string): boolean {
  return (
    typeof organizationId === "string" &&
    organizationId.length > 0 &&
    inv.organizationId === organizationId
  );
}

export function parseExpiryDays(v: unknown): number | null {
  if (v === undefined || v === null) return DEFAULT_INVITE_EXPIRY_DAYS;
  return (INVITE_EXPIRY_DAYS as readonly number[]).includes(v as number) ? (v as number) : null;
}

export function isInviteCategory(v: unknown): v is InviteCategory {
  return typeof v === "string" && (INVITE_CATEGORIES as readonly string[]).includes(v);
}

// 画面表示用(登録フォームのクライアント検証)
export function passwordProblem(password: string): string | null {
  if (password.length < INVITE_PASSWORD_MIN) return `パスワードは${INVITE_PASSWORD_MIN}文字以上にしてください`;
  if (password.length > INVITE_PASSWORD_MAX) return `パスワードは${INVITE_PASSWORD_MAX}文字以内にしてください`;
  return null;
}

// ---- 招待の組み立て ----
// 組織・権限・発行者はサーバー側の値だけから決める(クライアント入力は category / email / 期限のみ)。
export function buildInviteDoc(args: {
  tokenHash: string;
  email: string;
  organizationId: string;
  organizationName: string;
  category: InviteCategory;
  createdBy: string;
  nowMs: number;
  expiryDays: number;
}): InviteDoc {
  if (!args.createdBy) throw new Error("createdBy is required");
  if (!isValidEmail(args.email)) throw new Error("invalid email");
  return {
    tokenHash: args.tokenHash,
    email: normalizeEmail(args.email),
    organizationId: args.organizationId,
    organizationName: args.organizationName,
    category: args.category,
    accessLevel: "member",
    status: "pending",
    createdAtMs: args.nowMs,
    createdBy: args.createdBy,
    expiresAtMs: args.nowMs + args.expiryDays * 24 * 60 * 60 * 1000,
  };
}

// ---- 参加(accept)の判定 ----
export type AcceptContext = {
  invite: InviteDoc | undefined;
  accountEmail: string | undefined | null; // 認証済みアカウントのメール(Admin SDK getUser)
  emailVerified: boolean; // Admin SDK getUser の emailVerified(トークンの古い値は使わない)
  userDocExists: boolean; // すでに users/{uid} がある=組織に属している
  nowMs: number;
};

// 失敗の理由は呼び出し側に返さない(汎用メッセージにするため、真偽だけ)。
export function canAccept(ctx: AcceptContext): boolean {
  const { invite } = ctx;
  if (!invite) return false;
  if (!ctx.emailVerified) return false;
  if (ctx.userDocExists) return false;
  if (!canClaim(invite, ctx.nowMs)) return false;
  if (!emailsMatch(ctx.accountEmail, invite.email)) return false;
  if (invite.accessLevel !== "member") return false;
  if (typeof invite.organizationId !== "string" || invite.organizationId.trim() === "") return false;
  return true;
}

// 参加で作る users ドキュメント。組織・分類・権限・発行者は招待から決め、
// 表示名とメールは認証済みアカウントから取る。リクエストの入力は一切受け取らない。
export function buildInvitedUserDoc(
  inv: Pick<InviteDoc, "organizationId" | "organizationName" | "category" | "createdBy">,
  account: { displayName?: string | null; email: string },
  now: Date
) {
  const fallback = account.email.split("@")[0] || "メンバー";
  const name = (account.displayName ?? "").trim().slice(0, INVITE_NAME_MAX) || fallback.slice(0, INVITE_NAME_MAX);
  return {
    name,
    email: account.email,
    organizationId: inv.organizationId,
    organizationName: inv.organizationName,
    category: inv.category,
    accessLevel: "member" as const,
    createdAt: now,
    createdBy: inv.createdBy, // 招待を発行した管理者のuid
  };
}

// ---- 戻り先・貼り付けURLの検証(外部サイトへ移動させない) ----
// 登録・ログイン後の戻り先は、このサイト内の /join/<トークン> だけを許可する。
export function isSafeJoinReturnPath(p: unknown): p is string {
  return typeof p === "string" && /^\/join\/[A-Za-z0-9_-]{43}$/.test(p);
}

// 待機画面の貼り付け欄: 「/join/<トークン> のURL」または「トークンそのもの」からトークンを取り出す。
// URLのホストは見ず(取り出すのはトークンだけ)、移動先は呼び出し側が常にサイト内の /join/<トークン> に組み立てる。
export function extractInviteToken(input: string): string | null {
  const s = input.trim();
  if (isValidTokenFormat(s)) return s;
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const m = /^\/join\/([A-Za-z0-9_-]{43})\/?$/.exec(url.pathname);
  return m ? m[1] : null;
}
