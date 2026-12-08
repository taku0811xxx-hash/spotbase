// メンバーの権限変更の判定(外部依存なし)。
export type AccessLevel = "admin" | "member";
export const ACCESS_LABELS: Record<AccessLevel, string> = { admin: "管理者", member: "一般ユーザー" };
export const MEMBER_CHANGES_SHOWN = 20;

export const parseAccessLevel = (v: unknown): AccessLevel | null => (v === "admin" || v === "member" ? v : null);

type Member = { organizationId?: unknown; accessLevel?: unknown } | undefined;
export type RoleDecision = "ok" | "unchanged" | "forbidden" | "notfound" | "lastadmin";

// actor と target はトランザクション内で読んだ users。otherAdmins は、対象を除く、ログインできる管理者の数。
export function decideRoleChange(args: { actor: Member; target: Member; next: AccessLevel; otherAdmins: number }): RoleDecision {
  const { actor, target, next, otherAdmins } = args;
  const org = actor?.organizationId;
  if (typeof org !== "string" || !org || actor?.accessLevel !== "admin") return "forbidden";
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
