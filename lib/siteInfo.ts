// pro: 現場情報のクライアント側。読み取りは Firestore、書き込みは API(authFetch)だけ。
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "./firebase";
import { authFetch } from "./authFetch";
import { isStaleSection, type Section } from "./siteInfoModel";
import { STALE_AFTER_DAYS } from "./siteInfoConfig";
import type { MaterialCounts, Proposal } from "./siteSummaryModel";

export type SiteInfo = {
  sections: Record<string, Section>;
  proposals: Record<string, Proposal>;
  counts?: MaterialCounts; // 提案の材料にした記録の件数
};

// まだ作られていないドキュメントは、ルール上は権限エラーになるので空として扱う
async function read(collectionName: string, siteId: string) {
  try {
    return (await getDoc(doc(db, collectionName, siteId))).data();
  } catch {
    return undefined;
  }
}

export async function getSiteInfo(siteId: string): Promise<SiteInfo> {
  const [info, proposal] = await Promise.all([read("site_info", siteId), read("site_proposals", siteId)]);
  return { sections: info?.sections ?? {}, proposals: proposal?.sections ?? {}, counts: proposal?.counts };
}

// 確定項目のどれかが「要再確認」の場所
export async function listStaleSiteIds(organizationId: string): Promise<Set<string>> {
  const snap = await getDocs(query(collection(db, "site_info"), where("organizationId", "==", organizationId)));
  return new Set(snap.docs
    .filter((d) => Object.values((d.data().sections ?? {}) as Record<string, Section>)
      .some((s) => isStaleSection(s, STALE_AFTER_DAYS)))
    .map((d) => d.id));
}

export type SectionAction = "save" | "verify" | "apply" | "dismiss";
export type SectionReply = { ok: true } | { ok: false; error: string; conflict?: { current: Section | null } };

export async function changeSection(
  siteId: string, section: string, action: SectionAction, baseVersion: number, text?: string
): Promise<SectionReply> {
  const res = await authFetch(`/api/site-info/${encodeURIComponent(siteId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ section, action, baseVersion, text }),
  });
  if (res.ok) return { ok: true };
  const data = await res.json().catch(() => ({}));
  return {
    ok: false,
    error: data.error || "保存に失敗しました",
    conflict: res.status === 409 && "current" in data ? { current: data.current } : undefined,
  };
}

export async function updateSummary(siteId: string): Promise<{ unchanged: boolean; count?: number; counts?: MaterialCounts }> {
  const res = await authFetch(`/api/site-summary/${encodeURIComponent(siteId)}`, { method: "POST" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "要約を更新できませんでした");
  return data;
}
