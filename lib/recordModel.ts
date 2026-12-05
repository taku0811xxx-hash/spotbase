// 現場記録の検証と集計(外部依存なし。項目の定義は呼び出し側が lib/recordKinds.ts から渡す)。

export const MAX_RECORD_TEXT = 5000;
export const MAX_RECORD_PHOTOS = 30;
export const MAX_RECORD_DRAWINGS = 10;
export const MAX_CAPTION = 200;
export const RECORD_ID_RE = /^[A-Za-z0-9_-]{10,64}$/;

export type RecordSchema = {
  kinds: readonly string[];
  commonKeys: readonly string[];
  typeKeys: (kind: string) => readonly string[];
};

export type RecordContent = {
  kind: string;
  visitDate: string; // YYYY-MM-DD
  visibility: "org" | "secret";
  productionId: string | null;
  common: Record<string, string>;
  typeFields: Record<string, string>;
  photos: { path: string; caption: string }[];
  drawings: { path: string; fileName: string }[];
};

export function isVisitDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function textMap(v: unknown, keys: readonly string[]): Record<string, string> | null {
  if (v === undefined || v === null) return {};
  if (typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, string> = {};
  for (const key of keys) {
    const value = (v as Record<string, unknown>)[key];
    if (value === undefined || value === "") continue;
    if (typeof value !== "string" || value.length > MAX_RECORD_TEXT) return null;
    out[key] = value;
  }
  return out; // 定義に無いキーは捨てる
}

// pathPrefix: この記録の写真を置ける唯一の場所(末尾は "/")
// keep: すでにこの記録に付いているパス(場所の統合で前の場所の下にあるもの)はそのまま残せる
export function parseRecordContent(
  body: unknown, schema: RecordSchema, pathPrefix: string, keep: ReadonlySet<string> = new Set()
): RecordContent | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (typeof b.kind !== "string" || !schema.kinds.includes(b.kind)) return null;
  if (!isVisitDate(b.visitDate)) return null;
  if (b.visibility !== "org" && b.visibility !== "secret") return null;
  const productionId = b.productionId ?? null;
  if (productionId !== null && (typeof productionId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(productionId))) {
    return null;
  }
  const common = textMap(b.common, schema.commonKeys);
  const typeFields = textMap(b.typeFields, schema.typeKeys(b.kind));
  if (!common || !typeFields) return null;

  const inPrefix = (p: unknown): p is string =>
    typeof p === "string" && p.length <= 700 && p.startsWith(pathPrefix) &&
    p.length > pathPrefix.length && !p.slice(pathPrefix.length).includes("/");
  const files = <T>(v: unknown, max: number, textKey: string): T[] | null => {
    if (v === undefined) return [];
    if (!Array.isArray(v) || v.length > max) return null;
    const out: T[] = [];
    for (const f of v) {
      const text = f?.[textKey] ?? "";
      if (!(inPrefix(f?.path) || keep.has(f?.path)) || typeof text !== "string" || text.length > MAX_CAPTION) return null;
      out.push({ path: f.path, [textKey]: text } as T);
    }
    return out;
  };
  const photos = files<{ path: string; caption: string }>(b.photos, MAX_RECORD_PHOTOS, "caption");
  const drawings = files<{ path: string; fileName: string }>(b.drawings, MAX_RECORD_DRAWINGS, "fileName");
  if (!photos || !drawings) return null;
  return {
    kind: b.kind, visitDate: b.visitDate, visibility: b.visibility, productionId,
    common, typeFields, photos, drawings,
  };
}

// 場所の統計。秘匿の記録は「あるかどうか」だけで、件数・日付・作品は一切含めない。論理削除は数えない。
export function computeSiteStats(
  records: readonly { visibility: string; visitDate: string; deletedAt?: unknown }[]
): { publicRecordCount: number; lastPublicVisitAt: string | null; hasSecretRecords: boolean } {
  const live = records.filter((r) => !r.deletedAt);
  const open = live.filter((r) => r.visibility === "org");
  return {
    publicRecordCount: open.length,
    lastPublicVisitAt: open.reduce<string | null>((m, r) => (!m || r.visitDate > m ? r.visitDate : m), null),
    hasSecretRecords: live.some((r) => r.visibility !== "org"),
  };
}

// 記録を編集・削除できるのは本人と管理者
export function canModifyRecord(
  record: { organizationId: string; authorUid: string },
  actor: { uid: string; organizationId: string; isAdmin: boolean }
): boolean {
  return !!actor.organizationId && record.organizationId === actor.organizationId &&
    (actor.isAdmin || record.authorUid === actor.uid);
}

// 画面用: 同じ作品・同じ日の記録を1つの訪問にまとめる(作品が未選択なら日付でまとめる)。新しい日付順。
// 呼び出し側は1つの場所の記録だけを渡す。統合された作品は統合先として扱う。
export function groupVisits<T extends { productionId: string | null; visitDate: string }>(
  records: readonly T[],
  mergedInto: (productionId: string) => string | null = () => null
): { key: string; visitDate: string; productionId: string | null; records: T[] }[] {
  const groups = new Map<string, { key: string; visitDate: string; productionId: string | null; records: T[] }>();
  for (const r of records) {
    const productionId = r.productionId ? mergedInto(r.productionId) ?? r.productionId : null;
    const key = `${r.visitDate}|${productionId ?? ""}`;
    const group = groups.get(key) ?? { key, visitDate: r.visitDate, productionId, records: [] };
    group.records.push(r);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.visitDate.localeCompare(a.visitDate) || a.key.localeCompare(b.key));
}
