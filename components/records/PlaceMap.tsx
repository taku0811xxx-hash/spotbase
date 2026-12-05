"use client";

// 記録フォームの場所選択用の地図。登録済みの場所は丸印、地図の空いた所を押すと新規の位置。
import { useEffect } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { Pin } from "@/lib/pins";

type Pos = { lat: number; lng: number };

function Events({ onPosition, focus }: { onPosition: (p: Pos) => void; focus: Pos | null }) {
  const map = useMap();
  useMapEvents({ click: (e) => onPosition({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  useEffect(() => {
    const id = window.setTimeout(() => map.invalidateSize(), 100);
    return () => window.clearTimeout(id);
  }, [map]);
  useEffect(() => {
    if (focus) map.setView([focus.lat, focus.lng], Math.max(map.getZoom(), 15));
  }, [map, focus]);
  return null;
}

export default function PlaceMap({ pins, selectedId, position, focus, onPick, onPosition }: {
  pins: Pin[];
  selectedId: string | null;
  position: Pos | null;
  focus: Pos | null;
  onPick: (pin: Pin) => void;
  onPosition: (p: Pos) => void;
}) {
  return (
    <div className="relative z-0 h-64 w-full overflow-hidden rounded-lg border border-gray-300">
      <MapContainer center={focus ?? { lat: 35.681, lng: 139.767 }} zoom={12} className="h-full w-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Events onPosition={onPosition} focus={focus} />
        {pins.map((p) => (
          <CircleMarker key={p.id} center={[p.lat, p.lng]} radius={selectedId === p.id ? 12 : 9}
            bubblingMouseEvents={false}
            pathOptions={{ color: selectedId === p.id ? "#b91c1c" : "#1f2937", fillOpacity: 0.7 }}
            eventHandlers={{ click: () => onPick(p) }}>
            {/* Tooltip の中身は文字列として描画される */}
            <Tooltip>{p.name}</Tooltip>
          </CircleMarker>
        ))}
        {position && <CircleMarker center={[position.lat, position.lng]} radius={11} pathOptions={{ color: "#b91c1c", dashArray: "4" }} />}
      </MapContainer>
    </div>
  );
}
