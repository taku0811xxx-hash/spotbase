// 【読み取り専用】バックアップ対象(/api/admin/backup の ORG_SCOPED_COLLECTIONS)の11コレクションについて、
// organizationId が無い・空のドキュメントの件数と、先頭5件のドキュメントIDを表示する。
// このスクリプトは Firestore に対して .get() しか呼ばない(set / update / delete / add / batch は使わない)。
// 取得するフィールドも organizationId のみ(select)で、他の中身は読み出さない。
//
// 実行: node scripts/check-org-id.mjs
// 必要な環境変数(.env.local から自動読み込み): FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY
// 注意: 接続先は .env.local の Firebase プロジェクト(本番の場合は本番)。実行前に確認すること。

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// .env.local を簡易パースして環境変数に読み込む
function loadEnvLocal() {
  const envPath = path.join(__dirname, "..", ".env.local");
  let text;
  try {
    text = readFileSync(envPath, "utf-8");
  } catch {
    console.error(`.env.local が見つかりません: ${envPath}`);
    process.exit(1);
  }
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

// /api/admin/backup の ORG_SCOPED_COLLECTIONS と同じ一覧(変更するときは両方揃えること)
const COLLECTIONS = [
  "users",
  "pins",
  "dispatch_records",
  "field_records",
  "spot_reports",
  "activity_logs",
  "incidents",
  "field_notes",
  "user_locations",
  "location_histories",
  "site_annotations", "org_settings", "pin_revisions", "productions", "visit_records", "record_revisions", "site_stats", "site_info", "site_info_revisions", "site_proposals", "ai_usage_logs",
];
// site_overview_cache は含めない: サーバーだけが書く派生データ(取り直せるキャッシュ)で、
// バックアップ対象でもないため。

async function main() {
  loadEnvLocal();

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!projectId || !clientEmail || !privateKey) {
    console.error(
      ".env.local に FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY を設定してください"
    );
    process.exit(1);
  }

  initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
  const db = getFirestore();

  console.log(`📋 organizationId 欠落チェック(読み取り専用 / project: ${projectId})\n`);

  let totalMissing = 0;
  for (const name of COLLECTIONS) {
    // organizationId だけを取得する(他フィールドは読み出さない)
    const snap = await db.collection(name).select("organizationId").get();
    const missing = snap.docs.filter((d) => {
      const v = d.get("organizationId");
      return typeof v !== "string" || v.trim() === "";
    });
    totalMissing += missing.length;
    const mark = missing.length === 0 ? "✅" : "⚠️ ";
    console.log(`${mark} ${name}: 全${snap.size}件中 欠落 ${missing.length}件`);
    if (missing.length > 0) {
      console.log(`     先頭5件のID: ${missing.slice(0, 5).map((d) => d.id).join(", ")}`);
    }
  }

  console.log(`\n合計 欠落 ${totalMissing}件(バックアップに含まれないドキュメント)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
