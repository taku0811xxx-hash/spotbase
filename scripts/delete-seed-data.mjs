// seed-records-test.mjs で作ったテスト用の組織・アカウント・データ・ファイルを削除する。
//
// 使い方:
//   確認(読み取りだけ。件数と対象を表示): node scripts/delete-seed-data.mjs
//   削除:                                  node scripts/delete-seed-data.mjs --execute
//
// 接続先は .env.local の Firebase プロジェクト。対象は、テスト用の組織(seed-org-a / seed-org-b)の
// ドキュメントとファイル、メールが @seed.example.com のアカウントだけ。テスト中にその組織の画面で
// 作ったデータも含む。ここトレ！(photo_*)には触れない。
// テスト用の組織に印の無いアカウントがある場合は、何も削除せずに終了する。
import { readFileSync } from "node:fs";
import { initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { SEED_ORG_IDS, isSeedDocument, isSeedEmail, unmarkedUsers } from "./seed-marks.mjs";

const execute = process.argv.includes("--execute");
const COLLECTIONS = [
  "pins", "pin_revisions", "visit_records", "record_revisions", "site_stats", "site_info", "site_info_revisions",
  "site_proposals", "ai_usage_logs", "productions", "org_settings", "site_annotations", "site_overview_cache",
  "dispatch_records", "field_records", "spot_reports", "activity_logs", "incidents", "field_notes",
  "user_locations", "location_histories", "invites", "users",
];

for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
  if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
}
initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
  }),
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
});
const db = getFirestore();

const docs = [];
for (const name of COLLECTIONS) {
  const snap = await db.collection(name).where("organizationId", "in", SEED_ORG_IDS).get();
  docs.push(...snap.docs.filter((d) => isSeedDocument(name, d.data())));
}
const orgUsers = docs.filter((d) => d.ref.parent.id === "users").map((d) => ({ uid: d.id, ...d.data() }));

const accounts = [];
let pageToken;
do {
  const page = await getAuth().listUsers(1000, pageToken);
  accounts.push(...page.users.filter((u) => isSeedEmail(u.email)));
  pageToken = page.pageToken;
} while (pageToken);

const files = [];
for (const orgId of SEED_ORG_IDS) {
  const [found] = await getStorage().bucket().getFiles({ prefix: `orgs/${orgId}/` });
  files.push(...found);
}

console.log(execute ? "削除します" : "確認のみ(何も削除しません。削除は --execute)");
console.log(`アカウント ${accounts.length}件:`);
for (const u of accounts) console.log(`  ${u.email} (${u.uid})`);
console.log(`ドキュメント ${docs.length}件:`);
for (const d of docs) console.log(`  ${d.ref.path}`);
console.log(`ファイル ${files.length}件:`);
for (const f of files) console.log(`  ${f.name}`);

const unmarked = unmarkedUsers(orgUsers);
if (unmarked.length > 0) {
  console.error(`テスト用の組織に、印の無いアカウントが ${unmarked.length}件あります(uid: ${unmarked.map((u) => u.uid).join(", ")})。何も削除しません。`);
  process.exit(1);
}
if (!execute) process.exit(0);

for (const f of files) await f.delete({ ignoreNotFound: true });
const writer = db.bulkWriter();
for (const d of docs) writer.delete(d.ref);
await writer.close();
for (const u of accounts) await getAuth().deleteUser(u.uid);
console.log("削除が終わりました");
