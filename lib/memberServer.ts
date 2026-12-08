// サーバー専用: 権限の変更と、その記録(member_changes)。組織は認証済みプロフィールから決める。
import { Timestamp } from "firebase-admin/firestore";
import { getAdminAuth, getAdminDb } from "@/lib/firebaseAdmin";
import type { VerifiedProfile } from "@/lib/auth/verifyRequest";
import { decideRoleChange, MEMBER_CHANGES_SHOWN, type AccessLevel, type RoleDecision } from "@/lib/memberModel";

export const MEMBER_CHANGES = "member_changes";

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
    // users が残っていても Auth のアカウントが無い・無効な管理者は、数えない
    const others = admins.docs.map((d) => d.id).filter((id) => id !== targetUid).slice(0, 100);
    const alive = others.length
      ? (await getAdminAuth().getUsers(others.map((uid) => ({ uid })))).users.filter((u) => !u.disabled).length
      : 0;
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

export async function listMemberChanges(organizationId: string) {
  // 件数は少ないので、複合インデックスを作らず、ここで並べる
  const snap = await getAdminDb().collection(MEMBER_CHANGES).where("organizationId", "==", organizationId).get();
  return snap.docs
    .map((d) => {
      const c = d.data();
      return { id: d.id, actorName: c.actorName, targetName: c.targetName, from: c.from, to: c.to, at: c.at.toMillis() as number };
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, MEMBER_CHANGES_SHOWN);
}
