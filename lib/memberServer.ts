// サーバー専用: 権限の変更と、その記録(member_changes)。組織は認証済みプロフィールから決める。
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminAuth, getAdminDb } from "@/lib/firebaseAdmin";
import type { VerifiedProfile } from "@/lib/auth/verifyRequest";
import {
  decideRoleChange, decideStatusChange, isDisabled, MEMBER_CHANGES_SHOWN,
  type AccessLevel, type RoleDecision, type StatusDecision,
} from "@/lib/memberModel";
import { INVITATIONS } from "@/lib/invitationServer";
import { RETIRED_NAME } from "@/lib/retiredModel";

export const MEMBER_CHANGES = "member_changes";
export const MEMBER_REMOVALS = "member_removals";
export const removalId = (organizationId: string, uid: string) => `${organizationId}_${uid}`;

// 対象を除く、ログインできる管理者の数。無効の人、Auth のアカウントが無い・無効な人は数えない
export async function countOtherAdmins(admins: FirebaseFirestore.QuerySnapshot, targetUid: string): Promise<number> {
  const others = admins.docs.filter((d) => d.id !== targetUid && !isDisabled(d.data())).map((d) => d.id).slice(0, 100);
  return others.length
    ? (await getAdminAuth().getUsers(others.map((uid) => ({ uid })))).users.filter((u) => !u.disabled).length
    : 0;
}

export async function changeAccessLevel(
  actor: { uid: string; profile: VerifiedProfile }, targetUid: string, next: AccessLevel
): Promise<RoleDecision> {
  const db = getAdminDb();
  const users = db.collection("users");
  const { organizationId } = actor.profile;
  return db.runTransaction<RoleDecision>(async (tx) => {
    // 管理者の一覧もトランザクションで読む(同時に下げ合って0人になるのを防ぐ)
    const [actorSnap, targetSnap, admins] = await Promise.all([
      tx.get(users.doc(actor.uid)),
      tx.get(users.doc(targetUid)),
      tx.get(users.where("organizationId", "==", organizationId).where("accessLevel", "==", "admin")),
    ]);
    const alive = await countOtherAdmins(admins, targetUid);
    const target = targetSnap.data();
    const decision = decideRoleChange({ actor: actorSnap.data(), target, next, otherAdmins: alive });
    if (decision !== "ok") return decision;
    tx.update(targetSnap.ref, { accessLevel: next });
    tx.create(db.collection(MEMBER_CHANGES).doc(), {
      organizationId, actorUid: actor.uid, actorName: actor.profile.name ?? "",
      targetUid, targetName: String(target!.name ?? ""), field: "accessLevel",
      from: target!.accessLevel === "admin" ? "admin" : "member", to: next, at: Timestamp.now(),
    });
    return "ok";
  });
}

// 無効化と復帰。無効にしたときは、その人が出した保留中の招待を取り消す
export async function setMemberDisabled(
  actor: { uid: string; profile: VerifiedProfile }, targetUid: string, disable: boolean
): Promise<StatusDecision> {
  const db = getAdminDb();
  const users = db.collection("users");
  const { organizationId } = actor.profile;
  return db.runTransaction<StatusDecision>(async (tx) => {
    const [actorSnap, targetSnap, admins, job, invitations] = await Promise.all([
      tx.get(users.doc(actor.uid)),
      tx.get(users.doc(targetUid)),
      tx.get(users.where("organizationId", "==", organizationId).where("accessLevel", "==", "admin")),
      tx.get(db.collection(MEMBER_REMOVALS).doc(removalId(organizationId, targetUid))),
      tx.get(db.collection(INVITATIONS).where("organizationId", "==", organizationId).where("invitedBy", "==", targetUid)),
    ]);
    const target = targetSnap.data();
    const decision = decideStatusChange({
      actor: actorSnap.data(), actorUid: actor.uid, target, targetUid,
      otherAdmins: await countOtherAdmins(admins, targetUid), disable, removing: job.exists,
    });
    if (decision !== "ok") return decision;
    const now = Timestamp.now();
    tx.update(targetSnap.ref, disable
      ? { status: "disabled", disabledAt: now, disabledBy: actor.uid }
      : { status: "active", disabledAt: FieldValue.delete(), disabledBy: FieldValue.delete() });
    if (disable) {
      for (const d of invitations.docs) {
        if (d.data().status === "pending") tx.update(d.ref, { status: "revoked", revokedAtMs: now.toMillis() });
      }
    }
    tx.create(db.collection(MEMBER_CHANGES).doc(), {
      organizationId, actorUid: actor.uid, actorName: actor.profile.name ?? "",
      targetUid, targetName: String(target!.name ?? ""), field: "status",
      to: disable ? "disabled" : "active", at: now,
    });
    return "ok";
  });
}

// 管理者向けの履歴なので、無効の人は名前に(無効)を付ける。削除の記録は名前を持たない
export async function listMemberChanges(organizationId: string) {
  // 件数は少ないので、複合インデックスを作らず、ここで並べる
  const db = getAdminDb();
  const [snap, members] = await Promise.all([
    db.collection(MEMBER_CHANGES).where("organizationId", "==", organizationId).get(),
    db.collection("users").where("organizationId", "==", organizationId).get(),
  ]);
  const byUid = new Map(members.docs.map((d) => [d.id, d.data()]));
  const label = (uid: string, stored: unknown) => {
    const m = byUid.get(uid);
    if (!m) return RETIRED_NAME;
    return `${String(stored || m.name || "")}${isDisabled(m) ? "(無効)" : ""}`;
  };
  return snap.docs
    .map((d) => {
      const c = d.data();
      return {
        id: d.id, field: String(c.field ?? "accessLevel"), actorName: label(c.actorUid, c.actorName),
        targetName: label(c.targetUid, c.targetName), from: c.from ?? null, to: c.to ?? null, at: c.at.toMillis() as number,
      };
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, MEMBER_CHANGES_SHOWN);
}
