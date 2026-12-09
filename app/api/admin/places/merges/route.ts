import { retiredFor } from "@/lib/retiredServer";
import { nameByUid } from "@/lib/retiredModel";
import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { computeSiteStats } from "@/lib/recordModel";
import { canUndoMerge, MAX_WRITES, mergeWrites, planUndo, type MergeLog } from "@/lib/trashModel";

// 管理者専用: 最近の統合(取り消せるもの)の一覧。
export async function GET(req: NextRequest) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "merge-list", limit: 60 } });
  if (!auth.ok) return auth.response;
  const snap = await getAdminDb().collection("merge_logs").where("organizationId", "==", auth.profile.organizationId).get();
  const now = Date.now();
  const retired = await retiredFor(auth.profile.organizationId);
  const merges = snap.docs.map((d) => ({ id: d.id, ...(d.data() as MergeLog) }))
    .filter((l) => canUndoMerge(l, now))
    .sort((a, b) => b.mergedAt - a.mergedAt)
    .map((l) => ({
      id: l.id, sourceName: l.sourceName, targetName: l.targetName, mergedByName: nameByUid(retired, l.mergedBy, l.mergedByName),
      mergedAt: l.mergedAt, records: l.recordIds.length,
      tooLarge: mergeWrites(l.recordIds.length, l.annotationIds.length, l.chainedIds.length) > MAX_WRITES,
    }));
  return NextResponse.json({ merges });
}

// 管理者専用: 統合の取り消し。1つのトランザクションで行う。
export async function POST(req: NextRequest) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "place-merge", limit: 20 } });
  if (!auth.ok) return auth.response;
  const { organizationId } = auth.profile;
  const fail = (status: number, error: string) => NextResponse.json({ error }, { status });
  const body = await req.json().catch(() => null);
  if (typeof body?.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(body.id)) return fail(400, "入力が正しくありません");
  const db = getAdminDb();
  const own = (name: string) => db.collection(name).where("organizationId", "==", organizationId);

  return db.runTransaction(async (tx) => {
    const logRef = db.collection("merge_logs").doc(body.id);
    const log = (await tx.get(logRef)).data() as MergeLog | undefined;
    if (!log || log.organizationId !== organizationId) return fail(404, "統合の記録が見つかりません");
    const now = new Date();
    if (!canUndoMerge(log, now.getTime())) return fail(409, "取り消し済みか、30日を過ぎたため、取り消せません");
    if (mergeWrites(log.recordIds.length, log.annotationIds.length, log.chainedIds.length) > MAX_WRITES) {
      return fail(400, "記録が多すぎるため、画面からは取り消せません");
    }
    const sourceRef = db.collection("pins").doc(log.sourceId);
    const targetRef = db.collection("pins").doc(log.targetId);
    const source = (await tx.get(sourceRef)).data();
    const target = (await tx.get(targetRef)).data();
    if (!source || source.organizationId !== organizationId || source.mergedInto !== log.targetId) {
      return fail(409, "統合元の場所が見つからないため、取り消せません");
    }
    if (!target || target.organizationId !== organizationId || target.mergedInto || target.deletedAt) {
      return fail(409, "統合先の場所が削除か統合されています。先に元に戻してください");
    }
    const targetRecords = (await tx.get(own("visit_records").where("siteId", "==", log.targetId))).docs;
    const sourceRecords = (await tx.get(own("visit_records").where("siteId", "==", log.sourceId))).docs;
    const annotations = (await tx.get(own("site_annotations").where("pinId", "==", log.targetId))).docs;
    const chained = (await tx.get(own("pins").where("mergedInto", "==", log.targetId))).docs
      .filter((d) => log.chainedIds.includes(d.id));
    const plan = planUndo(log, {
      records: targetRecords.map((d) => ({ id: d.id, siteId: d.data().siteId })),
      annotations: annotations.map((d) => ({ id: d.id, pinId: d.data().pinId })),
      targetAliases: target.aliases ?? [],
    });

    for (const id of plan.recordIds) {
      const before = targetRecords.find((d) => d.id === id)!.data();
      tx.update(db.collection("visit_records").doc(id), { siteId: log.sourceId });
      tx.set(db.collection("record_revisions").doc(), {
        organizationId, siteId: log.sourceId, recordId: id, authorUid: before.authorUid, action: "unmerge",
        editedBy: auth.uid, editedByName: auth.profile.name ?? "", editedAt: now, before,
      });
    }
    for (const id of plan.annotationIds) {
      tx.update(db.collection("site_annotations").doc(id), { pinId: log.sourceId, category: source.category ?? "" });
    }
    for (const d of chained) tx.update(d.ref, { mergedInto: log.sourceId });
    tx.update(targetRef, { aliases: plan.targetAliases });
    const clear = FieldValue.delete();
    tx.update(sourceRef, { mergedInto: clear, mergedAt: clear, mergedBy: clear, deletedAt: clear, deletedBy: clear, deletedByName: clear });

    const moved = new Set(plan.recordIds);
    const sites: [string, FirebaseFirestore.DocumentData[]][] = [
      [log.sourceId, [...sourceRecords, ...targetRecords.filter((d) => moved.has(d.id))].map((d) => d.data())],
      [log.targetId, targetRecords.filter((d) => !moved.has(d.id)).map((d) => d.data())],
    ];
    for (const [siteId, records] of sites) {
      tx.set(db.collection("site_stats").doc(siteId), {
        organizationId, ...computeSiteStats(records as unknown as Parameters<typeof computeSiteStats>[0]),
      });
      tx.set(db.collection("site_record_changes").doc(siteId), { organizationId, openAt: now.getTime() }, { merge: true });
      tx.delete(db.collection("site_proposals").doc(siteId));
    }
    tx.update(logRef, { undoneAt: now.getTime(), undoneBy: auth.uid });
    return NextResponse.json({ ok: true, records: plan.recordIds.length });
  });
}
