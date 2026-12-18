"use client";

// 「ここトレ！」スポット詳細: おすすめ時間帯と季節を、投稿者本人があとから編集する(撮影ポイントの追加・編集と同じ導線)。
// 本人以外には何も出さない。空にして保存すると、その項目を削除する(写真の撮影時刻などからの自動表示に戻る)。
import { useState } from "react";
import { Clock } from "lucide-react";
import { updatePhotoSpotBest } from "@/lib/photoSpots";
import { sanitizeBestTime, sanitizeMonths } from "@/lib/photoBestTime";
import type { PhotoSpot, PhotoSpotBestTime } from "@/lib/types/photoSpot";

type Props = {
  spot: PhotoSpot;
  isOwner: boolean;
  // 保存できたら、画面の表示に反映するための新しい値を返す
  onSaved: (patch: { bestTime?: PhotoSpotBestTime; bestMonths?: number[] }) => void;
};

export default function PhotoBestEdit({ spot, isOwner, onSaved }: Props) {
  const [editing, setEditing] = useState(false);
  const [start, setStart] = useState(spot.bestTime?.start ?? "");
  const [end, setEnd] = useState(spot.bestTime?.end ?? "");
  const [months, setMonths] = useState<number[]>(sanitizeMonths(spot.bestMonths) ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (!isOwner) return null;

  function open() {
    setStart(spot.bestTime?.start ?? "");
    setEnd(spot.bestTime?.end ?? "");
    setMonths(sanitizeMonths(spot.bestMonths) ?? []);
    setError("");
    setEditing(true);
  }

  async function save() {
    const bestTime = start || end ? sanitizeBestTime({ start, end }) : undefined;
    if ((start || end) && !bestTime) {
      setError("おすすめ時間帯は、開始と終了の両方を、開始より後の終了で入力してください(例 16:00〜17:30)");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const saved = await updatePhotoSpotBest(spot, { bestTime, bestMonths: months });
      onSaved(saved);
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存できませんでした。時間をおいてもう一度お試しください。");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <button
        type="button"
        onClick={open}
        className="self-start min-h-11 px-4 inline-flex items-center gap-1.5 rounded-photo-control border border-photo-accent-line text-photo-accent text-sm font-semibold"
      >
        <Clock size={16} /> おすすめの時間帯・季節を編集
      </button>
    );
  }

  return (
    <section className="bg-photo-surface rounded-photo-card border border-photo-accent-line p-4 space-y-3 flex-shrink-0" aria-label="おすすめの時間帯・季節を編集">
      <h3 className="text-sm font-semibold text-photo-body">おすすめの時間帯・季節</h3>
      <div className="flex items-center gap-2">
        <input type="time" value={start} onChange={(e) => setStart(e.target.value)} aria-label="開始" className="flex-1 min-w-0 min-h-11 border border-photo-line-strong rounded-photo-control px-3 tabular-nums" />
        <span className="text-photo-muted">〜</span>
        <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} aria-label="終了" className="flex-1 min-w-0 min-h-11 border border-photo-line-strong rounded-photo-control px-3 tabular-nums" />
      </div>
      <div className="grid grid-cols-6 gap-1.5" role="group" aria-label="おすすめの季節(月)">
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
          const on = months.includes(m);
          return (
            <button
              key={m}
              type="button"
              aria-pressed={on}
              onClick={() => setMonths((prev) => (on ? prev.filter((x) => x !== m) : [...prev, m].sort((a, b) => a - b)))}
              className={`min-h-11 rounded-photo-control border text-xs tabular-nums ${
                on ? "bg-photo-accent-solid border-photo-accent-solid text-photo-on-amber font-semibold" : "bg-photo-surface-sub border-photo-line-strong text-photo-body"
              }`}
            >
              {m}月
            </button>
          );
        })}
      </div>
      <p className="text-photo-caption text-photo-faint">空にして保存すると、写真の撮影時刻などからの自動表示に戻ります。</p>
      {error && <p className="text-sm text-photo-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={saving} onClick={save} className="flex-1 min-h-12 rounded-photo-control photo-gradient-accent text-photo-on-amber font-bold disabled:opacity-50">
          {saving ? "保存中..." : "保存する"}
        </button>
        <button type="button" disabled={saving} onClick={() => setEditing(false)} className="min-h-12 px-4 rounded-photo-control border border-photo-line-strong text-photo-body text-sm">
          キャンセル
        </button>
      </div>
    </section>
  );
}
