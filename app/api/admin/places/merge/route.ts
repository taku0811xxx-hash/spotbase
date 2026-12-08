import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { computeSiteStats } from "@/lib/recordModel";
import { planMerge } from "@/lib/placeModel";
import { MAX_WRITES, mergeWrites, type MergeLog } from "@/lib/trashModel";

// 管理者専用: 場所Bを場所Aに統合する。dryRun は件数だけを返す。実行は1つのトランザクション。
export async function POST(req: NextRequest) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "place-merge", limit: 20 } });
  if (!auth.ok) return auth.response;
  const { organizationId } = auth.profile;
  const body = await req.json().catch(() => null);
  const fail = (status: number, error: string) => NextResponse.json({ error }, { status });
  const isId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
  if (!isId(body?.sourceId) || !isId(body?.targetId) || body.sourceId === body.targetId) {
    return fail(400, "統合元と統合先を選んでください");
  }
  const { sourceId, targetId } = body as { sourceId: string; targetId: string };
  const dryRun = body.dryRun !== false;
  const db = getAdminDb();
  const own = (name: string) => db.collection(name).where("organizationId", "==", organizationId);

  return db.runTransaction(async (tx) => {
    const sourceRef = db.collection("pins").doc(sourceId);
    const targetRef = db.collection("pins").doc(targetId);
    const source = (await tx.get(sourceRef)).data();
    const target = (await tx.get(targetRef)).data();
    for (const pin of [source, target]) {
      if (!pin || pin.organizationId !== organizationId || pin.mergedInto || pin.deletedAt) return fail(404, "場所が見つかりません");
    }
    const sourceRecords = (await tx.get(own("visit_records").where("siteId", "==", sourceId))).docs;
    const targetRecords = (await tx.get(own("visit_records").where("siteId", "==", targetId))).docs;
    const annotations = (await tx.get(own("site_annotations").where("pinId", "==", sourceId))).docs;
    const chained = (await tx.get(own("pins").where("mergedInto", "==", sourceId))).docs;
    const info = (await tx.get(db.collection("site_info").doc(sourceId))).data();
    const counts = {
      records: sourceRecords.filter((d) => !d.data().deletedAt).length,
      annotations: annotations.length,
      // 現場情報の確定項目は付け替えない(統合先で確認して書き直す)
      confirmedSections: Object.values(info?.sections ?? {}).filter((s) => (s as { status?: string }).status === "confirmed").length,
    };
    if (dryRun) return NextResponse.json({ dryRun: true, counts });
    if (mergeWrites(sourceRecords.length, annotations.length, chained.length) > MAX_WRITES) {
      return fail(400, "記録が多すぎるため、画面からは統合できません");
    }

    const plan = planMerge({
      sourceId, targetId, source: source!, target: target!,
      sourceRecordIds: sourceRecords.map((d) => d.id), sourceAnnotationIds: annotations.map((d) => d.id),
    });
    const now = new Date();
    for (const { id, patch } of plan.records) {
      const before = sourceRecords.find((d) => d.id === id)!.data();
      tx.update(db.collection("visit_records").doc(id), patch);
      tx.set(db.collection("record_revisions").doc(), {
        organizationId, siteId: targetId, recordId: id, authorUid: before.authorUid, action: "merge",
        editedBy: auth.uid, editedByName: auth.profile.name ?? "", editedAt: now, before,
      });
    }
    for (const { id, patch } of plan.annotations) tx.update(db.collection("site_annotations").doc(id), patch);
    for (const d of chained) tx.update(d.ref, { mergedInto: targetId });
    tx.update(targetRef, plan.targetPatch);
    // 統合元はゴミ箱の扱いにする(現場情報は統合元に残る)
    tx.update(sourceRef, {
      ...plan.sourcePatch, mergedAt: now, mergedBy: auth.uid,
      deletedAt: now, deletedBy: auth.uid, deletedByName: auth.profile.name ?? "",
    });
    // 取り消し用の控え(サーバー専用)
    const log: MergeLog = {
      organizationId, sourceId, targetId, sourceName: String(source!.name ?? ""), targetName: String(target!.name ?? ""),
      recordIds: sourceRecords.map((d) => d.id), annotationIds: annotations.map((d) => d.id),
      chainedIds: chained.map((d) => d.id),
      addedAliases: plan.targetPatch.aliases.filter((a) => !(target!.aliases ?? []).includes(a)),
      mergedBy: auth.uid, mergedByName: auth.profile.name ?? "", mergedAt: now.getTime(), undoneAt: null,
    };
    tx.set(db.collection("merge_logs").doc(), log);
    const all = [...sourceRecords, ...targetRecords].map((d) => d.data());
    if (all.length > 0) {
      tx.set(db.collection("site_stats").doc(targetId), {
        organizationId, ...computeSiteStats(all as unknown as Parameters<typeof computeSiteStats>[0]),
      });
    }
    tx.set(db.collection("site_record_changes").doc(targetId), { organizationId, openAt: now.getTime() }, { merge: true });
    tx.delete(db.collection("site_record_changes").doc(sourceId));
    tx.delete(db.collection("site_stats").doc(sourceId));
    tx.delete(db.collection("site_proposals").doc(sourceId));
    tx.delete(db.collection("site_proposals").doc(targetId));
    return NextResponse.json({ dryRun: false, counts });
  });
}
