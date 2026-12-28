// 「ここトレ！」スポットのベストタイム・季節の導出と判定。外部に依存しない純粋な関数
// (単体テスト: tests/unit/photoBestTime.test.mjs)。
import type { PhotoSpot, PhotoSpotBestTime } from "./types/photoSpot";

export type BestTimeSource = "author" | "photos" | "estimate";
export type DerivedBestTime = PhotoSpotBestTime & { source: BestTimeSource };

// 日の出・日の入りなどの時刻(Date)。無ければ null(極地など)
export type SunLike = { sunrise: Date | null; sunset: Date | null };

export function hmToMinutes(hm: string): number | null {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(hm.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function minutesToHm(min: number): string {
  const t = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

// 投稿の入力値を検査する。開始 < 終了(同じ日の中)で、時刻の形式が正しいものだけ通す。
export function sanitizeBestTime(raw: unknown): PhotoSpotBestTime | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as { start?: unknown; end?: unknown };
  if (typeof r.start !== "string" || typeof r.end !== "string") return undefined;
  const s = hmToMinutes(r.start);
  const e = hmToMinutes(r.end);
  if (s === null || e === null || s >= e) return undefined;
  return { start: minutesToHm(s), end: minutesToHm(e) };
}

export function sanitizeMonths(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const set = new Set<number>();
  for (const v of raw) if (Number.isInteger(v) && v >= 1 && v <= 12) set.add(v as number);
  return set.size > 0 ? [...set].sort((a, b) => a - b) : undefined;
}

const minutesOfDay = (d: Date) => d.getHours() * 60 + d.getMinutes();

// 写真の撮影時刻(分)の一覧。exif.shotAt は ISO 文字列(端末のローカル時刻として解釈した値)。
function shotMinutes(spot: Pick<PhotoSpot, "exif" | "photos">): number[] {
  const list: number[] = [];
  const push = (iso: string | undefined) => {
    if (!iso) return;
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) list.push(minutesOfDay(d));
  };
  if (spot.photos && spot.photos.length > 0) for (const p of spot.photos) push(p.exif?.shotAt);
  else push(spot.exif?.shotAt);
  return list;
}

// ベストタイムを導出する。
// 1. 投稿者の入力(bestTime) → "author"
// 2. 撮影時刻から: 最も多く集まる 1 時間の窓(写真が 1 枚なら前後 30 分) → "photos"
// 3. 時間帯(早朝/夕景/夜景)から、日の出・日の入りを基準にした目安 → "estimate"(昼は出さない)
export function deriveBestTime(
  spot: Pick<PhotoSpot, "bestTime" | "exif" | "photos">,
  sun?: SunLike | null
): DerivedBestTime | null {
  const author = sanitizeBestTime(spot.bestTime);
  if (author) return { ...author, source: "author" };

  const mins = shotMinutes(spot);
  if (mins.length > 0) {
    let bestStart = mins[0] - 30;
    let bestCount = 0;
    for (const m of mins) {
      const start = m - 30;
      const count = mins.filter((x) => x >= start && x < start + 60).length;
      if (count > bestCount) {
        bestCount = count;
        bestStart = start;
      }
    }
    const lo = Math.max(0, bestStart);
    const hi = Math.min(1439, bestStart + 60);
    if (hi > lo) return { start: minutesToHm(lo), end: minutesToHm(hi), source: "photos" };
  }

  const tod = spot.exif?.timeOfDay ?? spot.photos?.find((p) => p.exif?.timeOfDay)?.exif?.timeOfDay;
  if (tod && sun) {
    const rise = sun.sunrise ? minutesOfDay(sun.sunrise) : null;
    const set = sun.sunset ? minutesOfDay(sun.sunset) : null;
    if (tod === "夕景" && set !== null) return { start: minutesToHm(set - 60), end: minutesToHm(set + 20), source: "estimate" };
    if (tod === "早朝" && rise !== null) return { start: minutesToHm(rise - 30), end: minutesToHm(rise + 60), source: "estimate" };
    if (tod === "夜景" && set !== null) return { start: minutesToHm(set + 60), end: minutesToHm(set + 150), source: "estimate" };
  }
  return null;
}

// 地図のピンの時刻ラベル用: ベストタイムの開始時刻("16:30")。無ければ null
export function pinTimeLabel(
  spot: Pick<PhotoSpot, "bestTime" | "exif" | "photos">,
  sun?: SunLike | null
): string | null {
  return deriveBestTime(spot, sun)?.start ?? null;
}

// 絞り込みの区分(地図のチップ)
export type TimeSlot = "now" | "weekend" | "sunrise" | "sunset" | "night";

// 「ベストタイムが、指定の時刻(分)を含む」か。前後 30 分の余裕を持たせる。
export function isBestNow(best: DerivedBestTime | null, nowMin: number): boolean {
  if (!best) return false;
  const s = hmToMinutes(best.start);
  const e = hmToMinutes(best.end);
  return s !== null && e !== null && nowMin >= s - 30 && nowMin <= e + 30;
}

// 朝焼け・夕景・夜景の判定。ベストタイムの中心時刻が、日の出・日の入りのどちら側かで決める。
export function matchesSlot(
  slot: "sunrise" | "sunset" | "night",
  spot: Pick<PhotoSpot, "bestTime" | "exif" | "photos">,
  sun?: SunLike | null
): boolean {
  const tod = spot.exif?.timeOfDay ?? spot.photos?.find((p) => p.exif?.timeOfDay)?.exif?.timeOfDay;
  const best = deriveBestTime(spot, sun);
  if (best && sun?.sunrise && sun?.sunset) {
    const s = hmToMinutes(best.start)!;
    const e = hmToMinutes(best.end)!;
    const mid = (s + e) / 2;
    const rise = minutesOfDay(sun.sunrise);
    const set = minutesOfDay(sun.sunset);
    if (slot === "sunrise") return mid >= rise - 90 && mid <= rise + 120;
    if (slot === "sunset") return mid >= set - 120 && mid <= set + 45;
    return mid > set + 45 || mid < rise - 90;
  }
  if (slot === "sunrise") return tod === "早朝";
  if (slot === "sunset") return tod === "夕景";
  return tod === "夜景";
}

// 「今週末」: 次の土日が属する月が、投稿者のおすすめの季節に入っているか。
// おすすめの季節が無い投稿は、撮影月(exif.shotAt)で代用する。
export function matchesWeekend(
  spot: Pick<PhotoSpot, "bestMonths" | "exif" | "photos" | "postedAt">,
  now: Date
): boolean {
  const day = now.getDay(); // 0=日
  const toSat = (6 - day + 7) % 7;
  const sat = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (day === 0 ? 0 : toSat));
  const months = seasonMonths(spot);
  return months.includes(sat.getMonth() + 1);
}

// スポットの「おすすめの季節」(月)。投稿者の入力 → 無ければ撮影月
export function seasonMonths(spot: Pick<PhotoSpot, "bestMonths" | "exif" | "photos" | "postedAt">): number[] {
  const author = sanitizeMonths(spot.bestMonths);
  if (author) return author;
  const set = new Set<number>();
  const add = (iso?: string | null) => {
    if (!iso) return;
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) set.add(d.getMonth() + 1);
  };
  if (spot.photos && spot.photos.length > 0) for (const p of spot.photos) add(p.exif?.shotAt);
  else add(spot.exif?.shotAt);
  if (set.size === 0) add(spot.postedAt);
  return [...set].sort((a, b) => a - b);
}

// ---- ここから、表示と地図の絞り込みで使う判定(投稿者が入力した値だけを使う) ----
// 上の deriveBestTime / matchesSlot など(撮影時刻や日の出・日の入りからの推定)は、画面では使わない。

// 画面に出すおすすめ時間帯。投稿者の入力が無ければ null(推定しない)
export function authorBestTime(spot: Pick<PhotoSpot, "bestTime">): PhotoSpotBestTime | null {
  return sanitizeBestTime(spot.bestTime) ?? null;
}

export type TimeBand = "morning" | "day" | "evening" | "night";
export type MapChip = "near" | TimeBand | "season";

// 開始時刻で区分する。朝 4〜9時 / 日中 9〜15時 / 夕方 15〜19時 / 夜 19〜4時(始まりを含み、終わりは含まない)
export function timeBand(spot: Pick<PhotoSpot, "bestTime">): TimeBand | null {
  const best = authorBestTime(spot);
  if (!best) return null;
  const s = hmToMinutes(best.start)!;
  if (s >= 4 * 60 && s < 9 * 60) return "morning";
  if (s >= 9 * 60 && s < 15 * 60) return "day";
  if (s >= 15 * 60 && s < 19 * 60) return "evening";
  return "night";
}

// 地図のチップの絞り込み。「近く」は並べ替えだけで、絞り込まない。未入力のスポットは、時間帯・季節では出さない
export function matchesMapChip(chip: MapChip, spot: Pick<PhotoSpot, "bestTime" | "bestMonths">, now: Date): boolean {
  if (chip === "near") return true;
  if (chip === "season") return sanitizeMonths(spot.bestMonths)?.includes(now.getMonth() + 1) ?? false;
  return timeBand(spot) === chip;
}

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function sortByDistance<T extends { lat: number; lng: number }>(spots: T[], from: { lat: number; lng: number }): T[] {
  return [...spots].sort((a, b) => distanceKm(from, a) - distanceKm(from, b));
}

// 撮影時刻から決めた区分(保存値は変えず、表示だけ中立の言葉にする)
const TIME_OF_DAY_LABEL = { 早朝: "朝", 昼: "日中", 夕景: "夕方", 夜景: "夜" } as const;
export function timeOfDayLabel(v: keyof typeof TIME_OF_DAY_LABEL): string {
  return TIME_OF_DAY_LABEL[v] ?? v;
}
