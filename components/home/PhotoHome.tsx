"use client";

// 「ここトレ！」(photoモード)のホーム(写真ギャラリー)。app/page.tsx から呼ばれる。
// "photo_spots"コレクションのみを読む(pro向けの pins には触れない)。
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useBlockedUserIds } from "@/lib/moderation";
import { filterVisibleSpots, getPhotoSpotsPage, type PhotoSpotsPage } from "@/lib/photoSpots";
import type { PhotoSpot } from "@/lib/types/photoSpot";
import PhotoGalleryView from "@/components/PhotoGalleryView";
import PhotoShell, { type PhotoShellHandle } from "@/components/PhotoShell";
import QuickMemoButton from "@/components/QuickMemoButton";
import PhotoIntro from "@/components/PhotoIntro";

export default function PhotoHome() {
  const { user, loading: authLoading } = useAuth();
  const blockedUserIds = useBlockedUserIds(user?.uid);
  const shellRef = useRef<PhotoShellHandle>(null);
  const [photoSpots, setPhotoSpots] = useState<PhotoSpot[]>([]);
  const [loadingPhotoSpots, setLoadingPhotoSpots] = useState(true);
  const [photoSpotsError, setPhotoSpotsError] = useState(false);
  const [photoSpotsRetryKey, setPhotoSpotsRetryKey] = useState(0);
  const [loadingMorePhotoSpots, setLoadingMorePhotoSpots] = useState(false);
  const [photoSpotsCursor, setPhotoSpotsCursor] = useState<PhotoSpotsPage["cursor"]>(null);
  const [hasMorePhotoSpots, setHasMorePhotoSpots] = useState(false);
  // 地図一覧ページの「詳細を見る」(/?spot=<id>)から遷移してきた場合、そのスポットを自動選択するためのID。
  // useSearchParams()はSuspense境界が必要になるため、CSRのuseEffectでクエリを直接読み取る。
  const [initialPhotoSpotId, setInitialPhotoSpotId] = useState<string | undefined>(undefined);
  useEffect(() => {
    const spotId = new URLSearchParams(window.location.search).get("spot");
    if (spotId) setInitialPhotoSpotId(spotId);
  }, []);

  useEffect(() => {
    if (authLoading) return;
    // 未ログインのゲストでもスポット一覧は閲覧できる(photo_spotsのFirestoreルールも
    // 公開分は未ログイン読み取り許可済み)。ログイン要求は「いいね」等アクション単位で行う。
    setLoadingPhotoSpots(true);
    setPhotoSpotsError(false);
    getPhotoSpotsPage()
      .then((page) => {
        setPhotoSpots(page.spots);
        setPhotoSpotsCursor(page.cursor);
        setHasMorePhotoSpots(page.hasMore);
      })
      .catch((error) => {
        console.error("ここトレ！: photo_spotsの取得に失敗しました", error);
        setPhotoSpotsError(true);
      })
      .finally(() => setLoadingPhotoSpots(false));
  }, [authLoading, user, photoSpotsRetryKey]);

  // 投稿完了後、TOPギャラリーにすぐ反映されるよう"photo_spots"を1ページ目から取り直す
  async function refetchPhotoSpots() {
    const page = await getPhotoSpotsPage();
    setPhotoSpots(page.spots);
    setPhotoSpotsCursor(page.cursor);
    setHasMorePhotoSpots(page.hasMore);
  }

  // ギャラリー下端に到達した際に呼ばれる、次ページの追加読み込み
  // (Firestoreの読み取り件数課金を抑えるため、初回は20件のみ取得し以降はスクロールに応じて取得)
  async function loadMorePhotoSpots() {
    if (loadingMorePhotoSpots || !hasMorePhotoSpots) return;
    setLoadingMorePhotoSpots(true);
    try {
      const page = await getPhotoSpotsPage(20, photoSpotsCursor);
      setPhotoSpots((prev) => [...prev, ...page.spots]);
      setPhotoSpotsCursor(page.cursor);
      setHasMorePhotoSpots(page.hasMore);
    } catch (error) {
      console.error("ここトレ！: photo_spotsの追加取得に失敗しました", error);
    } finally {
      setLoadingMorePhotoSpots(false);
    }
  }

  if (authLoading) {
    return (
      <div className="h-dvh flex items-center justify-center bg-photo-page text-sm text-photo-muted">
        読み込み中...
      </div>
    );
  }

  return (
    <PhotoShell ref={shellRef} layout="fixed" onPosted={refetchPhotoSpots}>
      <PhotoIntro />
      <QuickMemoButton onRequestLogin={() => shellRef.current?.requestLogin()} />
      <PhotoGalleryView
        spots={filterVisibleSpots(photoSpots, user?.uid, blockedUserIds)}
        loading={loadingPhotoSpots}
        error={photoSpotsError}
        onRetry={() => setPhotoSpotsRetryKey((k) => k + 1)}
        initialSpotId={initialPhotoSpotId}
        onLoadMore={loadMorePhotoSpots}
        hasMore={hasMorePhotoSpots}
        loadingMore={loadingMorePhotoSpots}
      />
    </PhotoShell>
  );
}
