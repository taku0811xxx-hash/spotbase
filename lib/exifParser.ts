// 「ここトレ！」の投稿フロー(PhotoUploadModal)向け: 写真ファイルのExifメタデータを
// 解析し、カメラ・レンズ・撮影設定・位置情報をフォームへ自動反映するためのユーティリティ。
// exifreader(軽量なWeb対応Exif解析ライブラリ)を使用する。
import ExifReader from "exifreader";
import type { PhotoSpotTimeOfDay } from "./types/photoSpot";

export type ParsedExif = {
  camera?: string;
  lens?: string;
  fNumber?: number;
  exposureTime?: string;
  iso?: number;
  focalLength?: string;
  timeOfDay?: PhotoSpotTimeOfDay;
  shotAt?: string; // 撮影日時(ISO文字列)
  position?: { lat: number; lng: number };
  // 撮影ポイント(shot)の自動入力用
  focalLengthMm?: number; // 実焦点距離(数値)
  focalLength35mm?: number; // 35mm 換算
  bearing?: number; // 撮影方向 GPSImgDirection(0-359、北=0)
  bearingRef?: "T" | "M"; // T=真北 / M=磁北
};

// EXIF の有理数 [分子, 分母] またはその数値を、数に直す
export function rationalToNumber(v: unknown): number | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (Array.isArray(v) && v.length >= 1) {
    const first = Array.isArray(v[0]) ? v[0] : v;
    const n = Number(first[0]);
    const d = Number(first[1] ?? 1);
    if (Number.isFinite(n) && Number.isFinite(d) && d !== 0) return n / d;
  }
  return undefined;
}

// 撮影時刻(時)から、おおまかな撮影時間帯を判定する。
// 早朝: 4-8時 / 昼: 8-16時 / 夕景: 16-19時 / 夜景: 19-4時
function timeOfDayFromHour(hour: number): PhotoSpotTimeOfDay {
  if (hour >= 4 && hour < 8) return "早朝";
  if (hour >= 8 && hour < 16) return "昼";
  if (hour >= 16 && hour < 19) return "夕景";
  return "夜景";
}

// EXIFのDateTimeOriginalは "YYYY:MM:DD HH:MM:SS" 形式の文字列
function parseExifDateTimeHour(value: string | undefined): number | null {
  if (!value) return null;
  const match = value.match(/^\d{4}:\d{2}:\d{2} (\d{2}):/);
  if (!match) return null;
  return Number(match[1]);
}

// EXIFのDateTimeOriginal("YYYY:MM:DD HH:MM:SS")をISO文字列に変換する。
// タイムゾーン情報を持たないため、端末のローカル時刻としてそのまま解釈する。
function parseExifDateTimeIso(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const match = value.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
  if (!match) return undefined;
  const [, year, month, day, hour, minute, second] = match;
  const date = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second)
  );
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString();
}

// シャッタースピードを "1/250" のような表示形式に整形する
function formatExposureTime(seconds: number | undefined): string | undefined {
  if (seconds == null || !Number.isFinite(seconds)) return undefined;
  if (seconds >= 1) return `${seconds}s`;
  const denominator = Math.round(1 / seconds);
  return `1/${denominator}`;
}

export async function parseExif(file: File): Promise<ParsedExif> {
  try {
    const tags = await ExifReader.load(file, { expanded: true });
    const exif = tags.exif;
    const gps = tags.gps;

    const result: ParsedExif = {};

    const camera = exif?.Model?.description;
    if (camera) result.camera = camera;

    const lens = exif?.LensModel?.description;
    if (lens) result.lens = lens;

    const fNumberDesc = exif?.FNumber?.description;
    if (fNumberDesc) {
      const n = Number(fNumberDesc.replace(/^f\//i, ""));
      if (Number.isFinite(n)) result.fNumber = n;
    }

    const exposureValue = exif?.ExposureTime?.value;
    const exposureSeconds = Array.isArray(exposureValue)
      ? Number(exposureValue[0]) / Number(exposureValue[1] ?? 1)
      : undefined;
    const formattedExposure = formatExposureTime(exposureSeconds);
    if (formattedExposure) result.exposureTime = formattedExposure;

    const isoValue = exif?.ISOSpeedRatings?.value;
    const iso = Array.isArray(isoValue) ? isoValue[0] : isoValue;
    if (typeof iso === "number") result.iso = iso;

    const focalLengthDesc = exif?.FocalLength?.description;
    if (focalLengthDesc) result.focalLength = focalLengthDesc;

    const focalMm = rationalToNumber(exif?.FocalLength?.value);
    if (focalMm !== undefined && focalMm > 0) result.focalLengthMm = Math.round(focalMm * 10) / 10;
    const f35 = rationalToNumber(exif?.FocalLengthIn35mmFilm?.value);
    if (f35 !== undefined && f35 > 0) result.focalLength35mm = Math.round(f35 * 10) / 10;

    // 撮影方向(GPSImgDirection)。無いカメラ(α7IVなど位置・方位を持たない機種)では取れない
    const dir = rationalToNumber((exif as Record<string, { value?: unknown }> | undefined)?.GPSImgDirection?.value);
    if (dir !== undefined && dir >= 0 && dir <= 360) {
      result.bearing = Math.round(dir) % 360;
      const ref = (exif as Record<string, { value?: unknown }> | undefined)?.GPSImgDirectionRef?.value;
      const refChar = Array.isArray(ref) ? String(ref[0]) : String(ref ?? "");
      // Ref が無い・不明のときは bearingRef を付けない(補正側で真北として扱う)
      if (refChar === "M" || refChar === "T") result.bearingRef = refChar;
    }

    const hour = parseExifDateTimeHour(exif?.DateTimeOriginal?.description);
    if (hour != null) result.timeOfDay = timeOfDayFromHour(hour);
    const shotAt = parseExifDateTimeIso(exif?.DateTimeOriginal?.description);
    if (shotAt) result.shotAt = shotAt;

    if (typeof gps?.Latitude === "number" && typeof gps?.Longitude === "number") {
      result.position = { lat: gps.Latitude, lng: gps.Longitude };
    }

    return result;
  } catch {
    // Exifが含まれていない・破損している画像(SNS保存画像等)は手入力にフォールバック
    return {};
  }
}
