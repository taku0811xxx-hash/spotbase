// 記録フォームの入力途中の下書き(端末内)。キーを組織IDとユーザーIDで分け、ログアウトで消す。
// 写真・図面のファイルは保存しない。
export const DRAFT_PREFIX = "sb:record-draft:";

export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export const draftKey = (organizationId: string, uid: string, target: string) =>
  `${DRAFT_PREFIX}${organizationId}:${uid}:${target}`;

export function readDraft<T>(storage: DraftStorage, key: string): T | null {
  try {
    const v = JSON.parse(storage.getItem(key) ?? "null");
    return v && typeof v === "object" ? (v as T) : null;
  } catch {
    return null;
  }
}

export function writeDraft(storage: DraftStorage, key: string, value: object): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // 容量不足などでは自動保存をあきらめる(入力は画面に残る)
  }
}

export function clearAllDrafts(storage: DraftStorage): void {
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
  for (const k of keys) if (k?.startsWith(DRAFT_PREFIX)) storage.removeItem(k);
}
