"use client";

// Web版のスポットのページの中身。
// サーバーと最初の描画は、静的な要約(検索エンジンと JavaScript なしの表示)を出し、
// 読み込み後に、アプリと同じ詳細画面に置き換える。詳細画面は現在時刻や端末の保存内容を使うため、
// サーバーでは描画しない。
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import PhotoGalleryView from "@/components/PhotoGalleryView";
import PhotoShell from "@/components/PhotoShell";
import { useBlockedUserIds } from "@/lib/moderation";
import { filterVisibleSpots, getPhotoSpotsPage } from "@/lib/photoSpots";
import { cleanAddress, getSpotTitle } from "@/lib/spotTitle";
import type { PhotoSpot } from "@/lib/types/photoSpot";

const noop = () => () => {};

export default function PhotoSpotPublic({ spot }: { spot: PhotoSpot }) {
  const isClient = useSyncExternalStore(noop, () => true, () => false);
  return isClient ? <Detail key={spot.id} spot={spot} /> : <Summary spot={spot} />;
}

function Summary({ spot }: { spot: PhotoSpot }) {
  const title = getSpotTitle(spot);
  return (
    <main className="min-h-dvh bg-photo-page text-photo-body p-4 max-w-2xl w-full mx-auto space-y-3">
      {spot.photoUrls[0] && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={spot.photoUrls[0]} alt={title} className="w-full rounded-photo-card" />
      )}
      <h1 className="text-xl font-bold text-photo-ink">{title}</h1>
      <p className="text-sm text-photo-muted">{cleanAddress(spot.address)}</p>
      {spot.bestTime && (
        <p className="text-sm">
          おすすめの時間帯: {spot.bestTime.start}–{spot.bestTime.end}
        </p>
      )}
      {spot.shootingRule && (
        <p className="text-sm">
          撮影のルール: {spot.shootingRule === "permission" ? "要許可・有料" : "撮影OK"}
          {spot.ruleNote ? `(${spot.ruleNote})` : ""}
        </p>
      )}
      {spot.description && <p className="text-sm">{spot.description}</p>}
      <Link href="/" className="text-sm text-photo-accent underline">
        ここトレ！でほかのスポットを見る
      </Link>
    </main>
  );
}

function Detail({ spot }: { spot: PhotoSpot }) {
  const router = useRouter();
  const { user } = useAuth();
  const blockedUserIds = useBlockedUserIds(user?.uid);
  // 「周辺の撮影スポット」用に、ホームと同じ新着の一覧を読む(失敗してもこのスポットは表示する)
  const [others, setOthers] = useState<PhotoSpot[]>([]);
  useEffect(() => {
    getPhotoSpotsPage()
      .then((page) => setOthers(page.spots))
      .catch(() => {});
  }, []);

  return (
    <PhotoShell layout="fixed">
      <PhotoGalleryView
        spots={[spot, ...filterVisibleSpots(others, user?.uid, blockedUserIds).filter((s) => s.id !== spot.id)]}
        loading={false}
        initialSpotId={spot.id}
        onDetailClose={() => router.push("/")}
      />
    </PhotoShell>
  );
}
