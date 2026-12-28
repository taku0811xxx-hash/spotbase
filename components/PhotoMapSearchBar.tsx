"use client";

// 「ここトレ！」地図画面の上部: 検索バー + 絞り込みチップ(近く/朝/日中/夕方/夜/今の季節)。
// 「絞り込み」から、従来の詳細な絞り込み(時間帯・被写体・機材)も開ける。
import { useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import PhotoSpotFilterBar from "@/components/PhotoSpotFilterBar";
import type { PhotoSpotFilters } from "@/lib/photoSpotFilters";
import { hasActivePhotoSpotFilters } from "@/lib/photoSpotFilters";
import type { MapChip } from "@/lib/photoBestTime";

export const MAP_CHIPS: { key: MapChip; label: string }[] = [
  { key: "near", label: "近く" },
  { key: "morning", label: "朝" },
  { key: "day", label: "日中" },
  { key: "evening", label: "夕方" },
  { key: "night", label: "夜" },
  { key: "season", label: "今の季節" },
];

type Props = {
  query: string;
  onQueryChange: (q: string) => void;
  chip: MapChip | null;
  onChipChange: (c: MapChip | null) => void;
  // 「近く」が使えないときの理由(1行)。使えるときは null
  nearUnavailable: string | null;
  filters: PhotoSpotFilters;
  onFiltersChange: (f: PhotoSpotFilters) => void;
  count: number;
};

export default function PhotoMapSearchBar({ query, onQueryChange, chip, onChipChange, nearUnavailable, filters, onFiltersChange, count }: Props) {
  const [detailOpen, setDetailOpen] = useState(false);
  const detailActive = hasActivePhotoSpotFilters(filters);
  return (
    <div className="absolute top-3 left-3 right-3 z-[1100] bg-photo-surface/95 backdrop-blur rounded-photo-card border border-photo-line shadow-photo-card p-3 space-y-2">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-photo-faint pointer-events-none" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="スポット名・エリアで探す"
            aria-label="スポットを検索"
            enterKeyHint="search"
            className="w-full min-h-11 pl-10 pr-10 rounded-photo-control border border-photo-line-strong bg-photo-surface-sub text-photo-ink focus:outline-none focus:ring-2 focus:ring-photo-accent"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange("")}
              aria-label="検索語を消す"
              className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-photo-faint"
            >
              <X size={16} />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setDetailOpen((v) => !v)}
          aria-label="詳しい絞り込み"
          aria-expanded={detailOpen}
          className={`min-w-11 min-h-11 flex items-center justify-center rounded-photo-control border ${
            detailOpen || detailActive
              ? "bg-photo-accent-solid border-photo-accent-solid text-photo-on-amber"
              : "bg-photo-surface-sub border-photo-line-strong text-photo-body"
          }`}
        >
          <SlidersHorizontal size={18} />
        </button>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto whitespace-nowrap -mx-1 px-1" role="group" aria-label="時間帯・季節で絞り込む">
        {MAP_CHIPS.map(({ key, label }) => {
          const active = chip === key;
          const disabled = key === "near" && nearUnavailable !== null;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onChipChange(active ? null : key)}
              aria-pressed={active}
              disabled={disabled}
              className={`shrink-0 min-h-11 px-4 disabled:opacity-40 rounded-photo-pill text-sm font-medium border transition-colors ${
                active
                  ? "bg-photo-accent-solid border-photo-accent-solid text-photo-on-amber font-semibold"
                  : "bg-photo-surface-sub border-photo-line-strong text-photo-body"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {nearUnavailable && <p className="text-photo-caption text-photo-muted truncate">{nearUnavailable}</p>}

      {detailOpen && <PhotoSpotFilterBar filters={filters} onChange={onFiltersChange} />}
      <p className="text-xs text-photo-faint">{count}件の撮影スポット</p>
    </div>
  );
}
