// /api/site-overview の入力検証(単体テスト可能なよう、外部依存なし)。
export const MAX_RADIUS_M = 300;
export const MIN_RADIUS_M = 50;
export const DEFAULT_RADIUS_M = 200;

export type OverviewParams = { lat: number; lng: number; radius: number };
export type ParseResult = { ok: true; value: OverviewParams } | { ok: false; error: string };

function toNum(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "") return Number(v);
  return NaN;
}

export function parseOverviewParams(input: { lat?: unknown; lng?: unknown; radius?: unknown }): ParseResult {
  const lat = toNum(input.lat);
  const lng = toNum(input.lng);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return { ok: false, error: "緯度が不正です" };
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) return { ok: false, error: "経度が不正です" };
  let radius = DEFAULT_RADIUS_M;
  if (input.radius !== undefined && input.radius !== null && input.radius !== "") {
    radius = toNum(input.radius);
    if (!Number.isFinite(radius) || radius < MIN_RADIUS_M || radius > MAX_RADIUS_M) {
      return { ok: false, error: `半径は${MIN_RADIUS_M}〜${MAX_RADIUS_M}mで指定してください` };
    }
  }
  return { ok: true, value: { lat, lng, radius: Math.round(radius) } };
}

// キャッシュ用キー。座標を約11m単位(小数4桁)に丸め、半径は50m刻みに丸める。
export function cacheKey(p: OverviewParams): string {
  return `${p.lat.toFixed(4)},${p.lng.toFixed(4)},${Math.ceil(p.radius / 50) * 50}`;
}
