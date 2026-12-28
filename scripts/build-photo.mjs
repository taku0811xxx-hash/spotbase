// 「ここトレ！」(NEXT_PUBLIC_APP_MODE=photo) の Capacitor/iOS 向け静的書き出しビルド。
//
// next.config.ts はSpotBase本体(サーバー機能あり)向けの設定を常に置いておきたいため、
// このスクリプトが next.config.photo.ts を一時的に next.config.ts へ差し替えてビルドし、
// 終了後(成功・失敗問わず)に必ず元へ戻す。
//
// また `output: 'export'` は以下と共存できないため、ビルド中だけ一時退避する:
//   - app/api/**            (Firebase Admin SDK 等を使うサーバー専用 Route Handler)
//   - app/pin/[pinId]       (generateStaticParams 未実装の動的ルート)
//   - app/dispatch/[id]     (同上)
// これらはSpotBase本体専用の画面/APIであり、「ここトレ！」では使用しない。
import { readFile, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { withStaging } from "./photo-staging.mjs";
import { writeMissingRouteManifests } from "./photo-web-manifest.mjs";

// ビルド中だけ退避するもの。pro専用の画面・API・素材を足すときは、この一覧に1行追加する。
const excluded = [
  "app/api",
  "app/pin",
  "app/dispatch",
  "app/admin",
  "app/tools",
  "app/lp", // pro専用のランディングページ
  "app/privacy", // pro専用(LPのお問い合わせ用)
  "app/survey", // pro専用のアンケート
  "public/lp", // LPの画像(photoの配布物に含めない)
];

// iOS(cap sync)時だけ package.json の dependencies から外すプラグイン。
// バックグラウンド位置情報追跡はSpotBase本体(pro)の出動記録専用で、「ここトレ！」の
// iOSバイナリには含めない(App Store審査 Guideline 2.3.1(a) 対応)。
// package.json自体はpro側で必要なため、sync中だけ書き換えて必ず元に戻す。
const PHOTO_IOS_EXCLUDED_PLUGINS = ["@capacitor-community/background-geolocation"];

// app/ 配下にリネームして残すと(例: app/api.excluded)Next.jsがそれも1つのルートセグメントとして
// 扱ってしまうため、app/ の外の一時ディレクトリ(photo-staging.mjs の STAGING_DIR)へ完全に退避する。
let packageJsonBackup = null;
let child = null;
let interrupted = null;

function run(cmd, args) {
  if (interrupted) return Promise.reject(new Error(`${interrupted} で中断しました`));
  return new Promise((resolve, reject) => {
    // 中断時に孫プロセスまで止められるよう、別のプロセスグループにする
    child = spawn(cmd, args, { stdio: ["ignore", "inherit", "inherit"], env: process.env, detached: true });
    child.on("error", reject);
    child.on("close", (code) => {
      child = null;
      if (code === 0 && !interrupted) resolve();
      else reject(new Error(interrupted ? `${interrupted} で中断しました` : `${cmd} ${args.join(" ")} が終了コード ${code} で失敗しました`));
    });
  });
}

// 中断はビルドを止めるだけにして、復元は通常の終了の流れで1回行う(ビルド中に戻さない)
function interrupt(reason) {
  interrupted ??= reason;
  if (!child) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    // すでに終了している
  }
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => interrupt(signal));
process.on("uncaughtException", (err) => {
  console.error(err);
  interrupt("例外");
  process.exitCode = 1;
});

// --web: Web版(サーバー描画。出力は .next)。付けなければ iOS 用の静的書き出し(出力は out/)
const web = process.argv.includes("--web");

async function build(staging) {
  if (web && process.argv.includes("--sync")) throw new Error("--web と --sync は同時に指定できません");
  process.env.NEXT_PUBLIC_APP_MODE = "photo";

  // next.config.ts を退避し、next.config.photo.ts の内容を next.config.ts として使う
  await staging.swapConfig(web ? "next.config.photo-web.ts" : "next.config.photo.ts");
  for (const target of excluded) {
    await staging.moveAside(target);
  }

  try {
    await run("npx", ["next", "build", "--webpack"]);
    if (web) {
      // Vercel だけで失敗する欠けを埋める(理由は photo-web-manifest.mjs)
      for (const route of await writeMissingRouteManifests(".next/server/app")) {
        console.log(`[build-photo] 空のマニフェストを追加: ${route}`);
      }
    }
    if (process.argv.includes("--sync")) {
      await syncIosWithoutExcludedPlugins();
    }
  } finally {
    if (packageJsonBackup !== null) {
      await writeFile("package.json", packageJsonBackup);
      packageJsonBackup = null;
    }
  }
}

// package.jsonから除外プラグインを一時的に外して `cap sync ios` を実行し、終了後に復元する。
// (Capacitor CLIはpackage.jsonのdependenciesからプラグインを検出し、ios/App/CapApp-SPM/Package.swift
// を再生成するため、外した状態でsyncすれば iOS側の依存・バイナリから完全に消える)
async function syncIosWithoutExcludedPlugins() {
  const original = await readFile("package.json", "utf8");
  const pkg = JSON.parse(original);
  for (const name of PHOTO_IOS_EXCLUDED_PLUGINS) {
    delete pkg.dependencies?.[name];
    delete pkg.devDependencies?.[name];
  }
  packageJsonBackup = original;
  await writeFile("package.json", JSON.stringify(pkg, null, 2) + "\n");
  await run("npx", ["cap", "sync", "ios"]);
}

try {
  await withStaging(".", excluded, build);
  if (interrupted) process.exitCode = 1;
} catch (err) {
  process.exitCode = 1;
  console.error(`[build-photo] ビルド失敗: ${err.message}`);
}
