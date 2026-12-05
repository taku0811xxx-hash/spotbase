// pro: 現場記録のクライアント側。読み取りは Firestore、書き込みは API(authFetch)だけ。
import { collection, doc, getDoc, getDocs, query, where, type Timestamp } from "firebase/firestore";
import { db } from "./firebase";
import { authFetch } from "./authFetch";
import type { RecordContent } from "./recordModel";

export type VisitRecord = Omit<RecordContent, "kind"> & {
  id: string;
  kind: string;
  organizationId: string;
  siteId: string;
  authorUid: string;
  authorName: string;
  authorJobType: string;
  productionName: string;
  deletedAt: Timestamp | null;
  createdAt: Timestamp;
};
export type Production = {
  id: string; name: string; kind: string; defaultSecret: boolean; disabled: boolean; mergedInto: string | null;
};
export type SiteStats = { publicRecordCount: number; lastPublicVisitAt: string | null; hasSecretRecords: boolean };
export type RecordScope = { organizationId: string; uid: string; isAdmin: boolean };

export const RECORDS_CHANGED_EVENT = "sb:records-changed";
const notify = () => window.dispatchEvent(new Event(RECORDS_CHANGED_EVENT));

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

export async function listProductions(organizationId: string): Promise<Production[]> {
  const snap = await getDocs(query(collection(db, "productions"), where("organizationId", "==", organizationId)));
  return snap.docs
    .map((d) => ({ ...(d.data() as Omit<Production, "id">), id: d.id }))
    .sort((a, b) => a.name.localeCompare(b.name, "ja"));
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
export const createProduction = (name: string, kind: string, defaultSecret: boolean) =>
  send<{ id: string; name: string }>("/api/productions", "POST", { name, kind, defaultSecret });
export const updateProduction = (
  id: string,
  patch: { name?: string; disabled?: boolean; defaultSecret?: boolean; mergeIntoId?: string }
) => send(`/api/productions/${encodeURIComponent(id)}`, "PATCH", patch);
