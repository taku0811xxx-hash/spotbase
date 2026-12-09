"use client";

import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/components/AuthProvider";
import { useRetired } from "@/lib/useRetired";
import { nameByUid } from "@/lib/retiredModel";

type Entry = { editedBy?: string; editedAt: number; editedByName: string; action: string; text: string; version: number };
const LABEL: Record<string, string> = { save: "編集", apply: "提案を反映", verify: "確認" };

export default function SectionHistory({ siteId, section, version }: { siteId: string; section: string; version: number }) {
  const orgId = useAuth().profile?.organizationId;
  const retired = useRetired();
  const [entries, setEntries] = useState<Entry[] | null>(null);
  useEffect(() => {
    if (!orgId) return;
    getDocs(query(collection(db, "site_info_revisions"),
      where("organizationId", "==", orgId), where("siteId", "==", siteId), where("section", "==", section)))
      .then((snap) => setEntries(snap.docs.map((d) => d.data() as Entry).sort((a, b) => b.editedAt - a.editedAt)))
      .catch(() => setEntries([]));
  }, [orgId, siteId, section, version]);
  if (!entries) return <p className="text-[13px]">読み込み中...</p>;
  if (entries.length === 0) return <p className="text-[13px]">履歴はありません</p>;
  return (
    <ul className="space-y-1 text-[13px]">
      {entries.map((e, i) => (
        <li key={i}>
          {new Date(e.editedAt).toLocaleString("ja-JP")} {nameByUid(retired, e.editedBy, e.editedByName)} ・ {LABEL[e.action] ?? e.action}
          {e.action !== "verify" && <span className="block whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{e.text || "(空にした)"}</span>}
        </li>
      ))}
    </ul>
  );
}
