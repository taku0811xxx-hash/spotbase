"use client";

// 「ここトレ！」スポット詳細: おすすめの時間帯(投稿者の入力だけ。推定しない)と、参考の時間バー・日の出/日の入り。
import { useMemo } from "react";
import { Sunrise, Sunset } from "lucide-react";
import { getSunTimes } from "@/lib/sunCalc";
import { authorBestTime, hmToMinutes } from "@/lib/photoBestTime";
import type { PhotoSpot } from "@/lib/types/photoSpot";

const BAR_START_MIN = 5 * 60; // 時間バーは 5 時〜 21 時
const BAR_END_MIN = 21 * 60;
const BAR_TICKS = [5, 9, 13, 17, 21];

function fmt(d: Date | null): string {
  return d ? `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : "--:--";
}
const minOf = (d: Date | null) => (d ? d.getHours() * 60 + d.getMinutes() : null);
const pct = (min: number) => Math.min(100, Math.max(0, ((min - BAR_START_MIN) / (BAR_END_MIN - BAR_START_MIN)) * 100));

export default function PhotoBestTime({ spot }: { spot: PhotoSpot }) {
  const sun = useMemo(() => getSunTimes(new Date(), spot.lat, spot.lng), [spot]);
  const best = authorBestTime(spot);

  const riseMin = minOf(sun.sunrise);
  const setMin = minOf(sun.sunset);
  const s = best ? hmToMinutes(best.start) : null;
  const e = best ? hmToMinutes(best.end) : null;

  return (
    <section className="bg-photo-surface rounded-photo-card border border-photo-line p-4 flex-shrink-0" aria-label="おすすめの時間帯">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-photo-body">おすすめの時間帯</h3>
        {best && (
          <span className="text-photo-caption px-2 py-0.5 rounded-photo-pill bg-photo-surface-sub text-photo-muted border border-photo-line">
            投稿者のおすすめ
          </span>
        )}
      </div>

      {best ? (
        <p className="mt-2 text-4xl font-bold tabular-nums tracking-tight text-photo-accent">
          {best.start}–{best.end}
        </p>
      ) : (
        <p className="mt-2 text-sm text-photo-faint">おすすめの時間帯は、まだ入力されていません</p>
      )}

      <div className="mt-4" aria-hidden>
        <div className="relative h-3 rounded-photo-pill bg-photo-surface-strong">
          {s !== null && e !== null && (
            <div
              className="absolute top-0 h-3 rounded-photo-pill bg-photo-accent-solid"
              style={{ left: `${Math.min(98, pct(s))}%`, width: `${Math.max(2, pct(e) - pct(s))}%` }}
            />
          )}
          {riseMin !== null && <div className="absolute -top-1 w-0.5 h-5 bg-photo-muted" style={{ left: `${pct(riseMin)}%` }} />}
          {setMin !== null && <div className="absolute -top-1 w-0.5 h-5 bg-photo-muted" style={{ left: `${pct(setMin)}%` }} />}
        </div>
        <div className="relative mt-1 h-4 text-photo-caption text-photo-faint tabular-nums">
          {BAR_TICKS.map((h) => (
            <span key={h} className="absolute -translate-x-1/2" style={{ left: `${pct(h * 60)}%` }}>
              {h}
            </span>
          ))}
        </div>
      </div>
      {sun.sunset && <p className="mt-1 text-photo-caption text-photo-faint">今日の日の入りは {fmt(sun.sunset)}</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-photo-pill bg-photo-surface-sub border border-photo-line text-photo-body">
          <Sunrise size={14} className="text-photo-accent" /> 日の出 <span className="tabular-nums">{fmt(sun.sunrise)}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-photo-pill bg-photo-surface-sub border border-photo-line text-photo-body">
          <Sunset size={14} className="text-photo-accent" /> 日の入り <span className="tabular-nums">{fmt(sun.sunset)}</span>
        </span>
      </div>
    </section>
  );
}
