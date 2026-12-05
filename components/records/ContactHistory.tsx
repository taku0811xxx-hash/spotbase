"use client";

// pro: 詳細パネルの「連絡先履歴」。渡される記録は、利用者が読めるものだけ。
import type { VisitRecord } from "@/lib/records";
import { contactHistory } from "@/lib/contactModel";

export default function ContactHistory({ records }: { records: VisitRecord[] }) {
  const entries = contactHistory(records);
  if (entries.length === 0) return null;
  return (
    <details className="sb-card p-3">
      <summary className="cursor-pointer font-bold">連絡先履歴({entries.length}件)</summary>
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
    </details>
  );
}
