// AI要約と場所の統合を確認するためのリアルなテストデータを投入する(期待値: docs/seed-realistic-expected.md)。
//
// 使い方:
//   確認のみ(接続しない): node scripts/seed-realistic.mjs
//   投入:                 SEED_PASSWORD='<8文字以上>' node scripts/seed-realistic.mjs --execute
//
// 投入先は .env.local の Firebase プロジェクト。--execute は、テスト用の組織(seed-org-a / seed-org-b)の
// 場所・記録・作品・統計・現場情報・ファイルを削除してから投入する(アカウントは削除しない)。
// ほかの組織と photo_* には触れない。削除は delete-seed-data.mjs。パスワードは出力しない。
import { readFileSync } from "node:fs";
import { buildSeed } from "./seed-realistic-data.mjs";
import { SEED_CONTENT_COLLECTIONS, SEED_ORG_IDS, isSeedDocument, unmarkedUsers } from "./seed-marks.mjs";

const execute = process.argv.includes("--execute");
const { users, docs } = buildSeed();
const of = (name) => docs.filter(([c]) => c === name);

console.log(execute ? "投入します" : "ドライラン(接続も書き込みもしません。投入は --execute)");
console.log("アカウント:", users.map((u) => `${u.email}(${u.name})`).join(", "));
console.log(`先に削除するもの(${SEED_ORG_IDS.join(" / ")} だけ): ${SEED_CONTENT_COLLECTIONS.join(", ")} と orgs/<組織>/sites/ のファイル`);
console.log("作成するドキュメント:", docs.reduce((m, [c]) => ({ ...m, [c]: (m[c] ?? 0) + 1 }), {}));
console.log("\n作品:");
for (const [, id, p] of of("productions")) console.log(`  ${p.organizationId} ${p.name}${p.secret ? " [秘匿]" : ""}`);
console.log("\n場所と記録:");
for (const [, id, pin] of of("pins")) {
  const records = of("visit_records").filter(([, , x]) => x.siteId === id);
  console.log(`  ${pin.organizationId} ${pin.name} (${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}) 記録${records.length}件`);
  for (const [, , x] of records) {
    const marks = [x.visibility === "secret" && "秘匿", x.contacts.length && "連絡先", x.schedule && "スケジュール"].filter(Boolean);
    console.log(`    ${x.visitDate} ${x.authorName}(${x.authorJobType}) ${x.kind} ${marks.join("・")}`);
  }
  const info = of("site_info").find(([, siteId]) => siteId === id)?.[2];
  for (const [key, s] of Object.entries(info?.sections ?? {})) {
    console.log(`    確定: ${key}(最終確認 ${new Date(s.lastVerifiedAt).toISOString().slice(0, 10)})`);
  }
}
if (!execute) process.exit(0);

const password = process.env.SEED_PASSWORD ?? "";
if (password.length < 8) {
  console.error("環境変数 SEED_PASSWORD に8文字以上のパスワードを指定してください");
  process.exit(1);
}
for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
  if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
}
const { initializeApp, cert } = await import("firebase-admin/app");
const { getAuth } = await import("firebase-admin/auth");
const { getFirestore } = await import("firebase-admin/firestore");
const { getStorage } = await import("firebase-admin/storage");
initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
  }),
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
});
const db = getFirestore();

// テスト用の組織に印の無いアカウントがあれば、何も変えずに終了する
const orgUsers = (await db.collection("users").where("organizationId", "in", SEED_ORG_IDS).get()).docs.map((d) => d.data());
if (unmarkedUsers(orgUsers).length > 0) {
  console.error("テスト用の組織に、印の無いアカウントがあります。何も変更しません。");
  process.exit(1);
}

for (const u of users) {
  const account = { email: u.email, password, displayName: u.name, emailVerified: true };
  try {
    await getAuth().updateUser(u.uid, account);
  } catch (err) {
    if (err.code !== "auth/user-not-found") throw err;
    await getAuth().createUser({ uid: u.uid, ...account });
  }
}

const writer = db.bulkWriter();
let removed = 0;
for (const name of SEED_CONTENT_COLLECTIONS) {
  const snap = await db.collection(name).where("organizationId", "in", SEED_ORG_IDS).get();
  for (const d of snap.docs.filter((d) => isSeedDocument(name, d.data()))) {
    writer.delete(d.ref);
    removed++;
  }
}
await writer.close();
for (const orgId of SEED_ORG_IDS) {
  await getStorage().bucket().deleteFiles({ prefix: `orgs/${orgId}/sites/` });
}
console.log(`\n古いテストデータを削除しました(ドキュメント ${removed}件)`);

for (const [col, id, data] of docs) await db.collection(col).doc(id).set(data);
console.log("投入が終わりました");
