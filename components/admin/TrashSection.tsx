"use client";

// 管理者画面: ゴミ箱(削除した記録・場所・作品の復元と完全削除)。
import { useCallback, useEffect, useState } from "react";
import { DATA_CHANGED_EVENT, listTrash, purge, restore, type TrashEntry } from "@/lib/trash";
import { elapsedDays, isExpired, TRASH_DAYS, type TrashType } from "@/lib/trashModel";
import type { ToastState } from "@/components/Toast";

const GROUPS: [TrashType, string][] = [["record", "現場記録"], ["pin", "場所"], ["production", "作品"]];
const WARNING = "完全に削除します。元に戻せません。";

export default function TrashSection({ onToast }: { onToast: (t: ToastState) => void }) {
  const [entries, setEntries] = useState<TrashEntry[] | null>(null);
  const [now, setNow] = useState(0);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    listTrash()
      .then((list) => { setEntries(list); setNow(Date.now()); setNote(""); })
      .catch(() => setNote("ゴミ箱を取得できませんでした"));
  }, []);
  useEffect(() => {
    load();
    window.addEventListener(DATA_CHANGED_EVENT, load);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, load);
  }, [load]);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    try {
      onToast({ type: "success", message: await action() });
    } catch (err) {
      onToast({ type: "error", message: err instanceof Error ? err.message : "処理に失敗しました" });
      load();
    } finally {
      setBusy(false);
    }
  }
  const purged = ({ remaining }: { remaining: number }) =>
    remaining ? "一部を削除しました。残りがあるので、もう一度実行してください" : "完全に削除しました";
  const expired = entries?.filter((e) => isExpired(e.deletedAt, now)).length ?? 0;
  const button = "border border-gray-300 rounded-lg px-3 py-1 text-sm disabled:opacity-50";

  return (
    <section className="bg-white rounded-xl border border-gray-200 p-6 sm:p-8 space-y-3">
      <div>
        <h2 className="font-semibold text-gray-900">ゴミ箱</h2>
        <p className="text-xs text-gray-500 mt-1">削除したものは、完全に削除するまで復元できます。自動では消えません。</p>
      </div>
      {note && <p role="alert" className="text-sm text-gray-500">{note}</p>}
      {entries?.length === 0 && <p className="text-sm text-gray-500">ゴミ箱は空です</p>}
      {GROUPS.map(([type, title]) => {
        const list = entries?.filter((e) => e.type === type) ?? [];
        if (list.length === 0) return null;
        return (
          <div key={type} className="space-y-2">
            <h3 className="text-sm font-medium">{title}({list.length}件)</h3>
            <ul className="space-y-2">
              {list.map((e) => (
                <li key={e.id} className="border border-gray-200 rounded-lg p-3 text-sm space-y-2">
                  <p className="break-words font-medium">{e.name}</p>
                  <p className="text-xs text-gray-500">
                    {e.deletedByName || "(不明)"} が {new Date(e.deletedAt).toLocaleString("ja-JP")} に削除({elapsedDays(e.deletedAt, now)}日経過)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={busy} className={button} aria-label={`${e.name}を復元`}
                      onClick={() => run(async () => { await restore(e.type, e.id); return "復元しました"; })}>
                      復元
                    </button>
                    <button type="button" disabled={busy} className={`${button} text-red-700`} aria-label={`${e.name}を完全に削除`}
                      onClick={() => {
                        const extra = e.type === "pin" ? "\nこの場所の記録・現場メモ・現場情報・写真も削除されます。" : "";
                        if (window.confirm(`${WARNING}\n${e.name}${extra}`)) run(async () => purged(await purge({ type: e.type, id: e.id })));
                      }}>
                      完全に削除
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {expired > 0 && (
        <button type="button" disabled={busy} className={`${button} w-full text-red-700`}
          onClick={() => {
            if (window.confirm(`${WARNING}\n削除から${TRASH_DAYS}日を過ぎた${expired}件が対象です。場所の記録と写真も削除されます。`)) {
              run(async () => purged(await purge({ expired: true })));
            }
          }}>
          {TRASH_DAYS}日を過ぎた{expired}件を完全に削除
        </button>
      )}
    </section>
  );
}
