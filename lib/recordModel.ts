// 現場記録の検証と集計(外部依存なし。項目の定義は呼び出し側が lib/recordKinds.ts から渡す)。

export const MAX_RECORD_TEXT = 5000;
export const MAX_RECORD_PHOTOS = 30;
export const MAX_RECORD_DRAWINGS = 10;
export const MAX_CAPTION = 200;
export const RECORD_ID_RE = /^[A-Za-z0-9_-]{10,64}$/;

export const MAX_CONTACTS = 10;
export const CONTACT_LIMITS = { name: 50, role: 50, phone: 30, email: 100, memo: 200 } as const;
export type Contact = { name: string; role: string; phone: string; email: string; memo: string };
const PHONE_CHARS = /^[0-9０-９+＋()（）‐−ー－ -]*$/;
const EMAIL_FORM = /^[^\s@]+@[^\s@]+$/;

// 空の行は捨てる。形や長さが合わなければ null。
function parseContacts(v: unknown): Contact[] | null {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > MAX_CONTACTS) return null;
  const out: Contact[] = [];
  for (const item of v) {
    if (!item || typeof item !== "object") return null;
    const c = {} as Contact;
    for (const key of Object.keys(CONTACT_LIMITS) as (keyof Contact)[]) {
      const value = (item as Record<string, unknown>)[key] ?? "";
      if (typeof value !== "string" || value.length > CONTACT_LIMITS[key]) return null;
      c[key] = value.trim();
    }
    if (!PHONE_CHARS.test(c.phone) || (c.email && !EMAIL_FORM.test(c.email))) return null;
    if (Object.values(c).some(Boolean)) out.push(c);
  }
  return out;
}

export const MAX_SCHEDULE_ROWS = 30;
export const MAX_SCHEDULE_TEXT = 100;
export type ScheduleRow = { time: string; text: string }; // time は "HH:MM" か ""(未定)

// "9:00" "0900" "900" "9:00" を "09:00" にする。空は ""、時刻でなければ null。
export function normalizeTime(v: string): string | null {
  const s = v.normalize("NFKC").trim();
  if (!s) return "";
  const m = /^(\d{1,2}):(\d{2})$/.exec(s) ?? /^(\d{1,2})(\d{2})$/.exec(s);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

// 空の行は捨てる。形・長さ・行数が合わなければ null。
export function parseSchedule(v: unknown): ScheduleRow[] | null {
  if (v === null) return [];
  if (!Array.isArray(v) || v.length > MAX_SCHEDULE_ROWS) return null;
  const out: ScheduleRow[] = [];
  for (const row of v) {
    const { time = "", text = "" } = (row ?? {}) as Record<string, unknown>;
    if (!row || typeof time !== "string" || typeof text !== "string") return null;
    const t = normalizeTime(time);
    const body = text.trim();
    if (t === null || body.length > MAX_SCHEDULE_TEXT) return null;
    if (t || body) out.push({ time: t, text: body });
  }
  return out;
}

export const DEFAULT_SCHEDULE_ROWS = 5;

// 入力欄の初期値。以前の文章形式は、1行目にそのまま入れる。何もなければ空の行(保存時に除く)。
export function scheduleRows(r?: { schedule?: ScheduleRow[]; common?: Record<string, string> }): ScheduleRow[] {
  if (r?.schedule?.length) return r.schedule.map((row) => ({ ...row }));
  if (r?.common?.schedule) return [{ time: "", text: r.common.schedule }];
  return Array.from({ length: DEFAULT_SCHEDULE_ROWS }, () => ({ time: "", text: "" }));
}

// 下書きの復元。行は保存したまま(足さない)。表のない古い下書きは、初期値にする。
export function draftScheduleRows(v: { schedule?: ScheduleRow[]; common?: Record<string, string> }): ScheduleRow[] {
  return v.schedule ?? scheduleRows(v);
}

// 保存する形。文章形式を直していなければ、そのまま残す。直していれば表にする(不正な行があれば null)。
export function scheduleToSave(
  common: Record<string, string>, rows: ScheduleRow[]
): { common: Record<string, string>; schedule: ScheduleRow[] } | null {
  const { schedule: legacy, ...rest } = common;
  if (legacy && rows.length === 1 && !rows[0].time && rows[0].text === legacy) return { common, schedule: [] };
  const schedule = parseSchedule(rows);
  return schedule && { common: rest, schedule };
}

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
  contacts: Contact[]; // 記録と同じ公開範囲。AIの入力・site_stats・下見シートには入れない
  // 時刻と内容の表。以前の文章形式は common.schedule に残る。送られなければ保存済みの値を変えない。
  schedule?: ScheduleRow[];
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
  const contacts = parseContacts(b.contacts);
  const schedule = b.schedule === undefined ? undefined : parseSchedule(b.schedule);
  if (!common || !typeFields || !contacts || schedule === null) return null;
  if (schedule?.length) delete common.schedule; // 表があれば、文章形式は残さない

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
    common, typeFields, photos, drawings, contacts, ...(schedule && { schedule }),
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
