// /api/roads の入力検証・クエリ・キャッシュ。外部依存なし(単体テストが .ts を直接読み込む)。
export type RoadType = "wide" | "stop";
export type RoadParams = { type: RoadType; lat: number; lng: number; radius: number };
export const MIN_ROAD_RADIUS_M = 50;
export const MAX_ROAD_RADIUS_M = 600;
const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX = 200;

function toNum(v: string | null): number {
  return v !== null && v.trim() !== "" ? Number(v) : NaN;
}

export function parseRoadParams(sp: URLSearchParams): RoadParams | null {
  const type = sp.get("type");
  const lat = toNum(sp.get("lat"));
  const lng = toNum(sp.get("lng"));
  const radius = toNum(sp.get("radius"));
  if (type !== "wide" && type !== "stop") return null;
  if (!(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) return null;
  if (!(radius >= MIN_ROAD_RADIUS_M && radius <= MAX_ROAD_RADIUS_M)) return null;
  // 小数4桁(約11m)に丸める
  return { type, lat: Number(lat.toFixed(4)), lng: Number(lng.toFixed(4)), radius: Math.round(radius) };
}

export function buildRoadQuery({ type, lat, lng, radius }: RoadParams): string {
  const a = `(around:${radius},${lat},${lng})`;
  const ways =
    type === "wide"
      ? // 合計4車線以上、または一方通行で2車線以上
        `way["highway"]["lanes"~"^[4-9]$"]${a};way["highway"]["oneway"="yes"]["lanes"~"^[2-9]$"]${a};`
      : `way["highway"~"^(primary|secondary|tertiary|residential|unclassified|living_street)$"]${a};`;
  return `[out:json][timeout:25][maxsize:33554432];(${ways});out geom 1500;`;
}

// サーバーインスタンスのメモリ上だけの短時間キャッシュ。組織をまたいで共有しない。失敗は保存しない。
const cache = new Map<string, { at: number; value: unknown }>();

export async function cachedRoads<T>(
  organizationId: string,
  p: RoadParams,
  load: (query: string) => Promise<T | null>,
  now: () => number = Date.now
): Promise<T | null> {
  const key = JSON.stringify([organizationId, p.type, p.lat, p.lng, p.radius]);
  const hit = cache.get(key);
  if (hit && now() - hit.at < CACHE_TTL_MS) return hit.value as T;
  const value = await load(buildRoadQuery(p));
  if (value !== null) {
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
    cache.set(key, { at: now(), value });
  }
  return value;
}
