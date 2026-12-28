import assert from "node:assert/strict";
// Firestore / Storage ルールの単体テスト。実行: npm run test:rules
// (firebase emulators:exec が firestore・storage エミュレータを起動してから node --test を実行する)
import { test, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from "@firebase/rules-unit-testing";
import { buildInvitedUserDoc } from "../../lib/invites.ts";

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-spotbase-rules",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
    storage: { rules: readFileSync("storage.rules", "utf8") },
  });
});
after(async () => env?.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.doc("users/alice").set({ organizationId: "orgA", category: "記者", accessLevel: "member", name: "Alice" });
    await db.doc("users/carol").set({ organizationId: "orgA", category: "技術", accessLevel: "member", name: "Carol" });
    await db.doc("users/admin").set({ organizationId: "orgA", category: "技術", accessLevel: "admin", name: "Admin" });
    // 組織に属さないアカウント(空文字・欠落・null)。users ドキュメントが無いケースは noorg-nodoc。
    await db.doc("users/noorg-empty").set({ organizationId: "", category: "", accessLevel: "member" });
    await db.doc("users/noorg-missing").set({ category: "記者", accessLevel: "member" });
    await db.doc("users/noorg-null").set({ organizationId: null, category: "記者", accessLevel: "member" });
    await db.doc("users/bob").set({ organizationId: "orgB", category: "記者", accessLevel: "member", name: "Bob" });
    await db.doc("invites/i1").set({ tokenHash: "x", organizationId: "orgA", status: "pending" });
    await db.doc("visit_records/r1").set({ organizationId: "orgA", siteId: "s1", authorUid: "alice", visibility: "org", deletedAt: null });
    await db.doc("dispatches/d1").set({ pinId: "p1", date: "2026-01-01", recordedBy: "x", notes: "" });
  });
});

const img = { contentType: "image/webp" };
const bytes = (n) => new Uint8Array(n);

// ---- Firestore: dispatches ----
test("dispatches: 未ログインは読み書き不可", async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertFails(db.doc("dispatches/d1").get());
  await assertFails(db.doc("dispatches/d2").set({ a: 1 }));
});
for (const uid of ["alice", "admin", "bob"]) {
  test(`dispatches: ログイン済み(${uid})でも読み取り・作成・更新・削除すべて不可`, async () => {
    const db = env.authenticatedContext(uid).firestore();
    await assertFails(db.doc("dispatches/d1").get());
    await assertFails(db.collection("dispatches").where("pinId", "==", "p1").get());
    await assertFails(db.doc("dispatches/d2").set({ pinId: "p1" }));
    await assertFails(db.doc("dispatches/d1").update({ notes: "x" }));
    await assertFails(db.doc("dispatches/d1").delete());
  });
}
for (const uid of [null, "alice", "admin", "bob"]) {
  test(`invites: ${uid ?? "未ログイン"}は読み取り・一覧・作成・更新・削除すべて不可(管理者・同組織も含む)`, async () => {
    const db = (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
    await assertFails(db.doc("invites/i1").get());
    await assertFails(db.collection("invites").get());
    await assertFails(db.collection("invites").where("organizationId", "==", "orgA").get());
    await assertFails(db.doc("invites/i2").set({ tokenHash: "y", organizationId: "orgA" }));
    await assertFails(db.doc("invites/i1").update({ status: "used" }));
    await assertFails(db.doc("invites/i1").delete());
  });
}
for (const uid of [null, "alice", "admin", "bob", "noorg-nodoc"]) {
  test(`invitations: ${uid ?? "未ログイン"}は読み書きすべて不可(同組織・他組織・招待された本人も含む)`, async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc("invitations/v1").set({ organizationId: "orgA", email: "alice@example.com", status: "pending" });
    });
    const db = (uid ? env.authenticatedContext(uid, { email: "alice@example.com", email_verified: true }) : env.unauthenticatedContext()).firestore();
    await assertFails(db.doc("invitations/v1").get());
    await assertFails(db.collection("invitations").get());
    await assertFails(db.collection("invitations").where("organizationId", "==", "orgA").get());
    await assertFails(db.collection("invitations").where("email", "==", "alice@example.com").get());
    await assertFails(db.doc("invitations/v2").set({ organizationId: "orgA", email: "alice@example.com" }));
    await assertFails(db.doc("invitations/v1").update({ accessLevel: "admin" }));
    await assertFails(db.doc("invitations/v1").delete());
  });
}
for (const name of ["record_reactions", "member_changes"]) {
  for (const uid of [null, "alice", "admin", "bob", "noorg-nodoc"]) {
    test(`${name}: ${uid ?? "未ログイン"}は読み書きすべて不可(本人の分・同組織の管理者・他組織も含む)`, async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await ctx.firestore().doc(`${name}/x1`).set({ organizationId: "orgA", uid: "alice", recordId: "r1" });
      });
      const db = (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
      await assertFails(db.doc(`${name}/x1`).get());
      await assertFails(db.collection(name).get());
      await assertFails(db.collection(name).where("organizationId", "==", "orgA").get());
      await assertFails(db.doc(`${name}/x2`).set({ organizationId: "orgA", uid }));
      await assertFails(db.doc(`${name}/x1`).update({ organizationId: "orgB" }));
      await assertFails(db.doc(`${name}/x1`).delete());
    });
  }
}
test("回帰: users は本人/同組織のみ読める・書込不可", async () => {
  const a = env.authenticatedContext("alice").firestore();
  await assertSucceeds(a.doc("users/alice").get());
  await assertSucceeds(a.doc("users/admin").get());
  await assertFails(a.doc("users/bob").get());
  await assertFails(a.doc("users/alice").set({ accessLevel: "admin" }));
});

// ---- Storage ----
test("photo_posts は誰でも読める・書込はパスのuid本人だけ", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.storage().ref("photo_posts/alice/s1/a.webp").put(bytes(10), img);
  });
  await assertSucceeds(env.unauthenticatedContext().storage().ref("photo_posts/alice/s1/a.webp").getDownloadURL());
  await assertFails(env.unauthenticatedContext().storage().ref("photo_posts/alice/s1/b.webp").put(bytes(10), img));
  await assertFails(env.authenticatedContext("bob").storage().ref("photo_posts/alice/s1/b.webp").put(bytes(10), img));
  await assertFails(env.authenticatedContext("bob").storage().ref("photo_posts/alice/s1/a.webp").delete());
  await assertSucceeds(env.authenticatedContext("alice").storage().ref("photo_posts/alice/s1/b.webp").put(bytes(10), img));
  await assertSucceeds(env.authenticatedContext("alice").storage().ref("photo_posts/alice/s1/a.webp").delete());
});

test("photo_posts は一覧取得できない(未ログイン・他人)。パスを指定した取得はできる", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.storage().ref("photo_posts/alice/s1/a.webp").put(bytes(10), img);
  });
  for (const ctx of [env.unauthenticatedContext(), env.authenticatedContext("bob")]) {
    const st = ctx.storage();
    for (const path of ["photo_posts", "photo_posts/alice", "photo_posts/alice/s1"]) {
      await assertFails(st.ref(path).listAll());
      await assertFails(st.ref(path).list({ maxResults: 1 }));
    }
    await assertSucceeds(st.ref("photo_posts/alice/s1/a.webp").getDownloadURL());
  }
});

test("旧パス photo_spots は読み取りだけ(書込・削除は本人でも不可)", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.storage().ref("photo_spots/s1/a.webp").put(bytes(10), img);
  });
  await assertSucceeds(env.unauthenticatedContext().storage().ref("photo_spots/s1/a.webp").getDownloadURL());
  await assertFails(env.authenticatedContext("alice").storage().ref("photo_spots/s1/b.webp").put(bytes(10), img));
  await assertFails(env.authenticatedContext("alice").storage().ref("photo_spots/s1/a.webp").delete());
});

// ================= 組織に属さないアカウントの拒否(空・欠落・null・usersなし) =================
const NO_ORG_USERS = ["noorg-empty", "noorg-missing", "noorg-null", "noorg-nodoc"];
// 組織IDで絞り込まれるコレクション(read/create/update/delete すべて拒否されるべきもの)
const ORG_COLLECTIONS = [
  "pins", "dispatch_records", "field_records", "spot_reports", "activity_logs", "incidents", "field_notes",
  "location_histories", "user_locations", "site_annotations", "pin_revisions", "org_settings",
  "productions", "visit_records", "record_revisions", "site_stats",
  "site_info", "site_info_revisions", "site_proposals", "ai_usage_logs",
];
async function seedOrgDocs() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const c of ORG_COLLECTIONS) {
      // o: 組織A / e: 組織IDが空文字 / m: 組織IDが欠落。category・uid類も空/欠落にして「空同士の一致」を狙う
      await db.doc(`${c}/o`).set({ organizationId: "orgA", category: "記者", uid: "alice", authorUid: "alice", createdByUid: "alice", targetId: "t", pinId: "p" });
      await db.doc(`${c}/e`).set({ organizationId: "", category: "", uid: "", authorUid: "", createdByUid: "", targetId: "t", pinId: "p" });
      await db.doc(`${c}/m`).set({ uid: "", authorUid: "", createdByUid: "", targetId: "t", pinId: "p" });
    }
  });
}
for (const uid of NO_ORG_USERS) {
  for (const c of ORG_COLLECTIONS) {
    test(`組織なし(${uid}): ${c} は他組織・空・欠落のどのドキュメントも読み書き不可`, async () => {
      await seedOrgDocs();
      const db = env.authenticatedContext(uid).firestore();
      for (const id of ["o", "e", "m"]) {
        await assertFails(db.doc(`${c}/${id}`).get());
        await assertFails(db.doc(`${c}/${id}`).update({ x: 1 }));
        await assertFails(db.doc(`${c}/${id}`).delete());
      }
      await assertFails(db.collection(c).where("organizationId", "==", "").get());
      await assertFails(db.collection(c).where("organizationId", "==", "orgA").get());
      // 作成: 空の組織ID・組織A・欠落、いずれも不可(uid系は自分のものにして他の条件を満たす)
      for (const org of ["", "orgA", undefined]) {
        const d = { category: "", uid, authorUid: uid, createdByUid: uid, targetId: "t", pinId: "p", date: "2026-01-01" };
        if (org !== undefined) d.organizationId = org;
        await assertFails(db.doc(`${c}/new1`).set(d));
      }
    });
  }
  test(`組織なし(${uid}): users は他人(組織あり・組織なし)を読めない`, async () => {
    const db = env.authenticatedContext(uid).firestore();
    for (const other of ["alice", "admin", "bob", "noorg-empty", "noorg-missing", "noorg-null"]) {
      if (other === uid) continue;
      await assertFails(db.doc(`users/${other}`).get());
    }
    await assertFails(db.collection("users").get());
    await assertFails(db.collection("users").where("organizationId", "==", "").get());
    await assertFails(db.doc(`users/${uid}`).set({ organizationId: "orgA", accessLevel: "admin" }));
  });
  test(`組織なし(${uid}): 自分の user_locations / location_histories に他組織・空の組織IDを書けない`, async () => {
    const db = env.authenticatedContext(uid).firestore();
    for (const org of ["orgA", "orgB", "", null]) {
      await assertFails(db.doc(`user_locations/${uid}`).set({ organizationId: org, name: "x", isOnline: true }));
      await assertFails(db.doc(`location_histories/${uid}_2026-01-01`).set({ uid, organizationId: org, date: "2026-01-01", path: [] }));
    }
    await assertFails(db.doc(`user_locations/${uid}`).set({ name: "x", isOnline: true }));
  });
  test(`組織なし(${uid}): Storage の組織パスと旧パスは読み書き削除不可`, async () => {
    const paths = ["orgs/orgA/sites/s/files/alice/a.webp", "pins/p9/a.webp", "dispatch_records/r9/a.webp", "spot_reports/orgA/p/a.webp"];
    await env.withSecurityRulesDisabled(async (ctx) => {
      for (const path of paths) await ctx.storage().ref(path).put(bytes(10), img);
    });
    const st = env.authenticatedContext(uid).storage();
    for (const path of paths) {
      await assertFails(st.ref(path).getDownloadURL());
      await assertFails(st.ref(path).delete());
    }
    for (const org of ["orgA", "orgB"]) {
      await assertFails(st.ref(`orgs/${org}/sites/s/files/${uid}/new.webp`).put(bytes(10), img));
    }
  });
  test(`組織なし(${uid}): ここトレ！(photo_*)の領域は従来どおり使える`, async () => {
    const db = env.authenticatedContext(uid).firestore();
    await assertSucceeds(db.doc(`photo_users/${uid}`).set({ displayName: "x" }));
    await assertSucceeds(db.doc(`photo_users/${uid}`).get());
    await assertSucceeds(db.doc("photo_spots/s1").set({ postedBy: uid, title: "t" }));
    const st = env.authenticatedContext(uid).storage();
    await assertSucceeds(st.ref(`photo_posts/${uid}/s1/a.webp`).put(bytes(10), img));
    await assertSucceeds(st.ref(`photo_quick_memos/${uid}/a.webp`).put(bytes(10), img));
  });
}

// ================= ここトレ！: 撮影ポイント(shot)・おすすめ時間帯・季節の任意フィールド =================
// 追加したのは photo_spots ドキュメントの任意フィールドだけ。ルールは所有者・公開範囲しか見ないので、
// ルールの変更は不要であることを確認する(本人は付けて作成・更新できる。他人は更新できない。非公開は読めない)。
test("photo_spots: shot / bestTime / bestMonths 付きの作成・更新が通り、他人は更新できない", async () => {
  const doc = {
    postedBy: "alice", visibility: "public", lat: 35.1, lng: 139.2, name: "t",
    shot: { position: { lat: 35.1, lng: 139.19 }, bearing: 80, focalLength35mm: 24, fovHorizontalDeg: 73.7, note: "橋の北側" },
    bestTime: { start: "16:00", end: "17:30" }, bestMonths: [10, 11],
  };
  const a = env.authenticatedContext("alice").firestore();
  await assertSucceeds(a.doc("photo_spots/rule1").set({ ...doc, shootingRule: "permission", ruleNote: "申請が必要" }));
  await assertSucceeds(a.doc("photo_spots/shot1").set(doc));
  await assertSucceeds(a.doc("photo_spots/shot1").update({ shot: { bearing: 90 }, bestMonths: [12] }));
  // 公開の投稿は、他人・未ログインでも読める(shot 付きでも変わらない)
  await assertSucceeds(env.authenticatedContext("bob").firestore().doc("photo_spots/shot1").get());
  await assertSucceeds(env.unauthenticatedContext().firestore().doc("photo_spots/shot1").get());
  // 他人は更新・削除できない
  await assertFails(env.authenticatedContext("bob").firestore().doc("photo_spots/shot1").update({ shot: { bearing: 1 } }));
  await assertFails(env.authenticatedContext("bob").firestore().doc("photo_spots/shot1").delete());
  // 他人の名義では作成できない
  await assertFails(env.authenticatedContext("bob").firestore().doc("photo_spots/shot2").set(doc));
  // 非公開の投稿は、shot 付きでも本人以外は読めない
  await assertSucceeds(a.doc("photo_spots/shot3").set({ ...doc, visibility: "private" }));
  await assertFails(env.authenticatedContext("bob").firestore().doc("photo_spots/shot3").get());
  await assertFails(env.unauthenticatedContext().firestore().doc("photo_spots/shot3").get());
  await assertSucceeds(a.doc("photo_spots/shot3").get());
});

test("photo_spots: 撮影禁止・不正なルール・81字のメモは、作成も更新もできない", async () => {
  const a = env.authenticatedContext("alice").firestore();
  const base = { postedBy: "alice", visibility: "public", name: "t" };
  await assertSucceeds(a.doc("photo_spots/r1").set({ ...base, shootingRule: "ok", ruleNote: "あ".repeat(80) }));
  for (const [i, bad] of [
    { shootingRule: "prohibited" }, { shootingRule: "other" },
    { shootingRule: "permission", ruleNote: "あ".repeat(81) }, { ruleNote: 1 },
  ].entries()) {
    await assertFails(a.doc(`photo_spots/bad${i}`).set({ ...base, ...bad }));
    await assertFails(a.doc("photo_spots/r1").update(bad));
  }
});

test("photo_spots: 撮影のルールの項目が無い既存の投稿は、そのまま更新できる", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().doc("photo_spots/old1").set({ postedBy: "alice", visibility: "public", name: "t" });
  });
  const a = env.authenticatedContext("alice").firestore();
  await assertSucceeds(a.doc("photo_spots/old1").update({ name: "u" }));
  await assertSucceeds(a.doc("photo_spots/old1").update({ bestMonths: [1] }));
});

test("photo_spots: shot の削除・おすすめ時間帯と季節の編集は本人だけ(他人は編集も削除もできない)", async () => {
  const a = env.authenticatedContext("alice").firestore();
  const b = env.authenticatedContext("bob").firestore();
  const del = firebase.firestore.FieldValue.delete();
  await assertSucceeds(a.doc("photo_spots/e1").set({
    postedBy: "alice", visibility: "public", lat: 35, lng: 139, name: "t",
    shot: { bearing: 80 }, bestTime: { start: "16:00", end: "17:30" }, bestMonths: [10],
  }));
  // 他人: shot の削除・おすすめ時間帯と季節の編集・削除ができない
  await assertFails(b.doc("photo_spots/e1").update({ shot: del }));
  await assertFails(b.doc("photo_spots/e1").update({ bestTime: { start: "05:00", end: "06:00" } }));
  await assertFails(b.doc("photo_spots/e1").update({ bestMonths: [1] }));
  await assertFails(b.doc("photo_spots/e1").update({ bestTime: del, bestMonths: del }));
  await assertFails(env.unauthenticatedContext().firestore().doc("photo_spots/e1").update({ shot: del }));
  // 本人: 編集・削除(フィールドごと消す)ができる
  await assertSucceeds(a.doc("photo_spots/e1").update({ bestTime: { start: "05:00", end: "06:30" }, bestMonths: [1, 2] }));
  await assertSucceeds(a.doc("photo_spots/e1").update({ shot: del }));
  await assertSucceeds(a.doc("photo_spots/e1").update({ bestTime: del, bestMonths: del }));
  const after = (await a.doc("photo_spots/e1").get()).data();
  assert.equal("shot" in after, false);
  assert.equal("bestTime" in after, false);
  assert.equal("bestMonths" in after, false);
  assert.equal(after.postedBy, "alice");
});

// ================= 同じ組織のユーザーの正常な操作 =================
test("組織あり: クルー位置送信(user_locations)・オフライン更新・履歴(location_histories)が通る", async () => {
  const db = env.authenticatedContext("alice").firestore();
  // lib/userPathHistory.ts syncPathToFirestore と同じフィールド(merge書き込み)
  await assertSucceeds(db.doc("user_locations/alice").set({
    organizationId: "orgA", category: "記者", name: "A", status: "待機中", phone: "0",
    position: { lat: 35, lng: 139 }, path: [{ lat: 35, lng: 139, timestamp: 1 }], isOnline: true,
  }, { merge: true }));
  // setUserLocationOffline と同じ(isOnline:false のみ・merge)
  await assertSucceeds(db.doc("user_locations/alice").set({ isOnline: false }, { merge: true }));
  // syncDailyLocationHistory と同じフィールド(merge書き込み)。2回目は update 経路
  const h = { uid: "alice", organizationId: "orgA", date: "2026-01-01", path: [{ lat: 35, lng: 139, timestamp: 1 }] };
  await assertSucceeds(db.doc("location_histories/alice_2026-01-01").set(h, { merge: true }));
  await assertSucceeds(db.doc("location_histories/alice_2026-01-01").set({ ...h, path: [] }, { merge: true }));
  // 同組織の閲覧(クルー位置・履歴): admin は alice の分を読める、他組織(bob)は読めない
  const ad = env.authenticatedContext("admin").firestore();
  await assertSucceeds(ad.doc("user_locations/alice").get());
  await assertSucceeds(ad.collection("user_locations").where("organizationId", "==", "orgA").get());
  await assertSucceeds(ad.doc("location_histories/alice_2026-01-01").get());
  const bo = env.authenticatedContext("bob").firestore();
  await assertFails(bo.doc("user_locations/alice").get());
  await assertFails(bo.doc("location_histories/alice_2026-01-01").get());
});
test("組織あり: user_locations / location_histories に他組織のIDや他人のuid・IDを書けない", async () => {
  const db = env.authenticatedContext("alice").firestore();
  await assertFails(db.doc("user_locations/alice").set({ organizationId: "orgB", name: "x", isOnline: true }));
  await assertFails(db.doc("user_locations/alice").set({ organizationId: "", name: "x", isOnline: true }));
  await assertFails(db.doc("user_locations/alice").set({ name: "x", isOnline: true })); // 組織ID欠落
  await assertFails(db.doc("user_locations/bob").set({ organizationId: "orgA", name: "x", isOnline: true }));
  const h = { uid: "alice", organizationId: "orgA", date: "2026-01-01", path: [] };
  await assertFails(db.doc("location_histories/alice_2026-01-01").set({ ...h, organizationId: "orgB" }));
  await assertFails(db.doc("location_histories/bob_2026-01-01").set(h)); // 他人のID枠を取れない
  await assertFails(db.doc("location_histories/alice_x").set(h));
  await assertFails(db.doc("location_histories/bob_2026-01-02").set({ ...h, uid: "bob" }));
  // 既存ドキュメントの組織IDを書き換えられない
  await assertSucceeds(db.doc("location_histories/alice_2026-01-01").set(h));
  await assertFails(db.doc("location_histories/alice_2026-01-01").set({ organizationId: "orgB" }, { merge: true }));
  await assertFails(db.doc("user_locations/alice").delete());
});
test("組織あり: pins の同組織の正常操作は従来どおり", async () => {
  const a = env.authenticatedContext("alice").firestore();
  await assertSucceeds(a.doc("pins/np").set({ organizationId: "orgA", category: "記者", title: "t" }));
  await assertSucceeds(a.doc("pins/np").get());
  await assertSucceeds(env.authenticatedContext("admin").firestore().doc("pins/np").get());
  await assertFails(env.authenticatedContext("bob").firestore().doc("pins/np").get());
});


// ================= 廃止した旧コレクション =================
for (const c of ["field_notes", "field_records", "activity_logs", "spot_reports"]) {
  test(`廃止: ${c} は作成者・管理者とも読み書きできない`, async () => {
    const doc = { organizationId: "orgA", category: "記者", authorUid: "alice", createdByUid: "alice" };
    await env.withSecurityRulesDisabled((ctx) => ctx.firestore().doc(`${c}/old`).set(doc));
    for (const uid of ["alice", "admin"]) {
      const db = env.authenticatedContext(uid).firestore();
      await assertFails(db.doc(`${c}/old`).get());
      await assertFails(db.collection(c).where("organizationId", "==", "orgA").get());
      await assertFails(db.doc(`${c}/new-${uid}`).set(doc));
      await assertFails(db.doc(`${c}/old`).update({ text: "x" }));
      await assertFails(db.doc(`${c}/old`).delete());
    }
  });
}

// ================= 作成者・作成日時などの書き換え禁止 =================
const FIXED = [
  ["dispatch_records", ["createdBy", "createdAt", "category", "recordedBy", "publishedAt"]],
  ["pins", ["category", "recordedBy", "recordedAt"]],
  ["incidents", ["createdBy", "createdAt"]],
];
for (const [c, keys] of FIXED) {
  test(`書き換え禁止: ${c} の ${keys.join("・")} は本人・管理者とも変えられない`, async () => {
    const doc = { organizationId: "orgA", category: "記者", ...Object.fromEntries(keys.filter((k) => k !== "category").map((k) => [k, "v1"])) };
    await env.withSecurityRulesDisabled((ctx) => ctx.firestore().doc(`${c}/fixed`).set(doc));
    for (const uid of ["alice", "admin"]) {
      const ref = env.authenticatedContext(uid).firestore().doc(`${c}/fixed`);
      for (const k of keys) {
        await assertFails(ref.update({ [k]: "v2" }));
        await assertFails(ref.update({ [k]: firebase.firestore.FieldValue.delete() }));
      }
      await assertSucceeds(ref.update({ memo: uid }));
    }
  });
}
test("公開日時: 未設定の出動記録には一度だけ設定できる", async () => {
  await env.withSecurityRulesDisabled((ctx) =>
    ctx.firestore().doc("dispatch_records/draft").set({ organizationId: "orgA", category: "記者", status: "draft" }));
  const ref = env.authenticatedContext("alice").firestore().doc("dispatch_records/draft");
  await assertSucceeds(ref.update({ status: "published", publishedAt: firebase.firestore.FieldValue.serverTimestamp() }));
  await assertFails(ref.update({ publishedAt: firebase.firestore.FieldValue.serverTimestamp() }));
});

// ================= site_annotations(事前確認の現場メモ) =================
const TS = () => firebase.firestore.FieldValue.serverTimestamp();
const annDoc = (uid, name, over = {}) => ({
  organizationId: "orgA", category: "記者", pinId: "pA",
  kind: "power", shape: "point", points: [{ lat: 35.0, lng: 139.0 }],
  label: "電源", note: "メモ",
  lastConfirmedAt: TS(), createdBy: uid, createdByName: name, updatedBy: uid, updatedByName: name,
  createdAt: TS(), updatedAt: TS(),
  ...over,
});
const poly = (n) => Array.from({ length: n }, (_, i) => ({ lat: 35 + i * 0.0001, lng: 139 + (i % 7) * 0.0001 }));
async function seedAnn() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.doc("pins/pA").set({ organizationId: "orgA", category: "記者" });
    await db.doc("pins/pT").set({ organizationId: "orgA", category: "技術" });
    await db.doc("pins/pB").set({ organizationId: "orgB", category: "記者" });
    const base = { organizationId: "orgA", category: "記者", pinId: "pA", kind: "power", shape: "point",
      points: [{ lat: 35, lng: 139 }], label: "電源", note: "", createdBy: "alice", createdByName: "Alice",
      updatedBy: "alice", updatedByName: "Alice" };
    await db.doc("site_annotations/a1").set({ ...base, lastConfirmedAt: new Date(2026, 0, 1), createdAt: new Date(2026, 0, 1), updatedAt: new Date(2026, 0, 1) });
    await db.doc("site_annotations/t1").set({ ...base, category: "技術", pinId: "pT", createdBy: "carol", createdByName: "Carol", updatedBy: "carol", updatedByName: "Carol", lastConfirmedAt: new Date(2026, 0, 1), createdAt: new Date(2026, 0, 1), updatedAt: new Date(2026, 0, 1) });
    await db.doc("site_annotations/b1").set({ ...base, organizationId: "orgB", pinId: "pB", createdBy: "bob", createdByName: "Bob", updatedBy: "bob", updatedByName: "Bob", lastConfirmedAt: new Date(2026, 0, 1), createdAt: new Date(2026, 0, 1), updatedAt: new Date(2026, 0, 1) });
  });
}
const A = () => env.authenticatedContext("alice").firestore();

test("site_annotations: 同組織・同分類は作成でき、他条件は拒否", async () => {
  await seedAnn();
  await assertSucceeds(A().doc("site_annotations/n1").set(annDoc("alice", "Alice")));
  await assertSucceeds(A().doc("site_annotations/n2").set(annDoc("alice", "Alice", { shape: "polygon", kind: "parking", points: poly(3) })));
  await assertSucceeds(A().doc("site_annotations/n3").set(annDoc("alice", "Alice", { shape: "polygon", kind: "caution", points: poly(50) })));
  await assertFails(env.unauthenticatedContext().firestore().doc("site_annotations/x").set(annDoc("alice", "Alice")));
  for (const uid of NO_ORG_USERS) {
    await assertFails(env.authenticatedContext(uid).firestore().doc("site_annotations/x").set(annDoc(uid, "x")));
  }
});
test("site_annotations: 他組織のピンへの作成・組織/分類の詐称は不可", async () => {
  await seedAnn();
  await assertFails(A().doc("site_annotations/x").set(annDoc("alice", "Alice", { pinId: "pB" })));
  await assertFails(A().doc("site_annotations/x").set(annDoc("alice", "Alice", { organizationId: "orgB", pinId: "pB" })));
  await assertFails(A().doc("site_annotations/x").set(annDoc("alice", "Alice", { pinId: "pT" }))); // 親ピンの分類と不一致
  await assertFails(A().doc("site_annotations/x").set(annDoc("alice", "Alice", { pinId: "nonexistent" })));
  await assertFails(env.authenticatedContext("bob").firestore().doc("site_annotations/x").set(annDoc("bob", "Bob", { organizationId: "orgB", pinId: "pA" })));
});
test("site_annotations: 職種が違っても同じ組織なら読める・作れる・編集できる", async () => {
  await seedAnn();
  const carol = env.authenticatedContext("carol").firestore();
  await assertSucceeds(carol.doc("site_annotations/a1").get());
  await assertSucceeds(carol.doc("site_annotations/x").set(annDoc("carol", "Carol", { pinId: "pA" })));
  await assertSucceeds(carol.collection("site_annotations").where("organizationId", "==", "orgA").where("pinId", "==", "pA").get());
  await assertSucceeds(carol.doc("site_annotations/a1").update({ label: "x", updatedBy: "carol", updatedByName: "Carol", updatedAt: TS() }));
  await assertFails(env.authenticatedContext("admin").firestore().doc("site_annotations/b1").get());
});
test("site_annotations: 他組織は読めない(単体・クエリ)", async () => {
  await seedAnn();
  const bob = env.authenticatedContext("bob").firestore();
  await assertFails(bob.doc("site_annotations/a1").get());
  await assertFails(bob.collection("site_annotations").where("organizationId", "==", "orgA").get());
  await assertSucceeds(bob.collection("site_annotations").where("organizationId", "==", "orgB").get());
  await assertFails(A().doc("site_annotations/b1").get());
});
test("site_annotations: 種類・形・頂点数・文字数・キーの検証", async () => {
  await seedAnn();
  const bad = (over) => assertFails(A().doc("site_annotations/x").set(annDoc("alice", "Alice", over)));
  await bad({ kind: "evil" });
  await bad({ shape: "line" });
  await bad({ shape: "polygon", points: poly(2) });
  await bad({ shape: "polygon", points: poly(51) });
  await bad({ shape: "point", points: poly(2) });
  await bad({ points: [] });
  await bad({ points: [{ lat: 200, lng: 0 }] });
  await bad({ points: [{ lat: "1", lng: 0 }] });
  await bad({ points: "x" });
  await bad({ label: "あ".repeat(41) });
  await bad({ note: "あ".repeat(1001) });
  await bad({ label: 1 });
  await bad({ extra: "x" });
  await assertSucceeds(A().doc("site_annotations/ok").set(annDoc("alice", "Alice", { label: "あ".repeat(40), note: "あ".repeat(1000) })));
});
test("site_annotations: 作成者・名前・時刻の偽装は不可", async () => {
  await seedAnn();
  const bad = (over) => assertFails(A().doc("site_annotations/x").set(annDoc("alice", "Alice", over)));
  await bad({ createdBy: "bob" });
  await bad({ updatedBy: "bob" });
  await bad({ createdByName: "Admin" });
  await bad({ updatedByName: "Admin" });
  await bad({ createdAt: new Date(2020, 0, 1) });
  await bad({ updatedAt: new Date(2020, 0, 1) });
  await bad({ lastConfirmedAt: new Date() }); // サーバー時刻以外
});
test("site_annotations: 更新(編集・確認した)と変更不可フィールド", async () => {
  await seedAnn();
  const carolOrg = env.authenticatedContext("admin").firestore(); // 別人(管理者)による編集も可
  // 同組織の別メンバー(管理者)が編集・確認できる
  await assertSucceeds(carolOrg.doc("site_annotations/a1").update({ label: "電源2", updatedBy: "admin", updatedByName: "Admin", updatedAt: TS() }));
  await assertSucceeds(carolOrg.doc("site_annotations/a1").update({ lastConfirmedAt: TS(), updatedBy: "admin", updatedByName: "Admin", updatedAt: TS() }));
  // 古い日付での「確認した」偽装は不可
  await assertFails(A().doc("site_annotations/a1").update({ lastConfirmedAt: new Date(2020, 0, 1), updatedBy: "alice", updatedByName: "Alice", updatedAt: TS() }));
  // updatedAt が request.time 以外は不可
  await assertFails(A().doc("site_annotations/a1").update({ label: "x", updatedBy: "alice", updatedByName: "Alice", updatedAt: new Date(2020, 0, 1) }));
  // 不変フィールド
  const ok = { updatedBy: "alice", updatedByName: "Alice", updatedAt: TS() };
  await assertFails(A().doc("site_annotations/a1").update({ ...ok, organizationId: "orgB" }));
  await assertFails(A().doc("site_annotations/a1").update({ ...ok, pinId: "pT" }));
  await assertFails(A().doc("site_annotations/a1").update({ ...ok, category: "技術" }));
  await assertFails(A().doc("site_annotations/a1").update({ ...ok, createdBy: "alice2" }));
  await assertFails(A().doc("site_annotations/a1").update({ ...ok, createdAt: TS() }));
  await assertFails(A().doc("site_annotations/a1").update({ ...ok, kind: "evil" }));
  await assertFails(A().doc("site_annotations/a1").update({ ...ok, updatedBy: "bob" }));
  // 他組織は更新不可
  await assertFails(env.authenticatedContext("bob").firestore().doc("site_annotations/a1").update({ label: "x", updatedBy: "bob", updatedByName: "Bob", updatedAt: TS() }));
});
test("site_annotations: 削除は作成者か管理者のみ", async () => {
  await seedAnn();
  await assertFails(env.authenticatedContext("bob").firestore().doc("site_annotations/a1").delete());
  await assertFails(env.authenticatedContext("carol").firestore().doc("site_annotations/a1").delete());
  // alice は a1 の作成者
  await assertSucceeds(A().doc("site_annotations/a1").delete());
  // 作成者以外の同分類メンバー: n を alice が作り、別の同分類メンバーがいないため管理者で確認
  await assertSucceeds(env.authenticatedContext("admin").firestore().doc("site_annotations/t1").delete());
  await assertFails(env.authenticatedContext("admin").firestore().doc("site_annotations/b1").delete());
});
test("site_annotations: 作成者でも一般ユーザーが他人の描き込みは削除不可", async () => {
  await seedAnn();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().doc("users/alice2").set({ organizationId: "orgA", category: "記者", accessLevel: "member", name: "Alice2" });
  });
  await assertFails(env.authenticatedContext("alice2").firestore().doc("site_annotations/a1").delete());
});

// users ドキュメントを、実際の作成経路と同じ形で用意して描き込みを作成できることを確認する。
const invite = { organizationId: "orgA", organizationName: "A", category: "記者", accessLevel: "member", invitedBy: "admin" };
const userShapes = {
  "招待で参加": buildInvitedUserDoc(invite, "招待 太郎", "i@example.com", new Date()),
  // scripts/bootstrap-admin.mjs などが書く形(createdBy なし)
  "管理スクリプトで作成": { name: "作成 花子", email: "c@example.com", organizationId: "orgA", organizationName: "A", category: "記者", accessLevel: "member", createdAt: new Date() },
};
for (const [label, userDoc] of Object.entries(userShapes)) {
  test(`site_annotations: ${label}のユーザーは作成・確認できる`, async () => {
    await seedAnn();
    await env.withSecurityRulesDisabled(async (ctx) => { await ctx.firestore().doc("users/newbie").set(userDoc); });
    const db = env.authenticatedContext("newbie").firestore();
    await assertSucceeds(db.doc("site_annotations/n").set(annDoc("newbie", userDoc.name)));
    await assertSucceeds(db.doc("site_annotations/n").update({ lastConfirmedAt: TS(), updatedBy: "newbie", updatedByName: userDoc.name, updatedAt: TS() }));
  });
}

test("site_annotations: 線と寸法の検証", async () => {
  await seedAnn();
  const line = (over = {}) => annDoc("alice", "Alice", { kind: "dimension", shape: "line", points: poly(2), label: "道幅", ...over });
  await assertSucceeds(A().doc("site_annotations/l2").set(line()));
  await assertSucceeds(A().doc("site_annotations/l50").set(line({ points: poly(50) })));
  await assertSucceeds(A().doc("site_annotations/dp").set(line({ shape: "polygon", points: poly(3) })));
  const bad = (over) => assertFails(A().doc("site_annotations/x").set(line(over)));
  await bad({ points: poly(1) });
  await bad({ points: poly(51) });
  await bad({ points: [{ lat: 91, lng: 0 }, { lat: 0, lng: 0 }] });
  await bad({ points: [...poly(2), { lat: "x", lng: 0 }] });
  await bad({ shape: "point", points: poly(1) });
  await bad({ label: "" });
});
test("site_annotations: 実測値の形式・範囲・単位", async () => {
  await seedAnn();
  const doc = (measured, over = {}) => annDoc("alice", "Alice", { shape: "line", points: poly(2), measured, ...over });
  await assertSucceeds(A().doc("site_annotations/m1").set(doc({ value: 0, unit: "m" })));
  await assertSucceeds(A().doc("site_annotations/m2").set(doc({ value: 12.5, unit: "m2" }, { shape: "polygon", points: poly(3) })));
  for (const m of [{ value: -1, unit: "m" }, { value: "1", unit: "m" }, { value: 1000000001, unit: "m" }, { value: NaN, unit: "m" },
    { value: 1, unit: "m2" }, { value: 1 }, { value: 1, unit: "m", x: 1 }, 5, null])
    await assertFails(A().doc("site_annotations/x").set(doc(m)));
  await assertFails(A().doc("site_annotations/x").set(doc({ value: 1, unit: "m" }, { shape: "point", points: poly(1) })));
  // 実測値の削除と、他組織からの読み書きの拒否
  await assertSucceeds(A().doc("site_annotations/m1").update({ measured: firebase.firestore.FieldValue.delete(), updatedBy: "alice", updatedByName: "Alice", updatedAt: TS() }));
  const bob = env.authenticatedContext("bob").firestore();
  await assertFails(bob.doc("site_annotations/m2").get());
  await assertFails(bob.doc("site_annotations/m2").update({ measured: { value: 1, unit: "m2" }, updatedBy: "bob", updatedByName: "Bob", updatedAt: TS() }));
  await assertFails(bob.doc("site_annotations/m2").delete());
});

// ================= site_overview_cache(サーバー専用) =================
for (const uid of [null, "alice", "admin", "bob"]) {
  test(`site_overview_cache: ${uid ?? "未ログイン"}は読み取り・一覧・作成・更新・削除すべて不可`, async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc("site_overview_cache/orgA_35.623_139.748_250").set({ organizationId: "orgA" });
    });
    const db = (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
    const ref = db.doc("site_overview_cache/orgA_35.623_139.748_250");
    await assertFails(ref.get());
    await assertFails(db.collection("site_overview_cache").where("organizationId", "==", "orgA").get());
    await assertFails(db.doc("site_overview_cache/new").set({ organizationId: "orgA" }));
    await assertFails(ref.update({ partial: true }));
    await assertFails(ref.delete());
  });
}

// ================= organizationId の書き換え禁止 =================
// bob(orgB)ではなく、同じ組織の正当な利用者(alice)が書き換えようとしても拒否されることを確認する。
const OWNED = { organizationId: "orgA", category: "記者", uid: "alice", authorUid: "alice", createdByUid: "alice", targetId: "t", pinId: "p" };
const IMMUTABLE_ORG = [
  ["pins", "x", { title: "n" }],
  ["dispatch_records", "x", { notes: "n" }],
  ["incidents", "x", { status: "n" }],
  ["user_locations", "alice", { name: "n" }],
  ["location_histories", "alice_2026-01-01", { path: [] }],
];
for (const [c, id, patch] of IMMUTABLE_ORG) {
  const seed = () => env.withSecurityRulesDisabled((ctx) => ctx.firestore().doc(`${c}/${id}`).set(OWNED));
  test(`organizationId: ${c} は書き換え・削除できない(本人・管理者とも)`, async () => {
    await seed();
    for (const uid of ["alice", "admin"]) {
      const ref = env.authenticatedContext(uid).firestore().doc(`${c}/${id}`);
      for (const org of ["orgB", "", null, firebase.firestore.FieldValue.delete()]) {
        await assertFails(ref.update({ organizationId: org }));
      }
    }
  });
  test(`organizationId: ${c} の通常の更新は通る`, async () => {
    await seed();
    const ref = A().doc(`${c}/${id}`);
    await assertSucceeds(ref.update(patch));
    await assertSucceeds(ref.update({ ...patch, organizationId: "orgA" }));
  });
}
test("organizationId: site_annotations は書き換えできず、通常の更新は通る", async () => {
  await seedAnn();
  const ref = A().doc("site_annotations/a1");
  const patch = { label: "n", updatedBy: "alice", updatedByName: "Alice", updatedAt: TS() };
  await assertFails(ref.update({ ...patch, organizationId: "orgB" }));
  await assertSucceeds(ref.update(patch));
});
test("organizationId: 持たない旧い位置情報には、本人の組織IDを付けて更新できる", async () => {
  await env.withSecurityRulesDisabled((ctx) => ctx.firestore().doc("user_locations/alice").set({ name: "old" }));
  await assertSucceeds(A().doc("user_locations/alice").set({ organizationId: "orgA" }, { merge: true }));
});

// ================= Storage: 組織ごとの分離(orgs/) =================
const FILE_PATHS = [
  "orgs/orgA/sites/s1/files/alice/a.webp",
  "orgs/orgA/sites/s1/records/alice/r1/a.webp",
];
const putAsAdmin = (path) => env.withSecurityRulesDisabled(async (ctx) => { await ctx.storage().ref(path).put(bytes(10), img); });
const as = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).storage();
for (const path of FILE_PATHS) {
  const kind = path.split("/")[4];
  test(`storage orgs/ ${kind}: 自組織は読める・本人は書ける`, async () => {
    await assertSucceeds(as("alice").ref(path).put(bytes(10), img));
    await assertSucceeds(as("alice").ref(path.replace("a.webp", "a.pdf")).put(bytes(10), { contentType: "application/pdf" }));
    for (const uid of ["alice", "carol", "admin"]) await assertSucceeds(as(uid).ref(path).getDownloadURL());
  });
  test(`storage orgs/ ${kind}: 他組織・未ログインは読み書き削除できない`, async () => {
    await putAsAdmin(path);
    for (const uid of ["bob", null]) {
      await assertFails(as(uid).ref(path).getDownloadURL());
      await assertFails(as(uid).ref(path).put(bytes(10), img));
      await assertFails(as(uid).ref(path).delete());
    }
    await assertFails(as("bob").ref("orgs/orgA/sites/s1/files/bob/x.webp").put(bytes(10), img));
  });
  test(`storage orgs/ ${kind}: 削除と上書きの権限`, async () => {
    await putAsAdmin(path);
    await assertFails(as("carol").ref(path).delete());
    await assertFails(as("carol").ref(path).put(bytes(10), img));
    await assertSucceeds(as("alice").ref(path).delete());
    await putAsAdmin(path);
    await assertSucceeds(as("admin").ref(path).delete());
  });
}
test("storage orgs/: 一覧取得、許可外の形式、20MB以上、想定外のパスは不可", async () => {
  const a = as("alice");
  await assertFails(a.ref("orgs/orgA/sites/s1/files/alice").listAll());
  for (const contentType of ["image/svg+xml", "text/html", "application/octet-stream"]) {
    await assertFails(a.ref("orgs/orgA/sites/s1/files/alice/x").put(bytes(10), { contentType }));
  }
  await assertFails(a.ref("orgs/orgA/sites/s1/files/alice/big.webp").put(bytes(20 * 1024 * 1024), img));
  await assertFails(a.ref("orgs/orgA/other.webp").put(bytes(10), img));
});
test("storage 旧パス: 組織の利用者・管理者でも読み書き削除できない", async () => {
  for (const path of ["pins/p1/general/a.webp", "dispatch_records/r1/general/a.webp", "spot_reports/orgA/p/a.webp"]) {
    await putAsAdmin(path);
    for (const uid of ["alice", "admin"]) {
      await assertFails(as(uid).ref(path).getDownloadURL());
      await assertFails(as(uid).ref(path).put(bytes(10), img));
      await assertFails(as(uid).ref(path).delete());
    }
  }
});

// ================= 場所(pins): 職種を権限に使わない =================
const seedPin = () => env.withSecurityRulesDisabled((ctx) =>
  ctx.firestore().doc("pins/p1").set({ organizationId: "orgA", category: "記者", name: "n", lat: 35, lng: 139 }));
test("pins: 同じ組織なら職種が違っても読める・一覧できる。他組織は不可", async () => {
  await seedPin();
  const carol = env.authenticatedContext("carol").firestore();
  await assertSucceeds(carol.doc("pins/p1").get());
  await assertSucceeds(carol.collection("pins").where("organizationId", "==", "orgA").get());
  const bob = env.authenticatedContext("bob").firestore();
  await assertFails(bob.doc("pins/p1").get());
  await assertFails(bob.collection("pins").where("organizationId", "==", "orgA").get());
  await assertFails(bob.doc("pins/p1").update({ dispatchCount: 1 }));
});
test("pins: クライアントからは管理者も削除できず、削除の項目も書けない(サーバーだけ)", async () => {
  await env.withSecurityRulesDisabled((ctx) =>
    ctx.firestore().doc("pins/p1").set({ organizationId: "orgA", category: "記者", name: "n", lat: 35, lng: 139 }));
  for (const uid of ["alice", "admin", "bob"]) {
    const db = env.authenticatedContext(uid).firestore();
    await assertFails(db.doc("pins/p1").delete());
    for (const key of ["deletedAt", "deletedBy", "deletedByName", "purgeStartedAt"]) {
      await assertFails(db.doc("pins/p1").update({ [key]: "x" }));
    }
    await assertFails(db.doc("pins/trashed-new").set({ organizationId: "orgA", deletedAt: "x" }));
  }
});
test("pins: 基本情報はクライアントから直接は書き換えられない(サーバーが履歴を残して更新する)", async () => {
  await seedPin();
  for (const uid of ["alice", "carol", "admin"]) {
    const ref = env.authenticatedContext(uid).firestore().doc("pins/p1");
    for (const patch of [{ name: "x" }, { lat: 1 }, { hazards: "x" }, { drawings: [] }, { category: "x" }]) {
      await assertFails(ref.update(patch));
    }
    await assertSucceeds(ref.update({ aiProposal: { content: {} } }));
  }
});
test("pin_revisions / org_settings: クライアントは書けない。履歴は同じ組織が読める", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().doc("pin_revisions/r1").set({ organizationId: "orgA", pinId: "p1" });
    await ctx.firestore().doc("org_settings/orgA").set({ organizationId: "orgA", jobTypes: ["x"] });
  });
  await assertSucceeds(env.authenticatedContext("carol").firestore().doc("pin_revisions/r1").get());
  await assertFails(env.authenticatedContext("bob").firestore().doc("pin_revisions/r1").get());
  for (const uid of ["alice", "admin"]) {
    const db = env.authenticatedContext(uid).firestore();
    await assertFails(db.doc("pin_revisions/r2").set({ organizationId: "orgA" }));
    await assertFails(db.doc("pin_revisions/r1").delete());
    await assertFails(db.doc("org_settings/orgA").get());
    await assertFails(db.doc("org_settings/orgA").set({ jobTypes: ["y"] }));
  }
});

// ================= 現場記録(visit_records)と秘匿 =================
const rec = (over = {}) => ({
  organizationId: "orgA", siteId: "p1", authorUid: "alice", visibility: "org", deletedAt: null,
  visitDate: "2026-01-01", createdAt: new Date(2026, 0, 1), ...over,
});
const seedRecords = () => env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await db.doc("visit_records/open").set(rec());
  await db.doc("visit_records/secret").set(rec({ visibility: "secret" }));
  await db.doc("visit_records/gone").set(rec({ deletedAt: new Date() }));
  await db.doc("record_revisions/v1").set({ organizationId: "orgA", recordId: "secret", authorUid: "alice" });
  await db.doc("site_stats/p1").set({ organizationId: "orgA", publicRecordCount: 1, hasSecretRecords: true });
  await db.doc("productions/w1").set({ organizationId: "orgA", name: "w", secret: false });
});
const dbAs = (uid) => env.authenticatedContext(uid).firestore();
const siteQuery = (uid) => dbAs(uid).collection("visit_records")
  .where("organizationId", "==", "orgA").where("siteId", "==", "p1");

test("記録: 同じ組織の他のメンバーは、秘匿でない記録を読める", async () => {
  await seedRecords();
  await assertSucceeds(dbAs("carol").doc("visit_records/open").get());
  await assertSucceeds(siteQuery("carol").where("visibility", "==", "org").where("deletedAt", "==", null).get());
});
test("記録: 秘匿・削除済みは、本人と管理者だけが読める", async () => {
  await seedRecords();
  for (const id of ["secret", "gone"]) {
    await assertFails(dbAs("carol").doc(`visit_records/${id}`).get());
    await assertSucceeds(dbAs("alice").doc(`visit_records/${id}`).get());
    await assertSucceeds(dbAs("admin").doc(`visit_records/${id}`).get());
  }
  await assertFails(siteQuery("carol").get());
  await assertFails(siteQuery("carol").where("visibility", "==", "secret").get());
  await assertFails(siteQuery("carol").where("authorUid", "==", "alice").get());
  await assertSucceeds(siteQuery("alice").where("authorUid", "==", "alice").get());
  await assertSucceeds(siteQuery("admin").get());
  await assertFails(dbAs("carol").doc("record_revisions/v1").get());
  await assertSucceeds(dbAs("alice").doc("record_revisions/v1").get());
  await assertSucceeds(dbAs("admin").doc("record_revisions/v1").get());
});
test("記録: 他組織は何も読めない", async () => {
  await seedRecords();
  const bob = dbAs("bob");
  for (const path of ["visit_records/open", "visit_records/secret", "record_revisions/v1", "site_stats/p1", "productions/w1"]) {
    await assertFails(bob.doc(path).get());
  }
  for (const c of ["visit_records", "site_stats", "productions"]) {
    await assertFails(bob.collection(c).where("organizationId", "==", "orgA").get());
  }
});
test("記録・作品マスタ・site_stats: 同じ組織は閲覧でき、クライアントからは本人・管理者も書けない", async () => {
  await seedRecords();
  await assertSucceeds(dbAs("carol").doc("site_stats/p1").get());
  await assertSucceeds(dbAs("carol").collection("site_stats").where("organizationId", "==", "orgA").get());
  await assertSucceeds(dbAs("carol").doc("productions/w1").get());
  for (const uid of ["alice", "admin"]) {
    const db = dbAs(uid);
    await assertFails(db.doc("visit_records/new").set(rec({ authorUid: uid })));
    await assertFails(db.doc("visit_records/open").update({ visibility: "secret" }));
    for (const patch of [{ authorUid: "x" }, { createdAt: new Date() }, { organizationId: "orgB" }, { siteId: "x" }]) {
      await assertFails(db.doc("visit_records/open").update(patch));
    }
    await assertFails(db.doc("visit_records/open").delete());
    await assertFails(db.doc("record_revisions/new").set({ organizationId: "orgA", authorUid: uid }));
    await assertFails(db.doc("site_stats/p1").update({ publicRecordCount: 99 }));
    await assertFails(db.doc("site_stats/p1").delete());
    await assertFails(db.doc("site_stats/p2").set({ organizationId: "orgA" }));
    await assertFails(db.doc("productions/new").set({ organizationId: "orgA", name: "x" }));
    await assertFails(db.doc("productions/w1").update({ name: "x" }));
  }
});

test("連絡先: 秘匿の記録の連絡先は、本人と管理者以外は読めない(直接取得・一覧とも)。誰も直接は書けない", async () => {
  const contacts = [{ name: "担当", role: "警備", phone: "090-0000-0000", email: "", memo: "" }];
  await env.withSecurityRulesDisabled((ctx) =>
    ctx.firestore().doc("visit_records/withContact").set(rec({ visibility: "secret", contacts })));
  const of = (uid) => env.authenticatedContext(uid).firestore();
  const ref = (uid) => of(uid).doc("visit_records/withContact");
  await assertSucceeds(ref("alice").get());
  await assertSucceeds(ref("admin").get());
  for (const uid of ["carol", "bob"]) await assertFails(ref(uid).get());
  const all = () => of("carol").collection("visit_records").where("organizationId", "==", "orgA").where("siteId", "==", "p1");
  await assertFails(all().get());
  const open = await assertSucceeds(all().where("visibility", "==", "org").where("deletedAt", "==", null).get());
  assert.equal(open.docs.some((d) => d.id === "withContact"), false);
  for (const uid of ["alice", "admin"]) await assertFails(ref(uid).update({ contacts: [] }));
});

// ================= Storage: 記録の写真と秘匿の連動 =================
const REC_PHOTO = "orgs/orgA/sites/s1/records/alice/r1/a.webp";
const setRecord = (patch) => env.withSecurityRulesDisabled((ctx) => ctx.firestore().doc("visit_records/r1").update(patch));
for (const [label, patch] of [["秘匿に変更", { visibility: "secret" }], ["論理削除", { deletedAt: new Date() }]]) {
  test(`storage 記録の写真: ${label}した記録の写真は本人と管理者だけが読める`, async () => {
    await putAsAdmin(REC_PHOTO);
    await assertSucceeds(as("carol").ref(REC_PHOTO).getDownloadURL()); // 変更前は読める
    await setRecord(patch);
    await assertFails(as("carol").ref(REC_PHOTO).getDownloadURL());
    await assertFails(as("carol").ref(REC_PHOTO).getMetadata());
    await assertFails(as("bob").ref(REC_PHOTO).getDownloadURL());
    await assertSucceeds(as("alice").ref(REC_PHOTO).getDownloadURL());
    await assertSucceeds(as("admin").ref(REC_PHOTO).getDownloadURL());
  });
}
test("storage 記録の写真: 記録が無い・パスと一致しない写真は、他のメンバーは読めない", async () => {
  for (const path of [
    "orgs/orgA/sites/s1/records/alice/none/a.webp", // 記録が無い
    "orgs/orgA/sites/s1/records/admin/r1/a.webp", // 作成者が違う
  ]) {
    await putAsAdmin(path);
    await assertFails(as("carol").ref(path).getDownloadURL());
  }
});

// ================= 作品マスタ: 秘匿作品 =================
test("productions: 秘匿作品は作成者と管理者だけが読める。他のメンバーは名前を知れない", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.doc("productions/s").set({ organizationId: "orgA", name: "secret", secret: true, createdBy: "alice" });
    await db.doc("productions/o").set({ organizationId: "orgA", name: "open", secret: false, createdBy: "alice" });
  });
  const col = (uid) => dbAs(uid).collection("productions").where("organizationId", "==", "orgA");
  await assertSucceeds(dbAs("alice").doc("productions/s").get());
  await assertSucceeds(dbAs("admin").doc("productions/s").get());
  await assertFails(dbAs("carol").doc("productions/s").get());
  await assertFails(dbAs("bob").doc("productions/s").get());
  await assertFails(col("carol").get());
  await assertFails(col("carol").where("name", "==", "secret").get());
  await assertFails(col("carol").where("secret", "==", true).get());
  await assertSucceeds(col("carol").where("secret", "==", false).get());
  await assertSucceeds(col("admin").get());
});

// ================= 現場情報・提案・使用量ログ =================
test("site_info など: 同じ組織は読める・他組織は読めない・誰もクライアントから書けない", async () => {
  const paths = ["site_info/p1", "site_info_revisions/r1", "site_proposals/p1"];
  await env.withSecurityRulesDisabled(async (ctx) => {
    for (const path of [...paths, "ai_usage_logs/l1"]) {
      await ctx.firestore().doc(path).set({ organizationId: "orgA", siteId: "p1", createdBy: "alice" });
    }
  });
  for (const path of paths) {
    await assertSucceeds(dbAs("carol").doc(path).get());
    await assertFails(dbAs("bob").doc(path).get());
    for (const uid of ["alice", "admin"]) {
      for (const patch of [{ createdBy: "x" }, { organizationId: "orgB" }, { siteId: "x" }, { sections: {} }]) {
        await assertFails(dbAs(uid).doc(path).update(patch));
      }
      await assertFails(dbAs(uid).doc(path).delete());
      await assertFails(dbAs(uid).doc(path + "x").set({ organizationId: "orgA" }));
    }
  }
  for (const uid of ["alice", "admin"]) {
    await assertFails(dbAs(uid).doc("ai_usage_logs/l1").get());
    await assertFails(dbAs(uid).doc("ai_usage_logs/l2").set({ organizationId: "orgA" }));
  }
});

test("pins: 統合の情報(別名・統合先)はクライアントから書けない", async () => {
  await seedPin();
  for (const uid of ["alice", "admin"]) {
    await assertFails(dbAs(uid).doc("pins/p1").update({ mergedInto: "x" }));
    await assertFails(dbAs(uid).doc("pins/p1").update({ aliases: ["x"] }));
  }
  await assertFails(dbAs("alice").doc("pins/n").set({ organizationId: "orgA", mergedInto: "p1" }));
});
test("storage 記録の写真: 場所の統合で記録の場所が変わっても、元のパスのまま読める", async () => {
  await putAsAdmin(REC_PHOTO);
  await setRecord({ siteId: "merged" });
  await assertSucceeds(as("carol").ref(REC_PHOTO).getDownloadURL());
});

// ---- Firestore: お問い合わせ(サーバー専用) ----
for (const uid of [null, "alice", "admin", "bob"]) {
  test(`contact: ${uid ?? "未ログイン"}は読み取り・一覧・作成・更新・削除すべて不可`, async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc("contact_inquiries/q1").set({ name: "x", status: "open" });
      await ctx.firestore().doc("contact_rate_limits/l1").set({ count: 1 });
    });
    const db = (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
    for (const col of ["contact_inquiries", "contact_rate_limits"]) {
      const id = col === "contact_inquiries" ? "q1" : "l1";
      await assertFails(db.doc(`${col}/${id}`).get());
      await assertFails(db.collection(col).get());
      await assertFails(db.doc(`${col}/new`).set({ a: 1 }));
      await assertFails(db.doc(`${col}/${id}`).update({ a: 2 }));
      await assertFails(db.doc(`${col}/${id}`).delete());
    }
  });
}

// photoOnly: users にプロフィールがない、共有 Auth のアカウント(ここトレ!)
for (const uid of [null, "alice", "admin", "bob", "photoOnly"]) {
  test(`survey_deletions: ${uid ?? "未ログイン"}は読み書き不可`, async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc("survey_deletions/d1").set({ responseId: "r1", deletedAt: 1 });
    });
    const db = (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
    await assertFails(db.doc("survey_deletions/d1").get());
    await assertFails(db.collection("survey_deletions").get());
    await assertFails(db.doc("survey_deletions/new").set({ a: 1 }));
    await assertFails(db.doc("survey_deletions/d1").delete());
  });
}

for (const uid of [null, "alice", "admin", "bob", "photoOnly"]) {
  test(`survey: ${uid ?? "未ログイン"}は読み取り・一覧・作成・更新・削除すべて不可`, async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc("survey_responses/r1").set({ answers: { role: "ディレクター" }, createdAt: 1 });
    });
    const db = (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
    await assertFails(db.doc("survey_responses/r1").get());
    await assertFails(db.collection("survey_responses").get());
    await assertFails(db.doc("survey_responses/new").set({ a: 1 }));
    await assertFails(db.doc("survey_responses/r1").update({ a: 2 }));
    await assertFails(db.doc("survey_responses/r1").delete());
  });
}

test("site_record_changes: 同じ組織でも、他の組織でも、クライアントは読み書きできない", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().doc("site_record_changes/s1").set({ organizationId: "orgA", openAt: 1 });
  });
  for (const uid of ["alice", "admin", "bob"]) {
    const ref = env.authenticatedContext(uid).firestore().doc("site_record_changes/s1");
    await assertFails(ref.get());
    await assertFails(ref.set({ organizationId: "orgA", openAt: 2 }));
  }
});

// ================= ゴミ箱と統合の控え =================
test("ゴミ箱: 削除済みの記録は本人と管理者だけ。秘匿のまま。他の組織は読めず、誰も書けない", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const base = { organizationId: "orgA", siteId: "p1", authorUid: "alice", deletedAt: new Date(), deletedBy: "alice" };
    await ctx.firestore().doc("visit_records/trashed-open").set({ ...base, visibility: "org" });
    await ctx.firestore().doc("visit_records/trashed-secret").set({ ...base, visibility: "secret" });
  });
  for (const id of ["trashed-open", "trashed-secret"]) {
    const ref = (uid) => env.authenticatedContext(uid).firestore().doc(`visit_records/${id}`);
    await assertSucceeds(ref("alice").get());
    await assertSucceeds(ref("admin").get());
    await assertFails(ref("carol").get());
    await assertFails(ref("bob").get());
    await assertFails(ref("alice").update({ deletedAt: null }));
    await assertFails(ref("admin").delete());
  }
});
test("merge_logs: 管理者を含め、クライアントは読み書きできない", async () => {
  await env.withSecurityRulesDisabled((ctx) => ctx.firestore().doc("merge_logs/m1").set({ organizationId: "orgA" }));
  for (const uid of ["alice", "admin", "bob"]) {
    const db = env.authenticatedContext(uid).firestore();
    await assertFails(db.doc("merge_logs/m1").get());
    await assertFails(db.collection("merge_logs").where("organizationId", "==", "orgA").get());
    await assertFails(db.doc("merge_logs/m2").set({ organizationId: "orgA" }));
    await assertFails(db.doc("merge_logs/m1").delete());
  }
});

// ================= 無効のメンバー =================
test("無効のメンバー: 組織のデータとファイルを読み書きできない。自分の users は読める。他組織も見えない", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().doc("users/off").set({ organizationId: "orgA", category: "記者", accessLevel: "admin", name: "Off", status: "disabled" });
    await ctx.firestore().doc("pins/px").set({ organizationId: "orgA", category: "記者" });
    await ctx.storage().ref("orgs/orgA/sites/px/files/off/a.webp").put(bytes(10), img);
  });
  const off = env.authenticatedContext("off");
  const db = off.firestore();
  await assertSucceeds(db.doc("users/off").get());
  await assertFails(db.doc("users/alice").get());
  await assertFails(db.collection("users").where("organizationId", "==", "orgA").get());
  await assertFails(db.doc("pins/px").get());
  await assertFails(db.doc("visit_records/r1").get());
  await assertFails(db.collection("pins").where("organizationId", "==", "orgA").get());
  await assertFails(db.doc("pins/px").update({ memo: "x" }));
  await assertFails(off.storage().ref("orgs/orgA/sites/px/files/off/a.webp").getMetadata());
  await assertFails(off.storage().ref("orgs/orgA/sites/px/files/off/b.webp").put(bytes(10), img).then());
  await assertSucceeds(env.authenticatedContext("alice").firestore().doc("pins/px").get());
  await assertFails(env.authenticatedContext("bob").firestore().doc("pins/px").get());
});
test("member_removals: 管理者を含め、クライアントは読み書きできない", async () => {
  await env.withSecurityRulesDisabled((ctx) => ctx.firestore().doc("member_removals/orgA_off").set({ organizationId: "orgA" }));
  for (const uid of ["alice", "admin", "bob"]) {
    const db = env.authenticatedContext(uid).firestore();
    await assertFails(db.doc("member_removals/orgA_off").get());
    await assertFails(db.collection("member_removals").where("organizationId", "==", "orgA").get());
    await assertFails(db.doc("member_removals/x").set({ organizationId: "orgA" }));
    await assertFails(db.doc("member_removals/orgA_off").delete());
  }
});
