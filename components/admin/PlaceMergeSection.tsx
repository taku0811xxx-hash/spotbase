"use client";

// 管理者画面: 重複した場所の統合(候補の表示と実行)。
import { useCallback, useEffect, useMemo, useState } from "react";
import { getAllPins, type Pin } from "@/lib/pins";
import { authFetch } from "@/lib/authFetch";
import { NAME_SIMILARITY, NEARBY_METERS } from "@/lib/placeConfig";
import { findSimilarPlaces } from "@/lib/placeModel";
import type { ToastState } from "@/components/Toast";

export default function PlaceMergeSection({ organizationId, onToast }: {
  organizationId: string;
  onToast: (t: ToastState) => void;
}) {
  const [pins, setPins] = useState<Pin[]>([]);
  const [sourceId, setSourceId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    getAllPins({ organizationId, category: "", isAdmin: true })
      .then(setPins)
      .catch((e) => console.warn("場所の取得に失敗しました", e));
  }, [organizationId]);
  useEffect(load, [load]);

  const candidates = useMemo(() => {
    const seen = new Set<string>();
    return pins.flatMap((p) =>
      findSimilarPlaces(pins, { id: p.id, name: p.name, position: p }, { meters: NEARBY_METERS, similarity: NAME_SIMILARITY })
        .filter(({ place }) => !seen.has(`${place.id}|${p.id}`) && seen.add(`${p.id}|${place.id}`))
        .map(({ place, meters }) => ({ a: p, b: place, meters }))
    ).slice(0, 30);
  }, [pins]);

  const name = (id: string) => pins.find((p) => p.id === id)?.name ?? "";

  async function send(dryRun: boolean) {
    const res = await authFetch("/api/admin/places/merge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sourceId, targetId, dryRun }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "統合に失敗しました");
    return data.counts as { records: number; annotations: number; confirmedSections: number };
  }

  async function merge() {
    setBusy(true);
    try {
      const c = await send(true);
      const ok = window.confirm(
        `「${name(sourceId)}」を「${name(targetId)}」に統合しますか?\n` +
        `移る記録: ${c.records}件 / 現場メモ: ${c.annotations}件\n` +
        `統合元の確定済みの現場情報 ${c.confirmedSections}項目は移りません。\n元に戻す操作はありません。`
      );
      if (!ok) return;
      await send(false);
      onToast({ type: "success", message: "場所を統合しました" });
      setSourceId("");
      setTargetId("");
      load();
    } catch (err) {
      onToast({ type: "error", message: err instanceof Error ? err.message : "統合に失敗しました" });
    } finally {
      setBusy(false);
    }
  }

  const select = (label: string, value: string, set: (v: string) => void) => (
    <label className="block text-sm">
      {label}
      <select value={value} onChange={(e) => set(e.target.value)} className="mt-1 w-full border border-gray-300 rounded-lg px-2 py-2">
        <option value="">選んでください</option>
        {pins.map((p) => <option key={p.id} value={p.id}>{p.name}({p.address})</option>)}
      </select>
    </label>
  );

  return (
    <section className="bg-white rounded-xl border border-gray-200 p-6 sm:p-8 space-y-3">
      <div>
        <h2 className="font-semibold text-gray-900">場所の統合</h2>
        <p className="text-xs text-gray-500 mt-1">
          重複して登録された場所をまとめます。記録と現場メモは統合先に移り、統合元の名前と住所は検索用の別名になります。
        </p>
      </div>
      {candidates.length > 0 && (
        <ul className="space-y-2">
          {candidates.map(({ a, b, meters }) => (
            <li key={`${a.id}|${b.id}`} className="flex flex-wrap items-center justify-between gap-2 border border-gray-200 rounded-lg p-2 text-sm">
              <span className="break-words">{a.name} / {b.name}{meters !== null && `(約${meters}m)`}</span>
              <button type="button" className="border border-gray-300 rounded-lg px-3 py-1"
                onClick={() => { setTargetId(a.id); setSourceId(b.id); }}>
                選ぶ
              </button>
            </li>
          ))}
        </ul>
      )}
      {select("統合元(なくなる場所)", sourceId, setSourceId)}
      {select("統合先(残る場所)", targetId, setTargetId)}
      <button type="button" onClick={merge} disabled={busy || !sourceId || !targetId || sourceId === targetId}
        className="w-full bg-blue-600 text-white rounded-lg py-2.5 font-medium disabled:opacity-50">
        {busy ? "確認中..." : "影響を確認して統合"}
      </button>
    </section>
  );
}
