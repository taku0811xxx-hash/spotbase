"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { MapContainer, TileLayer, CircleMarker, Circle, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import AnnotationLayer, { type DraftState } from "./AnnotationLayer";
import type { LatLng, SiteAnnotation } from "@/lib/siteAnnotations";

// 【機密現場での注意】タイルはブラウザから各提供元(OSM / 国土地理院)へ直接取得される。
// そのため「いま表示している範囲の座標(タイル番号)」が提供元に送られる。
// この地図は「見取り図」タブを開くまで読み込まない。場所に機密を示すフラグは無い。

// 出典の文面は地理院タイル一覧(https://maps.gsi.go.jp/development/ichiran.html)の指定による。
const GSI = '出典: <a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noreferrer">国土地理院(地理院タイル)</a>';
const LANDSAT = "データソース：Landsat8画像（GSI,TSIC,GEO Grid/AIST）, Landsat8画像（courtesy of the U.S. Geological Survey）, 海底地形（GEBCO）";
const GRUS = "GRUS画像（© Axelspace）";
// GRUS画像の範囲(北緯20度24分28秒〜20度27分21秒、東経136度3分58秒〜136度8分25秒)
const GRUS_BOUNDS: [[number, number], [number, number]] = [[20.4078, 136.0661], [20.4558, 136.1403]];
// 航空写真を使うズームの下限。2〜8は世界衛星モザイク(別の出典が必要)なので、地図に切り替える。
export const AERIAL_MIN_ZOOM = 9;

export type MapView = { lat: number; lng: number; zoom: number };

type Props = {
  center: { lat: number; lng: number };
  mode: "map" | "aerial";
  viewRef: MutableRefObject<MapView | null>; // 開き直してもズームと位置を保つ
  onZoom: (zoom: number) => void;
  onAerialError: (reason: string) => void;
  annotations: SiteAnnotation[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  draft: DraftState | null;
  onDraftPoint: (p: LatLng) => void;
  onDraftMove: (index: number, p: LatLng) => void;
  className: string;
};

function Tiles({ mode, viewRef, onZoom, onAerialError }: Pick<Props, "mode" | "viewRef" | "onZoom" | "onAerialError">) {
  const map = useMap();
  const errors = useRef(0);
  const read = () => ({ zoom: map.getZoom(), grus: map.getBounds().intersects(GRUS_BOUNDS) });
  const [view, setView] = useState(read);
  const sync = () => {
    const c = map.getCenter();
    viewRef.current = { lat: c.lat, lng: c.lng, zoom: map.getZoom() };
    setView(read());
    onZoom(map.getZoom());
  };
  useMapEvents({ moveend: sync });
  useEffect(() => {
    onZoom(map.getZoom());
    // 下の欄の開閉で地図の高さが変わる。描いている点が動かないよう、左上を固定して測り直す
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map, onZoom]);

  if (mode === "map" || view.zoom < AERIAL_MIN_ZOOM) {
    return (
      <TileLayer
        key="osm"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxNativeZoom={19}
      />
    );
  }
  const extra = view.zoom < 14 ? LANDSAT : view.grus ? GRUS : "";
  return (
    <TileLayer
      key={`gsi-${extra}`}
      attribution={extra ? `${GSI} / ${extra}` : GSI}
      url="https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg"
      maxNativeZoom={18} // 18を超える拡大は元画像の引き伸ばし表示になる
      eventHandlers={{
        tileerror: () => {
          errors.current += 1;
          if (errors.current === 6) onAerialError("この範囲の航空写真を取得できませんでした(範囲外、または通信エラー)。");
        },
      }}
    />
  );
}

export default function SiteMap(p: Props) {
  const [initial] = useState<MapView>(() => p.viewRef.current ?? { ...p.center, zoom: 17 });
  const { lat, lng } = p.center;
  return (
    <div className={`relative isolate border border-ink rounded-card overflow-hidden ${p.className}`}>
      <MapContainer center={[initial.lat, initial.lng]} zoom={initial.zoom} minZoom={5} maxZoom={20} className="h-full w-full">
        <Tiles mode={p.mode} viewRef={p.viewRef} onZoom={p.onZoom} onAerialError={p.onAerialError} />
        <Circle center={[lat, lng]} radius={100} interactive={false} pathOptions={{ color: "#dc2626", weight: 1, fillOpacity: 0.05 }} />
        <CircleMarker center={[lat, lng]} radius={7} interactive={false} pathOptions={{ color: "#fff", weight: 2, fillColor: "#dc2626", fillOpacity: 1 }} />
        <AnnotationLayer annotations={p.annotations} selectedId={p.selectedId} onSelect={p.onSelect}
          draft={p.draft} onDraftPoint={p.onDraftPoint} onDraftMove={p.onDraftMove} />
      </MapContainer>
    </div>
  );
}
