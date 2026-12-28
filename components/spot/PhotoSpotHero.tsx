"use client";

// 「ここトレ！」スポット詳細の先頭の画像。画面幅いっぱい・高さ約 224px・object-cover。
// 画像が無い(または読み込めない)ときは、夕焼けグラデーション+太陽の光のプレースホルダーにする。
import { useState } from "react";
import { ChevronLeft } from "lucide-react";

export default function PhotoSpotHero({ url, title, onBack }: { url?: string; title: string; onBack?: () => void }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = !!url && failedUrl !== url;
  return (
    <div className="relative w-full h-56 flex-shrink-0 overflow-hidden bg-photo-surface-sub">
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={title} onError={() => setFailedUrl(url ?? null)} className="w-full h-full object-cover" />
      ) : (
        <div
          role="img"
          aria-label={`${title}(写真なし)`}
          className="w-full h-full relative"
          style={{ background: "linear-gradient(to bottom, #2b2f66 0%, #4a3a7a 32%, #8d4570 60%, #cf6f5a 82%, #f0a04a 100%)" }}
        >
          <div
            aria-hidden
            className="absolute left-1/2 bottom-0 w-[80%] aspect-square rounded-full"
            style={{
              background: "radial-gradient(circle, rgba(255,240,180,0.8) 0%, rgba(255,226,150,0.4) 22%, rgba(255,210,130,0) 52%)",
              transform: "translate(-50%, 50%)",
              filter: "blur(6px)",
            }}
          />
        </div>
      )}
      {/* 画像の上端を少し暗くして、戻るボタンを読みやすくする */}
      <div aria-hidden className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/50 to-transparent pointer-events-none" />
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          aria-label="一覧に戻る"
          className="absolute left-3 top-[calc(env(safe-area-inset-top)+0.5rem)] z-30 min-h-11 pl-2 pr-3 inline-flex items-center gap-0.5 rounded-photo-pill bg-black/50 text-photo-on-media text-sm font-semibold"
        >
          <ChevronLeft size={18} /> 一覧
        </button>
      )}
    </div>
  );
}
