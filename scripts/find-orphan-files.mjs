// Storage の orgs/ 配下で、データから参照されていないファイルを一覧にする(読み取り専用。削除しない)。
//
// 使い方: node scripts/find-orphan-files.mjs            (全組織)
//         node scripts/find-orphan-files.mjs <組織ID>   (1つの組織)
//
// 接続先は .env.local の Firebase プロジェクト。photo_* のファイルは対象外。
// 「履歴だけ」は、削除済みの記録か変更履歴(*_revisions)だけが参照しているファイル。
import { readFileSync } from "node:fs";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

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

// データ内の "orgs/..." という文字列をすべて参照とみなす(項目名に依存しない)
function collect(value, into) {
  if (typeof value === "string") {
    if (value.startsWith("orgs/")) into.add(value);
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value)) collect(v, into);
  }
}

const live = new Set();
const history = new Set();
for (const col of await getFirestore().listCollections()) {
  if (col.id.startsWith("photo_")) continue;
  for (const d of (await col.get()).docs) {
    const data = d.data();
    collect(data, col.id.endsWith("_revisions") || data.deletedAt ? history : live);
  }
}

const org = process.argv[2];
const [files] = await getStorage().bucket().getFiles({ prefix: org ? `orgs/${org}/` : "orgs/" });
const orphans = files.filter((f) => !live.has(f.name) && !history.has(f.name));
const historyOnly = files.filter((f) => !live.has(f.name) && history.has(f.name));
const show = (title, list) => {
  const bytes = list.reduce((sum, f) => sum + Number(f.metadata.size ?? 0), 0);
  console.log(`${title}: ${list.length}件(${(bytes / 1024 / 1024).toFixed(1)} MB)`);
  for (const f of list) console.log(`  ${f.name}\t${f.metadata.size}\t${f.metadata.timeCreated}`);
};
console.log(`ファイル総数: ${files.length}件`);
show("どこからも参照されていない", orphans);
show("履歴だけが参照している", historyOnly);
