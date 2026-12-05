"use client";

// pro: 場所の「記録あり・最終訪問日・秘匿データあり」。秘匿の記録の件数や日付は出さない(site_stats に無い)。
import { useEffect, useState } from "react";
import { getSiteStats, RECORDS_CHANGED_EVENT, type SiteStats } from "@/lib/records";

export function StatsBadges({ stats }: { stats: SiteStats | null | undefined }) {
  if (!stats || (stats.publicRecordCount === 0 && !stats.hasSecretRecords)) return null;
  return (
    <span className="flex flex-wrap items-center gap-1.5 text-sm">
      {stats.publicRecordCount > 0 && (
        <span className="rounded-full border border-chip-line bg-wash px-2">
          記録あり ・ 最終訪問 {stats.lastPublicVisitAt}
        </span>
      )}
      {stats.hasSecretRecords && <span className="rounded-full border border-ink px-2 font-bold">秘匿データあり</span>}
    </span>
  );
}

// 詳細パネル用: この場所の分を自分で読み込む
export default function SiteStatsBadges({ siteId }: { siteId: string }) {
  const [stats, setStats] = useState<SiteStats | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => getSiteStats(siteId).then((s) => alive && setStats(s));
    setStats(null);
    load();
    window.addEventListener(RECORDS_CHANGED_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(RECORDS_CHANGED_EVENT, load);
    };
  }, [siteId]);
  return <StatsBadges stats={stats} />;
}
