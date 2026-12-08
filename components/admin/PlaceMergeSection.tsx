"use client";

// 管理者画面: 重複した場所の統合。片方を選ぶと、もう片方は関連する場所だけに絞る。
// 候補はサーバーに問い合わせず、取得済みの自組織の場所に同じ判定関数を使う(件数の上限で欠けない)。
import { useCallback, useEffect, useMemo, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getAllPins, type Pin } from "@/lib/pins";
import { authFetch } from "@/lib/authFetch";
import { NAME_SIMILARITY, NEARBY_METERS } from "@/lib/placeConfig";
import {
  EMPTY_MERGE_SELECTION, mergeablePlaces, mergeOptions, selectMergePlace, setMergeShowFar,
  type MergeOption, type MergeSide,
} from "@/lib/placeModel";
import { DATA_CHANGED_EVENT, listMerges, notifyDataChanged, undoMerge, type RecentMerge } from "@/lib/trash";
import type { ToastState } from "@/components/Toast";

const THRESHOLDS = { meters: NEARBY_METERS, similarity: NAME_SIMILARITY };
const MAX_LABEL_NAME = 24;
const shorten = (s: string) => (s.length > MAX_LABEL_NAME ? `${s.slice(0, MAX_LABEL_NAME)}…` : s);
const SIDES: [MergeSide, string][] = [["target", "統合先(残る場所)"], ["source", "統合元(なくなる場所)"]];

export default function PlaceMergeSection({ organizationId, onToast }: {
  organizationId: string;
  onToast: (t: ToastState) => void;
}) {
  const [pins, setPins] = useState<Pin[]>([]);
  // 場所ごとの記録の件数(削除を除き、秘匿を含む。管理者だけが読める。確認ダイアログの件数と同じ数え方)
  const [counts, setCounts] = useState<Map<string, number> | null>(null);
  const [selection, setSelection] = useState(EMPTY_MERGE_SELECTION);
  const [busy, setBusy] = useState(false);
  const [merges, setMerges] = useState<RecentMerge[]>([]);
  const { target: targetId, source: sourceId } = selection;

  const load = useCallback(() => {
    listMerges().then(setMerges).catch((e) => console.warn("最近の統合の取得に失敗しました", e));
    getAllPins({ organizationId, category: "", isAdmin: true })
      .then(setPins)
      .catch((e) => console.warn("場所の取得に失敗しました", e));
    getDocs(query(collection(db, "visit_records"), where("organizationId", "==", organizationId)))
      .then((snap) => {
        const next = new Map<string, number>();
        for (const d of snap.docs) {
          const { siteId, deletedAt } = d.data();
          if (!deletedAt) next.set(siteId, (next.get(siteId) ?? 0) + 1);
        }
        setCounts(next);
      })
      .catch((e) => console.warn("記録の件数の取得に失敗しました", e));
  }, [organizationId]);
  useEffect(() => {
    load();
    window.addEventListener(DATA_CHANGED_EVENT, load);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, load);
  }, [load]);

  const places = useMemo(() => mergeablePlaces(pins, organizationId), [pins, organizationId]);
  const name = (id: string) => places.find((p) => p.id === id)?.name ?? "";
  const label = (placeName: string, id: string) => `${placeName}${counts ? `(記録${counts.get(id) ?? 0}件)` : ""}`;
  const why = (o: MergeOption<Pin>) => (o.reasons.length ? `約${o.meters}m・${o.reasons.join("と")}` : "");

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
        `統合元の確定済みの現場情報 ${c.confirmedSections}項目は移りません。\n30日以内なら「最近の統合」から取り消せます。`
      );
      if (!ok) return;
      await send(false);
      onToast({ type: "success", message: "場所を統合しました" });
      setSelection(EMPTY_MERGE_SELECTION);
      notifyDataChanged();
    } catch (err) {
      onToast({ type: "error", message: err instanceof Error ? err.message : "統合に失敗しました" });
    } finally {
      setBusy(false);
    }
  }

  async function undo(m: RecentMerge) {
    const ok = window.confirm(
      `「${m.sourceName}」の「${m.targetName}」への統合を取り消しますか?\n\n` +
      `元に戻るもの: 統合元の場所、移した記録(${m.records}件)と現場メモ、追加した別名\n` +
      `戻らないもの: 統合後に統合先で作った記録(統合先に残ります)、削除したAI案(作り直してください)`
    );
    if (!ok) return;
    setBusy(true);
    try {
      await undoMerge(m.id);
      onToast({ type: "success", message: "統合を取り消しました" });
    } catch (err) {
      onToast({ type: "error", message: err instanceof Error ? err.message : "取り消しに失敗しました" });
    } finally {
      setBusy(false);
    }
  }

  const select = ([side, title]: [MergeSide, string]) => {
    const { options, filtered, noRelated } = mergeOptions(places, selection, side, THRESHOLDS);
    const chosen = options.find((o) => o.place.id === selection[side]);
    const noteId = `merge-${side}-note`;
    return (
      <div key={side} className="min-w-0 text-sm">
        <label htmlFor={`merge-${side}`} className="block">{title}</label>
        <select id={`merge-${side}`} value={selection[side]} title={name(selection[side])} aria-describedby={noteId}
          onChange={(e) => setSelection(selectMergePlace(places, selection, side, e.target.value, THRESHOLDS))}
          className="mt-1 w-full min-w-0 truncate border border-gray-300 rounded-lg px-2 py-2">
          <option value="">{filtered && noRelated ? "関連する候補はありません" : "選んでください"}</option>
          {options.map((o) => (
            <option key={o.place.id} value={o.place.id} title={`${o.place.name}(${o.place.address})`}>
              {label(shorten(o.place.name), o.place.id)}{why(o) && ` ${why(o)}`}
            </option>
          ))}
        </select>
        <p id={noteId} aria-live="polite"
          className={noRelated && !chosen ? "sr-only" : "mt-1 text-xs text-gray-500 break-words"}>
          {chosen
            ? `${chosen.place.name}(${chosen.place.address})${why(chosen) && ` / ${why(chosen)}`}`
            : filtered ? (noRelated ? "関連する候補はありません" : `関連する候補 ${options.length}件`) : ""}
        </p>
        {noRelated && (
          <label className="mt-1 flex items-center gap-2 text-xs">
            <input type="checkbox" checked={selection.showFar}
              onChange={(e) => setSelection(setMergeShowFar(places, selection, e.target.checked, THRESHOLDS))} />
            距離や名前が離れた場所も表示する
          </label>
        )}
      </div>
    );
  };

  return (
    <section className="bg-white rounded-xl border border-gray-200 p-6 sm:p-8 space-y-3">
      <div>
        <h2 className="font-semibold text-gray-900">場所の統合</h2>
        <p className="text-xs text-gray-500 mt-1">
          重複して登録された場所をまとめます。記録と現場メモは統合先に移り、統合元の名前と住所は検索用の別名になります。
        </p>
      </div>
      <p className="text-sm text-gray-700">統合先に残り、統合元はなくなります。30日以内なら取り消せます。</p>
      {SIDES.map(select)}
      <button type="button" onClick={merge} disabled={busy || !sourceId || !targetId || sourceId === targetId}
        className="w-full bg-blue-600 text-white rounded-lg py-2.5 font-medium disabled:opacity-50">
        {busy ? "確認中..." : "影響を確認して統合"}
      </button>
      {merges.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">最近の統合(30日以内)</h3>
          <ul className="space-y-2">
            {merges.map((m) => (
              <li key={m.id} className="border border-gray-200 rounded-lg p-3 text-sm space-y-2">
                <p className="break-words">{m.sourceName} → {m.targetName}</p>
                <p className="text-xs text-gray-500">{m.mergedByName} / {new Date(m.mergedAt).toLocaleString("ja-JP")} / 記録{m.records}件</p>
                {m.tooLarge ? (
                  <p className="text-xs text-gray-500">記録が多すぎるため、画面からは取り消せません</p>
                ) : (
                  <button type="button" disabled={busy} onClick={() => undo(m)}
                    className="border border-gray-300 rounded-lg px-3 py-1 text-sm disabled:opacity-50">
                    統合を取り消す
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
