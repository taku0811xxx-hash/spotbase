// LP用の画面を、Firebase エミュレータとダミーデータで撮り直す(本番には接続しない)。
//
// 実行: npm run lp:shots   (Java と Google Chrome が必要。npm run test:rules と同時に走らせない)
// 出力: public/lp/*.webp と og.jpg。元のPNGはメモリ上だけで、リポジトリに残さない。
//
// 登場する会社・人物・作品・記録はすべて架空。ピンは公開の公園に置く。
// 撮り直したら、必ず全画像を目で確認すること。
import { spawn } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { mkdirSync, statSync } from "node:fs";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { computeSiteStats } from "../lib/recordModel.ts";
import { TYPE_FIELDS_VERSION } from "../lib/recordKinds.ts";

const PROJECT = process.env.GCLOUD_PROJECT ?? "";
if (!PROJECT.startsWith("demo-") || !process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error("エミュレータ外では実行しません。npm run lp:shots を使ってください。");
  process.exit(1);
}

const PORT = 3123;
const BASE = `http://localhost:${PORT}`;
const OUT = "public/lp";
const ORG = "demo-org";
const PASSWORD = "demo-shots-password";
const DAY = 86_400_000;
const now = Date.now();
const ymd = (daysAgo) => new Date(now - daysAgo * DAY).toISOString().slice(0, 10);

// ---- ダミーデータ ----
initializeApp({ projectId: PROJECT });
const db = getFirestore();
const USERS = [
  ["admin", "管理者A", "プロデューサー", "admin", ORG],
  ["director", "ディレクターB", "ディレクター", "member", ORG],
  ["camera", "カメラマンC", "カメラマン", "member", ORG],
  ["other", "別会社の管理者", "制作", "admin", "demo-other"],
];
for (const [uid, name, category, accessLevel, organizationId] of USERS) {
  const email = `${uid}@demo.example.com`;
  await getAuth().createUser({ uid, email, password: PASSWORD, emailVerified: true });
  await db.doc(`users/${uid}`).set({ name, email, organizationId, organizationName: "デモ制作会社", category, accessLevel, createdAt: new Date() });
}

// [id, 名前, 緯度, 経度](公開の公園とその周辺。名前は架空)
const SITES = [
  ["s1", "デモ公園A 中央ひろば", 35.6412, 139.8606],
  ["s2", "デモ公園B 噴水まえ", 35.6736, 139.7559],
  ["s3", "デモ公園A 西口ひろば", 35.6405, 139.8578],
  ["s4", "デモ公園A 芝生エリア", 35.6424, 139.8634],
  ["s5", "デモ公園B 花だん横", 35.6749, 139.7572],
  ["s6", "デモ公園C 池のほとり", 35.7148, 139.7737],
  ["s7", "デモ公園C 正面ひろば", 35.7160, 139.7720],
  ["s8", "デモ公園D 展望ひろば", 35.6717, 139.6949],
  ["s9", "デモ公園E 運動ひろば", 35.6266, 139.6616],
  ["s10", "デモ公園F 並木道", 35.7640, 139.6290],
];
for (const [id, name, lat, lng] of SITES) {
  await db.doc(`pins/${id}`).set({
    name, address: "確認用の架空の住所", lat, lng, parkingInfo: "", shootingSpots: "", ipTransmissionInfo: "",
    fpuInfo: "", hazards: "", photoPaths: [], parkingPhotoPaths: [], shootingPhotoPaths: [], hazardPhotoPaths: [],
    organizationId: ORG, category: "ディレクター", recordedBy: "ディレクターB", recordedAt: new Date(),
  });
}

const PRODUCTIONS = [["p1", "あさの情報便(架空)", "relay"], ["p2", "ドラマ「灯りの坂道」(架空)", "drama"], ["p3", "夕暮れロケ便(架空)", "location"]];
for (const [id, name, kind] of PRODUCTIONS) {
  await db.doc(`productions/${id}`).set({ organizationId: ORG, name, kind, secret: false, defaultSecret: false,
    disabled: false, mergedInto: null, createdBy: "admin", createdAt: new Date() });
}

const records = [
  ["r1", "s1", "director", "ディレクターB", "ディレクター", "p1", "relay", 20,
    { cautions: "午前中は散歩の人が多い。ケーブルは必ず養生する。", parking: "西側の有料駐車場。高さ2.1mまで。", power: "屋外電源なし。小型発電機を持参。" },
    { lineType: "LiveU", relayPoint: "ひろばの北側", radio: "良好。昼は少し混む。" }],
  ["r2", "s1", "camera", "カメラマンC", "カメラマン", "p1", "relay", 20,
    { nearMiss: "雨のあと、石段で足をすべらせかけた。", comms: "携帯回線は良好。" }, { generator: "小型1台で足りた" }],
  ["r3", "s1", "director", "ディレクターB", "ディレクター", "p3", "location", 96,
    { permit: "撮影は事前の届け出が必要。", logistics: "コンビニは徒歩5分。トイレは南口そば。" }, { meetingPoint: "南口の案内板まえ" }],
];
const docs = [];
for (const [id, siteId, uid, name, job, productionId, kind, daysAgo, common, typeFields] of records) {
  const data = { organizationId: ORG, siteId, authorUid: uid, authorName: name, authorJobType: job, productionId,
    productionName: PRODUCTIONS.find((p) => p[0] === productionId)[1], kind, visitDate: ymd(daysAgo), visibility: "org",
    common, typeFields, typeFieldsVersion: TYPE_FIELDS_VERSION, photos: [], drawings: [],
    contacts: id === "r1" ? [{ name: "管理事務所の担当(架空)", role: "撮影の窓口", phone: "", email: "", memo: "" }] : [],
    createdAt: new Date(now - daysAgo * DAY), updatedAt: new Date(now - daysAgo * DAY), deletedAt: null };
  docs.push(data);
  await db.doc(`visit_records/${id}`).set(data);
}
await db.doc("site_stats/s1").set({ organizationId: ORG, ...computeSiteStats(docs) });

const section = (text, daysAgo) => ({
  text, status: "confirmed", version: 1, confirmedBy: "director", confirmedByName: "ディレクターB",
  confirmedAt: now - daysAgo * DAY, verifiedBy: "director", verifiedByName: "ディレクターB",
  lastVerifiedAt: now - daysAgo * DAY, sourceRecordIds: [], sourceWithdrawn: false,
});
await db.doc("site_info/s1").set({ organizationId: ORG, siteId: "s1", createdBy: "director", createdAt: now, sections: {
  cautions: section("午前中は散歩の人が多い。ケーブルは必ず養生する。", 15),
  nearMiss: section("雨のあと、石段がすべりやすい。", 15),
  parking: section("西側の有料駐車場(高さ2.1mまで)。", 400),
  power: section("屋外電源なし。小型発電機を持参。", 15),
  comms: section("携帯回線は良好。昼は少し混む。", 15),
  permit: section("撮影は事前の届け出が必要。", 430),
  logistics: section("コンビニは徒歩5分。トイレは南口そば。", 90),
} });
// AIの案は、AIを呼ばずに直接入れる
const proposal = (text, note = "") => ({ text, sourceRecordIds: ["r1"], latestVisitDate: ymd(20), note });
await db.doc("site_proposals/s2").set({ organizationId: ORG, siteId: "s2", materialHash: "demo", generatedAt: now,
  generatedByName: "ディレクターB", sections: {
    cautions: proposal("昼休みの時間帯は人通りが増える。三脚は通路をさけて置く。"),
    parking: proposal("地下の有料駐車場を利用。大型車は事前に相談する。", "以前は「路上で待機できた」"),
    power: proposal("屋外電源は使えない。バッテリーを多めに用意する。"),
  } });

// ---- アプリを起動(エミュレータだけに向ける) ----
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const server = spawn("node_modules/.bin/next", ["dev", "--webpack", "-p", String(PORT)], {
  stdio: ["ignore", "ignore", "inherit"], detached: true, // 自分のプロセスグループだけを止める
  env: {
    ...process.env,
    NEXT_PUBLIC_APP_MODE: "pro", NEXT_PUBLIC_FIREBASE_EMULATORS: "1",
    NEXT_PUBLIC_FIREBASE_API_KEY: "demo-key", NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJECT, NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "1", NEXT_PUBLIC_FIREBASE_APP_ID: "demo-app",
    FIREBASE_PROJECT_ID: PROJECT, FIREBASE_CLIENT_EMAIL: `demo@${PROJECT}.iam.gserviceaccount.com`,
    FIREBASE_PRIVATE_KEY: privateKey, ANTHROPIC_API_KEY: "", CONTACT_ADMIN_ORG_ID: ORG, CONTACT_FORM_ENABLED: "true", SURVEY_ENABLED: process.env.SURVEY_E2E === "1" ? "true" : "",
  },
});

// 自分のアプリ・エミュレータ・地図の配信元以外への通信は止める
const ALLOWED = /^(localhost|127\.0\.0\.1|([a-c]\.)?tile\.openstreetmap\.org|cyberjapandata\.gsi\.go\.jp|unpkg\.com)$/;
let browser;

async function open(viewport, { scale = 2, mobile = false, login = "director" } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, hasTouch: mobile, isMobile: mobile, locale: "ja-JP", reducedMotion: "reduce" }); // 表示の動きは止めて撮る
  await context.route("**/*", (route) => (ALLOWED.test(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  if (login) {
    await page.goto(`${BASE}/login`);
    await page.waitForLoadState("networkidle");
    await page.fill('input[type="email"]', `${login}@demo.example.com`);
    await page.fill('input[type="password"]', PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL(`${BASE}/`);
  }
  // 開発サーバーの表示は写さない
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  return page;
}

const settle = (page, ms = 2500) => page.waitForTimeout(ms);
const visible = (page, selector) => page.locator(selector).filter({ visible: true }).first();

// 一覧から場所を選んで詳細を開く
async function openSite(page, shortName) {
  await visible(page, 'button:has-text("現場一覧")').click();
  await visible(page, `button:has-text("${shortName}")`).click();
  await visible(page, `button[aria-label="${shortName}の詳細を開く"]`).click();
  await page.getByText("過去の対応履歴").filter({ visible: true }).first().waitFor();
  await settle(page);
}

async function save(buffer, name, width, limitKb) {
  for (const quality of [82, 72, 62, 52]) {
    await sharp(buffer).resize({ width, withoutEnlargement: true }).webp({ quality }).toFile(`${OUT}/${name}.webp`);
    if (statSync(`${OUT}/${name}.webp`).size <= limitKb * 1024) break;
  }
  const kb = Math.round(statSync(`${OUT}/${name}.webp`).size / 1024);
  console.log(`${name}.webp ${kb}KB`);
  if (kb > limitKb) throw new Error(`${name} が ${limitKb}KB を超えています`);
}

// 2枚の画面の切り抜きを横に並べる(780x600 の2倍)
async function pair(left, right, name, height = 1160) {
  const fit = (b) => sharp(b).resize({ width: 740, height, fit: "cover", position: "top" }).toBuffer();
  const canvas = await sharp({ create: { width: 1560, height: height + 40, channels: 3, background: "#EAE4D8" } })
    .composite([{ input: await fit(left), left: 27, top: 20 }, { input: await fit(right), left: 793, top: 20 }])
    .png().toBuffer();
  await save(canvas, name, 1560, 200);
}

try {
  for (let i = 0; ; i++) {
    try { await fetch(`${BASE}/login`); break; } catch (err) { if (i > 120) throw err; await new Promise((r) => setTimeout(r, 1000)); }
  }
  mkdirSync(OUT, { recursive: true });
  browser = await chromium.launch({ channel: "chrome" });

  // (1) 地図とピンのまとまり
  let page = await open({ width: 1200, height: 750 });
  await settle(page, 6000);
  await save(await page.screenshot(), "map", 1560, 200);

  // ヒーロー(PC): 地図と、注意事項が開いた現場情報パネル
  page = await open({ width: 1440, height: 900 });
  await openSite(page, "中央ひろば");
  await settle(page, 4000);
  const hero = await page.screenshot();
  await save(hero, "hero-pc", 1920, 300);
  await sharp(hero).resize({ width: 1200, height: 630, fit: "cover", position: "left top" }).jpeg({ quality: 82 }).toFile(`${OUT}/og.jpg`);

  // (2) 7項目と状態バッジ
  page = await open({ width: 1100, height: 1900 });
  await openSite(page, "中央ひろば");
  const card = (label) => page.locator("section").filter({ has: page.locator(`h3:text-is("${label}")`), visible: true }).last();
  // 指定した項目を先頭にして、縦長に切り抜く(固定のタブに隠れないよう余白を空けて送る)
  const column = async (target, height = 1160) => {
    await target.evaluate((el) => { el.style.scrollMarginTop = "64px"; el.scrollIntoView({ block: "start" }); });
    await settle(page, 800);
    const box = await target.boundingBox();
    const width = box.width + 16;
    return page.screenshot({ clip: { x: box.x - 8, y: box.y - 8, width, height: width * (height / 740) } });
  };
  await pair(await column(card("注意事項"), 1440), await column(card("電源"), 1440), "site-info", 1440);

  // (3) 記録フォーム(種別で項目が切り替わった状態)と、過去の対応履歴
  // 詳細を開いて撮る(タイトル行だけだと短く、切り抜きがずれる)
  for (const id of ["r1", "r2"]) await visible(page, `#record-${id} button:has-text("詳細")`).click();
  await visible(page, "#record-r2 >> text=ヒヤリハット").waitFor();
  const timelineShot = await column(page.getByRole("heading", { name: "過去の対応履歴" }).filter({ visible: true }).first());
  await visible(page, 'button:has-text("この場所に記録を追加")').click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "中継", exact: true }).click();
  await dialog.getByLabel("番組・作品").selectOption("p1");
  await page.addStyleTag({ content: '[role="dialog"]{max-width:420px!important}' });
  await page.setViewportSize({ width: 1100, height: 690 });
  await dialog.getByLabel("回線の種類(FPU・LiveU・衛星・有線)").fill("LiveU");
  await dialog.getByLabel("中継ポイント").fill("ひろばの北側");
  await dialog.getByLabel("電波状況").fill("良好。昼は少し混む。");
  await dialog.getByRole("heading", { name: "中継の項目" }).evaluate((el) => el.scrollIntoView({ block: "start" }));
  await settle(page, 1000);
  await pair(await dialog.screenshot(), timelineShot, "record");

  // (4) AI要約の案と確定
  page = await open({ width: 1100, height: 1500 });
  await openSite(page, "噴水まえ");
  const ai = await column(card("注意事項"));
  await pair(ai, await column(card("駐車場")), "ai-proposal");

  // (5) スマホの記録フォーム(ヒーロー)
  page = await open({ width: 390, height: 844 }, { mobile: true });
  await settle(page, 3000);
  await visible(page, 'button[aria-label="現場記録を追加"]').click();
  const m = page.getByRole("dialog");
  await m.getByLabel("場所を検索").fill("中央ひろば");
  await m.getByRole("button", { name: /中央ひろば/ }).first().click();
  await m.getByRole("button", { name: "中継", exact: true }).click();
  await m.getByLabel("番組・作品").selectOption("p1");
  await settle(page);
  await save(await page.screenshot(), "hero-sp", 600, 300);

  // お問い合わせの通し確認(送信 → 保存 → 運営者だけが一覧を読める)
  page = await open({ width: 1200, height: 900 }, { scale: 1, login: null });
  await page.goto(`${BASE}/lp`);
  await page.waitForLoadState("networkidle");
  await page.fill('input[name="name"]', "テスト送信者");
  await page.fill('input[name="company"]', "テスト会社");
  await page.fill('input[name="email"]', "sender@example.com");
  await page.fill('textarea[name="message"]', "<b>テキストとして保存される</b>");
  await page.check('input[name="agreed"]');
  await page.waitForTimeout(3500);
  await page.click('button:has-text("送信する")');
  await page.getByText("送信しました。").waitFor();
  const saved = (await db.collection("contact_inquiries").get()).docs.map((d) => d.data());
  if (saved.length !== 1 || Object.keys(saved[0]).sort().join() !== "company,createdAt,email,message,name,status,subject") {
    throw new Error("お問い合わせの保存内容が想定と違います");
  }
  const again = await page.request.post(`${BASE}/api/contact`, { data: { name: "a", company: "b", email: "sender@example.com", subject: "その他", message: "c", agreed: true, elapsedMs: 5000 } });
  const trap = await page.request.post(`${BASE}/api/contact`, { data: { website: "x" } });
  if (again.status() !== 429 || trap.status() !== 200 || (await db.collection("contact_inquiries").get()).size !== 1) {
    throw new Error(`濫用対策の確認に失敗しました: ${again.status()} ${trap.status()}`);
  }
  for (const [login, expected] of [["admin", "テスト会社"], ["other", "運営者の管理者のみ"], ["director", "管理者のみ実行できます"]]) {
    const admin = await open({ width: 1200, height: 900 }, { scale: 1, login });
    await admin.goto(`${BASE}/admin/inquiries`);
    await admin.getByText(expected).first().waitFor();
    console.log(`一覧の権限(${login}): OK`);
  }
  console.log("お問い合わせの通し確認: OK");
  // アンケートの通し確認(SURVEY_E2E=1 のときだけ。SURVEY_SHOTS にフォルダを指定すると画面を保存する)
  if (process.env.SURVEY_E2E === "1") {
    const dir = process.env.SURVEY_SHOTS;
    const shot = async (p, name) => { if (dir) await p.screenshot({ path: `${dir}/${name}.png`, fullPage: true }); };
    const send = async (p) => {
      await p.waitForTimeout(5500);
      await p.click('button:has-text("送信する")');
      await p.getByText("ご回答ありがとうございました。").waitFor();
    };
    // 古い版の画面のまま送信すると、再読み込みを促す(サーバーが409を返した場合を再現する)
    page = await open({ width: 390, height: 844 }, { scale: 1, mobile: true, login: null });
    await page.route("**/api/survey", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "アンケートが更新されました。ページを再読み込みしてください" }) }));
    await page.goto(`${BASE}/survey`);
    await page.waitForLoadState("networkidle");
    await page.getByLabel("記者", { exact: true }).check();
    await page.getByLabel("11〜50件").check();
    await page.waitForTimeout(5500);
    await page.click('button:has-text("送信する")');
    await page.getByText("アンケートが更新されました。ページを再読み込みしてから").waitFor();
    await page.getByRole("button", { name: "再読み込みする" }).waitFor();
    await shot(page, "sp-stale");
    const form = async (width, mobile) => {
      page = await open({ width, height: mobile ? 844 : 900 }, { scale: 1, mobile, login: null });
      await page.goto(`${BASE}/survey`);
      await page.waitForLoadState("networkidle");
    };
    const nextSlot = () => page.waitForTimeout(10_000); // 同じ送信元の連続送信の制限(10秒)を空ける
    // (a) 必須2問だけ。質問は最初から全部出ている
    await form(1440, false);
    await shot(page, "pc-intro");
    // 共有の見え方: PC(1280px)は右のパネル、スマホ(390px)は本文の中。開始・回答中・完了の3画面を撮る
    for (const [w, mobile] of [[1280, false], [390, true]]) {
      const p = await open({ width: w, height: mobile ? 844 : 900 }, { scale: 1, mobile, login: null });
      await p.addInitScript(() => Object.defineProperty(navigator, "share", { value: async () => {}, configurable: true }));
      await p.goto(`${BASE}/survey`);
      await p.waitForLoadState("networkidle");
      await p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
      const name = mobile ? "share-sp" : "share-pc";
      const heading = p.getByRole("heading", { name: "このアンケートを知り合いに送る" });
      const buttons = async () => (await p.locator('button:visible:has-text("リンクをコピー"), button:visible:has-text("共有する"), a:visible:has-text("LINEで送る")').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height))));
      const check = async (label, expectVisible, lead) => {
        const n = await heading.count();
        if (n !== (expectVisible ? 1 : 0)) throw new Error(`${label}(${w}px): 共有エリアの数が想定と違います(${n})`);
        if (!expectVisible) return console.log(`${label}(${w}px): 共有エリアなし`);
        await p.getByText(lead).filter({ visible: true }).waitFor();
        const hs = await buttons();
        if (hs.length !== 3 || hs.some((h) => h < 48 || h > 56)) throw new Error(`${label}(${w}px): ボタンの大きさが想定と違います(${hs})`);
        // 見出しと説明文の、実際の行の分かれ方。区切り(<wbr>)以外で折り返していないこと
        const wraps = await p.locator('section:visible > h2, section:visible > h2 + p').evaluateAll((els) => els.map((el) => {
          const lines = [], parts = [...el.querySelector("span").childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent);
          let top = null, at = 0;
          const starts = new Set(parts.map((t) => { const s = at; at += t.length; return s; }));
          const bad = [];
          let i = 0;
          for (const node of el.querySelector("span").childNodes) {
            for (let k = 0; node.nodeType === 3 && k < node.textContent.length; k++, i++) {
              const range = document.createRange();
              range.setStart(node, k);
              range.setEnd(node, k + 1);
              const y = Math.round(range.getBoundingClientRect().top);
              if (top === null || y > top + 4) {
                if (!starts.has(i)) bad.push(i);
                lines.push("");
                top = y;
              }
              lines[lines.length - 1] += node.textContent[k];
            }
          }
          return { text: lines.join(" / "), bad: bad.length };
        }));
        for (const l of wraps) console.log(`  改行(${label}, ${w}px): ${l.text}`);
        if (wraps.length !== 2 || wraps.some((l) => l.bad)) throw new Error(`${label}(${w}px): 文節の途中で折り返しています`);
        const box = await heading.boundingBox();
        const main = await p.locator("main").boundingBox();
        console.log(`${label}(${w}px): 見出し x=${Math.round(box.x)} y=${Math.round(box.y)} / ボタン ${hs.join(",")} / 本文 x=${Math.round(main.x)} 幅=${Math.round(main.width)}`);
        if (!mobile) {
          if (box.x < main.x + main.width || box.x + 200 > w) throw new Error("パネルが本文の右にありません");
          if (Math.abs(main.x + main.width / 2 - w / 2) > 8 || Math.round(main.width) !== 760) throw new Error("本文が中央の760pxではありません");
        } else if (box.x < 0 || box.x + 200 > w) throw new Error("共有エリアが画面からはみ出しています");
      };
      await check("開始画面", true, "周りの制作・放送関係の方にも、よろしければ送ってください");
      if (dir) await p.screenshot({ path: `${dir}/${name}-start.png`, fullPage: mobile });
      await p.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.__copied = t; } }, configurable: true }));
      await p.getByRole("button", { name: "リンクをコピー", exact: true }).click();
      await p.getByText("✓ コピーしました").filter({ visible: true }).waitFor();
      if (await p.evaluate(() => window.__copied) !== "https://spotbase.jp/survey") throw new Error("開始画面でコピーしたURLが想定と違います");
      await p.getByText("✓ コピーしました").filter({ visible: true }).waitFor({ state: "hidden", timeout: 4000 });
      await p.getByLabel("記者", { exact: true }).check();
      await p.getByLabel("11〜50件").check();
      await p.getByLabel("企画・リサーチ").check();
      await p.getByLabel("企画・リサーチ").scrollIntoViewIfNeeded();
      if (mobile) await check("回答中", false);
      else {
        // PCのパネルは、スクロールしても画面内に残る
        await p.evaluate(() => window.scrollTo(0, 600));
        await check("回答中", true, "周りの制作・放送関係の方にも、よろしければ送ってください");
        const top = (await heading.boundingBox()).y;
        if (top < 0 || top > 200) throw new Error("パネルがスクロールで画面から外れました");
      }
      if (dir) await p.screenshot({ path: `${dir}/${name}-answering.png` }); // 回答中は、いま見えている範囲(PCは、スクロールしたパネルの位置が分かる)
      await send(p);
      await check("完了画面", true, "ご協力ありがとうございました。周りの方にも、よろしければ共有してください");
      await p.evaluate(() => window.scrollTo(0, 0));
      if (dir) await p.screenshot({ path: `${dir}/${name}-done.png`, fullPage: true });
      await p.getByRole("button", { name: "共有する" }).waitFor();
      await p.getByRole("button", { name: "リンクをコピー", exact: true }).click();
      await p.getByText("✓ コピーしました").filter({ visible: true }).waitFor();
      await p.waitForTimeout(10_000); // 同じ送信元の連続送信の制限(10秒)を空ける
    }
    await page.getByLabel("記者", { exact: true }).check();
    await page.getByLabel("11〜50件").check();
    await send(page);
    // 完了画面の共有: クリップボードが使えなくてもコピーできる。表示は2秒で戻る
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
      document.addEventListener("copy", () => { window.__copied = document.activeElement?.value; });
    });
    await page.getByText("ご協力ありがとうございました。周りの方にも、よろしければ共有してください").filter({ visible: true }).waitFor();
    if (await page.getByRole("heading", { name: "このアンケートを知り合いに送る" }).count() !== 1) throw new Error("完了画面の共有エリアが1つではありません");
    await page.getByRole("button", { name: "リンクをコピー", exact: true }).click();
    await page.getByText("✓ コピーしました").waitFor();
    if (await page.evaluate(() => window.__copied) !== "https://spotbase.jp/survey") throw new Error("コピーしたURLが想定と違います");
    await page.getByText("✓ コピーしました").waitFor({ state: "hidden", timeout: 4000 });
    const line = await page.getByRole("link", { name: "LINEで送る" }).getAttribute("href");
    if (!line.startsWith("https://line.me/R/msg/text/?") || !decodeURIComponent(line).endsWith("\nhttps://spotbase.jp/survey")) throw new Error("LINEのリンクが想定と違います");
    await shot(page, "pc-share");
    await nextSlot();
    // (b) 全項目。段階は2つまで、排他の選択肢
    await form(1440, false);
    await page.getByLabel("ディレクター", { exact: true }).check();
    await page.getByLabel("51〜200件").check();
    const picked = (id) => page.locator(`input[name="${id}"]:checked`).count();
    await page.getByLabel("企画・リサーチ").check();
    await page.getByLabel("ロケハン・事前準備").check();
    await page.getByLabel("納品・放送・公開").check();
    if (!await page.getByLabel("現場での取材・撮影").isDisabled()) throw new Error("4つ目が選べます");
    await page.getByLabel("納品・放送・公開").uncheck();
    if (await page.getByLabel("現場での取材・撮影").isDisabled()) throw new Error("選択を外しても再選択できません");
    await page.getByLabel("納品・放送・公開").check();
    await shot(page, "pc-max");
    await page.getByLabel("その他・特にない").check();
    if (await picked("s1") !== 1) throw new Error("「その他・特にない」でほかが外れていません");
    await page.getByLabel("移動・現場への到着").check();
    if (await picked("s1") !== 1 || await page.getByLabel("その他・特にない").isChecked()) throw new Error("「その他・特にない」が外れていません");
    await page.getByLabel("企画・リサーチ").check();
    await page.locator('textarea[name="s2"]').fill("<b>テキストとして保存される</b>\n2行目");
    await page.getByLabel("LINE", { exact: true }).check();
    await page.getByLabel("特になし", { exact: true }).check();
    if (await picked("s3") !== 1) throw new Error("「特になし」でほかが外れていません");
    await page.getByLabel("LINE", { exact: true }).check();
    await page.getByLabel("紙", { exact: true }).check();
    if (await picked("s3") !== 2) throw new Error("「特になし」が外れていません");
    await page.locator('textarea[name="s4"]').fill("電源が足りなかった");
    await page.locator('textarea[name="s5"]').fill("報告書を自動で作りたい");
    await page.locator('input[name="interview"]').nth(1).check();
    if (await page.locator('input[name="contact"]').count()) throw new Error("面談「いいえ」で連絡先欄が出ています");
    await shot(page, "pc-full");
    await send(page);
    await shot(page, "pc-done");
    await nextSlot();
    // (c) 面談「はい」+連絡先(スマホ幅)
    await form(390, true);
    await page.getByLabel("管理職", { exact: true }).check();
    await page.getByLabel("201件以上").check();
    await page.locator('input[name="interview"]').first().check();
    await page.locator('input[name="contact"]').fill("survey@example.com");
    await shot(page, "sp-interview");
    await send(page);
    await nextSlot();
    // (d) 0件(スマホ幅)
    await form(390, true);
    await page.getByRole("radio", { name: "編集", exact: true }).check();
    await page.getByLabel("0件(現場に出ない)").check();
    await send(page);
    await shot(page, "sp-done");

    const sorted = (await db.collection("survey_responses").get()).docs.sort((a, b) => a.data().createdAt - b.data().createdAt);
    const shareDocs = sorted.slice(0, 2);
    const rs = sorted.map((d) => d.data()).slice(2); // 先頭の2件は、共有の見え方の確認(PCとスマホ)の回答
    const [a, b, c, d] = rs;
    if (rs.length !== 4 || rs.some((r) => r.version !== 8 || "audience" in r) || JSON.stringify(a.answers) === "{}" || Object.keys(a.answers).sort().join() !== "q2,q3"
      || b.answers.s1.join() !== "企画・リサーチ,移動・現場への到着" || b.answers.s3.join() !== "LINE,紙" || b.answers.s2 !== "<b>テキストとして保存される</b>\n2行目"
      || b.answers.interview !== "いいえ" || "contact" in b || c.contact !== "survey@example.com" || c.answers.interview !== "はい" || d.answers.q3 !== "0件(現場に出ない)"
      || b.expireAt?.toMillis?.() !== b.createdAt + 365 * 86_400_000) {
      throw new Error("アンケートの保存内容が想定と違います");
    }
    const post = (data) => page.request.post(`${BASE}/api/survey`, { data });
    const good = { version: 8, answers: { q2: "編集", q3: "わからない", interview: "はい", contact: "survey@example.com" }, elapsedMs: 6000 };
    const other = { ...good.answers, contact: "x2@example.com" };
    const statuses = [await post(good), await post({ website: "x" }), await post({ ...good, elapsedMs: 100 }),
      await post({ ...good, answers: { ...other, q2: "社長" } }), await post({ ...good, answers: { ...other, s1: ["企画・リサーチ", "移動・現場への到着", "現場での取材・撮影", "編集"] } }),
      await post({ ...good, version: 7 })].map((r) => r.status());
    if (statuses.join() !== "429,200,429,400,400,409" || (await db.collection("survey_responses").get()).size !== 6) { // 6件 = 共有の確認の2件 + 上の4件
      throw new Error(`アンケートの濫用対策の確認に失敗しました: ${statuses}`);
    }
    const limits = (await db.collection("contact_rate_limits").get()).docs.map((d) => d.id).filter((id) => id.startsWith("survey-"));
    if (limits.some((id) => /\d+\.\d+|@/.test(id))) throw new Error("カウンタの記録が想定と違います");
    // 版4の回答と、定義を削除した版(版1は version なし、版7)の回答
    await db.collection("survey_responses").add({ answers: { work: ["報道"], role: "カメラマン" }, email: "old@example.com", createdAt: Date.now() - DAY });
    // 共有の見え方の確認で送った2件は、以降の件数の確認に混ぜない
    for (const doc of shareDocs) await doc.ref.delete();
    await db.collection("survey_responses").add({ version: 4, audience: "manager", answers: { q1: "テレビ局", q2: "管理職・決済に関わる立場", q3: "〜10件", m1: "許可の期限切れに気づかなかった" }, createdAt: Date.now() - DAY });
    await db.collection("survey_responses").add({ version: 7, audience: "field", answers: { q1: "制作会社", q2: "ディレクター", use_reason: "スマホで見られることが決め手" }, createdAt: Date.now() - DAY });
    // 回答を返すのは、運営者の組織の管理者だけ
    await getAuth().createUser({ uid: "photo-only", email: "photo-only@demo.example.com", password: PASSWORD, emailVerified: true }); // users なし(ここトレ!の会員)
    const token = async (name) => (await (await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: `${name}@demo.example.com`, password: PASSWORD, returnSecureToken: true }),
    })).json()).idToken;
    for (const [who, status] of [[null, 401], ["director", 403], ["other", 403], ["photo-only", 403], ["admin", 200]]) {
      const res = await fetch(`${BASE}/api/admin/surveys`, { headers: who ? { Authorization: `Bearer ${await token(who)}` } : {} });
      const body = await res.json();
      if (res.status !== status || (status === 200) !== Array.isArray(body.responses)) throw new Error(`回答の取得の権限が想定と違います: ${who} ${res.status}`);
      console.log(`回答API(${who ?? "未ログイン"}): ${res.status}`);
    }
    // 閲覧画面: そのページでログインする
    for (const [who, width] of [["admin", 1440], ["admin", 390], ["other", 1440], ["photo-only", 390], ["director", 390]]) {
      const view = await open({ width, height: 844 }, { scale: 1, login: null });
      await view.goto(`${BASE}/admin/surveys`);
      await view.waitForLoadState("networkidle");
      const size = width > 400 ? "pc" : "sp";
      await shot(view, `${size}-login-${who}`);
      await view.fill('input[type="email"]', `${who}@demo.example.com`);
      if (who === "admin") {
        await view.fill('input[type="password"]', "wrong-password");
        await view.click('button:has-text("ログイン")');
        await view.getByText("IDまたはパスワードが正しくありません").waitFor();
      }
      await view.fill('input[type="password"]', PASSWORD);
      await view.click('button[type="submit"]');
      if (who === "admin") {
        await view.getByText("表示中 4 件").waitFor();
        await view.getByRole("list", { name: "面談を希望した人" }).getByText("survey@example.com").waitFor();
        await view.getByRole("heading", { name: /困りやすい段階/ }).waitFor();
        await shot(view, `${size}-admin`);
        // 面談の希望「はい」だけ → 回答者ごとに、目立つ印と連絡先(コピーのボタン)
        await view.getByLabel("面談の希望").selectOption("yes");
        await view.getByText("表示中 1 件").waitFor();
        await view.getByRole("tab", { name: "回答者ごと" }).click();
        await view.getByRole("article").getByText("面談の希望あり").waitFor();
        await view.getByText("survey@example.com").waitFor();
        await view.getByRole("button", { name: "コピー" }).waitFor();
        await shot(view, `${size}-admin-person`);
        await view.getByRole("button", { name: "条件をリセット" }).click();
        await view.getByText("表示中 4 件").waitFor();
        // キーワードは自由記述だけが対象(HTMLとして解釈されず、テキストのまま出る)
        await view.getByLabel("キーワード").fill("太字");
        await view.getByText("表示中 0 件").waitFor();
        await view.getByLabel("キーワード").fill("テキストとして");
        await view.getByText("表示中 1 件").waitFor();
        if (await view.locator("main b").count()) throw new Error("回答がHTMLとして解釈されています");
        await view.getByRole("button", { name: "条件をリセット" }).click();
        await view.locator("label", { hasText: /^役割/ }).locator("select").selectOption("管理職");
        await view.getByText("表示中 1 件").waitFor();
        await view.getByRole("button", { name: "条件をリセット" }).click();
        // 版を切り替えると、その版の設問で表示する(版ごとに混ぜない)
        await view.getByLabel("版").selectOption("4");
        await view.getByRole("tab", { name: "設問ごと" }).click();
        await view.getByRole("heading", { name: /B1 現場の運用で/ }).waitFor();
        await view.getByText("許可の期限切れに気づかなかった").waitFor();
        await view.getByLabel("回答者").selectOption("manager");
        await view.getByText("表示中 1 件").waitFor();
        await shot(view, `${size}-admin-v4`);
        await view.getByRole("tab", { name: "回答者ごと" }).click();
        await view.getByRole("article").getByText("決済管理者").waitFor();
        await view.getByRole("button", { name: "条件をリセット" }).click();
        // 定義を削除した版は「定義なし」で、落ちずに表示する
        await view.getByLabel("版").selectOption("7");
        await view.getByText("版7は設問の定義なし").waitFor();
        await view.getByText("スマホで見られることが決め手").waitFor();
        await view.getByRole("tab", { name: "設問ごと" }).click();
        await view.getByRole("heading", { name: /use_reason/ }).waitFor();
        await shot(view, `${size}-admin-undefined`);
        await view.getByLabel("版").selectOption("1");
        await view.getByRole("tab", { name: "回答者ごと" }).click();
        await view.getByText("old@example.com").waitFor();
        await view.getByRole("button", { name: "アカウントを切り替える" }).click();
        await view.getByRole("button", { name: "ログイン", exact: true }).waitFor();
        if (await view.getByText("old@example.com").count()) throw new Error("切り替えの後に回答が残っています");
      } else {
        await view.getByText("このアカウントには閲覧の権限がありません").waitFor();
        if (await view.getByText("招待を待っています").count()) throw new Error("招待の画面が重なっています");
        await shot(view, `${size}-denied-${who}`);
        await view.getByText(`${who}@demo.example.com でログインしています`).waitFor();
        await view.getByRole("button", { name: "別のアカウントでログインする" }).click();
        await view.getByRole("button", { name: "ログイン", exact: true }).waitFor();
        // そのまま(再読み込みせず)権限のあるアカウントに切り替えて、閲覧できる
        await view.fill('input[type="email"]', "admin@demo.example.com");
        await view.fill('input[type="password"]', PASSWORD);
        await view.click('button[type="submit"]');
        await view.getByText("表示中 4 件").waitFor();
      }
      if (new URL(view.url()).pathname !== "/admin/surveys") throw new Error("ページが移動しました");
      console.log(`閲覧画面(${who}, ${width}px): OK`);
    }
    // 回答の削除: 確認ダイアログ → 削除。記録は回答IDと日時だけ。権限のない人は削除できない
    const before = (await db.collection("survey_responses").get()).size;
    const victim = (await db.collection("survey_responses").where("contact", "==", "survey@example.com").get()).docs[0];
    for (const who of [null, "director", "other", "photo-only"]) {
      const res = await fetch(`${BASE}/api/admin/surveys/${victim.id}`, { method: "DELETE", headers: who ? { Authorization: `Bearer ${await token(who)}` } : {} });
      if (res.status !== (who ? 403 : 401)) throw new Error(`削除APIの権限が想定と違います: ${who} ${res.status}`);
    }
    if ((await db.collection("survey_responses").get()).size !== before) throw new Error("権限のない削除で回答が消えました");
    const del = await open({ width: 1440, height: 900 }, { scale: 1, login: null });
    await del.goto(`${BASE}/admin/surveys`);
    await del.fill('input[type="email"]', "admin@demo.example.com");
    await del.fill('input[type="password"]', PASSWORD);
    await del.click('button[type="submit"]');
    await del.getByText("表示中 4 件").waitFor();
    await del.getByRole("tab", { name: "回答者ごと" }).click();
    await del.getByRole("button", { name: "この回答を削除" }).first().click();
    await del.getByText("元に戻せません").waitFor();
    await shot(del, "pc-delete-dialog");
    await del.getByRole("button", { name: "戻る" }).click();
    if ((await db.collection("survey_responses").get()).size !== before) throw new Error("確認で戻ったのに回答が消えました");
    await del.getByRole("button", { name: "この回答を削除" }).first().click();
    await del.getByRole("button", { name: "削除する" }).click();
    await del.getByText("表示中 3 件").waitFor();
    const left = await db.collection("survey_responses").get();
    const logs = (await db.collection("survey_deletions").get()).docs.map((d) => d.data());
    if (left.size !== before - 1 || logs.length !== 1 || Object.keys(logs[0]).sort().join() !== "deletedAt,responseId" || JSON.stringify(logs).includes("@")) {
      throw new Error("削除の記録が想定と違います");
    }
    const again = await fetch(`${BASE}/api/admin/surveys/${logs[0].responseId}`, { method: "DELETE", headers: { Authorization: `Bearer ${await token("admin")}` } });
    if (again.status !== 404) throw new Error(`削除済みのIDの扱いが想定と違います: ${again.status}`);
    console.log("回答の削除: OK");
    console.log("アンケートの通し確認: OK");
  }
} finally {
  await browser?.close();
  process.kill(-server.pid, "SIGTERM");
}
process.exit(0);
