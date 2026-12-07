"use client";

// 地図・航空写真タブ(Leaflet)に重ねる描き込みレイヤー。
// ラベル・メモは React のテキストとしてのみ描画する(HTML 文字列を Leaflet に渡さない)。
// divIcon の html に入れるのはコード内の定数(KIND_META のアイコン文字)だけ。
import { Fragment } from "react";
import L from "leaflet";
import { pinScale } from "@/lib/uiSize";
import { CircleMarker, Marker, Polygon, Polyline, Tooltip, useMapEvents } from "react-leaflet";
import { KIND_META, estimateText, isStale, type AnnotationDraft, type LatLng, type SiteAnnotation } from "@/lib/siteAnnotations";
import { formatLength, segmentLengthsM } from "@/lib/measure";

export type DraftState = Omit<AnnotationDraft, "measured"> & { id?: string; measuredText: string };

// ドラッグ中に再描画してもアイコンを差し替えない(差し替えるとドラッグが切れる)
const icons = new Map<string, L.DivIcon>();

function pinIcon(kind: keyof typeof KIND_META, opts: { stale?: boolean; selected?: boolean; text?: string }) {
  const m = KIND_META[kind];
  const scale = pinScale();
  const key = `${kind}|${!!opts.stale}|${!!opts.selected}|${opts.text ?? ""}|${scale}`;
  const cached = icons.get(key);
  if (cached) return cached;
  // 線・範囲の頂点(番号つき)は、線と値が隠れないように小さくする
  const size = Math.round((opts.text ? 28 : opts.selected ? 52 : 44) * scale);
  const border = "#1c1b19";
  const html = `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${m.color};color:#fff;` +
    `display:flex;align-items:center;justify-content:center;font-weight:700;font-size:${Math.round((opts.text ? 13 : 18) * scale)}px;` +
    `border:3px solid ${border};box-shadow:${opts.selected ? "0 0 0 4px #fff,0 0 0 7px #c2410c" : "0 1px 4px rgba(0,0,0,.5)"};opacity:${opts.stale ? 0.45 : 1};` +
    `${opts.stale ? "filter:grayscale(.6);" : ""}">${opts.text ?? m.icon}</div>`;
  const icon = L.divIcon({ html, className: "", iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
  icons.set(key, icon);
  return icon;
}

// 区間の長さ。html に入るのは計算した数値だけ。
function SegmentLabels({ points }: { points: LatLng[] }) {
  if (points.length < 3) return null; // 区間が1つなら合計の表示と同じ
  return (
    <>
      {segmentLengthsM(points).map((d, i) => (
        <Marker key={i} interactive={false} keyboard={false}
          position={[(points[i].lat + points[i + 1].lat) / 2, (points[i].lng + points[i + 1].lng) / 2]}
          icon={L.divIcon({ className: "", iconSize: [0, 0], html:
            `<span style="position:absolute;transform:translate(-50%,-50%);white-space:nowrap;background:#fff;color:#1c1b19;border:1px solid #1c1b19;border-radius:4px;padding:0 4px;font-size:12px;font-weight:700">${formatLength(d)}</span>` })} />
      ))}
    </>
  );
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
  // 描画中は、既存の記録の上にも点を置けるようにする(interactive は作り直さないと変わらない)
  const live = !draft;
  const draftValue = draft && estimateText(draft);
  return (
    <>
      <ClickCatcher onSelect={onSelect} draft={draft} onDraftPoint={onDraftPoint} />
      {annotations.filter((a) => a.id !== draft?.id).map((a) => {
        const stale = isStale(a, now);
        const selected = a.id === selectedId;
        const color = KIND_META[a.kind].color;
        const value = estimateText(a);
        const key = `${a.id}-${live}`;
        const text = [a.label, value].filter(Boolean).join(" ");
        if (a.shape !== "point") {
          const props = {
            positions: a.points.map(ll),
            interactive: live,
            bubblingMouseEvents: false,
            pathOptions: { color, weight: selected ? 5 : 3, dashArray: stale ? "6 6" : undefined,
              fillOpacity: stale ? 0.08 : 0.25, opacity: stale ? 0.55 : 1 },
            eventHandlers: { click: () => onSelect(a.id) },
          };
          const tip = text && <Tooltip permanent direction="center">{text}</Tooltip>;
          return a.shape === "polygon" ? (
            <Polygon key={key} {...props}>{tip}</Polygon>
          ) : (
            <Fragment key={key}>
              <Polyline {...props} />
              {/* 合計は終点に出す(区間の長さを隠さない) */}
              {text && (
                <CircleMarker center={ll(a.points[a.points.length - 1])} radius={0} interactive={false} pathOptions={{ opacity: 0 }}>
                  <Tooltip permanent direction="right">{text}</Tooltip>
                </CircleMarker>
              )}
              <SegmentLabels points={a.points} />
            </Fragment>
          );
        }
        return (
          <Marker key={key} position={ll(a.points[0])} interactive={live} icon={pinIcon(a.kind, { stale, selected })}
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
          {draft.shape !== "point" && (draft.shape === "line" || draft.points.length === 2) && draft.points.length >= 2 && (
            <Polyline positions={draft.points.map(ll)} interactive={false}
              pathOptions={{ color: KIND_META[draft.kind].color, weight: 3, dashArray: "4 4" }} />
          )}
          {draft.shape === "line" && <SegmentLabels points={draft.points} />}
          {draft.points.map((p, i) => (
            <Marker
              key={`d${i}-${draft.points.length}-${draft.shape}`}
              position={ll(p)}
              draggable
              icon={pinIcon(draft.kind, { selected: true, text: draft.shape === "point" ? undefined : String(i + 1) })}
              eventHandlers={{
                drag: (e) => {
                  const m = (e.target as L.Marker).getLatLng();
                  onDraftMove(i, { lat: m.lat, lng: m.lng });
                },
              }}
            >
              {draftValue && i === draft.points.length - 1 && (
                <Tooltip permanent direction="top" offset={[0, -16]}>{draftValue}</Tooltip>
              )}
            </Marker>
          ))}
        </>
      )}
    </>
  );
}
