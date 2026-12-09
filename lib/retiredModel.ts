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
