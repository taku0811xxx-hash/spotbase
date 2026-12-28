import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { writeMissingRouteManifests } from "../../scripts/photo-web-manifest.mjs";

test("一覧にあるのに無いマニフェストだけを書き足す", async (t) => {
  const app = await mkdtemp(path.join(tmpdir(), "photo-web-"));
  t.after(() => rm(app, { recursive: true, force: true }));

  const route = async (name, files, existing) => {
    const dir = path.join(app, name);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "route.js.nft.json"), JSON.stringify({ version: 1, files }));
    if (existing) await writeFile(path.join(dir, "route_client-reference-manifest.js"), existing);
    return path.join(dir, "route_client-reference-manifest.js");
  };
  const missing = await route("sitemap.xml", ["route_client-reference-manifest.js"]);
  const kept = await route("kept", ["route_client-reference-manifest.js"], "original");
  const unlisted = await route("favicon.ico", []);

  assert.deepEqual(await writeMissingRouteManifests(app), ["/sitemap.xml/route"]);
  assert.match(await readFile(missing, "utf8"), /__RSC_MANIFEST\["\/sitemap\.xml\/route"\]=\{/);
  assert.equal(await readFile(kept, "utf8"), "original");
  await assert.rejects(readFile(unlisted), { code: "ENOENT" });
});
