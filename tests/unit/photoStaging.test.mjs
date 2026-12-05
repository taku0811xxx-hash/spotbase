// build:photo の退避・復元・ロック。一時ディレクトリで確認する。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { acquireLock, LOCK_FILE, STAGING_DIR, withStaging } from "../../scripts/photo-staging.mjs";

const TARGETS = ["app/api", "public/lp", "app/none"];
const FILES = ["app/api/a/[id]/route.ts", "public/lp/x.png", "next.config.ts", "next.config.photo.ts"];

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), "staging-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const f of FILES) {
    mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    writeFileSync(path.join(root, f), f);
  }
  return root;
}
const intact = (root) => {
  for (const f of FILES) assert.equal(readFileSync(path.join(root, f), "utf8"), f, f);
  assert.equal(existsSync(path.join(root, STAGING_DIR)), false);
  assert.equal(existsSync(path.join(root, LOCK_FILE)), false);
};
const moveAll = async (s) => {
  await s.swapConfig("next.config.photo.ts");
  for (const t of TARGETS) await s.moveAside(t);
};

test("退避して、終わったら元に戻る", async (t) => {
  const root = fixture(t);
  await withStaging(root, TARGETS, async (s) => {
    await moveAll(s);
    assert.equal(existsSync(path.join(root, "app/api")), false);
    assert.equal(readFileSync(path.join(root, "next.config.ts"), "utf8"), "next.config.photo.ts");
  });
  intact(root);
});
test("途中で例外が出ても戻る", async (t) => {
  const root = fixture(t);
  await assert.rejects(withStaging(root, TARGETS, async (s) => {
    await moveAll(s);
    throw new Error("build failed");
  }), /build failed/);
  intact(root);
});
test("前回の退避が残っていれば、何も消さずに中断する", async (t) => {
  const root = fixture(t);
  const left = path.join(root, STAGING_DIR, "app_api", "only-copy.ts");
  mkdirSync(path.dirname(left), { recursive: true });
  writeFileSync(left, "x");
  let ran = false;
  await assert.rejects(withStaging(root, TARGETS, async () => { ran = true; }), /前回の退避が残っています[\s\S]*mv /);
  assert.equal(ran, false);
  assert.equal(readFileSync(left, "utf8"), "x");
  assert.equal(existsSync(path.join(root, LOCK_FILE)), false);
});
test("戻せないときは退避フォルダを残して失敗する", async (t) => {
  const root = fixture(t);
  t.mock.method(console, "error", () => {});
  await assert.rejects(withStaging(root, TARGETS, async (s) => {
    await moveAll(s);
    mkdirSync(path.join(root, "app/api"), { recursive: true }); // 別の何かが同じ場所を作った
  }), /復元に失敗/);
  assert.equal(existsSync(path.join(root, STAGING_DIR, "app_api", "a", "[id]", "route.ts")), true);
  assert.equal(readFileSync(path.join(root, "public/lp/x.png"), "utf8"), "public/lp/x.png");
});
test("ロック: 生きているプロセスがあれば起動しない。持ち主がいなければ無視する", (t) => {
  const root = fixture(t);
  const release = acquireLock(root);
  assert.throws(() => acquireLock(root), /実行中/);
  release();
  writeFileSync(path.join(root, LOCK_FILE), "999999999");
  acquireLock(root)();
  assert.equal(existsSync(path.join(root, LOCK_FILE)), false);
});
