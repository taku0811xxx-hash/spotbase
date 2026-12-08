"use client";

// 管理者画面: 作品マスタの整理(名前の変更・秘匿の既定値・無効化・統合)。
import { useCallback, useEffect, useState } from "react";
import { listProductions, updateProduction, type Production } from "@/lib/records";
import { DATA_CHANGED_EVENT, deleteProduction } from "@/lib/trash";
import { kindLabel } from "@/lib/recordKinds";
import type { ToastState } from "@/components/Toast";

export default function ProductionsSection({ onToast }: {
  onToast: (t: ToastState) => void;
}) {
  const [items, setItems] = useState<Production[]>([]);
  const [note, setNote] = useState("");

  const load = useCallback(() => {
    listProductions()
      .then((list) => { setItems(list); setNote(list.length ? "" : "登録された作品はありません"); })
      .catch(() => setNote("作品マスタを取得できませんでした"));
  }, []);
  useEffect(() => {
    load();
    window.addEventListener(DATA_CHANGED_EVENT, load);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, load);
  }, [load]);

  async function apply(id: string, patch: Parameters<typeof updateProduction>[1]) {
    try {
      await updateProduction(id, patch);
      onToast({ type: "success", message: "作品マスタを更新しました" });
      load();
    } catch (err) {
      onToast({ type: "error", message: err instanceof Error ? err.message : "更新に失敗しました" });
    }
  }

  const name = (id: string | null) => items.find((p) => p.id === id)?.name ?? "";

  return (
    <section className="bg-white rounded-xl border border-gray-200 p-6 sm:p-8 space-y-3">
      <div>
        <h2 className="font-semibold text-gray-900">作品マスタの整理</h2>
        <p className="text-xs text-gray-500 mt-1">
          統合すると、統合元の記録は統合先の作品として表示されます(元に戻すには、統合元の「有効にする」を押します)。無効にした作品は、新しい記録で選べなくなります。
        </p>
      </div>
      {note && <p className="text-sm text-gray-500">{note}</p>}
      <ul className="space-y-3">
        {items.map((p) => (
          <li key={p.id} className="border border-gray-200 rounded-lg p-3 space-y-2">
            <p className="font-medium break-words">
              {p.name}
              <span className="ml-2 text-xs text-gray-500">
                {kindLabel(p.kind)}{p.secret ? " ・ 秘匿作品" : ""}
                {p.mergedInto ? ` ・「${name(p.mergedInto)}」に統合` : p.disabled ? " ・ 無効" : ""}
              </span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="border border-gray-300 rounded-lg px-3 py-1 text-sm"
                onClick={() => {
                  const next = window.prompt("新しい作品名", p.name);
                  if (next && next !== p.name) apply(p.id, { name: next });
                }}>
                名前を変更
              </button>
              <button type="button" className="border border-gray-300 rounded-lg px-3 py-1 text-sm"
                onClick={() => apply(p.id, { disabled: !p.disabled })}>
                {p.disabled ? "有効にする" : "無効にする"}
              </button>
              <button type="button" className="border border-gray-300 rounded-lg px-3 py-1 text-sm text-red-700"
                onClick={() => {
                  if (!window.confirm(`「${p.name}」を削除しますか?(ゴミ箱に移ります。記録に付いた作品名は残ります)`)) return;
                  deleteProduction(p.id).catch((err) => onToast({ type: "error", message: err instanceof Error ? err.message : "削除に失敗しました" }));
                }}>
                削除
              </button>
              <label className="flex items-center gap-1 text-sm">
                <input type="checkbox" checked={p.secret} onChange={(e) => {
                  const message = e.target.checked
                    ? `「${p.name}」を秘匿作品にしますか?\n作成者と管理者以外は作品マスタで見えなくなります。すでに秘匿でない記録に付いている作品名は、見えたままです。`
                    : `「${p.name}」の秘匿を解除しますか?会社の全員に作品名が見えるようになります。`;
                  if (window.confirm(message)) apply(p.id, { secret: e.target.checked });
                }} />
                秘匿作品
              </label>
              <label className="flex items-center gap-1 text-sm">
                <input type="checkbox" checked={p.defaultSecret} onChange={(e) => apply(p.id, { defaultSecret: e.target.checked })} />
                秘匿を既定にする
              </label>
              {!p.disabled && (
                <select aria-label={`${p.name}の統合先`} value="" className="border border-gray-300 rounded-lg px-2 py-1 text-sm"
                  onChange={(e) => {
                    const dest = e.target.value;
                    if (dest && window.confirm(`「${p.name}」を「${name(dest)}」に統合しますか?`)) apply(p.id, { mergeIntoId: dest });
                  }}>
                  <option value="">統合先を選ぶ…</option>
                  {items.filter((o) => o.id !== p.id && !o.disabled).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
