"use client";

// 「ここトレ！」(APP_MODE === 'photo')専用: 全投稿写真を地図上のピンで一覧できる
// 全画面マップビュー。SpotBase本体(pro)向けの地図(app/page.tsx内のcomponents/Map.tsx)
// とは完全に独立しており、"photo_spots"コレクションのみを参照する。
import PhotoStatus from "@/components/PhotoStatus";
import { useBlockedUserIds } from "@/lib/moderation";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { APP_MODE } from "@/lib/config";
import { filterVisibleSpots, getAllPhotoSpots } from "@/lib/photoSpots";
import type { PhotoSpot } from "@/lib/types/photoSpot";
import { EMPTY_PHOTO_SPOT_FILTERS, matchesPhotoSpotFilters, type PhotoSpotFilters } from "@/lib/photoSpotFilters";
import { PHOTO_BOTTOM_NAV_SAFE_PADDING_CLASS } from "@/components/PhotoBottomNav";
import PhotoShell from "@/components/PhotoShell";
import PhotoSpotFilterBar from "@/components/PhotoSpotFilterBar";

// LeafletはSSR非対応なのでクライアント側のみで読み込む
const PhotoSpotsMapView = dynamic(() => import("@/components/PhotoSpotsMapView"), { ssr: false });

export default function PhotoSpotsMapPage() {
  const router = useRouter();
  const { user, photoProfile, loading: authLoading } = useAuth();
  const blockedUserIds = useBlockedUserIds(user?.uid);
  const [spots, setSpots] = useState<PhotoSpot[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [filters, setFilters] = useState<PhotoSpotFilters>(EMPTY_PHOTO_SPOT_FILTERS);
  // 写真をクリックした際に地図をその撮影場所へflyToし、該当ピンを強調表示するためのID
  const [focusedSpotId, setFocusedSpotId] = useState<string | undefined>(undefined);

  // /map?spot=<id> で遷移してきた場合、そのスポットを初期フォーカスにする。
  // useSearchParams()はSuspense境界が必要になるため、CSRのuseEffectで直接読み取る。
  useEffect(() => {
    if (typeof window === "undefined") return;
    const spotId = new URLSearchParams(window.location.search).get("spot");
    if (spotId) setFocusedSpotId(spotId);
  }, []);

  useEffect(() => {
    // pro向けのURLとしてこのページに来た場合は、本体側のホームへ戻す
    if (APP_MODE !== "photo") {
      router.push("/");
      return;
    }
    if (authLoading) return;
    // 未ログインのゲストでも地図・スポット一覧を閲覧できるようにする

    setLoading(true);
    setFetchError(false);
    getAllPhotoSpots()
      .then(setSpots)
      .catch((error) => {
        console.error("ここトレ！: photo_spotsの取得に失敗しました", error);
        setFetchError(true);
      })
      .finally(() => setLoading(false));
  }, [authLoading, user, photoProfile, router, retryKey]);

  const filteredSpots = useMemo(
    () =>
      filterVisibleSpots(spots, user?.uid, blockedUserIds).filter((spot) => matchesPhotoSpotFilters(spot, filters)),
    [spots, filters, user?.uid]
  );

  async function refetchPhotoSpots() {
    try {
      setSpots(await getAllPhotoSpots());
    } catch (error) {
      console.error("ここトレ！: photo_spotsの再取得に失敗しました", error);
      setFetchError(true);
    }
  }

  if (APP_MODE !== "photo") return null;

  return (
    <PhotoShell layout="fixed" onPosted={refetchPhotoSpots}>
      <div className={`relative flex-1 min-h-0 box-border ${PHOTO_BOTTOM_NAV_SAFE_PADDING_CLASS}`}>
        {loading ? (
          <PhotoStatus kind="loading" className="w-full h-full" />
        ) : fetchError ? (
          <PhotoStatus kind="error" onRetry={() => setRetryKey((k) => k + 1)} className="w-full h-full px-6" />
        ) : (
          <>
            {/* z-indexはLeafletのコントロール(zoom等、最大z-index:1000)より確実に
                手前に来るよう余裕を持たせる。ズームコントロールはbottomrightに
                配置しているため通常は重ならないが、二重の対策として設定。 */}
            <div className="absolute top-3 left-3 right-3 z-[1100] bg-photo-surface/95 backdrop-blur rounded-photo-card border border-photo-line shadow-photo-card px-4 py-3">
              <PhotoSpotFilterBar filters={filters} onChange={setFilters} />
              <p className="text-xs text-photo-faint mt-2">
                {filteredSpots.length}件の撮影スポットを表示中
              </p>
            </div>
            <PhotoSpotsMapView
              spots={filteredSpots}
              focusedSpotId={focusedSpotId}
              onMarkerClick={setFocusedSpotId}
            />
          </>
        )}
      </div>
    </PhotoShell>
  );
}
