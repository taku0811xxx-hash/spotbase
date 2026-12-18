// 「ここトレ！」撮影ポイント(shot)の計算と検査。外部に依存しない純粋な関数だけを置く
// (単体テスト: tests/unit/photoShot.test.mjs)。
import type { PhotoSpotShot } from "./types/photoSpot";

const RAD = Math.PI / 180;
const EARTH_RADIUS_M = 6371008.8;
export const SHOT_NOTE_MAX = 80;

// 35mm 換算の焦点距離から、水平画角(度)を計算する。フルサイズの幅 36mm を基準にする。
// 2 * atan(36 / (2 * f35))。f35 が無い・0 以下のときは undefined(画角は出さない)。
export function fovFromFocal35(f35: number | undefined | null): number | undefined {
  if (typeof f35 !== "number" || !Number.isFinite(f35) || f35 <= 0) return undefined;
  const deg = (2 * Math.atan(36 / (2 * f35))) / RAD;
  return Math.round(deg * 10) / 10;
}

// 度を 0 以上 360 未満に丸める
export function normalizeBearing(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

// 点 from から点 to へ向かう方角(度。北=0、時計回り)
export function bearingBetween(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }
): number {
  const φ1 = from.lat * RAD;
  const φ2 = to.lat * RAD;
  const Δλ = (to.lng - from.lng) * RAD;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return normalizeBearing(Math.atan2(y, x) / RAD);
}

const COMPASS_8 = ["北", "北東", "東", "南東", "南", "南西", "西", "北西"];
// 方位を 8 方位の文字にする(例: 45 → 北東)
export function compassLabel(bearing: number): string {
  return COMPASS_8[Math.round(normalizeBearing(bearing) / 45) % 8];
}

// 起点から、方角 bearing・距離 distanceM だけ進んだ点
export function destinationPoint(
  from: { lat: number; lng: number },
  bearing: number,
  distanceM: number
): { lat: number; lng: number } {
  const δ = distanceM / EARTH_RADIUS_M;
  const θ = bearing * RAD;
  const φ1 = from.lat * RAD;
  const λ1 = from.lng * RAD;
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
  const λ2 =
    λ1 +
    Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
  return { lat: φ2 / RAD, lng: ((λ2 / RAD + 540) % 360) - 180 };
}

// 撮影位置から向き・画角で広がる扇形の頂点(中心→弧→中心)。地図の多角形に使う。
export function fanPolygon(
  center: { lat: number; lng: number },
  bearing: number,
  fovDeg: number,
  radiusM: number,
  steps = 16
): { lat: number; lng: number }[] {
  const pts = [center];
  const start = bearing - fovDeg / 2;
  for (let i = 0; i <= steps; i++) {
    pts.push(destinationPoint(center, start + (fovDeg * i) / steps, radiusM));
  }
  pts.push(center);
  return pts;
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const inRange = (v: number, min: number, max: number) => v >= min && v <= max;

// 保存・表示の前に、shot の値を検査して整える。不正な項目は捨てる。有効な項目が無ければ undefined。
// fovHorizontalDeg は、受け取った値ではなく focalLength35mm から計算し直す。
export function sanitizeShot(raw: unknown): PhotoSpotShot | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const out: PhotoSpotShot = {};

  const pos = r.position as { lat?: unknown; lng?: unknown } | undefined;
  if (pos && isNum(pos.lat) && isNum(pos.lng) && inRange(pos.lat, -90, 90) && inRange(pos.lng, -180, 180)) {
    out.position = { lat: pos.lat, lng: pos.lng };
  }
  if (isNum(r.bearing)) out.bearing = Math.round(normalizeBearing(r.bearing)) % 360;
  if (isNum(r.focalLengthMm) && inRange(r.focalLengthMm, 1, 3000)) {
    out.focalLengthMm = Math.round(r.focalLengthMm * 10) / 10;
  }
  if (isNum(r.focalLength35mm) && inRange(r.focalLength35mm, 1, 5000)) {
    out.focalLength35mm = Math.round(r.focalLength35mm * 10) / 10;
    const fov = fovFromFocal35(out.focalLength35mm);
    if (fov !== undefined) out.fovHorizontalDeg = fov;
  }
  if (isNum(r.aperture) && inRange(r.aperture, 0.5, 128)) out.aperture = r.aperture;
  if (typeof r.shutter === "string" && /^(\d+(\.\d+)?s?|1\/\d{1,6})$/.test(r.shutter.trim())) {
    out.shutter = r.shutter.trim();
  }
  if (isNum(r.iso) && inRange(r.iso, 1, 10000000)) out.iso = Math.round(r.iso);
  if (typeof r.note === "string") {
    const note = r.note.trim().slice(0, SHOT_NOTE_MAX);
    if (note) out.note = note;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
