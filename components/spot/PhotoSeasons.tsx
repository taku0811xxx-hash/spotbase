"use client";

// 「ここトレ！」スポット詳細: おすすめの季節(12か月)。投稿者の入力があればそれを、
// 無ければ撮影月から出す(lib/photoBestTime.ts の seasonMonths)。
import { sanitizeMonths, seasonMonths } from "@/lib/photoBestTime";
import type { PhotoSpot } from "@/lib/types/photoSpot";

export default function PhotoSeasons({ spot }: { spot: PhotoSpot }) {
  const months = seasonMonths(spot);
  if (months.length === 0) return null;
  const fromAuthor = !!sanitizeMonths(spot.bestMonths);
  return (
    <section className="bg-photo-surface rounded-photo-card border border-photo-line p-4 flex-shrink-0" aria-label="おすすめの季節">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-photo-body">おすすめの季節</h3>
        <span className="text-photo-caption text-photo-faint">{fromAuthor ? "投稿者のおすすめ" : "撮影された月"}</span>
      </div>
      <ul className="mt-3 grid grid-cols-6 gap-1.5">
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
          const on = months.includes(m);
          return (
            <li
              key={m}
              className={`text-center text-xs py-1.5 rounded-photo-control border tabular-nums ${
                on
                  ? "bg-photo-accent-solid border-photo-accent-solid text-photo-on-amber font-semibold"
                  : "bg-photo-surface-sub border-photo-line text-photo-faint"
              }`}
              aria-label={`${m}月${on ? "(おすすめ)" : ""}`}
            >
              {m}月
            </li>
          );
        })}
      </ul>
    </section>
  );
}
