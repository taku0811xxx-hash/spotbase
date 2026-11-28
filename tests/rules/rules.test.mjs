// Firestore / Storage ルールの単体テスト。実行: npm run test:rules
// (firebase emulators:exec が firestore・storage エミュレータを起動してから node --test を実行する)
import { test, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from "@firebase/rules-unit-testing";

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
    await db.doc("users/alice").set({ organizationId: "orgA", category: "記者", accessLevel: "member" });
    await db.doc("users/admin").set({ organizationId: "orgA", category: "技術", accessLevel: "admin" });
    // 組織に属さないアカウント(空文字・欠落・null)。users ドキュメントが無いケースは noorg-nodoc。
    await db.doc("users/noorg-empty").set({ organizationId: "", category: "", accessLevel: "member" });
    await db.doc("users/noorg-missing").set({ category: "記者", accessLevel: "member" });
    await db.doc("users/noorg-null").set({ organizationId: null, category: "記者", accessLevel: "member" });
    await db.doc("users/bob").set({ organizationId: "orgB", category: "記者", accessLevel: "member" });
    await db.doc("invites/i1").set({ tokenHash: "x", organizationId: "orgA", status: "pending" });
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
test("回帰: users は本人/同組織のみ読める・書込不可", async () => {
  const a = env.authenticatedContext("alice").firestore();
  await assertSucceeds(a.doc("users/alice").get());
  await assertSucceeds(a.doc("users/admin").get());
  await assertFails(a.doc("users/bob").get());
  await assertFails(a.doc("users/alice").set({ accessLevel: "admin" }));
});

// ---- Storage ----
test("storage pins/: 未ログインは読み書き不可", async () => {
  const st = env.unauthenticatedContext().storage();
  await assertFails(st.ref("pins/p1/photos/a.webp").put(bytes(10), img));
  await assertFails(st.ref("pins/p1/photos/a.webp").getDownloadURL());
});
test("storage pins/: ログイン済みは画像・PDFをアップロード/読取できる", async () => {
  const st = env.authenticatedContext("alice").storage();
  await assertSucceeds(st.ref("pins/p1/photos/a.webp").put(bytes(10), img));
  await assertSucceeds(st.ref("pins/p1/drawings/a.pdf").put(bytes(10), { contentType: "application/pdf" }));
  await assertSucceeds(st.ref("pins/site_records/t1/a.webp").put(bytes(10), img));
  await assertSucceeds(st.ref("pins/p1/photos/a.webp").getDownloadURL());
});
test("storage pins/: 画像・PDF以外/20MB以上は不可", async () => {
  const st = env.authenticatedContext("alice").storage();
  await assertFails(st.ref("pins/p1/x.html").put(bytes(10), { contentType: "text/html" }));
  await assertFails(st.ref("pins/p1/x.exe").put(bytes(10), { contentType: "application/octet-stream" }));
  await assertFails(st.ref("pins/p1/big.webp").put(bytes(20 * 1024 * 1024 + 1), img));
});
test("storage dispatch_records/: 同様の制限", async () => {
  const anon = env.unauthenticatedContext().storage();
  await assertFails(anon.ref("dispatch_records/r1/general/a.webp").put(bytes(10), img));
  const st = env.authenticatedContext("alice").storage();
  await assertSucceeds(st.ref("dispatch_records/r1/general/a.webp").put(bytes(10), img));
  await assertSucceeds(st.ref("dispatch_records/r1/general/a.webp").getDownloadURL());
  await assertFails(st.ref("dispatch_records/r1/general/a.svg").put(bytes(10), { contentType: "text/plain" }));
});
test("回帰: photo_spots は誰でも読める・書込はログイン必須", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.storage().ref("photo_spots/s1/a.webp").put(bytes(10), img);
  });
  await assertSucceeds(env.unauthenticatedContext().storage().ref("photo_spots/s1/a.webp").getDownloadURL());
  await assertFails(env.unauthenticatedContext().storage().ref("photo_spots/s1/b.webp").put(bytes(10), img));
  await assertSucceeds(env.authenticatedContext("alice").storage().ref("photo_spots/s1/b.webp").put(bytes(10), img));
});

// ================= 組織に属さないアカウントの拒否(空・欠落・null・usersなし) =================
const NO_ORG_USERS = ["noorg-empty", "noorg-missing", "noorg-null", "noorg-nodoc"];
// 組織IDで絞り込まれるコレクション(read/create/update/delete すべて拒否されるべきもの)
const ORG_COLLECTIONS = [
  "pins", "dispatch_records", "field_records", "spot_reports", "activity_logs", "incidents", "field_notes",
  "location_histories", "user_locations",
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
  test(`組織なし(${uid}): Storage の pins/dispatch_records/spot_reports は読み書き削除不可`, async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const st = ctx.storage();
      await st.ref("pins/p9/a.webp").put(bytes(10), img);
      await st.ref("dispatch_records/r9/a.webp").put(bytes(10), img);
      await st.ref("spot_reports/orgA/p/a.webp").put(bytes(10), img);
      await st.ref("spot_reports//p/a.webp").put(bytes(10), img).catch(() => {});
    });
    const st = env.authenticatedContext(uid).storage();
    for (const path of ["pins/p9/a.webp", "dispatch_records/r9/a.webp", "spot_reports/orgA/p/a.webp"]) {
      await assertFails(st.ref(path).getDownloadURL());
      await assertFails(st.ref(path).delete());
    }
    await assertFails(st.ref("pins/p1/new.webp").put(bytes(10), img));
    await assertFails(st.ref("dispatch_records/r1/new.webp").put(bytes(10), img));
    await assertFails(st.ref("spot_reports/orgA/p/new.webp").put(bytes(10), img));
    await assertFails(st.ref("spot_reports/p/new.webp").put(bytes(10), img));
  });
  test(`組織なし(${uid}): ここトレ！(photo_*)の領域は従来どおり使える`, async () => {
    const db = env.authenticatedContext(uid).firestore();
    await assertSucceeds(db.doc(`photo_users/${uid}`).set({ displayName: "x" }));
    await assertSucceeds(db.doc(`photo_users/${uid}`).get());
    await assertSucceeds(db.doc("photo_spots/s1").set({ postedBy: uid, title: "t" }));
    const st = env.authenticatedContext(uid).storage();
    await assertSucceeds(st.ref("photo_spots/s1/a.webp").put(bytes(10), img));
    await assertSucceeds(st.ref(`photo_quick_memos/${uid}/a.webp`).put(bytes(10), img));
  });
}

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
test("組織あり: pins/field_notes の同組織の正常操作は従来どおり", async () => {
  const a = env.authenticatedContext("alice").firestore();
  await assertSucceeds(a.doc("pins/np").set({ organizationId: "orgA", category: "記者", title: "t" }));
  await assertSucceeds(a.doc("pins/np").get());
  await assertSucceeds(a.doc("field_notes/n1").set({ organizationId: "orgA", text: "x" }));
  await assertSucceeds(env.authenticatedContext("admin").firestore().doc("pins/np").get());
  await assertFails(env.authenticatedContext("bob").firestore().doc("pins/np").get());
});
test("組織あり: Storage ― ピン作成前の写真アップロード(Firestoreにpinが無い)・読取・削除が通る", async () => {
  const st = env.authenticatedContext("alice").storage();
  await assertSucceeds(st.ref("pins/brandNewPin/photos/1-a.webp").put(bytes(10), img));
  await assertSucceeds(st.ref("pins/brandNewPin/drawings/1-a.pdf").put(bytes(10), { contentType: "application/pdf" }));
  await assertSucceeds(st.ref("pins/site_records/tmp1/1-a.webp").put(bytes(10), img)); // 現場一次情報(fieldNotes)
  await assertSucceeds(st.ref("dispatch_records/newRec/general/1-a.webp").put(bytes(10), img));
  await assertSucceeds(st.ref("pins/brandNewPin/photos/1-a.webp").getDownloadURL());
  await assertSucceeds(st.ref("pins/brandNewPin/photos/1-a.webp").delete());
});
test("組織あり: Storage spot_reports/{orgId} は自組織のパスのみ", async () => {
  const a = env.authenticatedContext("alice").storage();
  await assertSucceeds(a.ref("spot_reports/orgA/pin1/1-a.webp").put(bytes(10), img));
  await assertSucceeds(a.ref("spot_reports/orgA/pin1/1-a.webp").getDownloadURL());
  await assertFails(a.ref("spot_reports/orgB/pin1/1-a.webp").put(bytes(10), img));
  const b = env.authenticatedContext("bob").storage();
  await assertFails(b.ref("spot_reports/orgA/pin1/1-a.webp").getDownloadURL());
  await assertFails(env.unauthenticatedContext().storage().ref("spot_reports/orgA/pin1/1-a.webp").getDownloadURL());
});
