// 「ここトレ！」撮影ポイント(shot)の計算と検査。外部に依存しない純粋な関数だけを置く
// (単体テスト: tests/unit/photoShot.test.mjs)。
import type { PhotoSpotShot } from "./types/photoSpot";
import type { ParsedExif } from "./exifParser";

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

// 東京付近の磁気偏角: 西偏 約7.5°(磁北は真北より西に約7.5°ずれる)。
// 磁北基準の方位に偏角(東偏を正)を足すと真北基準になる: 真北 = 磁北 + (−7.5°) = 磁北 − 7.5°。
// 東京以外では偏角が違う(北海道で約 −9°、沖縄で約 −5°)ので、日本国内の目安として固定値を使う。
export const MAGNETIC_DECLINATION_TOKYO_DEG = -7.5;

// EXIF の GPSImgDirection(bearing)と GPSImgDirectionRef(ref)から、真北基準の方位を返す。
//  ref = "T"(真北): そのまま
//  ref = "M"(磁北): 磁気偏角を補正して真北基準にする。corrected = true
//  ref が無い・不明: 真北として扱い、補正しない(Ref を書かないカメラの多くは真北で記録するため。
//   磁北だった場合は最大約 8° のずれになるが、確認画面で投稿者が直せる)
export function correctBearingToTrue(
  bearing: number,
  ref: "T" | "M" | undefined | null
): { bearing: number; corrected: boolean } {
  if (ref === "M") {
    return { bearing: Math.round(normalizeBearing(bearing + MAGNETIC_DECLINATION_TOKYO_DEG)) % 360, corrected: true };
  }
  return { bearing: Math.round(normalizeBearing(bearing)) % 360, corrected: false };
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

// ---- 投稿フォームでの下書き(EXIF からの自動入力と、保存用の shot への変換) ----
type LatLng = { lat: number; lng: number };

export type ShotDraft = {
  position: LatLng | null;
  bearing: number | null;
  focalLengthMm: string;
  focalLength35mm: string;
  aperture: string;
  shutter: string;
  iso: string;
  note: string;
};

// 自動で入れた項目(画面に「自動」を出す対象)。向きは、由来(EXIF / スポットの方向)も持つ。
export type ShotAuto = {
  position: boolean;
  bearing: "exif" | "spot" | null;
  bearingFromMagnetic: boolean; // 磁北基準の方位を、真北に補正して入れた
  focalLengthMm: boolean;
  focalLength35mm: boolean;
  aperture: boolean;
  shutter: boolean;
  iso: boolean;
};

export const EMPTY_SHOT_DRAFT: ShotDraft = {
  position: null,
  bearing: null,
  focalLengthMm: "",
  focalLength35mm: "",
  aperture: "",
  shutter: "",
  iso: "",
  note: "",
};

const metersBetween = (a: LatLng, b: LatLng) => {
  const dLat = (a.lat - b.lat) * 111_000;
  const dLng = (a.lng - b.lng) * 111_000 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
};

// 撮影位置から見たスポットの方向。位置がほぼ同じ(5m未満)なら方向は決まらないので null
export function bearingToSpot(position: LatLng | null, spot: LatLng | null): number | null {
  if (!position || !spot || metersBetween(position, spot) < 5) return null;
  return Math.round(bearingBetween(position, spot)) % 360;
}

// EXIF から下書きを作る。
//  位置: EXIF の GPS(無ければ未設定。地図にピンを置いてもらう)
//  向き: EXIF の GPSImgDirection、無ければ撮影位置からスポットへの方向
//  画角は入力させない(35mm換算の焦点距離から計算する。保存時・表示時)
export function draftFromExif(parsed: ParsedExif, spot: LatLng | null): { draft: ShotDraft; auto: ShotAuto } {
  const position = parsed.position ?? null;
  let bearing: number | null = null;
  let bearingSrc: ShotAuto["bearing"] = null;
  let fromMagnetic = false;
  if (parsed.bearing !== undefined) {
    const c = correctBearingToTrue(parsed.bearing, parsed.bearingRef);
    bearing = c.bearing;
    fromMagnetic = c.corrected;
    bearingSrc = "exif";
  } else {
    const toSpot = bearingToSpot(position, spot);
    if (toSpot !== null) {
      bearing = toSpot;
      bearingSrc = "spot";
    }
  }
  const draft: ShotDraft = {
    position,
    bearing,
    focalLengthMm: parsed.focalLengthMm !== undefined ? String(parsed.focalLengthMm) : "",
    focalLength35mm: parsed.focalLength35mm !== undefined ? String(parsed.focalLength35mm) : "",
    aperture: parsed.fNumber !== undefined ? String(parsed.fNumber) : "",
    shutter: parsed.exposureTime ?? "",
    iso: parsed.iso !== undefined ? String(parsed.iso) : "",
    note: "",
  };
  const auto: ShotAuto = {
    position: position !== null,
    bearing: bearingSrc,
    bearingFromMagnetic: fromMagnetic,
    focalLengthMm: draft.focalLengthMm !== "",
    focalLength35mm: draft.focalLength35mm !== "",
    aperture: draft.aperture !== "",
    shutter: draft.shutter !== "",
    iso: draft.iso !== "",
  };
  return { draft, auto };
}

const num = (s: string) => {
  const n = Number(s.trim().replace(/^f\/?/i, ""));
  return s.trim() !== "" && Number.isFinite(n) ? n : undefined;
};

// 下書き → 保存用の shot(検査済み)。有効な項目が無ければ undefined。
// 位置は、投稿者が確認した下書きの値だけが入る(EXIF の生の値をそのまま保存する経路は無い)。
export function draftToShot(draft: ShotDraft): PhotoSpotShot | undefined {
  return sanitizeShot({
    position: draft.position ?? undefined,
    bearing: draft.position && draft.bearing !== null ? draft.bearing : undefined,
    focalLengthMm: num(draft.focalLengthMm),
    focalLength35mm: num(draft.focalLength35mm),
    aperture: num(draft.aperture),
    shutter: draft.shutter.trim() || undefined,
    iso: num(draft.iso),
    note: draft.note,
  });
}

// 撮影ポイントの元になる値(位置・向き・焦点距離・絞り・シャッター・ISO)が、EXIF から 1 つでも取れたか。
// 取れたときは、投稿フォームで撮影ポイントの確認パネルを最初から開き、確認(決定か「使わない」)を必須にする。
export function hasShotExif(p: ParsedExif | null | undefined): boolean {
  if (!p) return false;
  return (
    p.position !== undefined ||
    p.bearing !== undefined ||
    p.focalLengthMm !== undefined ||
    p.focalLength35mm !== undefined ||
    p.fNumber !== undefined ||
    p.exposureTime !== undefined ||
    p.iso !== undefined
  );
}
