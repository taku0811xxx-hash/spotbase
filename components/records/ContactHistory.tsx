"use client";

// pro: 詳細パネルの「連絡先履歴」。開いたときに取得する(利用者が読める記録の分だけ)。
import type { ContactEntry } from "@/lib/contactModel";

export default function ContactHistory({ open, entries, onToggle }: {
  open: boolean; entries: ContactEntry[] | null; onToggle: () => void;
}) {
  return (
    <div className="sb-card p-3">
      <button type="button" className="w-full text-left font-bold" aria-expanded={open} onClick={onToggle}>
        {open ? "▾" : "▸"} 連絡先履歴{entries && `(${entries.length}件)`}
      </button>
      {open && entries === null && <p className="mt-2 text-ink-sub">読み込み中...</p>}
      {open && entries?.length === 0 && <p className="mt-2 text-ink-sub">連絡先の記録はありません</p>}
      {open && !!entries?.length && (
        <ul className="mt-2 space-y-3">
          {entries.map((e, i) => (
            <li key={i} className={`space-y-0.5 border-t border-rule pt-2 ${e.stale ? "opacity-60" : ""}`}>
              <p className="font-bold break-words">
                {[e.role, e.name].filter(Boolean).join(" ") || "名前の記載なし"}
                {e.stale && <span className="ml-2 rounded-full border border-ink px-2 text-sm">古い可能性</span>}
                {e.secret && <span className="ml-2 rounded-full bg-ink px-2 text-sm text-white">秘匿</span>}
              </p>
              {e.phone && <p><a className="underline" href={`tel:${e.phone.normalize("NFKC").replace(/[^0-9+]/g, "")}`}>{e.phone}</a></p>}
              {e.email && <p className="break-all">{e.email}</p>}
              {e.memo && <p className="whitespace-pre-wrap break-words">{e.memo}</p>}
              <p className="text-sm text-ink-sub break-words">
                最終使用 {e.lastUsed} ・ {e.productionName || "作品の指定なし"} ・ {e.authorName}
                {e.authorJobType && `(${e.authorJobType})`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
