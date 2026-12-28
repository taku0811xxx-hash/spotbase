"use client";

// 「ここトレ！」地図画面の下に出る、選択中スポットのカード(サムネ・名前・エリア・おすすめ時間帯)。
import Link from "next/link";
import { photoSpotHref } from "@/lib/photoSpotHref";
import { ChevronRight, X } from "lucide-react";
import { getSpotTitle } from "@/lib/spotTitle";
import { authorBestTime } from "@/lib/photoBestTime";
import type { PhotoSpot } from "@/lib/types/photoSpot";

export default function PhotoMapCard({
  spot,
  onClose,
}: {
  spot: PhotoSpot;
  onClose: () => void;
}) {
  const thumb = spot.photoUrls?.[0];
  const best = authorBestTime(spot);
  return (
    <div className="absolute inset-x-3 bottom-[calc(var(--photo-bottom-nav-h)+env(safe-area-inset-bottom)+0.75rem)] z-[1100] flex items-stretch gap-3 bg-photo-surface rounded-photo-card border border-photo-line shadow-photo-pop p-2">
      <Link href={photoSpotHref(spot.id)} className="flex flex-1 min-w-0 items-center gap-3" aria-label={`${getSpotTitle(spot)}の詳細を見る`}>
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb} alt="" className="w-16 h-16 rounded-photo-control object-cover flex-shrink-0" />
        ) : (
          <div className="w-16 h-16 rounded-photo-control bg-photo-surface-sub flex-shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-photo-heading truncate">{getSpotTitle(spot)}</p>
          <p className="text-xs text-photo-muted truncate">{spot.address}</p>
          {best && (
            <span className="inline-block mt-1 text-xs font-semibold tabular-nums px-2 py-0.5 rounded-photo-pill bg-photo-accent/15 text-photo-accent border border-photo-accent-line">
              {best.start}–{best.end}
            </span>
          )}
        </div>
        <ChevronRight size={18} className="text-photo-faint flex-shrink-0" aria-hidden />
      </Link>
      <button
        type="button"
        onClick={onClose}
        aria-label="カードを閉じる"
        className="w-11 min-h-11 flex items-start justify-center pt-2 text-photo-faint flex-shrink-0"
      >
        <X size={18} />
      </button>
    </div>
  );
}
