"use client";

// 簡易見取り図(SVG)に重ねる描き込み(閲覧専用)。座標は OverviewCanvas と同じ投影で変換する。
// ラベルは SVG の <text> に React のテキストとして描画する。
import { KIND_META, isStale, type SiteAnnotation } from "@/lib/siteAnnotations";

type Props = {
  annotations: SiteAnnotation[];
  proj: (lng: number, lat: number) => [number, number];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
};

export default function AnnotationSvgLayer({ annotations, proj, selectedId, onSelect }: Props) {
  const now = Date.now();
  const xy = (p: { lat: number; lng: number }) => proj(p.lng, p.lat);
  return (
    <g>
      {annotations.map((a) => {
        const stale = isStale(a, now);
        const m = KIND_META[a.kind];
        const sel = a.id === selectedId;
        const common = { onClick: (e: React.MouseEvent) => { e.stopPropagation(); onSelect(a.id); }, style: { cursor: "pointer" } };
        if (a.shape === "line") {
          const pts = a.points.map((p) => xy(p).map((n) => n.toFixed(1)).join(",")).join(" ");
          const [lx, ly] = xy(a.points[0]);
          return (
            <g key={a.id} {...common} opacity={stale ? 0.5 : 1}>
              <polyline points={pts} fill="none" stroke={m.color} strokeWidth={sel ? 6 : 4} strokeDasharray={stale ? "6 5" : undefined} />
              {a.label && <text x={lx} y={ly - 8} textAnchor="middle" fontSize={20} fontWeight="bold" fill={m.color} stroke="#fff" strokeWidth={3} paintOrder="stroke">{a.label}</text>}
            </g>
          );
        }
        if (a.shape === "polygon") {
          const pts = a.points.map((p) => xy(p).map((n) => n.toFixed(1)).join(",")).join(" ");
          const [cx, cy] = a.points.reduce<[number, number]>((s, p) => [s[0] + xy(p)[0] / a.points.length, s[1] + xy(p)[1] / a.points.length], [0, 0]);
          return (
            <g key={a.id} {...common} opacity={stale ? 0.5 : 1}>
              <polygon points={pts} fill={m.color} fillOpacity={stale ? 0.08 : 0.25} stroke={m.color}
                strokeWidth={sel ? 4 : 2} strokeDasharray={stale ? "6 5" : undefined} />
              {a.label && <text x={cx} y={cy} textAnchor="middle" fontSize={20} fontWeight="bold" fill={m.color} stroke="#fff" strokeWidth={3} paintOrder="stroke">{a.label}</text>}
            </g>
          );
        }
        const [x, y] = xy(a.points[0]);
        return (
          <g key={a.id} {...common} opacity={stale ? 0.5 : 1}>
            <circle cx={x} cy={y} r={20} fill={m.color} stroke={sel ? "#c2410c" : "#1c1b19"} strokeWidth={3} />
            <text x={x} y={y + 7} textAnchor="middle" fontSize={20} fontWeight="bold" fill="#fff">{m.icon}</text>
            {a.label && <text x={x} y={y - 26} textAnchor="middle" fontSize={20} fontWeight="bold" fill="#1c1b19" stroke="#fff" strokeWidth={3} paintOrder="stroke">{a.label}</text>}
          </g>
        );
      })}
    </g>
  );
}
