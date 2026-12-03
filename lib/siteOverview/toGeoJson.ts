// Overpass(out geom)のレスポンスを、見取り図描画用のGeoJSONへ変換する。外部依存なし。

export type OverpassElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: { lat: number; lon: number }[];
};
export type OverpassResponse = { elements?: OverpassElement[] };

export type OverviewKind = "building" | "road" | "parking" | "entrance" | "barrier" | "water" | "facility";
export type RoadClass = "major" | "secondary" | "minor" | "path";

export type OverviewProps = { kind: OverviewKind; roadClass?: RoadClass; name?: string; label?: string };
export type OverviewFeature = {
  type: "Feature";
  properties: OverviewProps;
  geometry:
    | { type: "Point"; coordinates: [number, number] }
    | { type: "LineString"; coordinates: [number, number][] }
    | { type: "Polygon"; coordinates: [number, number][][] };
};
export type OverviewCollection = { type: "FeatureCollection"; features: OverviewFeature[] };

const ROAD_CLASS: Record<string, RoadClass> = {
  motorway: "major", trunk: "major", primary: "major", motorway_link: "major", trunk_link: "major", primary_link: "major",
  secondary: "secondary", tertiary: "secondary", secondary_link: "secondary", tertiary_link: "secondary",
  residential: "minor", unclassified: "minor", service: "minor", living_street: "minor",
  pedestrian: "path", footway: "path", path: "path", cycleway: "path", steps: "path", track: "path",
};

// 地図データ取得クエリ(座標・半径は検証済みの数値のみ渡すこと)
export function buildOverpassQuery(lat: number, lng: number, radius: number): string {
  const a = `(around:${radius},${lat},${lng})`;
  // maxsize を小さく宣言すると、混雑時でもサーバーに受け付けられやすい(既定は512MB)
  return `[out:json][timeout:15][maxsize:33554432];(
way["building"]${a};
way["highway"]${a};
way["amenity"="parking"]${a};
way["natural"="water"]${a};
way["waterway"]${a};
node["entrance"]${a};
node["barrier"~"^(gate|lift_gate|fence|bollard)$"]${a};
way["barrier"~"^(gate|fence|wall)$"]${a};
node["name"]["amenity"]${a};
node["name"]["shop"]${a};
node["name"]["tourism"]${a};
);out geom 1500;`;
}

const pt = (lon: number, lat: number): [number, number] => [lon, lat];
const isRing = (c: [number, number][]) => c.length >= 4 && c[0][0] === c[c.length - 1][0] && c[0][1] === c[c.length - 1][1];

export function overpassToGeoJson(res: OverpassResponse): OverviewCollection {
  const features: OverviewFeature[] = [];
  for (const el of res.elements ?? []) {
    const t = el.tags ?? {};
    const name = t.name;
    if (el.type === "node" && typeof el.lat === "number" && typeof el.lon === "number") {
      const geometry = { type: "Point" as const, coordinates: pt(el.lon, el.lat) };
      if (t.entrance) features.push({ type: "Feature", properties: { kind: "entrance", name, label: t.entrance }, geometry });
      else if (t.barrier) features.push({ type: "Feature", properties: { kind: "barrier", label: t.barrier }, geometry });
      else if (name && (t.amenity || t.shop || t.tourism)) features.push({ type: "Feature", properties: { kind: "facility", name }, geometry });
      continue;
    }
    if (el.type !== "way" || !el.geometry || el.geometry.length < 2) continue;
    const coords = el.geometry.map((g) => pt(g.lon, g.lat));
    const asLine = (props: OverviewProps) =>
      features.push({ type: "Feature", properties: props, geometry: { type: "LineString", coordinates: coords } });
    const asPoly = (props: OverviewProps) => {
      if (isRing(coords)) features.push({ type: "Feature", properties: props, geometry: { type: "Polygon", coordinates: [coords] } });
    };
    if (t.building) asPoly({ kind: "building", name });
    else if (t.amenity === "parking") asPoly({ kind: "parking", name });
    else if (t.natural === "water") asPoly({ kind: "water" });
    else if (t.waterway) asLine({ kind: "water" });
    else if (t.barrier) asLine({ kind: "barrier", label: t.barrier });
    else if (t.highway && ROAD_CLASS[t.highway]) asLine({ kind: "road", roadClass: ROAD_CLASS[t.highway], name });
  }
  return { type: "FeatureCollection", features };
}

// 建物・道路がほとんど取れない(データ乏しい)か
export function isSparse(fc: OverviewCollection): boolean {
  const b = fc.features.filter((f) => f.properties.kind === "building").length;
  const r = fc.features.filter((f) => f.properties.kind === "road").length;
  return b + r < 5;
}
