// サーバー専用: 記録の作成・更新・論理削除。記録・リビジョン・site_stats を1つのトランザクションで書く。
// 組織・権限・職種は認証済みプロフィールから決める(クライアント入力は使わない)。
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { timed } from "@/lib/perf";
import type { VerifiedProfile } from "@/lib/auth/verifyRequest";
import { COMMON_FIELDS, RECORD_KINDS, TYPE_FIELDS, TYPE_FIELDS_VERSION, type RecordKind } from "@/lib/recordKinds";
import { canSeeProduction } from "@/lib/productionModel";
import { isDeleted, isLiveSite } from "@/lib/trashModel";
import { canModifyRecord, computeSiteStats, type RecordContent, type RecordSchema } from "@/lib/recordModel";

export const RECORD_SCHEMA: RecordSchema = {
  kinds: RECORD_KINDS.map((k) => k.id),
  commonKeys: COMMON_FIELDS.map((f) => f.key),
  typeKeys: (kind) => TYPE_FIELDS[kind as RecordKind].map((f) => f.key),
};

export const recordPathPrefix = (orgId: string, siteId: string, authorUid: string, recordId: string) =>
  `orgs/${orgId}/sites/${siteId}/records/${authorUid}/${recordId}/`;

export type RecordResult = "ok" | "notfound" | "forbidden" | "exists" | "badproduction" | "sitedeleted";

type Actor = { uid: string; profile: VerifiedProfile };
type Change =
  | { type: "create"; siteId: string; content: RecordContent }
  | { type: "update"; content: RecordContent }
  | { type: "delete" }
  | { type: "restore" };

export async function writeRecord(actor: Actor, recordId: string, change: Change): Promise<RecordResult> {
  const db = getAdminDb();
  const { organizationId } = actor.profile;
  const ref = db.collection("visit_records").doc(recordId);
  const who = { uid: actor.uid, organizationId, isAdmin: actor.profile.accessLevel === "admin" };

  return timed("records.write.transaction", db.runTransaction<RecordResult>(async (tx) => {
    const current = (await tx.get(ref)).data();
    if (change.type === "create") {
      if (current) return "exists";
    } else {
      // 復元は削除済みだけ、更新と削除は削除済みでないものだけ
      if (!current || current.organizationId !== organizationId || isDeleted(current) !== (change.type === "restore")) return "notfound";
      // 他人の秘匿の記録は、存在も知らせない
      if (!canModifyRecord(current as never, who)) return current.visibility === "org" ? "forbidden" : "notfound";
    }
    const siteId: string = change.type === "create" ? change.siteId : current!.siteId;
    // 互いに依存しない読み取りは、まとめて行う。同じ場所の記録は、統計に使う項目だけを読む。
    const productionId = change.type === "create" || change.type === "update" ? change.content.productionId : null;
    const [pinSnap, productionSnap, siteSnap] = await Promise.all([
      tx.get(db.collection("pins").doc(siteId)),
      productionId ? tx.get(db.collection("productions").doc(productionId)) : null,
      timed("records.write.site", tx.get(db.collection("visit_records")
        .where("organizationId", "==", organizationId).where("siteId", "==", siteId)
        .select("visibility", "visitDate", "deletedAt")), (q) => q.size),
    ]);
    const pin = pinSnap.data();
    if (!isLiveSite(pin, organizationId)) return change.type === "restore" ? "sitedeleted" : "notfound";
    if (change.type === "create" && pin!.mergedInto) return "notfound";

    // 作品名は作品マスタから取る(統合済みなら統合先)
    let production: { id: string | null; name: string } = { id: null, name: "" };
    if (productionId) {
      let id = productionId;
      let data = productionSnap!.data();
      if (data?.organizationId === organizationId && data.mergedInto) {
        id = data.mergedInto;
        data = (await tx.get(db.collection("productions").doc(id))).data();
      }
      // 他人の秘匿作品は選べない(すでに付いている作品はそのまま保存できる)。存在も知らせない。
      if (!data || data.organizationId !== organizationId ||
          (id !== current?.productionId && (isDeleted(data) || !canSeeProduction(data, who)))) return "badproduction";
      production = { id, name: data.name };
    }

    const others = siteSnap.docs.filter((d) => d.id !== recordId).map((d) => d.data());

    // 公開だった記録が変わると、AIの提案に古い内容が残りうるので提案を捨てる。
    // 秘匿・削除になった場合は、その記録を根拠にした確定項目に見直しの印を付ける。
    const wasOpen = !!current && current.visibility === "org";
    const withdrawn = wasOpen && (change.type === "delete" || (change.type === "update" && change.content.visibility !== "org"));
    const infoRef = db.collection("site_info").doc(siteId);
    const info = withdrawn ? (await tx.get(infoRef)).data() : undefined;

    const now = Timestamp.now();
    let next: FirebaseFirestore.DocumentData;
    if (change.type === "delete") {
      next = { ...current!, deletedAt: now, deletedBy: actor.uid, deletedByName: actor.profile.name ?? "", updatedAt: now };
    } else if (change.type === "restore") {
      // 公開範囲などは削除前のまま
      next = { ...current!, deletedAt: null, updatedAt: now };
      delete next.deletedBy;
      delete next.deletedByName;
    } else {
      const c = change.content;
      const body = {
        productionId: production.id, productionName: production.name,
        kind: c.kind, visitDate: c.visitDate, visibility: c.visibility,
        common: c.common, typeFields: c.typeFields, typeFieldsVersion: TYPE_FIELDS_VERSION,
        photos: c.photos, drawings: c.drawings, contacts: c.contacts, ...(c.schedule && { schedule: c.schedule }), updatedAt: now,
      };
      next = change.type === "create"
        ? {
            ...body, organizationId, siteId, authorUid: actor.uid,
            authorName: actor.profile.name ?? "", authorJobType: actor.profile.category ?? "",
            createdAt: now, deletedAt: null,
          }
        : { ...current!, ...body };
      // 作成者・作成日時・組織・場所は、上の current から引き継ぐだけで書き換えない
    }
    tx.set(ref, next);
    // 変更判定用の最終更新時刻。公開に関わる変更は openAt、記録者の分は ownAt に持つ(サーバー専用)
    const open = wasOpen || ((change.type === "create" || change.type === "update") && change.content.visibility === "org");
    tx.set(db.collection("site_record_changes").doc(siteId), {
      organizationId, ...(open && { openAt: now.toMillis() }), ownAt: { [next.authorUid]: now.toMillis() },
    }, { merge: true });
    if (wasOpen) tx.delete(db.collection("site_proposals").doc(siteId));
    if (info?.sections) {
      for (const [key, section] of Object.entries(info.sections as Record<string, { sourceRecordIds?: string[] }>)) {
        if (section.sourceRecordIds?.includes(recordId)) tx.update(infoRef, { [`sections.${key}.sourceWithdrawn`]: true });
      }
    }
    if (current) {
      tx.set(db.collection("record_revisions").doc(), {
        organizationId, siteId, recordId, authorUid: current.authorUid,
        action: change.type, editedBy: actor.uid, editedByName: actor.profile.name ?? "",
        editedAt: now, before: current,
      });
    }
    // 秘匿の記録の書き込み時刻が推測できないよう、site_stats に更新時刻は持たせない
    tx.set(db.collection("site_stats").doc(siteId), {
      organizationId,
      ...computeSiteStats([...others, next] as unknown as Parameters<typeof computeSiteStats>[0]),
    });
    return "ok";
  }));
}

export const RECORD_ERRORS: Record<Exclude<RecordResult, "ok">, [number, string]> = {
  notfound: [404, "対象が見つかりません"],
  forbidden: [403, "この記録を編集できるのは、記録した本人と管理者だけです"],
  exists: [409, "この記録はすでに保存されています"],
  badproduction: [400, "作品が見つかりません"],
  sitedeleted: [409, "場所が削除されています"],
};
