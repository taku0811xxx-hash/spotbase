"use client";

// 「ここトレ！」スポット詳細: 周辺の駐車場・アクセス。構造化データ(parkingLots)があれば一覧、
// 無ければ Google マップの検索リンク。写真ごとの自由文(parkingInfo)があれば添える。
import { Car } from "lucide-react";
import type { PhotoSpot } from "@/lib/types/photoSpot";

export default function PhotoParking({ spot, parkingInfo }: { spot: PhotoSpot; parkingInfo?: string }) {
  return (
    <section className="bg-photo-surface rounded-photo-card border border-photo-line p-4 flex-shrink-0" aria-label="駐車場">
      <h3 className="text-sm font-semibold text-photo-body mb-2 flex items-center gap-1.5">
        <Car size={16} className="text-photo-accent" /> 周辺の駐車場・アクセス
      </h3>
      {parkingInfo && <p className="text-sm text-photo-body mb-2">{parkingInfo}</p>}
      {spot.parkingLots && spot.parkingLots.length > 0 ? (
        <ul className="space-y-2">
          {spot.parkingLots.map((lot, i) => (
            <li key={`${lot.name}-${i}`} className="border border-photo-line-soft rounded-photo-control px-3 py-2 bg-photo-surface-sub">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-photo-heading">{lot.name}</p>
                {lot.isCoinParking && (
                  <span className="text-photo-nav px-1.5 py-0.5 rounded-photo-pill bg-blue-500/15 text-blue-300 flex-shrink-0">
                    コインパーキング
                  </span>
                )}
              </div>
              <p className="text-xs text-photo-muted mt-0.5">
                {lot.distance}
                {lot.capacity && ` ・ ${lot.capacity}`}
              </p>
              {lot.note && <p className="text-xs text-photo-accent mt-1">⚠ {lot.note}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <div className="text-xs text-photo-faint space-y-1">
          {!parkingInfo && <p>※周辺のコインパーキングをご利用ください</p>}
          <a
            href={`https://www.google.com/maps/search/駐車場/@${spot.lat},${spot.lng},16z`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center min-h-11 text-photo-accent hover:text-photo-accent-strong font-medium"
          >
            Google Mapsで周辺の駐車場を検索 →
          </a>
        </div>
      )}
    </section>
  );
}
