// pro の旧パス(pins/ dispatch_records/ spot_reports/)の Storage ファイルを削除する。
// ここトレ！(photo_*)は対象外。Firestore は一切操作しない。
//
//   node scripts/delete-legacy-storage.mjs                          # ドライラン(件数と一覧を表示するだけ)
//   node scripts/delete-legacy-storage.mjs --execute --bucket=<名前>  # 実際に削除(表示されたバケット名の指定が必要)
//
// 必要な環境変数(.env.local から読み込み): FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL /
// FIREBASE_PRIVATE_KEY / NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

export const LEGACY_PREFIXES = ["pins/", "dispatch_records/", "spot_reports/"];
export const isLegacyTarget = (name) =>
  !name.startsWith("photo_") && LEGACY_PREFIXES.some((p) => name.startsWith(p));

function loadEnvLocal() {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".env.local");
  for (const line of readFileSync(file, "utf-8").split("\n")) {
    const t = line.trim();
    const eq = t.indexOf("=");
    if (!t || t.startsWith("#") || eq === -1) continue;
    const key = t.slice(0, eq).trim();
    const value = t.slice(eq + 1).trim().replace(/^(["'])(.*)\1$/, "$2");
    if (!(key in process.env)) process.env[key] = value;
  }
}

async function main() {
  loadEnvLocal();
  const { initializeApp, cert } = await import("firebase-admin/app");
  const { getStorage } = await import("firebase-admin/storage");
  const env = process.env;
  const bucketName = env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (!env.FIREBASE_PROJECT_ID || !env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY || !bucketName) {
    throw new Error(".env.local の設定が足りません");
  }
  initializeApp({
    credential: cert({
      projectId: env.FIREBASE_PROJECT_ID,
      clientEmail: env.FIREBASE_CLIENT_EMAIL,
      privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    }),
  });
  const bucket = getStorage().bucket(bucketName);

  const targets = [];
  for (const prefix of LEGACY_PREFIXES) {
    const [files] = await bucket.getFiles({ prefix });
    const matched = files.filter((f) => isLegacyTarget(f.name));
    console.log(`\n${prefix} : ${matched.length}件`);
    matched.forEach((f) => console.log(`  ${f.name}`));
    targets.push(...matched);
  }
  console.log(`\nバケット: ${bucketName} / 対象の合計: ${targets.length}件`);

  const args = process.argv.slice(2);
  if (!args.includes("--execute")) {
    console.log("ドライランのため、何も削除していません。");
    return;
  }
  if (!args.includes(`--bucket=${bucketName}`)) {
    throw new Error(`削除するには --bucket=${bucketName} も指定してください`);
  }
  let failed = 0;
  for (const f of targets) {
    await f.delete().catch((e) => {
      failed++;
      console.error(`削除失敗: ${f.name}: ${e.message}`);
    });
  }
  console.log(`削除: ${targets.length - failed}件 / 失敗: ${failed}件`);
  if (failed) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
