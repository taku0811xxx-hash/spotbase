export const MAX_PRODUCTION_NAME = 100;
export function parseProductionName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const name = v.trim().replace(/\s+/g, " ");
  return name && name.length <= MAX_PRODUCTION_NAME ? name : null;
}

type Secrecy = { secret?: unknown; createdBy?: unknown };

// 秘匿作品を読める・選べるのは、作成者と管理者だけ(firestore.rules の productions と同じ条件)
export function canSeeProduction(p: Secrecy, actor: { uid: string; isAdmin: boolean }): boolean {
  return p.secret !== true || actor.isAdmin || p.createdBy === actor.uid;
}

// 統合で秘匿の名前が漏れないか。公開→秘匿は、公開の記録の新規保存に秘匿の名前が写るので不可。
// 秘匿→秘匿は、同じ作成者のものだけ。
export function canMergeProductions(source: Secrecy, dest: Secrecy): boolean {
  if (dest.secret !== true) return true;
  return source.secret === true && source.createdBy === dest.createdBy;
}
