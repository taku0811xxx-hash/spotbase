"use client";

// 地図・航空写真タブ(Leaflet)に重ねる描き込みレイヤー。
// ラベル・メモは React のテキストとしてのみ描画する(HTML 文字列を Leaflet に渡さない)。
// divIcon の html に入れるのはコード内の定数(KIND_META のアイコン文字)だけ。
import L from "leaflet";
import { pinScale } from "@/lib/uiSize";
import { Marker, Polygon, Polyline, Tooltip, useMapEvents } from "react-leaflet";
import { KIND_META, isStale, type AnnotationDraft, type LatLng, type SiteAnnotation } from "@/lib/siteAnnotations";

export type DraftState = AnnotationDraft & { id?: string };

function pinIcon(kind: keyof typeof KIND_META, opts: { stale?: boolean; selected?: boolean; text?: string }) {
  const m = KIND_META[kind];
  const scale = pinScale();
  const size = Math.round((opts.selected ? 52 : 44) * scale);
  const border = "#1c1b19";
  const html = `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${m.color};color:#fff;` +
    `display:flex;align-items:center;justify-content:center;font-weight:700;font-size:${Math.round(18 * scale)}px;` +
    `border:3px solid ${border};box-shadow:${opts.selected ? "0 0 0 4px #fff,0 0 0 7px #c2410c" : "0 1px 4px rgba(0,0,0,.5)"};opacity:${opts.stale ? 0.45 : 1};` +
    `${opts.stale ? "filter:grayscale(.6);" : ""}">${opts.text ?? m.icon}</div>`;
  return L.divIcon({ html, className: "", iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
}

const ll = (p: LatLng): [number, number] => [p.lat, p.lng];

type Props = {
  annotations: SiteAnnotation[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  draft: DraftState | null;
  onDraftPoint: (p: LatLng) => void;
  onDraftMove: (index: number, p: LatLng) => void;
};

function ClickCatcher({ onSelect, draft, onDraftPoint }: Pick<Props, "onSelect" | "draft" | "onDraftPoint">) {
  useMapEvents({
    // 点は短いタップでも、長押し(contextmenu)でも置ける
    click: (e) => (draft ? onDraftPoint({ lat: e.latlng.lat, lng: e.latlng.lng }) : onSelect(null)),
    contextmenu: (e) => draft && onDraftPoint({ lat: e.latlng.lat, lng: e.latlng.lng }),
  });
  return null;
}

export default function AnnotationLayer({ annotations, selectedId, onSelect, draft, onDraftPoint, onDraftMove }: Props) {
  const now = Date.now();
  return (
    <>
      <ClickCatcher onSelect={onSelect} draft={draft} onDraftPoint={onDraftPoint} />
      {annotations.filter((a) => a.id !== draft?.id).map((a) => {
        const stale = isStale(a, now);
        const selected = a.id === selectedId;
        const color = KIND_META[a.kind].color;
        if (a.shape === "polygon") {
          return (
            <Polygon
              key={a.id}
              positions={a.points.map(ll)}
              bubblingMouseEvents={false}
              pathOptions={{ color, weight: selected ? 4 : 2, dashArray: stale ? "6 6" : undefined,
                fillOpacity: stale ? 0.08 : 0.25, opacity: stale ? 0.55 : 1 }}
              eventHandlers={{ click: () => onSelect(a.id) }}
            >
              {a.label && <Tooltip permanent direction="center">{a.label}</Tooltip>}
            </Polygon>
          );
        }
        return (
          <Marker key={a.id} position={ll(a.points[0])} icon={pinIcon(a.kind, { stale, selected })}
            eventHandlers={{ click: () => onSelect(a.id) }}>
            {a.label && <Tooltip direction="top" offset={[0, -16]} permanent>{a.label}</Tooltip>}
          </Marker>
        );
      })}
      {draft && (
        <>
          {draft.shape === "polygon" && draft.points.length >= 3 && (
            <Polygon positions={draft.points.map(ll)} interactive={false}
              pathOptions={{ color: KIND_META[draft.kind].color, weight: 3, dashArray: "4 4", fillOpacity: 0.2 }} />
          )}
          {draft.shape === "polygon" && draft.points.length === 2 && (
            <Polyline positions={draft.points.map(ll)} interactive={false}
              pathOptions={{ color: KIND_META[draft.kind].color, weight: 3, dashArray: "4 4" }} />
          )}
          {draft.points.map((p, i) => (
            <Marker
              key={`d${i}-${draft.points.length}`}
              position={ll(p)}
              draggable
              icon={pinIcon(draft.kind, { selected: true, text: draft.shape === "polygon" ? String(i + 1) : undefined })}
              eventHandlers={{
                dragend: (e) => {
                  const m = (e.target as L.Marker).getLatLng();
                  onDraftMove(i, { lat: m.lat, lng: m.lng });
                },
              }}
            />
          ))}
        </>
      )}
    </>
  );
}
