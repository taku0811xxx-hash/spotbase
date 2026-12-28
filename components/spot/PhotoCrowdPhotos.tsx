"use client";

// 「ここトレ！」スポット詳細: みんなの写真。各写真に「16:41 · 24mm」(撮影時刻 · 焦点距離)を重ねる。
// 焦点距離が無ければ時刻のみ、どちらも無ければ重ねない。
import { getPhotoSpotPhotos } from "@/lib/photoSpots";
import { getSpotTitle } from "@/lib/spotTitle";
import type { PhotoSpot } from "@/lib/types/photoSpot";

// "24 mm" / "24.0mm" などの文字列を "24mm" にそろえる
export function focalLabel(focalLength: string | undefined): string | null {
  const n = parseFloat(focalLength ?? "");
  return Number.isFinite(n) && n > 0 ? `${Math.round(n * 10) / 10}mm` : null;
}

export function shotTimeLabel(shotAt: string | undefined): string | null {
  if (!shotAt) return null;
  const d = new Date(shotAt);
  if (Number.isNaN(d.getTime())) return null;
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export default function PhotoCrowdPhotos({
  spot,
  selectedUrl,
  onSelect,
}: {
  spot: PhotoSpot;
  selectedUrl?: string;
  onSelect?: (url: string) => void;
}) {
  const photos = getPhotoSpotPhotos(spot);
  if (photos.length === 0) return null;
  return (
    <section className="flex-shrink-0" aria-label="みんなの写真">
      <h3 className="text-sm font-semibold text-photo-body mb-2">みんなの写真</h3>
      <ul className="flex gap-2 overflow-x-auto pb-1">
        {photos.map((p, i) => {
          const label = [shotTimeLabel(p.exif?.shotAt), focalLabel(p.exif?.focalLength)].filter(Boolean).join(" · ");
          const active = selectedUrl === p.url;
          return (
            <li key={`${p.url}-${i}`} className="flex-shrink-0">
              <button
                type="button"
                onClick={() => onSelect?.(p.url)}
                className={`relative block w-28 h-28 rounded-photo-control overflow-hidden bg-photo-surface-sub border ${
                  active ? "border-photo-accent-solid" : "border-photo-line"
                }`}
                aria-label={`${getSpotTitle(spot)}の写真${label ? `(${label})` : ""}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                {label && (
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-1.5 pt-4 pb-1 text-photo-caption font-semibold text-photo-on-media tabular-nums text-left">
                    {label}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
