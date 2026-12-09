"use client";

// pro: 権限の変更の履歴(管理者の画面)。version が変わると取り直す。
import { useEffect, useState } from "react";
import { authFetch } from "@/lib/authFetch";
import { RETIRED_NAME } from "@/lib/retiredModel";
import { ACCESS_LABELS, MEMBER_CHANGES_SHOWN, type AccessLevel } from "@/lib/memberModel";

type Change = { id: string; field: string; actorName: string; targetName: string; from: AccessLevel; to: string; at: number };

function describe(c: Change): string {
  const san = (name: string) => (name === RETIRED_NAME ? name : `${name}さん`);
  const who = `${san(c.actorName)}が、${san(c.targetName)}`;
  if (c.field === "removed") return `${who}を削除`;
  if (c.field === "status") return `${who}を${c.to === "disabled" ? "無効にした" : "有効にした"}`;
  return `${who}の権限を「${ACCESS_LABELS[c.from]}」から「${ACCESS_LABELS[c.to as AccessLevel]}」に変更`;
}

export default function MemberChangesSection({ version }: { version: number }) {
  const [changes, setChanges] = useState<Change[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    authFetch("/api/admin/member-changes")
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        setChanges((await res.json()).changes);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, [version]);

  return (
    <section className="bg-white rounded-xl border border-gray-200 p-6 sm:p-8">
      <h2 className="font-semibold text-gray-900 mb-3">メンバーの変更の履歴(最近の{MEMBER_CHANGES_SHOWN}件)</h2>
      {failed && <p role="alert" className="text-sm text-red-700">履歴を取得できませんでした</p>}
      {changes?.length === 0 && <p className="text-sm text-gray-500">変更はまだありません</p>}
      <ul className="space-y-2 text-sm">
        {changes?.map((c) => (
          <li key={c.id} className="border-b border-gray-50 pb-2 break-words">
            <span className="tabular-nums text-gray-500">{new Date(c.at).toLocaleString("ja-JP")}</span>
            <br />
            {describe(c)}
          </li>
        ))}
      </ul>
    </section>
  );
}
