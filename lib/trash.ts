// pro: ゴミ箱と統合の取り消しのクライアント側。書き込みは API(authFetch)だけ。
import { authFetch } from "./authFetch";
import { notifyRecordsChanged } from "./records";
import type { TrashType } from "./trashModel";

export const DATA_CHANGED_EVENT = "sb:data-changed"; // 削除・復元・統合の後に、一覧を取り直す
export const UNDO_EVENT = "sb:offer-undo";
export type UndoOffer = { type: TrashType; id: string };

export function notifyDataChanged() {
  notifyRecordsChanged();
  window.dispatchEvent(new Event(DATA_CHANGED_EVENT));
}
// 削除の直後に呼ぶ(画面の下に「元に戻す」を出す)
export function offerUndo(type: TrashType, id: string) {
  window.dispatchEvent(new CustomEvent<UndoOffer>(UNDO_EVENT, { detail: { type, id } }));
  notifyDataChanged();
}

async function call<T>(url: string, body?: unknown, method = body ? "POST" : "GET"): Promise<T> {
  const res = await authFetch(url, {
    method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "処理に失敗しました");
  return data as T;
}

export async function restore(type: TrashType, id: string) {
  await call("/api/trash/restore", { type, id });
  notifyDataChanged();
}
export async function deleteProduction(id: string) {
  await call(`/api/productions/${encodeURIComponent(id)}`, undefined, "DELETE");
  offerUndo("production", id);
}
export type TrashEntry = { type: TrashType; id: string; name: string; deletedByName: string; deletedAt: number };
export const listTrash = async () => (await call<{ entries: TrashEntry[] }>("/api/admin/trash")).entries;
export async function purge(target: { type: TrashType; id: string } | { expired: true }) {
  const result = await call<{ purged: number; remaining: number }>("/api/admin/trash/purge", target);
  notifyDataChanged();
  return result;
}
export type RecentMerge = {
  id: string; sourceName: string; targetName: string; mergedByName: string; mergedAt: number; records: number; tooLarge: boolean;
};
export const listMerges = async () => (await call<{ merges: RecentMerge[] }>("/api/admin/places/merges")).merges;
export async function undoMerge(id: string) {
  await call("/api/admin/places/merges", { id });
  notifyDataChanged();
}
