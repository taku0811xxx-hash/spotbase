"use client";

import { makeProjector } from "@/lib/siteOverview/projection";
import type { OverviewCollection, OverviewFeature, RoadClass } from "@/lib/siteOverview/toGeoJson";

import AnnotationSvgLayer from "./AnnotationSvgLayer";
import type { SiteAnnotation } from "@/lib/siteAnnotations";

type Props = {
  center: { lat: number; lng: number };
  radius: number;
  geojson: OverviewCollection;
  annotations?: SiteAnnotation[];
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
};

const ROAD_STYLE: Record<RoadClass, { w: number; color: string; label: string; dash?: string }> = {
  major: { w: 10, color: "#fff", label: "幹線道路" },
  secondary: { w: 7, color: "#fff", label: "主要道路" },
  minor: { w: 4.5, color: "#fff", label: "一般道・細街路" },
  path: { w: 1.8, color: "#6b655a", label: "歩道・遊歩道", dash: "4 3" },
};

export default function OverviewCanvas({ center, radius, geojson, annotations = [], selectedId = null, onSelect = () => {} }: Props) {
  const SIZE = 600;
  const half = radius * 1.05;
  const proj = makeProjector(center, half, SIZE);
  const pxPerM = SIZE / (half * 2);
  const path = (coords: [number, number][]) =>
    coords.map((c, i) => `${i ? "L" : "M"}${proj(c[0], c[1]).map((n) => n.toFixed(1)).join(",")}`).join("");
  const feats = geojson.features;
  const by = (kind: string) => feats.filter((f) => f.properties.kind === kind);
  const poly = (f: OverviewFeature) =>
    f.geometry.type === "Polygon" ? path(f.geometry.coordinates[0]) + "Z" : "";
  const line = (f: OverviewFeature) => (f.geometry.type === "LineString" ? path(f.geometry.coordinates) : "");
  const point = (f: OverviewFeature) =>
    f.geometry.type === "Point" ? proj(f.geometry.coordinates[0], f.geometry.coordinates[1]) : ([0, 0] as [number, number]);

  const scaleM = radius >= 200 ? 100 : 50;
  const facilities = by("facility").slice(0, 12);
  const [cx, cy] = proj(center.lng, center.lat);

  return (
    <div>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="w-full h-auto border border-ink rounded-card" role="img" aria-label="簡易見取り図" onClick={() => onSelect(null)}>
        <defs>
          <clipPath id="ov-clip"><rect width={SIZE} height={SIZE} /></clipPath>
        </defs>
        <rect width={SIZE} height={SIZE} fill="#e7e2d8" />
        <g clipPath="url(#ov-clip)" strokeLinecap="round" strokeLinejoin="round">
          {by("water").map((f, i) =>
            f.geometry.type === "Polygon" ? (
              <path key={`w${i}`} d={poly(f)} fill="#8fc1e0" stroke="#3f7fab" strokeWidth={1} />
            ) : (
              <path key={`w${i}`} d={line(f)} fill="none" stroke="#3f7fab" strokeWidth={3} />
            )
          )}
          {by("parking").map((f, i) => (
            <path key={`p${i}`} d={poly(f)} fill="#cfe0ff" stroke="#3b6fd8" strokeWidth={1} />
          ))}
          {(["path", "minor", "secondary", "major"] as RoadClass[]).map((rc) =>
            by("road").filter((f) => f.properties.roadClass === rc).map((f, i) => (
              <path key={`r${rc}${i}`} d={line(f)} fill="none" stroke={ROAD_STYLE[rc].color}
                strokeWidth={ROAD_STYLE[rc].w * Math.max(0.6, Math.min(1.6, pxPerM * 3))}
                strokeDasharray={ROAD_STYLE[rc].dash} />
            ))
          )}
          {by("building").map((f, i) => (
            <path key={`b${i}`} d={poly(f)} fill="#b9b1a2" stroke="#6b655a" strokeWidth={0.8} />
          ))}
          {by("barrier").map((f, i) =>
            f.geometry.type === "LineString" ? (
              <path key={`bl${i}`} d={line(f)} fill="none" stroke="#7c3f00" strokeWidth={1.5} strokeDasharray="2 2" />
            ) : (
              <rect key={`bp${i}`} x={point(f)[0] - 3} y={point(f)[1] - 3} width={6} height={6} fill="#b45309" />
            )
          )}
          {by("entrance").map((f, i) => (
            <circle key={`e${i}`} cx={point(f)[0]} cy={point(f)[1]} r={5} fill="#16a34a" stroke="#fff" strokeWidth={1.5} />
          ))}
          {facilities.map((f, i) => (
            <text key={`t${i}`} x={point(f)[0] + 4} y={point(f)[1] - 4} fontSize={18} fill="#1c1b19"
              stroke="#fff" strokeWidth={3} paintOrder="stroke">
              {f.properties.name}
            </text>
          ))}
          <AnnotationSvgLayer annotations={annotations} proj={proj} selectedId={selectedId} onSelect={onSelect} />
          <circle cx={cx} cy={cy} r={7} fill="#dc2626" stroke="#fff" strokeWidth={2} />
          <text x={cx + 10} y={cy + 4} fontSize={20} fontWeight="bold" fill="#dc2626" stroke="#fff" strokeWidth={3} paintOrder="stroke">現場</text>
        </g>
        {/* 方位記号(上が北) */}
        <g transform="translate(560,40)">
          <polygon points="0,-24 9,10 0,4 -9,10" fill="#111827" />
          <text y="26" textAnchor="middle" fontSize={20} fontWeight="bold" fill="#111827">N</text>
        </g>
        {/* 縮尺 */}
        <g transform={`translate(20,${SIZE - 22})`}>
          <rect width={scaleM * pxPerM} height={5} fill="#111827" />
          <text y={-6} fontSize={18} fill="#111827">{scaleM}m</text>
        </g>
      </svg>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink">
        <Swatch c="#b9b1a2" b="#6b655a" label="建物" />
        <Swatch c="#cfe0ff" b="#3b6fd8" label="駐車場" />
        <Swatch c="#8fc1e0" b="#3f7fab" label="水域" />
        <span className="inline-flex items-center gap-1"><i className="inline-block w-3 h-3 rounded-full bg-[#16a34a]" />出入口</span>
        <span className="inline-flex items-center gap-1"><i className="inline-block w-3 h-3 bg-amber-700" />門・柵</span>
        {(Object.keys(ROAD_STYLE) as RoadClass[]).map((k) => (
          <span key={k} className="inline-flex items-center gap-1">
            <i className="inline-block w-5" style={{ height: Math.max(3, ROAD_STYLE[k].w / 2), background: ROAD_STYLE[k].color, outline: "1px solid #6b655a" }} />
            {ROAD_STYLE[k].label}
          </span>
        ))}
      </div>
    </div>
  );
}

function Swatch({ c, b, label }: { c: string; b: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <i className="inline-block w-3 h-3" style={{ background: c, border: `1px solid ${b}` }} />
      {label}
    </span>
  );
}
