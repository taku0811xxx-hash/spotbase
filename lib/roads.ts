// OpenStreetMapのOverpass API(無料)を使って、指定した地点の周辺にある
// 車線数の多い道路(=駐車・停車しやすい可能性がある道路)を検索する。
//
import { authFetch } from "./authFetch";
import { APP_MODE } from "./config";

// 注意: 日本の道路データは「車線数(lanes)」タグが入力されていない場所が多く、
// 都心の主要道路以外ではヒットしないことが多い。あくまで補助的な参考情報として扱うこと。

export type RoadSuggestion = {
  id: number;
  name: string;
  lanes: number;
  coordinates: [number, number][]; // [lat, lng]の配列
  distanceMeters: number; // 検索した地点からの最短距離
};

type OverpassElement = {
  id: number;
  tags?: Record<string, string>;
  geometry?: Array<{ lat: number; lon: number }>;
};

function distanceMeters(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLng = ((b[1] - a[1]) * Math.PI) / 180;
  const lat1 = (a[0] * Math.PI) / 180;
  const lat2 = (b[0] * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// 座標列の中から、対象地点に最も近い距離を返す
function nearestDistance(
  coordinates: [number, number][],
  lat: number,
  lng: number
): number {
  let best = Infinity;
  for (const point of coordinates) {
    const d = distanceMeters(point, [lat, lng]);
    if (d < best) best = d;
  }
  return best;
}

function elementsToRoadSuggestions(
  elements: OverpassElement[],
  lat: number,
  lng: number
): RoadSuggestion[] {
  return elements
    .filter((el) => el.geometry && el.geometry.length > 1)
    .map((el) => {
      const coordinates = el.geometry!.map((g) => [g.lat, g.lon] as [number, number]);
      return {
        id: el.id,
        name: el.tags?.name ?? el.tags?.["name:ja"] ?? "名称不明の道路",
        lanes: Number(el.tags?.lanes ?? 0),
        coordinates,
        distanceMeters: nearestDistance(coordinates, lat, lng),
      };
    });
}

// 候補道路は自社API(/api/roads)経由で取得する(pro専用)。
// 失敗時は空配列を返し、画面にはエラーを出さない(従来と同じ)。
async function fetchRoads(
  type: "wide" | "stop",
  lat: number,
  lng: number,
  radiusMeters: number,
  maxResults: number,
  sortFn: (a: RoadSuggestion, b: RoadSuggestion) => number,
  onBatch?: (accumulated: RoadSuggestion[]) => void
): Promise<RoadSuggestion[]> {
  if (APP_MODE !== "pro") return [];
  try {
    const res = await authFetch(`/api/roads?type=${type}&lat=${lat}&lng=${lng}&radius=${radiusMeters}`);
    if (!res.ok) return [];
    const data = (await res.json()) as { elements: OverpassElement[] };
    const list = elementsToRoadSuggestions(data.elements, lat, lng).sort(sortFn).slice(0, maxResults);
    onBatch?.(list);
    return list;
  } catch (err) {
    console.warn("候補道路の検索に失敗:", err instanceof Error ? err.message : err);
    return [];
  }
}

// 「片側2車線以上」の目安の道路を、車線数が多い順→近い順で返す
export function findWideRoadsNear(
  lat: number,
  lng: number,
  radiusMeters = 600,
  maxResults = 5,
  onBatch?: (accumulated: RoadSuggestion[]) => void
): Promise<RoadSuggestion[]> {
  return fetchRoads("wide", lat, lng, radiusMeters, maxResults,
    (a, b) => b.lanes - a.lanes || a.distanceMeters - b.distanceMeters, onBatch);
}

// 「駐停車」向け: 車線数を問わず、現場のすぐ近くの一般道路を近い順で返す
export function findStoppableRoadsNear(
  lat: number,
  lng: number,
  radiusMeters = 150,
  maxResults = 5,
  onBatch?: (accumulated: RoadSuggestion[]) => void
): Promise<RoadSuggestion[]> {
  return fetchRoads("stop", lat, lng, radiusMeters, maxResults,
    (a, b) => a.distanceMeters - b.distanceMeters, onBatch);
}

// 道路の座標列の中から、対象地点(lat, lng)に最も近い点を返す
export function nearestPointOnRoad(
  road: RoadSuggestion,
  lat: number,
  lng: number
): { point: [number, number]; distanceMeters: number } {
  let best = road.coordinates[0];
  let bestDist = distanceMeters(best, [lat, lng]);
  for (const point of road.coordinates) {
    const d = distanceMeters(point, [lat, lng]);
    if (d < bestDist) {
      best = point;
      bestDist = d;
    }
  }
  return { point: best, distanceMeters: bestDist };
}
