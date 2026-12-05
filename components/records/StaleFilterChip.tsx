"use client";

// pro: 場所の一覧・検索結果を「要再確認」の場所だけに絞り込む。null は絞り込みなし。
import { useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { listStaleSiteIds } from "@/lib/siteInfo";

export default function StaleFilterChip({ value, onChange }: {
  value: Set<string> | null; onChange: (ids: Set<string> | null) => void;
}) {
  const orgId = useAuth().profile?.organizationId;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function toggle() {
    if (value) return onChange(null);
    if (!orgId) return;
    setBusy(true);
    setFailed(false);
    try {
      onChange(await listStaleSiteIds(orgId));
    } catch (e) {
      console.warn("要再確認の場所の取得に失敗しました", e);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" className="sb-chip shrink-0" aria-pressed={!!value} disabled={busy || !orgId} onClick={toggle}>
      {failed ? "取得に失敗(再試行)" : "要再確認"}
    </button>
  );
}
