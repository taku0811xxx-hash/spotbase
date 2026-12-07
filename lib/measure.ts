// 航空写真上の測定(目安)。球面で近似する(外部依存なし。node --test で直接テストする)。
export type MeasurePoint = { lat: number; lng: number };

const R = 6371008.8; // 地球の平均半径(m)
const rad = (d: number) => (d * Math.PI) / 180;

export function distanceM(a: MeasurePoint, b: MeasurePoint): number {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const segmentLengthsM = (points: MeasurePoint[]) => points.slice(1).map((p, i) => distanceM(points[i], p));
export const lengthM = (points: MeasurePoint[]) => segmentLengthsM(points).reduce((s, d) => s + d, 0);

// 球面上の多角形の面積(m²)。辺が交差する形は正しい値にならない。
export function areaM2(points: MeasurePoint[]): number {
  if (points.length < 3) return 0;
  const sum = points.reduce((s, a, i) => {
    const b = points[(i + 1) % points.length];
    return s + rad(b.lng - a.lng) * (2 + Math.sin(rad(a.lat)) + Math.sin(rad(b.lat)));
  }, 0);
  return Math.abs((sum * R * R) / 2);
}

// 100 未満は小数点1桁、以上は整数
const num = (v: number) => (Math.round(v * 10) / 10 < 100 ? v.toFixed(1) : String(Math.round(v)));
export const formatLength = (m: number) => `${num(m)} m`;
export const formatArea = (m2: number) => `${num(m2)} m²`;
