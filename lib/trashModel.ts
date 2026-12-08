// ゴミ箱(論理削除)と統合の取り消しの判定(外部依存なし)。
export const TRASH_DAYS = 30; // まとめて完全削除できる経過日数と、統合を取り消せる期間
export const MAX_WRITES = 450;
const DAY = 86_400_000;
export const TRASH_TYPES = ["record", "pin", "production"] as const;
export type TrashType = (typeof TRASH_TYPES)[number];

export const isDeleted = (d: { deletedAt?: unknown } | null | undefined) => !!d?.deletedAt;
// 削除済み・存在しない・他の組織の場所は、記録ごと見せない
export const isLiveSite = (pin: { organizationId?: unknown; deletedAt?: unknown } | undefined, organizationId: string) =>
  !!organizationId && !!pin && pin.organizationId === organizationId && !pin.deletedAt;

// 一覧・検索・地図に出す場所(削除済みと統合済みは出さない)
export const isListedPlace = (p: { mergedInto?: unknown; deletedAt?: unknown }) => !p.mergedInto && !p.deletedAt;

export const elapsedDays = (deletedAtMs: number, now: number) => Math.floor((now - deletedAtMs) / DAY);
export const isExpired = (deletedAtMs: number, now: number) => now - deletedAtMs > TRASH_DAYS * DAY;

// 記録は作成者か管理者、場所と作品は管理者(削除の権限と同じ)
export function canRestore(
  type: TrashType, item: { organizationId?: unknown; authorUid?: unknown },
  who: { uid: string; organizationId: string; isAdmin: boolean }
): boolean {
  if (!who.organizationId || item.organizationId !== who.organizationId) return false;
  return who.isAdmin || (type === "record" && item.authorUid === who.uid);
}

// 完全削除で消すファイル。自分の組織の下のものだけ(保存データのパスをそのまま信用しない)
export function filesToDelete(docs: readonly Record<string, unknown>[], organizationId: string): string[] {
  const keys = ["photos", "drawings", "photoPaths", "parkingPhotoPaths", "shootingPhotoPaths", "hazardPhotoPaths"];
  const paths = docs.flatMap((d) => keys.flatMap((key) => (Array.isArray(d?.[key]) ? (d[key] as unknown[]) : [])))
    .map((f) => (typeof f === "string" ? f : (f as { path?: unknown } | null)?.path));
  const prefix = `orgs/${organizationId}/`;
  return [...new Set(paths.filter((p): p is string => !!organizationId && typeof p === "string" && p.startsWith(prefix)))];
}

// 統合と取り消しで同じ数え方をする(記録は本体と履歴の2件)
export const mergeWrites = (records: number, annotations: number, chained: number) => records * 2 + annotations + chained + 10;

export type MergeLog = {
  organizationId: string; sourceId: string; targetId: string; sourceName: string; targetName: string;
  recordIds: string[]; annotationIds: string[]; chainedIds: string[]; addedAliases: string[];
  mergedBy: string; mergedByName: string; mergedAt: number; undoneAt: number | null;
};
export const canUndoMerge = (log: Pick<MergeLog, "mergedAt" | "undoneAt">, now: number) =>
  !log.undoneAt && !isExpired(log.mergedAt, now);

// 取り消しで戻すのは、移したもののうち今も統合先にあるものだけ(統合後に作った記録は動かさない)
export function planUndo(
  log: Pick<MergeLog, "targetId" | "recordIds" | "annotationIds" | "addedAliases">,
  current: { records: { id: string; siteId: string }[]; annotations: { id: string; pinId: string }[]; targetAliases: string[] }
) {
  const records = new Set(log.recordIds), annotations = new Set(log.annotationIds), added = new Set(log.addedAliases);
  return {
    recordIds: current.records.filter((r) => records.has(r.id) && r.siteId === log.targetId).map((r) => r.id),
    annotationIds: current.annotations.filter((a) => annotations.has(a.id) && a.pinId === log.targetId).map((a) => a.id),
    targetAliases: current.targetAliases.filter((a) => !added.has(a)),
  };
}
