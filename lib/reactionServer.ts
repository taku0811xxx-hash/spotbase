// サーバー専用: 対応履歴へのアクション(record_reactions)。組織と権限は認証済みプロフィールから決める。
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import type { VerifiedProfile } from "@/lib/auth/verifyRequest";
import { retiredFor } from "@/lib/retiredServer";
import { nameByUid } from "@/lib/retiredModel";
import { canReadRecord, type Viewer } from "@/lib/recordView";
import { isLiveSite } from "@/lib/trashModel";
import {
  canResolveOutdated, reactionDenied, reactionId, summarizeReactions,
  type ReactionDenied, type ReactionList, type ReactionSummary, type ReactionType,
} from "@/lib/reactionModel";

export const RECORD_REACTIONS = "record_reactions";
const col = () => getAdminDb().collection(RECORD_REACTIONS);

// 読めない記録・削除済みの記録や場所は null
async function readableRecord(who: Viewer, recordId: string) {
  const db = getAdminDb();
  const data = (await db.collection("visit_records").doc(recordId).get()).data();
  if (!data || !canReadRecord(data, who)) return null;
  return isLiveSite((await db.collection("pins").doc(data.siteId).get()).data(), who.organizationId) ? data : null;
}

// 見出し一覧のぶんをまとめて集計する(記録は読めるものだけを渡すこと)。
// 場所の統合で記録の siteId が変わるので、場所ではなく記録IDで引く。
export async function reactionSummaries(who: Viewer, recordIds: string[]): Promise<Map<string, ReactionSummary>> {
  const chunks = Array.from({ length: Math.ceil(recordIds.length / 30) }, (_, i) => recordIds.slice(i * 30, i * 30 + 30));
  const snaps = await Promise.all(chunks.map((ids) =>
    col().where("organizationId", "==", who.organizationId).where("recordId", "in", ids)
      .select("recordId", "uid", "type").get()));
  const all = snaps.flatMap((s) => s.docs.map((d) => d.data()));
  return new Map(recordIds.map((id) => [id, summarizeReactions(all.filter((r) => r.recordId === id), who.uid)]));
}

export async function listReactions(who: Viewer, recordId: string): Promise<ReactionList | null> {
  const record = await readableRecord(who, recordId);
  if (!record) return null;
  const snap = await col().where("organizationId", "==", who.organizationId).where("recordId", "==", recordId).get();
  const retired = await retiredFor(who.organizationId);
  const entries = snap.docs.map((d) => {
    const r = d.data();
    return {
      uid: r.uid as string, name: nameByUid(retired, r.uid, String(r.name ?? "")), jobType: String(r.jobType ?? ""), type: r.type as ReactionType,
      note: String(r.note ?? ""), createdAt: r.createdAt.toMillis() as number,
    };
  }).sort((a, b) => a.createdAt - b.createdAt);
  return { entries, canResolve: canResolveOutdated(record.authorUid, who) };
}

export async function setReaction(
  who: Viewer, profile: VerifiedProfile, recordId: string, input: { type: ReactionType; on: boolean; note: string }
): Promise<ReactionDenied | "ok"> {
  const record = await readableRecord(who, recordId);
  const denied = reactionDenied(!!record, record?.authorUid, who.uid, input);
  if (denied) return denied;
  const ref = col().doc(reactionId(recordId, who.uid, input.type));
  if (!input.on) {
    await ref.delete();
    return "ok";
  }
  await getAdminDb().runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data();
    tx.set(ref, {
      organizationId: who.organizationId, siteId: record!.siteId, recordId, uid: who.uid,
      name: profile.name ?? "", jobType: profile.category ?? "", type: input.type, note: input.note,
      createdAt: current?.createdAt ?? Timestamp.now(),
    });
  });
  return "ok";
}

// 指摘を消す(解決済みの印は持たず、削除する)
export async function dismissOutdated(who: Viewer, recordId: string, targetUid: string): Promise<"ok" | "notfound" | "forbidden"> {
  const record = await readableRecord(who, recordId);
  if (!record) return "notfound";
  if (!canResolveOutdated(record.authorUid, who)) return "forbidden";
  await col().doc(reactionId(recordId, targetUid, "outdated")).delete();
  return "ok";
}
