// 記録機能の確認用データ(テスト用の2組織・複数の職種・7種別の記録・秘匿の記録)を投入する。
//
// 使い方:
//   確認のみ(接続しない): node scripts/seed-records-test.mjs
//   投入:                 SEED_PASSWORD='<8文字以上>' node scripts/seed-records-test.mjs --execute
//
// 投入先は .env.local の Firebase プロジェクト。作るIDはすべて "seed" で始まり、再実行すると同じものを上書きする。
// ここトレ！(photo_*)と、"seed" で始まらないデータには触れない。パスワードは出力しない。
import { readFileSync } from "node:fs";
import { computeSiteStats } from "../lib/recordModel.ts";
import { COMMON_FIELDS, RECORD_KINDS, TYPE_FIELDS, TYPE_FIELDS_VERSION } from "../lib/recordKinds.ts";
import { SEED_EMAIL_DOMAIN, SEED_ORG_IDS } from "./seed-marks.mjs";

const execute = process.argv.includes("--execute");
const email = (id) => `${id}${SEED_EMAIL_DOMAIN}`;

const ORGS = [
  { id: SEED_ORG_IDS[0], name: "テスト放送A", center: [35.6586, 139.7454],
    users: [["admin", "A管理者", "プロデューサー", "admin"], ["director", "A佐藤", "ディレクター"],
      ["camera", "A鈴木", "カメラマン"], ["audio", "A高橋", "音声"]],
    places: ["テスト中央公園", "テスト市民会館", "テスト河川敷"] },
  { id: SEED_ORG_IDS[1], name: "テスト制作B", center: [34.7025, 135.4959],
    users: [["admin", "B管理者", "制作", "admin"], ["director", "B田中", "ディレクター"]],
    places: ["テスト駅前広場", "テスト旧倉庫"] },
];

function build() {
  const users = [], docs = [], photos = [];
  for (const org of ORGS) {
    const uidOf = (key) => `${org.id}-${key}`;
    for (const [key, name, job, access = "member"] of org.users) {
      users.push({ uid: uidOf(key), name, email: email(uidOf(key)) });
      docs.push(["users", uidOf(key), { name, email: email(uidOf(key)), organizationId: org.id,
        organizationName: org.name, category: job, accessLevel: access, createdAt: new Date() }]);
    }
    const sites = org.places.map((name, i) => {
      const id = `${org.id}-site${i + 1}`;
      docs.push(["pins", id, { name, address: `${org.name}の確認用の場所 ${i + 1}`,
        lat: org.center[0] + i * 0.004, lng: org.center[1] + i * 0.004,
        parkingInfo: "", shootingSpots: "", ipTransmissionInfo: "", fpuInfo: "",
        hazards: "足元に段差があります(テストデータ)", photoPaths: [], parkingPhotoPaths: [],
        shootingPhotoPaths: [], hazardPhotoPaths: [], organizationId: org.id,
        category: org.users[1][2], recordedBy: org.users[1][1], recordedAt: new Date() }]);
      return id;
    });
    const productions = RECORD_KINDS.map((k) => {
      const id = `${org.id}-prod-${k.id}`;
      const data = { organizationId: org.id, name: `${org.name} ${k.label}の番組`, kind: k.id,
        secret: false, defaultSecret: k.id === "drama", disabled: false, mergedInto: null,
        createdBy: uidOf("admin"), createdAt: new Date() };
      docs.push(["productions", id, data]);
      return { id, ...data };
    });

    const members = org.users.filter(([key]) => key !== "admin");
    // 秘匿作品(作成者と管理者だけが見える)
    const [secretKey, , ] = members[0];
    const secretProduction = { organizationId: org.id, name: `${org.name} 秘匿作品`, kind: "drama", secret: true,
      defaultSecret: true, disabled: false, mergedInto: null, createdBy: uidOf(secretKey), createdAt: new Date() };
    docs.push(["productions", `${org.id}-prod-secret`, secretProduction]);
    const records = [];
    const add = (n, siteId, kind, authorIndex, date, visibility, withPhoto) => {
      const [key, name, job] = members[authorIndex % members.length];
      const id = `${org.id}-rec${String(n).padStart(2, "0")}`;
      const production = visibility === "secret" && authorIndex % members.length === 0
        ? { id: `${org.id}-prod-secret`, name: secretProduction.name }
        : productions.find((p) => p.id.endsWith(`-${kind}`));
      const mark = visibility === "secret" ? "【秘匿】" : "";
      const path = `orgs/${org.id}/sites/${siteId}/records/${uidOf(key)}/${id}/seed.png`;
      if (withPhoto) photos.push(path);
      const data = {
        organizationId: org.id, siteId, authorUid: uidOf(key), authorName: name, authorJobType: job,
        productionId: production.id, productionName: production.name, kind, visitDate: date, visibility,
        common: Object.fromEntries(COMMON_FIELDS.map((f) => [f.key, `${mark}${f.label}の記入例(${name})`])),
        typeFields: Object.fromEntries(TYPE_FIELDS[kind].map((f) => [f.key, `${mark}${f.label}の記入例`])),
        typeFieldsVersion: TYPE_FIELDS_VERSION,
        photos: withPhoto ? [{ path, caption: `${mark}確認用の写真` }] : [], drawings: [],
        createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
      };
      records.push(data);
      docs.push(["visit_records", id, data]);
    };
    // 7種別。site1 に集める。1件目と2件目は同じ作品・同じ日(1つの訪問にまとまる)
    RECORD_KINDS.forEach((k, i) => add(i + 1, sites[0], k.id, i, `2026-0${i + 1}-10`, "org", i === 0));
    add(8, sites[0], "news", 1, "2026-01-10", "org", false);
    add(9, sites[0], "drama", 0, "2026-09-20", "secret", true); // 公開もある場所の秘匿
    add(10, sites[1], "film", 1, "2026-10-05", "secret", true); // 秘匿だけの場所
    for (const siteId of sites) {
      const own = records.filter((r) => r.siteId === siteId);
      if (own.length) docs.push(["site_stats", siteId, { organizationId: org.id, ...computeSiteStats(own) }]);
    }
  }
  return { users, docs, photos };
}

const { users, docs, photos } = build();
const counts = docs.reduce((m, [c]) => ({ ...m, [c]: (m[c] ?? 0) + 1 }), {});
console.log(execute ? "投入します" : "ドライラン(何も書き込みません。投入は --execute)");
console.log("アカウント:", users.map((u) => `${u.email}(${u.name})`).join(", "));
console.log("ドキュメント:", counts, "/ 写真:", photos.length, "件");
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

for (const u of users) {
  const account = { email: u.email, password, displayName: u.name, emailVerified: true };
  try {
    await getAuth().updateUser(u.uid, account);
  } catch (err) {
    if (err.code !== "auth/user-not-found") throw err;
    await getAuth().createUser({ uid: u.uid, ...account });
  }
}
const db = getFirestore();
for (const [col, id, data] of docs) await db.collection(col).doc(id).set(data);
// 1x1 の PNG
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");
for (const path of photos) {
  await getStorage().bucket().file(path).save(png, { contentType: "image/png", resumable: false });
}
console.log("投入が終わりました");
