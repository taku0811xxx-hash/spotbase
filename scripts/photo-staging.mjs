// build:photo の退避・復元・二重起動防止。ファイルを消さないことを最優先にする。
import { existsSync, readdirSync, statSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { cp, mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";

export const STAGING_DIR = ".build-photo-tmp";
export const LOCK_FILE = ".build-photo.lock";
export const CONFIG = "next.config.ts";
export const CONFIG_BACKUP = "next.config.ts.spotbase-bak";

const stagedName = (target) => target.replace(/[\\/[\]]/g, "_");

// ファイル(ディレクトリなら中の全ファイル)の相対パス
function listFiles(target) {
  if (!statSync(target).isDirectory()) return [""];
  return readdirSync(target, { recursive: true }).map(String).filter((f) => !statSync(path.join(target, f)).isDirectory());
}

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
}

// ロックを取り、解放する関数を返す。生きているプロセスのロックがあれば例外。
export function acquireLock(root, pid = process.pid) {
  const file = path.join(root, LOCK_FILE);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(file, String(pid), { flag: "wx" });
      return () => unlinkSync(file);
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
      const owner = Number(readFileSync(file, "utf8"));
      if (isAlive(owner)) {
        throw new Error(`別の build:photo が実行中です(PID ${owner})。終わってから実行してください。`);
      }
      unlinkSync(file); // 持ち主がいない古いロック
    }
  }
  throw new Error(`ロックを取得できませんでした: ${file}`);
}

// 前回の退避が残っていたら、何も消さずに中断する
export function assertNoLeftover(root, targets) {
  const left = [STAGING_DIR, CONFIG_BACKUP].filter((p) => existsSync(path.join(root, p)));
  if (left.length === 0) return;
  const steps = targets
    .filter((t) => existsSync(path.join(root, STAGING_DIR, stagedName(t))))
    .map((t) => `  mv "${STAGING_DIR}/${stagedName(t)}" "${t}"   # ${t} が既にある場合は、中身を比べてから`);
  if (left.includes(CONFIG_BACKUP)) steps.push(`  mv "${CONFIG_BACKUP}" "${CONFIG}"`);
  throw new Error([
    `前回の退避が残っています(${left.join(", ")})。何も削除せずに中断します。`,
    "復元の手順(リポジトリの直下で):",
    ...steps,
    `  戻し終えて ${STAGING_DIR} が空になったら: rmdir ${STAGING_DIR}`,
    "  git status で、削除や package.json の意図しない変更がないことを確認してください。",
  ].join("\n"));
}

export function createStaging(root) {
  const moved = [];
  const at = (p) => path.join(root, p);
  return {
    async moveAside(target) {
      if (!existsSync(at(target))) return;
      const dest = path.join(STAGING_DIR, stagedName(target));
      const files = listFiles(at(target));
      await mkdir(at(STAGING_DIR), { recursive: true });
      if (existsSync(at(dest))) throw new Error(`退避先が重複しています: ${dest}`);
      await rename(at(target), at(dest));
      moved.push({ target, dest, files });
    },
    // next.config.ts を退避して photo 用に差し替える
    async swapConfig(source) {
      await rename(at(CONFIG), at(CONFIG_BACKUP));
      await cp(at(source), at(CONFIG));
    },
    // 戻して、全ファイルがあることを確認できたら退避フォルダを消す。問題があれば一覧を返し、何も消さない。
    async restore() {
      const problems = [];
      if (existsSync(at(CONFIG_BACKUP))) {
        try {
          await rm(at(CONFIG), { force: true });
          await rename(at(CONFIG_BACKUP), at(CONFIG));
        } catch (err) {
          problems.push(`${CONFIG}: ${err.message}`);
        }
      }
      for (const { target, dest, files } of [...moved].reverse()) {
        try {
          if (existsSync(at(dest))) {
            if (existsSync(at(target))) throw new Error("元の場所に別のものがあるため戻せません");
            await mkdir(path.dirname(at(target)), { recursive: true });
            await rename(at(dest), at(target));
          }
          const missing = files.filter((f) => !existsSync(path.join(at(target), f)));
          if (missing.length > 0) throw new Error(`ファイルが足りません: ${missing.join(", ")}`);
        } catch (err) {
          problems.push(`${target}: ${err.message}`);
        }
      }
      if (problems.length === 0 && existsSync(at(STAGING_DIR))) {
        if (readdirSync(at(STAGING_DIR)).length > 0) problems.push(`${STAGING_DIR} に覚えのないファイルがあります`);
        else await rm(at(STAGING_DIR), { recursive: true });
      }
      return problems;
    },
  };
}

// work がどう終わっても復元する。復元を確認できなければロック以外を残して例外にする。
export async function withStaging(root, targets, work) {
  const release = acquireLock(root);
  try {
    assertNoLeftover(root, targets);
    const staging = createStaging(root);
    let problems = [];
    try {
      await work(staging);
    } finally {
      problems = await staging.restore();
      if (problems.length > 0) {
        console.error(`[build-photo] 復元を確認できません。${STAGING_DIR} は削除していません:\n  ${problems.join("\n  ")}`);
      }
    }
    if (problems.length > 0) throw new Error("退避したファイルの復元に失敗しました");
  } finally {
    release();
  }
}
