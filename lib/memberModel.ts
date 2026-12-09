// メンバーの権限変更の判定(外部依存なし)。
export type AccessLevel = "admin" | "member";
export const ACCESS_LABELS: Record<AccessLevel, string> = { admin: "管理者", member: "一般ユーザー" };
export const MEMBER_CHANGES_SHOWN = 20;

export const parseAccessLevel = (v: unknown): AccessLevel | null => (v === "admin" || v === "member" ? v : null);

export const DISABLED_ERROR_CODE = "account_disabled";
export const DISABLED_MESSAGE = "このアカウントは無効です。管理者に連絡してください";
// status が無いものは有効として扱う
export const isDisabled = (u: { status?: unknown } | null | undefined): boolean => u?.status === "disabled";

type Member = { organizationId?: unknown; accessLevel?: unknown; status?: unknown } | undefined;
export type RoleDecision = "ok" | "unchanged" | "forbidden" | "notfound" | "lastadmin";

// actor と target はトランザクション内で読んだ users。otherAdmins は、対象を除く、ログインできる管理者の数。
export function decideRoleChange(args: { actor: Member; target: Member; next: AccessLevel; otherAdmins: number }): RoleDecision {
  const { actor, target, next, otherAdmins } = args;
  const org = actor?.organizationId;
  if (typeof org !== "string" || !org || actor?.accessLevel !== "admin" || isDisabled(actor)) return "forbidden";
  if (!target || target.organizationId !== org) return "notfound";
  const current: AccessLevel = target.accessLevel === "admin" ? "admin" : "member";
  if (current === next) return "unchanged";
  if (current === "admin" && otherAdmins < 1) return "lastadmin";
  return "ok";
}

export const ROLE_ERRORS: Record<Exclude<RoleDecision, "ok" | "unchanged">, [number, string]> = {
  forbidden: [403, "管理者のみ実行できます"],
  notfound: [404, "メンバーが見つかりません"],
  lastadmin: [409, "管理者が1人もいなくなるため、変更できません。先に、ほかのメンバーを管理者にしてください"],
};

// otherAdmins は、対象を除く、ログインできる(無効でない)管理者の数
export type StatusDecision = "ok" | "unchanged" | "forbidden" | "notfound" | "self" | "lastadmin" | "removing";

type LifecycleArgs = { actor: Member; actorUid: string; target: Member; targetUid: string; otherAdmins: number };

function checkTarget({ actor, actorUid, target, targetUid }: LifecycleArgs): "ok" | "forbidden" | "notfound" | "self" {
  const org = actor?.organizationId;
  if (typeof org !== "string" || !org || actor?.accessLevel !== "admin" || isDisabled(actor)) return "forbidden";
  if (!target || target.organizationId !== org) return "notfound";
  return actorUid === targetUid ? "self" : "ok";
}

export function decideStatusChange(args: LifecycleArgs & { disable: boolean; removing: boolean }): StatusDecision {
  const checked = checkTarget(args);
  if (checked !== "ok") return checked;
  if (args.removing) return "removing";
  if (isDisabled(args.target) === args.disable) return "unchanged";
  if (args.disable && args.target!.accessLevel === "admin" && args.otherAdmins < 1) return "lastadmin";
  return "ok";
}

export type RemovalDecision = "ok" | "forbidden" | "notfound" | "self" | "lastadmin" | "active";

// 削除できるのは、無効のメンバーだけ
export function decideRemoval(args: LifecycleArgs): RemovalDecision {
  const checked = checkTarget(args);
  if (checked !== "ok") return checked;
  if (!isDisabled(args.target)) return "active";
  if (args.target!.accessLevel === "admin" && args.otherAdmins < 1) return "lastadmin";
  return "ok";
}

export const LIFECYCLE_ERRORS: Record<"forbidden" | "notfound" | "self" | "lastadmin" | "removing" | "active", [number, string]> = {
  forbidden: [403, "管理者のみ実行できます"],
  notfound: [404, "メンバーが見つかりません"],
  self: [409, "自分自身には実行できません"],
  lastadmin: [409, "管理者が1人もいなくなるため、実行できません"],
  removing: [409, "削除の処理中です。削除をもう一度実行してください"],
  active: [409, "削除できるのは、無効のメンバーだけです。先に無効にしてください"],
};
