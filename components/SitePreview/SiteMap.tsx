"use client";

import { useRef } from "react";
import { MapContainer, TileLayer, CircleMarker, Circle } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import AnnotationLayer, { type DraftState } from "./AnnotationLayer";
import type { LatLng, SiteAnnotation } from "@/lib/siteAnnotations";

// 【機密現場での注意】タイルはブラウザから各提供元(OSM / 国土地理院)へ直接取得される。
// そのため「いま表示している範囲の座標(タイル番号)」が提供元に送られる。
// 放送前で機密の現場では、この画面の地図・航空写真タブを使わず、サーバー経由の「簡易見取り図」を使うこと。
type Props = {
  center: { lat: number; lng: number };
  mode: "map" | "aerial";
  onAerialError: (reason: string) => void;
  annotations: SiteAnnotation[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  draft: DraftState | null;
  onDraftPoint: (p: LatLng) => void;
  onDraftMove: (index: number, p: LatLng) => void;
};

export default function SiteMap({ center, mode, onAerialError, annotations, selectedId, onSelect, draft, onDraftPoint, onDraftMove }: Props) {
  const errors = useRef(0);
  return (
    <div className="relative h-[55vh] min-h-[320px] border border-ink rounded-card overflow-hidden">
      <MapContainer center={[center.lat, center.lng]} zoom={17} minZoom={5} maxZoom={19} className="h-full w-full">
        {mode === "map" ? (
          <TileLayer
            key="osm"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            maxNativeZoom={19}
          />
        ) : (
          <TileLayer
            key="gsi"
            attribution='出典: <a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noreferrer">国土地理院</a>'
            url="https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg"
            maxNativeZoom={18} // 18を超える拡大は元画像の引き伸ばし表示になる
            eventHandlers={{
              tileerror: () => {
                errors.current += 1;
                if (errors.current === 6) onAerialError("この範囲の航空写真を取得できませんでした(範囲外、または通信エラー)。");
              },
            }}
          />
        )}
        <Circle center={[center.lat, center.lng]} radius={100} pathOptions={{ color: "#dc2626", weight: 1, fillOpacity: 0.05 }} />
        <CircleMarker center={[center.lat, center.lng]} radius={7} pathOptions={{ color: "#fff", weight: 2, fillColor: "#dc2626", fillOpacity: 1 }} />
        <AnnotationLayer annotations={annotations} selectedId={selectedId} onSelect={onSelect}
          draft={draft} onDraftPoint={onDraftPoint} onDraftMove={onDraftMove} />
      </MapContainer>
      {mode === "aerial" && (
        <div className="absolute bottom-1 left-1 z-[1000] bg-paper text-sm px-2 py-0.5 rounded">出典: 国土地理院</div>
      )}
    </div>
  );
}
