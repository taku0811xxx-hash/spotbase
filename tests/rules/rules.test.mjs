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
    await db.doc("users/bob").set({ organizationId: "orgB", category: "記者", accessLevel: "member" });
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
