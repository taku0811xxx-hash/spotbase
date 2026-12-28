// Web版(build-photo.mjs --web)のビルド後に、Next.js が作り損ねる空のマニフェストを書き足す。
//
// Next.js 16.3.0 は、*.web.ts の route handler(app/sitemap.xml/route.web.ts など)について、
// route.js.nft.json に route_client-reference-manifest.js を載せるのに、ファイルを作らない
// (マニフェストを作る側が、エントリ名を「…/route.web」として route と認識しないため)。
// ローカルのビルドは通るが、Vercel は一覧のファイルを読むので ENOENT で失敗する。
// 通常の route handler が持つものと同じ、中身が空のマニフェストを書く。
// 欠けているものだけを書くので、Next.js 側が直れば何もしない。
import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const MANIFEST = "route_client-reference-manifest.js";

export async function writeMissingRouteManifests(appOutputDir) {
  const written = [];
  for (const name of await readdir(appOutputDir, { recursive: true })) {
    if (path.basename(name) !== "route.js.nft.json") continue;
    const dir = path.dirname(path.join(appOutputDir, name));
    const { files } = JSON.parse(await readFile(path.join(appOutputDir, name), "utf8"));
    const target = path.join(dir, MANIFEST);
    if (!files.includes(MANIFEST) || existsSync(target)) continue;

    const route = "/" + path.join(path.dirname(name), "route").split(path.sep).join("/");
    const empty = {
      moduleLoading: { prefix: "/_next/" },
      ssrModuleMapping: {},
      edgeSSRModuleMapping: {},
      clientModules: {},
      entryCSSFiles: {},
      rscModuleMapping: {},
      edgeRscModuleMapping: {},
    };
    await writeFile(
      target,
      `globalThis.__RSC_MANIFEST=(globalThis.__RSC_MANIFEST||{});globalThis.__RSC_MANIFEST[${JSON.stringify(route)}]=${JSON.stringify(empty)};`
    );
    written.push(route);
  }
  return written.sort();
}
