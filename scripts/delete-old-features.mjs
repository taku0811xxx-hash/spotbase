// 廃止した旧機能のデータ(field_notes / field_records / activity_logs / spot_reports)と、
// 旧AI要約(pins の aiProposal.content.pinSummary)を削除する。
//
// 使い方:
//   確認(読み取りだけ。件数と対象を表示):      node scripts/delete-old-features.mjs
//   テスト用の組織の分だけ削除:                 node scripts/delete-old-features.mjs --execute
//   印の無い組織の分も削除(組織IDを指定):       node scripts/delete-old-features.mjs --execute --org=<組織ID>
//
// 接続先は .env.local の Firebase プロジェクト。テスト用の組織(seed-marks.mjs)以外のデータは、
// 実データの可能性があるので、--org で指定した組織だけを削除する(複数指定可)。
// photo_* / dispatch_records / site_annotations と Storage のファイルには触れない。
import { readFileSync } from "node:fs";
import { initializeApp, cert } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { isSeedOrg } from "./seed-marks.mjs";

const OLD_COLLECTIONS = ["field_notes", "field_records", "activity_logs", "spot_reports"];
const SUMMARY_FIELD = "aiProposal.content.pinSummary";

const execute = process.argv.includes("--execute");
const extraOrgs = process.argv.filter((a) => a.startsWith("--org=")).map((a) => a.slice(6)).filter(Boolean);
const isTarget = (organizationId) => isSeedOrg(organizationId) || extraOrgs.includes(organizationId);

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
});
const db = getFirestore();

const found = []; // { ref, organizationId, action: "delete" | "clearSummary" }
for (const name of OLD_COLLECTIONS) {
  for (const d of (await db.collection(name).get()).docs) {
    found.push({ ref: d.ref, organizationId: d.get("organizationId"), action: "delete" });
  }
}
for (const d of (await db.collection("pins").get()).docs) {
  if (d.get(SUMMARY_FIELD) !== undefined) {
    found.push({ ref: d.ref, organizationId: d.get("organizationId"), action: "clearSummary" });
  }
}

const targets = found.filter((f) => isTarget(f.organizationId));
const others = found.filter((f) => !isTarget(f.organizationId));
const show = (list) => {
  for (const f of list) {
    console.log(`  ${f.action === "delete" ? "削除" : "旧AI要約の欄を削除"} ${f.ref.path} (組織: ${f.organizationId ?? "なし"})`);
  }
};

console.log(execute ? "削除します" : "確認のみ(何も削除しません。削除は --execute)");
console.log(`削除の対象 ${targets.length}件:`);
show(targets);
console.log(`対象外(投入の印がなく、実データの可能性があるもの) ${others.length}件:`);
show(others);
if (!execute) process.exit(0);

const writer = db.bulkWriter();
for (const f of targets) {
  if (f.action === "delete") writer.delete(f.ref);
  else writer.update(f.ref, { [SUMMARY_FIELD]: FieldValue.delete() });
}
await writer.close();
console.log("削除が終わりました");
