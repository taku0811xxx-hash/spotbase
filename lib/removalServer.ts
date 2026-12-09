// サーバー専用: 無効のメンバーの削除と匿名化。組織は認証済みプロフィールから決める。
// 1回の実行で書き込むのは REMOVAL_BATCH 件まで。残りがあれば、もう一度実行する(同じ内容は二度書き換えない)。
// users は最後に消すので、途中で止まっても再実行できる。Firebase Auth のアカウントには触らない。
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import type { VerifiedProfile } from "@/lib/auth/verifyRequest";
import { INVITATIONS } from "@/lib/invitationServer";
import { decideRemoval, type RemovalDecision } from "@/lib/memberModel";
import { countOtherAdmins, MEMBER_CHANGES, MEMBER_REMOVALS, removalId } from "@/lib/memberServer";
import { planRewrite, REMOVAL_BATCH, REWRITE_COLLECTIONS } from "@/lib/retiredModel";

type Actor = { uid: string; profile: VerifiedProfile };
type Write = (batch: FirebaseFirestore.WriteBatch) => void;

async function check(actor: Actor, targetUid: string) {
  const db = getAdminDb();
  const users = db.collection("users");
  const [actorSnap, targetSnap, admins] = await Promise.all([
    users.doc(actor.uid).get(),
    users.doc(targetUid).get(),
    users.where("organizationId", "==", actor.profile.organizationId).where("accessLevel", "==", "admin").get(),
  ]);
  const decision = decideRemoval({
    actor: actorSnap.data(), actorUid: actor.uid, target: targetSnap.data(), targetUid,
    otherAdmins: await countOtherAdmins(admins, targetUid),
  });
  return { decision, target: targetSnap };
}

async function collect(organizationId: string, targetUid: string, member: FirebaseFirestore.DocumentData) {
  const db = getAdminDb();
  const inOrg = (name: string) => db.collection(name).where("organizationId", "==", organizationId).get();
  const name = String(member.name ?? "");
  const email = String(member.email ?? "").toLowerCase();
  const members = await inOrg("users");
  const sameName = members.docs.some((d) => d.id !== targetUid && d.data().name === name);
  const target = { uid: targetUid, name, nameMatch: !sameName };

  const writes: Write[] = [];
  const counts = { byUid: 0, byName: 0, skipped: 0 };
  for (const collection of REWRITE_COLLECTIONS) {
    for (const d of (await inOrg(collection)).docs) {
      const plan = planRewrite(collection, d.data(), target);
      if (!plan) continue;
      counts.byUid += plan.byUid;
      counts.byName += plan.byName;
      counts.skipped += plan.skipped;
      // 読んだ後に更新されていたら失敗させる(再実行すれば、新しい内容で書き換える)
      if (Object.keys(plan.patch).length) writes.push((b) => b.update(d.ref, plan.patch, { lastUpdateTime: d.updateTime }));
    }
  }
  // メールアドレスを持つ招待と、位置情報(名前・電話番号を含む)は消す
  for (const d of (await inOrg(INVITATIONS)).docs) {
    const i = d.data();
    if (i.acceptedBy === targetUid || (email && String(i.email ?? "").toLowerCase() === email)) writes.push((b) => b.delete(d.ref));
  }
  const location = await db.collection("user_locations").doc(targetUid).get();
  if (location.exists && location.data()?.organizationId === organizationId) writes.push((b) => b.delete(location.ref));
  return { writes, counts, sameName };
}

export async function previewRemoval(actor: Actor, targetUid: string) {
  const { decision, target } = await check(actor, targetUid);
  if (decision !== "ok") return { decision };
  const { counts, sameName } = await collect(actor.profile.organizationId, targetUid, target.data()!);
  return { decision, ...counts, sameName };
}

export async function runRemoval(
  actor: Actor, targetUid: string, limit = REMOVAL_BATCH
): Promise<{ decision: RemovalDecision; done?: boolean }> {
  const { decision, target } = await check(actor, targetUid);
  if (decision !== "ok") return { decision };
  const db = getAdminDb();
  const { organizationId } = actor.profile;
  const job = db.collection(MEMBER_REMOVALS).doc(removalId(organizationId, targetUid));
  // 進行中の印(名前やメールアドレスは持たない)。ある間は復帰できない
  await job.set({ organizationId, targetUid, startedBy: actor.uid, startedAt: Timestamp.now() });
  const { writes } = await collect(organizationId, targetUid, target.data()!);

  // 最後の回は、users の削除・記録・進行の印の削除(3件)を同じバッチに入れる
  const done = writes.length + 3 <= limit;
  const batch = db.batch();
  for (const write of writes.slice(0, limit)) write(batch);
  if (done) {
    batch.delete(target.ref, { lastUpdateTime: target.updateTime });
    // 名前とメールアドレスは残さない(uid と日時だけ)
    batch.create(db.collection(MEMBER_CHANGES).doc(), {
      organizationId, actorUid: actor.uid, targetUid, field: "removed", at: Timestamp.now(),
    });
    batch.delete(job);
  }
  await batch.commit();
  return { decision, done };
}
