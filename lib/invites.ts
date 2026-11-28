// 招待リンクによるユーザー登録(pro専用)の純粋ロジック。
// Firebase等に依存しない(単体テストを node --test で直接実行するため)。

export const INVITE_CATEGORIES = ["記者", "技術", "カメラマン", "ディレクター"] as const;
export type InviteCategory = (typeof INVITE_CATEGORIES)[number];

// 発行時に選べる有効期限(日)
export const INVITE_EXPIRY_DAYS = [1, 3, 7, 14, 30] as const;
export const DEFAULT_INVITE_EXPIRY_DAYS = 7;

// claiming(登録処理中)がこの時間を超えたら、サーバー停止等で固着したとみなし pending に戻す
export const CLAIM_TIMEOUT_MS = 2 * 60 * 1000;

export const INVITE_PASSWORD_MIN = 8;
export const INVITE_PASSWORD_MAX = 128;
export const INVITE_NAME_MAX = 50;

// 保存される状態。"expired" は保存せず、時刻から導出する。
export type StoredInviteStatus = "pending" | "claiming" | "used" | "revoked";
export type InviteStatus = StoredInviteStatus | "expired";

export type InviteDoc = {
  tokenHash: string;
  organizationId: string;
  organizationName: string;
  category: InviteCategory;
  accessLevel: "member"; // 招待で作れるのは member のみ
  status: StoredInviteStatus;
  createdAtMs: number;
  createdBy: string;
  expiresAtMs: number;
  claimingAtMs?: number;
  usedAtMs?: number;
  usedBy?: string;
  revokedAtMs?: number;
};

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export function isValidTokenFormat(token: unknown): token is string {
  return typeof token === "string" && TOKEN_RE.test(token);
}

// 表示・判定用の実効ステータス。
// 優先順: revoked > used > claiming(2分以内) > expired > pending
// 2分を超えた claiming は pending として扱い直す(期限切れなら expired)。
export function effectiveStatus(inv: InviteDoc, nowMs: number): InviteStatus {
  if (inv.status === "revoked") return "revoked";
  if (inv.status === "used") return "used";
  if (inv.status === "claiming") {
    const at = inv.claimingAtMs ?? 0;
    if (nowMs - at < CLAIM_TIMEOUT_MS) return "claiming";
  }
  if (nowMs >= inv.expiresAtMs) return "expired";
  return "pending";
}

// 登録のために claiming へ進めてよいか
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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type RegisterInput = { token: string; email: string; password: string; name: string };

// 登録リクエストの入力検証。失敗時は理由を返さず null(呼び出し側は汎用エラーにする)。
export function parseRegisterInput(body: unknown): RegisterInput | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const { token, email, password, name } = b;
  if (!isValidTokenFormat(token)) return null;
  if (typeof email !== "string" || email.length > 254 || !EMAIL_RE.test(email.trim())) return null;
  if (
    typeof password !== "string" ||
    password.length < INVITE_PASSWORD_MIN ||
    password.length > INVITE_PASSWORD_MAX
  ) {
    return null;
  }
  if (typeof name !== "string") return null;
  const n = name.trim();
  if (n.length < 1 || n.length > INVITE_NAME_MAX) return null;
  return { token, email: email.trim(), password, name: n };
}

// 画面表示用(フォームのクライアント検証でも使う)
export function passwordProblem(password: string): string | null {
  if (password.length < INVITE_PASSWORD_MIN) return `パスワードは${INVITE_PASSWORD_MIN}文字以上にしてください`;
  if (password.length > INVITE_PASSWORD_MAX) return `パスワードは${INVITE_PASSWORD_MAX}文字以内にしてください`;
  return null;
}

// 招待ドキュメントの組み立て。組織・権限・発行者はサーバー側の値だけから決める。
export function buildInviteDoc(args: {
  tokenHash: string;
  organizationId: string;
  organizationName: string;
  category: InviteCategory;
  createdBy: string; // 発行した管理者のuid
  nowMs: number;
  expiryDays: number;
}): InviteDoc {
  if (!args.createdBy) throw new Error("createdBy is required");
  return {
    tokenHash: args.tokenHash,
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

// 招待登録で作る users ドキュメント。組織・分類・権限・発行者は招待から引き継ぐ。
export function buildInvitedUserDoc(
  inv: Pick<InviteDoc, "organizationId" | "organizationName" | "category" | "createdBy">,
  input: { name: string; email: string },
  now: Date
) {
  return {
    name: input.name,
    email: input.email,
    organizationId: inv.organizationId,
    organizationName: inv.organizationName,
    category: inv.category,
    accessLevel: "member" as const,
    createdAt: now,
    createdBy: inv.createdBy, // 招待を発行した管理者のuid
  };
}
