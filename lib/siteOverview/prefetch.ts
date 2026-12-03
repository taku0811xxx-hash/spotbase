// 現場(ピン)の保存後に、見取り図のキャッシュを裏で作っておく。pro専用。
// 結果は待たず、失敗は無視する(ピンの保存に影響させない)。
import { authFetch } from "@/lib/authFetch";
import { APP_MODE } from "@/lib/config";

export function prefetchSiteOverview(lat: number, lng: number): void {
  if (APP_MODE !== "pro" || typeof window === "undefined") return;
  // radius は事前確認画面(SitePreviewSheet)の既定値と揃える
  void authFetch(`/api/site-overview?lat=${lat}&lng=${lng}&radius=250&prefetch=1`, { keepalive: true }).catch(() => {});
}
