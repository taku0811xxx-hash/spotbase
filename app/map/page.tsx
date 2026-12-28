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
import { getSpotTitle } from "@/lib/spotTitle";
import PhotoMapSearchBar from "@/components/PhotoMapSearchBar";
import { readPhotoIntro, writePhotoIntro } from "@/lib/photoIntro";
import PhotoMapCard from "@/components/PhotoMapCard";
import { authorBestTime, distanceKm, matchesMapChip, sortByDistance, type MapChip } from "@/lib/photoBestTime";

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
  // 初回の紹介で「あとで」を選んだ場合は、現在地の許可を求めない(「現在地を使う」を押すまで)
  const [introLater, setIntroLater] = useState<boolean | null>(null);
  const [mapKey, setMapKey] = useState(0);
  useEffect(() => {
    // pro では何もしない(この下の早期 return より前にフックが動くため、ここで止める)
    if (APP_MODE !== "photo") return;
    readPhotoIntro().then((v) => setIntroLater(v === "later"));
  }, []);
  async function useCurrentLocation() {
    await writePhotoIntro("location");
    setIntroLater(false);
    setMapKey((k) => k + 1); // 地図を作り直し、現在地を取得させる
  }
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState<MapChip | null>(null);
  // 「近く」用の現在地。紹介画面で「あとで」を選んだ間は、許可を求めない
  const [here, setHere] = useState<{ lat: number; lng: number } | "denied" | null>(null);
  useEffect(() => {
    if (APP_MODE !== "photo" || introLater !== false) return;
    if (!navigator.geolocation) {
      setHere("denied");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => setHere({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => setHere("denied"),
      { timeout: 10000, maximumAge: 5 * 60 * 1000 }
    );
  }, [introLater]);
  const position = here === "denied" ? null : here;
  const nearUnavailable = position
    ? null
    : introLater
      ? "「近く」は、「現在地を使う」で位置情報を許可すると使えます"
      : here === "denied"
        ? "「近く」は、位置情報を許可すると使えます"
        : "現在地を確認しています…";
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

  const filteredSpots = useMemo(() => {
    const q = query.trim().toLowerCase();
    const now = new Date();
    const list = filterVisibleSpots(spots, user?.uid, blockedUserIds).filter((spot) => {
      if (!matchesPhotoSpotFilters(spot, filters)) return false;
      if (q && !`${getSpotTitle(spot)} ${spot.address} ${spot.description ?? ""}`.toLowerCase().includes(q)) return false;
      return chip ? matchesMapChip(chip, spot, now) : true;
    });
    return chip === "near" && position ? sortByDistance(list, position) : list;
  }, [spots, filters, query, chip, position, user?.uid, blockedUserIds]);

  // ピンの時刻ラベル(投稿者のおすすめの時間帯の開始。無ければラベルなし)
  const pinLabels = useMemo(() => {
    const labels: Record<string, string> = {};
    for (const spot of filteredSpots) {
      const start = authorBestTime(spot)?.start;
      if (start) labels[spot.id] = start;
    }
    return labels;
  }, [filteredSpots]);

  const focusedSpot = focusedSpotId ? filteredSpots.find((s) => s.id === focusedSpotId) : undefined;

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
        {loading || introLater === null ? (
          <PhotoStatus kind="loading" className="w-full h-full" />
        ) : fetchError ? (
          <PhotoStatus kind="error" onRetry={() => setRetryKey((k) => k + 1)} className="w-full h-full px-6" />
        ) : (
          <>
            <PhotoMapSearchBar
              query={query}
              onQueryChange={setQuery}
              chip={chip}
              onChipChange={setChip}
              nearUnavailable={nearUnavailable}
              filters={filters}
              onFiltersChange={setFilters}
              count={filteredSpots.length}
            />
            <PhotoSpotsMapView
              key={mapKey}
              preferCurrentLocation={!introLater}
              spots={filteredSpots}
              focusedSpotId={focusedSpotId}
              onMarkerClick={setFocusedSpotId}
              pinLabels={pinLabels}
              showPopup={false}
            />
            {introLater && (
              <button
                type="button"
                onClick={useCurrentLocation}
                className="absolute right-3 bottom-[calc(var(--photo-bottom-nav-h)+env(safe-area-inset-bottom)+5.5rem)] z-[1100] min-h-11 px-4 rounded-photo-pill bg-photo-surface border border-photo-accent-line text-photo-accent text-sm font-semibold shadow-photo-card"
              >
                現在地を使う
              </button>
            )}
            {focusedSpot && (
              <PhotoMapCard
                spot={focusedSpot}
                onClose={() => setFocusedSpotId(undefined)}
              />
            )}
            {/* 「近く」: 近い順の一覧。押すと地図がその場所へ移り、下のカードになる */}
            {!focusedSpot && chip === "near" && position && filteredSpots.length > 0 && (
              <ol
                aria-label="近い順の撮影スポット"
                className="absolute left-3 right-16 bottom-[calc(var(--photo-bottom-nav-h)+env(safe-area-inset-bottom)+0.75rem)] z-[1100] flex gap-2 overflow-x-auto"
              >
                {filteredSpots.slice(0, 10).map((s) => (
                  <li key={s.id} className="flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => setFocusedSpotId(s.id)}
                      className="w-40 min-h-14 px-3 py-2 text-left rounded-photo-card bg-photo-surface border border-photo-line shadow-photo-pop"
                    >
                      <span className="block text-sm font-semibold text-photo-heading truncate">{getSpotTitle(s)}</span>
                      <span className="block text-xs text-photo-muted tabular-nums">{distanceKm(position, s).toFixed(1)} km</span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </div>
    </PhotoShell>
  );
}
