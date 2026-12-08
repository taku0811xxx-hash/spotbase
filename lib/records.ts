// pro: 現場記録のクライアント側。読み取りは Firestore、書き込みは API(authFetch)だけ。
import { collection, doc, getDoc, getDocs, query, where, type Timestamp } from "firebase/firestore";
import { auth, db } from "./firebase";
import { authFetch } from "./authFetch";
import type { RecordContent, ScheduleRow } from "./recordModel";
import type { RecordDetail, RecordTitle } from "./recordView";
import type { ContactEntry } from "./contactModel";
import type { ReactionList, ReactionSummary, ReactionType } from "./reactionModel";

export type { RecordDetail, RecordTitle };

export type VisitRecord = Omit<RecordContent, "kind"> & {
  id: string;
  kind: string;
  organizationId: string;
  siteId: string;
  authorUid: string;
  authorName: string;
  authorJobType: string;
  productionName: string;
  schedule?: ScheduleRow[];
  deletedAt: Timestamp | null;
  createdAt: Timestamp;
};
export type Production = {
  id: string; name: string; kind: string; secret: boolean; defaultSecret: boolean; disabled: boolean; mergedInto: string | null;
};
export type SiteStats = { publicRecordCount: number; lastPublicVisitAt: string | null; hasSecretRecords: boolean };
export type RecordScope = { organizationId: string; uid: string; isAdmin: boolean };

export const RECORDS_CHANGED_EVENT = "sb:records-changed";
export const notifyRecordsChanged = () => notify();
const notify = () => {
  titleCache.clear();
  detailCache.clear();
  window.dispatchEvent(new Event(RECORDS_CHANGED_EVENT));
};

// 画面内のキャッシュ(メモリだけ。利用者ごとに分ける)
export type RecordList = { version: number; records: RecordTitle[] };
const titleCache = new Map<string, RecordList>();
const detailCache = new Map<string, RecordDetail>();
const mine = (id: string) => `${auth.currentUser?.uid}:${id}`;
const query_ = (siteId: string) => `siteId=${encodeURIComponent(siteId)}`;

export const cachedRecordList = (siteId: string) => titleCache.get(mine(siteId));

export async function fetchRecordList(siteId: string): Promise<RecordList> {
  const key = mine(siteId);
  const list = await send<RecordList>(`/api/records?${query_(siteId)}`, "GET");
  // 版が変わっていたら、取得済みの詳細は古いので捨てる
  if (titleCache.get(key)?.version !== list.version) detailCache.clear();
  titleCache.set(key, list);
  return list;
}
export async function fetchRecordDetail(id: string): Promise<RecordDetail> {
  const key = mine(id);
  const cached = detailCache.get(key);
  if (cached) return cached;
  const { record } = await send<{ record: RecordDetail }>(`/api/records/${encodeURIComponent(id)}`, "GET");
  detailCache.set(key, record);
  return record;
}
export const fetchContactHistory = async (siteId: string) =>
  (await send<{ entries: ContactEntry[] }>(`/api/records?${query_(siteId)}&view=contacts`, "GET")).entries;
export const fetchRecordVersion = async (siteId: string) =>
  (await send<{ version: number }>(`/api/records/changes?${query_(siteId)}`, "GET")).version;

const reactionsUrl = (id: string) => `/api/records/${encodeURIComponent(id)}/reactions`;
export const fetchReactions = (id: string) => send<ReactionList>(reactionsUrl(id), "GET");
export const sendReaction = (id: string, type: ReactionType, on: boolean, note = "") =>
  send<ReactionList>(reactionsUrl(id), "PUT", { type, on, note });
export const dismissOutdated = (id: string, uid: string) =>
  send<ReactionList>(`${reactionsUrl(id)}?uid=${encodeURIComponent(uid)}`, "DELETE");
// 保存済みの一覧にも反映する(開き直したときに古い数を出さない)
export function cacheReactions(siteId: string, recordId: string, reactions: ReactionSummary) {
  const list = titleCache.get(mine(siteId));
  if (list) titleCache.set(mine(siteId), { ...list, records: list.records.map((r) => (r.id === recordId ? { ...r, reactions } : r)) });
}

// 一般ユーザーは「公開の記録」と「自分の記録」を別々に引いて合わせる(ルールをクエリ条件で満たすため)
export async function listSiteRecords(scope: RecordScope, siteId: string): Promise<VisitRecord[]> {
  const base = [where("organizationId", "==", scope.organizationId), where("siteId", "==", siteId)];
  const col = collection(db, "visit_records");
  const queries = scope.isAdmin
    ? [query(col, ...base)]
    : [
        query(col, ...base, where("visibility", "==", "org"), where("deletedAt", "==", null)),
        query(col, ...base, where("authorUid", "==", scope.uid)),
      ];
  const byId = new Map<string, VisitRecord>();
  for (const snap of await Promise.all(queries.map((q) => getDocs(q)))) {
    for (const d of snap.docs) byId.set(d.id, { ...(d.data() as Omit<VisitRecord, "id">), id: d.id });
  }
  return [...byId.values()]
    .filter((r) => !r.deletedAt)
    .sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis());
}

// 秘匿作品の絞り込みはサーバーで行う
export async function listProductions(): Promise<Production[]> {
  return (await send<{ productions: Production[] }>("/api/productions", "GET")).productions;
}

export async function listSiteStats(organizationId: string): Promise<Record<string, SiteStats>> {
  const snap = await getDocs(query(collection(db, "site_stats"), where("organizationId", "==", organizationId)));
  return Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as SiteStats]));
}

// 記録がまだ無い場所はドキュメントが無く、ルール上は権限エラーになるので null
export async function getSiteStats(siteId: string): Promise<SiteStats | null> {
  try {
    const snap = await getDoc(doc(db, "site_stats", siteId));
    return snap.exists() ? (snap.data() as SiteStats) : null;
  } catch {
    return null;
  }
}

async function send<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await authFetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "保存に失敗しました");
  return data as T;
}

export async function createRecord(id: string, siteId: string, content: RecordContent) {
  await send("/api/records", "POST", { id, siteId, ...content });
  notify();
}
export async function updateRecord(id: string, content: RecordContent) {
  await send(`/api/records/${encodeURIComponent(id)}`, "PATCH", content);
  notify();
}
export async function deleteRecord(id: string) {
  await send(`/api/records/${encodeURIComponent(id)}`, "DELETE");
  notify();
}
export const createProduction = (name: string, kind: string, secret: boolean) =>
  send<{ id: string; name: string }>("/api/productions", "POST", { name, kind, secret });
export const updateProduction = (
  id: string,
  patch: { name?: string; disabled?: boolean; secret?: boolean; defaultSecret?: boolean; mergeIntoId?: string }
) => send(`/api/productions/${encodeURIComponent(id)}`, "PATCH", patch);
