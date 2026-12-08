"use client";

// 事前確認: サーバー経由で作る簡易見取り図。描き込みは表示だけ(編集は「見取り図」タブ)。
import Icon from "@/components/icons/Icon";
import { useState } from "react";
import { createPortal } from "react-dom";
import { authFetch } from "@/lib/authFetch";
import { APP_MODE } from "@/lib/config";
import type { OverviewCollection } from "@/lib/siteOverview/toGeoJson";
import { KIND_META, formatDaysAgo, measureText } from "@/lib/siteAnnotations";
import OverviewCanvas from "./OverviewCanvas";
import { useSiteAnnotations } from "./useSiteAnnotations";

type Overview = { center: { lat: number; lng: number }; radius: number; geojson: OverviewCollection; sparse: boolean; partial?: boolean; fetchedAt?: number; stale?: boolean; refreshFailed?: boolean };

type Props = {
  lat: number; lng: number; name: string; onClose: () => void; onOpenSiteMap: () => void;
  pinId: string; organizationId: string; category: string;
};

export default function SitePreviewSheet({ lat, lng, name, onClose, onOpenSiteMap, pinId, organizationId, category }: Props) {
  const { annotations, ready } = useSiteAnnotations(pinId, organizationId, category);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = annotations.find((a) => a.id === selectedId) ?? null;
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tooLarge, setTooLarge] = useState(false);
  const lastUpdated = annotations.reduce((m, a) => Math.max(m, a.updatedAt?.toMillis() ?? 0), 0);

  // refresh: キャッシュを使わずに取り直す。失敗しても表示中の見取り図は残す
  const loadOverview = (radius = 250, refresh = false) => {
    if (loading || (data && !refresh)) return;
    setLoading(true);
    setError(null);
    setTooLarge(false);
    authFetch(`/api/site-overview?lat=${lat}&lng=${lng}&radius=${radius}${refresh ? "&refresh=1" : ""}`)
      .then(async (res) => {
        const j = await res.json().catch(() => ({}));
        if (!res.ok) {
          setTooLarge(j.kind === "too_large");
          throw new Error(j.error ?? "取得に失敗しました");
        }
        setData(j as Overview);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "取得に失敗しました"))
      .finally(() => setLoading(false));
  };

  if (APP_MODE !== "pro") return null;

  // body直下に描画する(詳細パネル内だとヘッダーの下に潜るため)
  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-end md:items-center justify-center bg-ink/50" onClick={onClose}>
      <div
        role="dialog"
        aria-label="事前確認"
        className="sb-panel text-ink w-full md:max-w-3xl max-h-[92dvh] overflow-y-auto !rounded-t-panel max-md:!rounded-b-none p-[var(--sb-modal-pad)] space-y-[var(--sb-modal-gap)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold truncate min-w-0">事前確認:{name}</h2>
          <button onClick={onClose} aria-label="閉じる" className="sb-icon-btn"><Icon name="close" size={20} /></button>
        </div>
        <div className="sb-card text-sm px-3 py-2 flex items-center gap-2 flex-wrap">
          <span className="text-ink-sub">
            {!ready ? "描き込みを読み込めません"
              : annotations.length > 0 ? `この現場には ${annotations.length} 件の記録があります(最終更新: ${formatDaysAgo(Math.max(0, Math.floor((Date.now() - lastUpdated) / 86400000)))})`
              : "この現場の記録はまだありません。"}
          </span>
          <button type="button" onClick={onOpenSiteMap} className="sb-btn-primary ml-auto shrink-0">見取り図タブで開く</button>
        </div>
        {!data && !loading && !error && (
          <button type="button" onClick={() => loadOverview()} className="sb-btn w-full">簡易見取り図を表示</button>
        )}
          <div>
            {loading && (
              <p role="status" className={`text-sm text-ink-sub text-center ${data ? "py-2" : "py-8"}`}>
                {data ? "見取り図を更新中…" : "見取り図を生成中…"}
                <br />
                混雑時は、最大1分ほどかかります。
              </p>
            )}
            {error && (
              <div className="py-4 space-y-2">
                <p className="text-sm font-bold text-alert-text">{error}</p>
                <button type="button" onClick={() => loadOverview(tooLarge ? 150 : 250, !!data)}
                  className="sb-btn-primary">
                  {tooLarge ? "範囲を150mに縮めて再試行" : "再試行"}
                </button>
              </div>
            )}
            {data && (
              <>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-sm text-ink-sub">
                    {data.fetchedAt ? `取得日: ${new Date(data.fetchedAt).toLocaleDateString("ja-JP")}` : ""}
                  </span>
                  <button type="button" disabled={loading} onClick={() => loadOverview(data.radius, true)}
                    className="sb-btn disabled:opacity-50">
                    更新
                  </button>
                </div>
                {(data.stale || data.refreshFailed) && (
                  <p className="sb-card-alert text-sm font-bold p-3 mb-2">
                    <span aria-hidden="true">▲ </span>
                    {data.stale
                      ? "古い情報です。最新の地図データを取得できなかったため、以前に取得した見取り図を表示しています。"
                      : "更新できなかったため、前回取得した見取り図を表示しています。"}
                  </p>
                )}
                {data.sparse && (
                  <p className="sb-card-alert text-sm font-bold p-3 mb-2">
                    <span aria-hidden="true">▲ </span>
                    この地域は地図データが乏しく、見取り図の情報が十分ではありません。「見取り図」タブの航空写真で周辺をご確認ください。
                  </p>
                )}
                {data.partial && (
                  <p className="sb-card-alert text-sm font-bold p-3 mb-2">
                    <span aria-hidden="true">▲ </span>
                    建物や道路が多い地域のため、一部のデータが欠けている可能性があります。「見取り図」タブの航空写真も併せてご確認ください。
                  </p>
                )}
                <OverviewCanvas center={data.center} radius={data.radius} geojson={data.geojson}
                  annotations={annotations} selectedId={selectedId} onSelect={setSelectedId} />
                <p className="text-sm text-ink-sub mt-2">
                  OpenStreetMap のデータに基づく概略図です。実際と異なる場合があります。電源・回線の情報は含みません。
                </p>
                <p className="text-sm text-ink-sub">© OpenStreetMap contributors</p>
              </>
            )}
          </div>
        {selected && (
          <div className="sb-card p-3 text-sm space-y-1">
            <p className="font-bold break-words">{KIND_META[selected.kind].label}: {selected.label || "(ラベルなし)"}</p>
            {measureText(selected) && <p>{measureText(selected)}</p>}
            {selected.note && <p className="whitespace-pre-wrap break-words text-ink-sub">{selected.note}</p>}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
