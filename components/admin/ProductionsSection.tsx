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
    <section className="bg-white rounded-xl border border-gray-200 p-4 sm:p-8 space-y-3">
      <div>
        <h2 className="font-semibold text-gray-900">作品マスタの整理</h2>
        <p className="text-xs text-gray-500 mt-1">
          統合すると、統合元の記録は統合先の作品として表示されます(元に戻すには、統合元の「有効にする」を押します)。無効にした作品は、新しい記録で選べなくなります。
        </p>
      </div>
      {note && <p className="text-sm text-gray-500">{note}</p>}
      <ul className="space-y-3">
        {items.map((p) => (
          <li key={p.id} className="border border-gray-200 rounded-lg p-4 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <p className="font-medium text-ink break-words min-w-0">{p.name}</p>
              <div className="flex shrink-0 flex-wrap justify-end gap-1">
                {p.secret && <span className="rounded-full bg-wash text-ink text-[13px] px-2.5 py-0.5">秘匿</span>}
                {p.mergedInto ? <span className="rounded-full bg-wash text-ink text-[13px] px-2.5 py-0.5">統合済み</span> : p.disabled && <span className="rounded-full bg-wash text-ink text-[13px] px-2.5 py-0.5">無効</span>}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-5">
              <dl className="w-full sm:w-auto flex flex-wrap items-baseline gap-x-2 text-sm">
                <dt className="text-[13px] text-ink-sub">種別</dt>
                <dd className="text-ink mr-3">{kindLabel(p.kind)}</dd>
                {p.mergedInto && (
                  <>
                    <dt className="text-[13px] text-ink-sub">統合先</dt>
                    <dd className="text-ink break-words">{name(p.mergedInto)}</dd>
                  </>
                )}
              </dl>
              <label className="min-h-10 flex items-center gap-2 text-sm">
                <input type="checkbox" checked={p.secret} onChange={(e) => {
                  const message = e.target.checked
                    ? `「${p.name}」を秘匿作品にしますか?\n作成者と管理者以外は作品マスタで見えなくなります。すでに秘匿でない記録に付いている作品名は、見えたままです。`
                    : `「${p.name}」の秘匿を解除しますか?会社の全員に作品名が見えるようになります。`;
                  if (window.confirm(message)) apply(p.id, { secret: e.target.checked });
                }} />
                秘匿作品
              </label>
              <label className="min-h-10 flex items-center gap-2 text-sm">
                <input type="checkbox" checked={p.defaultSecret} onChange={(e) => apply(p.id, { defaultSecret: e.target.checked })} />
                秘匿を既定にする
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-2">
              <div className="w-full min-w-0 sm:w-auto">
                {!p.disabled && (
                  <select aria-label={`${p.name}の統合先`} value="" className="w-full min-w-0 min-h-10 sm:w-44 border border-gray-300 rounded-lg px-2 text-sm"
                    onChange={(e) => {
                      const dest = e.target.value;
                      if (dest && window.confirm(`「${p.name}」を「${name(dest)}」に統合しますか?`)) apply(p.id, { mergeIntoId: dest });
                    }}>
                    <option value="">統合先を選ぶ…</option>
                    {items.filter((o) => o.id !== p.id && !o.disabled).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                )}
              </div>
              <div className="flex flex-wrap justify-end gap-2 sm:gap-3 ml-auto">
                <button type="button" className="min-h-10 border border-gray-300 rounded-lg px-2 sm:px-3 text-sm"
                  onClick={() => {
                    const next = window.prompt("新しい作品名", p.name);
                    if (next && next !== p.name) apply(p.id, { name: next });
                  }}>
                  名前を変更
                </button>
                <button type="button" className="min-h-10 border border-gray-300 rounded-lg px-2 sm:px-3 text-sm"
                  onClick={() => apply(p.id, { disabled: !p.disabled })}>
                  {p.disabled ? "有効にする" : "無効にする"}
                </button>
                <button type="button" className="min-h-10 border border-gray-300 rounded-lg px-2 sm:px-3 text-sm text-red-700"
                  onClick={() => {
                    if (!window.confirm(`「${p.name}」を削除しますか?(ゴミ箱に移ります。記録に付いた作品名は残ります)`)) return;
                    deleteProduction(p.id).catch((err) => onToast({ type: "error", message: err instanceof Error ? err.message : "削除に失敗しました" }));
                  }}>
                  削除
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
