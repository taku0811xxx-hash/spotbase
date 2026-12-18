"use client";

// 撮影ポイントの地図。スポットのピン、撮影位置のピン、向き・画角の扇形を描く。
//   editable=false … 表示だけ(スポット詳細)
//   editable=true  … 撮影位置のピンを置く/ドラッグ、扇形の先の取っ手をドラッグして向きを変える(投稿時の確認)
// dynamic import(ssr:false)で読み込むこと。
import { useEffect, useMemo } from "react";
import { MapContainer, TileLayer, Marker, Polygon, Polyline, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { bearingBetween, destinationPoint, fanPolygon } from "@/lib/photoShot";

type LatLng = { lat: number; lng: number };

const spotIcon = L.divIcon({
  className: "",
  html: `<div style="width:18px;height:18px;border-radius:9999px;background:#f2a33a;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.6);transform:translate(-50%,-50%)"></div>`,
  iconSize: [0, 0],
});
const shotIcon = L.divIcon({
  className: "",
  html: `<div style="width:22px;height:22px;border-radius:6px;background:#171a21;border:3px solid #f2a33a;box-shadow:0 1px 5px rgba(0,0,0,.6);transform:translate(-50%,-50%)"></div>`,
  iconSize: [0, 0],
});
const handleIcon = L.divIcon({
  className: "",
  html: `<div style="width:30px;height:30px;border-radius:9999px;background:#f2a33a;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.6);transform:translate(-50%,-50%);display:flex;align-items:center;justify-content:center;color:#1a1205;font-size:14px;font-weight:700">↻</div>`,
  iconSize: [0, 0],
});

const DEFAULT_FOV = 60; // 画角が分からないときの、扇形の見た目の広がり(数値としては保存・表示しない)

function Fit({ points }: { points: LatLng[] }) {
  const map = useMap();
  const key = points.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join("|");
  useEffect(() => {
    map.invalidateSize();
    if (points.length === 1) map.setView([points[0].lat, points[0].lng], 17);
    else if (points.length > 1) map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number])), { padding: [48, 48], maxZoom: 18 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

function ClickToPlace({ onPick }: { onPick: (p: LatLng) => void }) {
  useMapEvents({ click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

export type PhotoShotMapProps = {
  spot: LatLng;
  position: LatLng | null;
  bearing: number | null;
  fovDeg: number | null;
  editable?: boolean;
  onPositionChange?: (p: LatLng) => void;
  onBearingChange?: (deg: number) => void;
  className?: string;
};

export default function PhotoShotMap({
  spot,
  position,
  bearing,
  fovDeg,
  editable = false,
  onPositionChange,
  onBearingChange,
  className = "h-56",
}: PhotoShotMapProps) {
  const radius = useMemo(() => {
    // 扇形の長さ: 撮影位置とスポットの距離(近すぎる・遠すぎるときは丸める)
    if (!position) return 60;
    const dLat = (spot.lat - position.lat) * 111_000;
    const dLng = (spot.lng - position.lng) * 111_000 * Math.cos((position.lat * Math.PI) / 180);
    return Math.min(300, Math.max(40, Math.hypot(dLat, dLng) || 60));
  }, [position, spot]);

  const fan = position && bearing !== null ? fanPolygon(position, bearing, fovDeg ?? DEFAULT_FOV, radius) : null;
  const handle = position && bearing !== null ? destinationPoint(position, bearing, radius) : null;
  const points = [spot, ...(position ? [position] : [])];

  return (
    <div className={`${className} w-full rounded-photo-control overflow-hidden border border-photo-line relative`}>
      <MapContainer center={[spot.lat, spot.lng]} zoom={16} className="w-full h-full" zoomControl={false} scrollWheelZoom={editable}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Fit points={points} />
        {editable && onPositionChange && <ClickToPlace onPick={onPositionChange} />}
        {fan && (
          <Polygon
            positions={fan.map((p) => [p.lat, p.lng] as [number, number])}
            pathOptions={{ color: "#f2a33a", weight: 2, fillColor: "#f2a33a", fillOpacity: 0.3 }}
          />
        )}
        {position && <Polyline positions={[[position.lat, position.lng], [spot.lat, spot.lng]]} pathOptions={{ color: "#6b7280", weight: 1, dashArray: "4 6" }} />}
        <Marker position={[spot.lat, spot.lng]} icon={spotIcon} interactive={false} />
        {position && (
          <Marker
            position={[position.lat, position.lng]}
            icon={shotIcon}
            draggable={editable}
            interactive={editable}
            eventHandlers={{
              dragend: (e) => {
                const ll = (e.target as L.Marker).getLatLng();
                onPositionChange?.({ lat: ll.lat, lng: ll.lng });
              },
            }}
          />
        )}
        {editable && handle && (
          <Marker
            position={[handle.lat, handle.lng]}
            icon={handleIcon}
            draggable
            eventHandlers={{
              drag: (e) => {
                if (!position) return;
                const ll = (e.target as L.Marker).getLatLng();
                onBearingChange?.(Math.round(bearingBetween(position, { lat: ll.lat, lng: ll.lng })) % 360);
              },
              dragend: () => {
                /* 取っ手は、再描画で扇形の先に戻る */
              },
            }}
          />
        )}
      </MapContainer>
    </div>
  );
}
