// 連絡先履歴の集計(外部依存なし)。呼び出し側は、利用者が読める1つの場所の記録だけを渡す
// (秘匿の記録は、本人と管理者にしか読めない。lib/records.ts の listSiteRecords)。
import type { Contact } from "./recordModel";

export const CONTACT_STALE_DAYS = 365;

type Source = {
  visitDate: string; visibility: string; deletedAt?: unknown; productionName?: string;
  authorName?: string; authorJobType?: string; contacts?: Contact[];
};
export type ContactEntry = Contact & {
  lastUsed: string; productionName: string; authorName: string; authorJobType: string;
  secret: boolean; // 表示している最新の1件が秘匿の記録
  stale: boolean;
};

const half = (s: string) => s.normalize("NFKC");
export const phoneKey = (v: string) => half(v).replace(/^\s*\+81[\s-]*0?/, "0").replace(/\D/g, "");
const emailKey = (v: string) => half(v).trim().toLowerCase();

// 新しい順。電話番号かメールが同じものは、いちばん新しい1件にまとめる。
export function contactHistory(records: readonly Source[], now = Date.now()): ContactEntry[] {
  const seen = new Set<string>();
  const out: ContactEntry[] = [];
  for (const r of [...records].sort((a, b) => b.visitDate.localeCompare(a.visitDate))) {
    if (r.deletedAt) continue;
    for (const c of r.contacts ?? []) {
      const keys = [phoneKey(c.phone) && `p:${phoneKey(c.phone)}`, emailKey(c.email) && `m:${emailKey(c.email)}`]
        .filter(Boolean) as string[];
      const duplicate = keys.some((k) => seen.has(k));
      keys.forEach((k) => seen.add(k));
      if (duplicate) continue;
      out.push({
        ...c, lastUsed: r.visitDate, productionName: r.productionName ?? "", authorName: r.authorName ?? "",
        authorJobType: r.authorJobType ?? "", secret: r.visibility !== "org",
        stale: now - Date.parse(`${r.visitDate}T00:00:00+09:00`) >= CONTACT_STALE_DAYS * 86400000,
      });
    }
  }
  return out;
}
