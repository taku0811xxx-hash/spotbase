// 描き込みドキュメントの読み込み時の検証(Firebase に依存しない純粋ロジック。node --test で直接テストする)。
// 壊れた1件で事前確認の画面全体が落ちないように、仕様外のドキュメントは null を返して無視する。
// ルールは範囲の先頭3点までしか中身を検証できないため、4点目以降の不正はここで弾く。

export const ANNOTATION_KINDS = ["parking", "power", "entrance", "line", "caution", "memo", "dimension"] as const;
export const ANNOTATION_SHAPES = ["point", "line", "polygon"] as const;
export const MAX_POLYGON_POINTS = 50;
export const MIN_POLYGON_POINTS = 3;
export const MIN_LINE_POINTS = 2;
export const MAX_MEASURED = 1_000_000_000;
export const MIN_POINTS = { point: 1, line: MIN_LINE_POINTS, polygon: MIN_POLYGON_POINTS } as const;
// 実測値の単位は形で決まる(点には入力できない)
export const measuredUnit = (shape: unknown): "m" | "m2" | null => (shape === "line" ? "m" : shape === "polygon" ? "m2" : null);

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const inRange = (v: unknown, max: number): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max;
const isTimestamp = (v: unknown) =>
  isRec(v) && typeof v.toMillis === "function" && typeof v.toDate === "function";

function parseMeasured(shape: unknown, raw: unknown): { value: number; unit: "m" | "m2" } | null {
  const unit = measuredUnit(shape);
  if (!unit || !isRec(raw) || raw.unit !== unit) return null;
  const { value } = raw;
  return typeof value === "number" && value >= 0 && value <= MAX_MEASURED ? { value, unit } : null;
}

function parsePoints(shape: "point" | "line" | "polygon", raw: unknown): { lat: number; lng: number }[] | null {
  if (!Array.isArray(raw)) return null;
  if (raw.length < MIN_POINTS[shape] || raw.length > (shape === "point" ? 1 : MAX_POLYGON_POINTS)) return null;
  const out: { lat: number; lng: number }[] = [];
  for (const p of raw) {
    if (!isRec(p) || !inRange(p.lat, 90) || !inRange(p.lng, 180)) return null;
    out.push({ lat: p.lat, lng: p.lng });
  }
  return out;
}

export function parseAnnotationData(data: unknown): Rec | null {
  if (!isRec(data)) return null;
  const { kind, shape, label, note } = data;
  if (!(ANNOTATION_KINDS as readonly unknown[]).includes(kind)) return null;
  if (shape !== "point" && shape !== "line" && shape !== "polygon") return null;
  const points = parsePoints(shape, data.points);
  if (!points) return null;
  if (typeof label !== "string" || typeof note !== "string") return null;
  if (kind === "dimension" && (shape === "point" || !label)) return null;
  if (typeof data.createdBy !== "string") return null;
  if (![data.lastConfirmedAt, data.createdAt, data.updatedAt].every(isTimestamp)) return null;
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return { ...data, measured: parseMeasured(shape, data.measured), points, createdByName: text(data.createdByName), updatedByName: text(data.updatedByName) };
}
