// 無効・削除済みのメンバーの表示名(外部依存なし)。
export const RETIRED_NAME = "退会したメンバー";

export type MemberRow = { uid: string; name?: unknown; status?: unknown };
// uids: 無効の人。names: 名前しか持たないデータで置き換えてよい名前(同じ組織に同名がほかにいないものだけ)
export type Retired = { uids: ReadonlySet<string>; names: ReadonlySet<string> };
export const NOBODY: Retired = { uids: new Set(), names: new Set() };

export function buildRetired(members: MemberRow[]): Retired {
  const disabled = members.filter((m) => m.status === "disabled");
  const names = disabled
    .map((m) => m.name)
    .filter((n): n is string => typeof n === "string" && n !== "" && members.filter((x) => x.name === n).length === 1);
  return { uids: new Set(disabled.map((m) => m.uid)), names: new Set(names) };
}

// uid があるデータは uid だけで判定する
export const nameByUid = (r: Retired, uid: unknown, name: string): string =>
  typeof uid === "string" && r.uids.has(uid) ? RETIRED_NAME : name;
export const nameByName = (r: Retired, name: string): string => (r.names.has(name) ? RETIRED_NAME : name);

// ---- 削除(匿名化) ----
// メンバーの削除で、名前の写しを「退会したメンバー」に書き換える内容を決める(外部依存なし)。
// uid がある項目は uid で、名前しかない項目は完全一致で扱う。uid は残す。
// 自由入力の欄(出動記録の dispatcherName / siteManagerName)は書き換えない。
export const REMOVAL_BATCH = 450;

// nameMatch: 同じ組織に同名のメンバーがほかにいない場合だけ true
export type RemovalTarget = { uid: string; name: string; nameMatch: boolean };
// patch はドット区切りのキー。skipped は、同名のため書き換えない箇所の数
export type Plan = { patch: Record<string, unknown>; byUid: number; byName: number; skipped: number };

export const REWRITE_COLLECTIONS = [
  "visit_records", "record_revisions", "site_info", "site_info_revisions", "site_proposals", "site_annotations",
  "record_reactions", "merge_logs", "member_changes", "pins", "pin_revisions", "productions", "dispatch_records",
] as const;

type Doc = Record<string, unknown>;
const obj = (v: unknown): Doc => (v && typeof v === "object" ? (v as Doc) : {});

// [uid の項目, 名前の項目]
const UID_FIELDS: Record<string, [string, string][]> = {
  visit_records: [["authorUid", "authorName"], ["deletedBy", "deletedByName"]],
  record_revisions: [["editedBy", "editedByName"], ["before.authorUid", "before.authorName"], ["before.deletedBy", "before.deletedByName"]],
  site_info_revisions: [["editedBy", "editedByName"]],
  site_annotations: [["createdBy", "createdByName"], ["updatedBy", "updatedByName"]],
  record_reactions: [["uid", "name"]],
  merge_logs: [["mergedBy", "mergedByName"]],
  member_changes: [["actorUid", "actorName"], ["targetUid", "targetName"]],
  pins: [["deletedBy", "deletedByName"]],
  pin_revisions: [["editedBy", "editedByName"]],
  productions: [["deletedBy", "deletedByName"]],
};
const NAME_FIELDS: Record<string, string[]> = {
  site_proposals: ["generatedByName"],
  pins: ["recordedBy"],
  pin_revisions: ["before.recordedBy"],
  dispatch_records: ["recordedBy", "createdBy"],
};

const read = (data: Doc, path: string) => path.split(".").reduce<unknown>((v, k) => obj(v)[k], data);

export function planRewrite(collection: string, data: Doc, target: RemovalTarget): Plan | null {
  const plan: Plan = { patch: {}, byUid: 0, byName: 0, skipped: 0 };
  const matches = (v: unknown) => target.name !== "" && target.name !== RETIRED_NAME && v === target.name;
  // 名前だけの値を1つ置き換える。同名がいれば数えるだけ
  const swap = (v: unknown): unknown => {
    if (!matches(v)) return v;
    if (!target.nameMatch) { plan.skipped++; return v; }
    plan.byName++;
    return RETIRED_NAME;
  };
  const byUid = (uidPath: string, namePath: string) => {
    const name = read(data, namePath);
    if (read(data, uidPath) !== target.uid || typeof name !== "string" || !name || name === RETIRED_NAME) return;
    plan.patch[namePath] = RETIRED_NAME;
    plan.byUid++;
  };
  // 配列は、中身が変わったときだけ丸ごと書き戻す
  const list = (path: string, each: (item: Doc) => Doc) => {
    const before = read(data, path);
    if (!Array.isArray(before)) return;
    const count = plan.byName;
    const after = before.map((x) => each(obj(x)));
    if (plan.byName > count) plan.patch[path] = after;
  };

  for (const [u, n] of UID_FIELDS[collection] ?? []) byUid(u, n);
  if (collection === "site_info") {
    for (const key of Object.keys(obj(data.sections))) {
      byUid(`sections.${key}.confirmedBy`, `sections.${key}.confirmedByName`);
      byUid(`sections.${key}.verifiedBy`, `sections.${key}.verifiedByName`);
    }
  }
  for (const path of NAME_FIELDS[collection] ?? []) {
    const value = read(data, path);
    const next = swap(value);
    if (next !== value) plan.patch[path] = next;
  }
  const uploaded = (d: Doc) => ({ ...d, uploadedBy: swap(d.uploadedBy) });
  if (collection === "pins") list("drawings", uploaded);
  if (collection === "pin_revisions") list("before.drawings", uploaded);
  if (collection === "dispatch_records") {
    list("history", (h) => ({ ...h, editedBy: swap(h.editedBy) }));
    list("chatMessages", (m) => ({
      ...m,
      sender: swap(m.sender),
      ...(Array.isArray(m.reactions) && {
        reactions: m.reactions.map((r) => {
          const users = obj(r).users;
          return Array.isArray(users) ? { ...obj(r), users: users.map(swap) } : r;
        }),
      }),
    }));
  }
  return plan.byUid || plan.byName || plan.skipped ? plan : null;
}
