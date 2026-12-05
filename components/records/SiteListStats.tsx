"use client";

// pro: 一覧の各行用。組織の site_stats はまとめて1回だけ読む。
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { listSiteStats, RECORDS_CHANGED_EVENT, type SiteStats } from "@/lib/records";
import { listStaleSiteIds } from "@/lib/siteInfo";
import { StatsBadges } from "./SiteStatsBadges";

let shared: { orgId: string; at: number; data: Promise<[Record<string, SiteStats>, Set<string>]> } | null = null;
if (typeof window !== "undefined") window.addEventListener(RECORDS_CHANGED_EVENT, () => { shared = null; });

function load(orgId: string) {
  // 他の人の保存を拾えるよう、30秒で読み直す
  if (!shared || shared.orgId !== orgId || Date.now() - shared.at > 30_000) {
    shared = { orgId, at: Date.now(), data: Promise.all([
      listSiteStats(orgId).catch((): Record<string, SiteStats> => ({})),
      listStaleSiteIds(orgId).catch(() => new Set<string>()),
    ]) };
  }
  return shared.data;
}

export default function SiteListStats({ siteId }: { siteId: string }) {
  const orgId = useAuth().profile?.organizationId;
  const [stats, setStats] = useState<SiteStats | null>(null);
  const [stale, setStale] = useState(false);
  useEffect(() => {
    if (!orgId) return;
    let alive = true;
    const run = () => load(orgId).then(([all, staleIds]) => {
      if (!alive) return;
      setStats(all[siteId] ?? null);
      setStale(staleIds.has(siteId));
    });
    run();
    window.addEventListener(RECORDS_CHANGED_EVENT, run);
    return () => {
      alive = false;
      window.removeEventListener(RECORDS_CHANGED_EVENT, run);
    };
  }, [orgId, siteId]);
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {stale && <span className="rounded-full border-[1.5px] border-ink px-2 text-sm font-bold">要再確認</span>}
      <StatsBadges stats={stats} />
    </span>
  );
}
