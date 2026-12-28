"use client";

// 「ここトレ！」スポット詳細の下部に固定する操作バー。「この時間に撮りに行く」(おすすめの時間帯が無ければ「プランに追加」)と共有。
// 共有は端末の共有シート(navigator.share)。使えない環境ではクリップボードにコピーする。
// 公開の投稿は、サイトの URL(NEXT_PUBLIC_PHOTO_SITE_URL)があれば /spot/<id> を送る。画像カードはリンク先の OGP。
import { useState } from "react";
import { createPortal } from "react-dom";
import { motion, type MotionValue } from "framer-motion";
import Link from "next/link";
import { Share2 } from "lucide-react";
import { authorBestTime } from "@/lib/photoBestTime";
import { getSpotTitle } from "@/lib/spotTitle";
import { shareSpotUrl } from "@/lib/photoPublic";
import type { PhotoSpot } from "@/lib/types/photoSpot";

// url を渡すときは、地図のリンクを入れない(リンクが2つあるとプレビューがずれる)
export function buildShareText(spot: PhotoSpot, url?: string | null): string {
  const best = authorBestTime(spot);
  const lines = [`${getSpotTitle(spot)}(ここトレ！)`];
  if (spot.address) lines.push(spot.address);
  if (best) lines.push(`おすすめの時間帯 ${best.start}–${best.end}`);
  if (!url) lines.push(`https://www.google.com/maps/search/?api=1&query=${spot.lat},${spot.lng}`);
  return lines.join("\n");
}

// x: 詳細ビューのスワイプ(戻る)に合わせて横に動かすための値。固定表示のため body に出し、
// 動くパネルの transform の影響(position: fixed が効かなくなる)を受けないようにする。
export default function PhotoSpotCta({ spot, x }: { spot: PhotoSpot; x?: MotionValue<number> }) {
  const [message, setMessage] = useState("");
  // おすすめの時間帯があれば、開始時刻をプランの画面に渡す(Step 4 のタイムラインの初期値)
  const start = authorBestTime(spot)?.start;
  const planHref = `/plan?spot=${encodeURIComponent(spot.id)}${start ? `&t=${encodeURIComponent(start)}` : ""}`;

  async function share() {
    const url = shareSpotUrl(process.env.NEXT_PUBLIC_PHOTO_SITE_URL, spot);
    const text = buildShareText(spot, url);
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: getSpotTitle(spot), text, ...(url && { url }) });
        return;
      }
      await navigator.clipboard.writeText(url ? `${text}\n${url}` : text);
      setMessage("コピーしました");
      window.setTimeout(() => setMessage(""), 2000);
    } catch (e) {
      // 共有シートを閉じた(AbortError)ときは何もしない
      if ((e as { name?: string })?.name !== "AbortError") {
        setMessage("共有できませんでした");
        window.setTimeout(() => setMessage(""), 2000);
      }
    }
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <motion.div
      style={x ? { x } : undefined}
      className="fixed inset-x-0 bottom-[calc(var(--photo-bottom-nav-h)+env(safe-area-inset-bottom))] z-(--z-photo-chrome) px-3 sm:px-4 py-3 bg-photo-page/95 backdrop-blur border-t border-photo-line"
    >
      <div className="flex items-center gap-2 max-w-2xl mx-auto">
        <Link
          href={planHref}
          className="flex-1 min-h-12 flex items-center justify-center rounded-photo-control photo-gradient-accent text-photo-on-amber text-sm font-bold shadow-photo-float"
        >
          {start ? "この時間に撮りに行く" : "プランに追加"}
        </Link>
        <button
          type="button"
          onClick={share}
          aria-label="共有"
          className="min-w-12 min-h-12 flex items-center justify-center rounded-photo-control bg-photo-surface border border-photo-line text-photo-ink"
        >
          <Share2 size={20} />
        </button>
      </div>
      {message && (
        <p role="status" className="text-center text-xs text-photo-muted mt-1">
          {message}
        </p>
      )}
    </motion.div>,
    document.body
  );
}
