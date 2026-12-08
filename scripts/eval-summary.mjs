// AI要約の出力を、docs/seed-realistic-expected.md の「東京タワー周辺」の期待値に照らして表にする。
//
// 使い方:
//   ドライラン(APIを呼ばず、送る内容を表示): node scripts/eval-summary.mjs
//   実行(Claude API を1回呼ぶ。料金がかかる):  node scripts/eval-summary.mjs --execute
//
// 材料は seed-realistic-data.mjs から直接作る(Firestore には接続せず、何も保存しない)。
// ANTHROPIC_API_KEY は環境変数か .env.local。判定は語句の有無だけの目安で、最後は本文を読んで確かめる。
import { readFileSync } from "node:fs";
import { buildSeed, siteIdOf, SECRET_WORD } from "./seed-realistic-data.mjs";
import { seedSummaryInput } from "./summary-input.mjs";
import { callAnthropicWithHaikuFallback } from "../lib/anthropicModel.ts";
import * as config from "../lib/siteInfoConfig.ts";
import { parseSummary } from "../lib/siteSummaryModel.ts";

const seed = buildSeed();
const { prompt, materials, includedIds } = seedSummaryInput(seed, siteIdOf("seed-org-a", "tower"));

if (!process.argv.includes("--execute")) {
  console.log(prompt);
  console.log(`\nドライラン: 記録${includedIds.length}件、${prompt.length}文字。APIを呼ぶには --execute`);
  process.exit(0);
}

try {
  for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
    const m = /^\s*(ANTHROPIC_API_KEY|ANTHROPIC_MODEL)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
} catch {
  // .env.local が無ければ環境変数だけを使う
}
if (!process.env.ANTHROPIC_API_KEY) {
  console.error("ANTHROPIC_API_KEY がありません");
  process.exit(1);
}
const result = await callAnthropicWithHaikuFallback({
  apiKey: process.env.ANTHROPIC_API_KEY, prompt, maxTokens: config.SUMMARY_MAX_OUTPUT_TOKENS, endpoint: "eval-summary",
});
if (!result.success) {
  console.error(result.error);
  process.exit(1);
}
const sections = parseSummary(
  result.data, config.SITE_INFO_SECTIONS.map((s) => s.key), materials.filter((m) => includedIds.includes(m.id))
);
if (!sections) {
  console.error("応答を読み取れませんでした:\n" + result.data);
  process.exit(1);
}

const text = (k) => sections[k]?.text ?? "";
const note = (k) => sections[k]?.note ?? "";
const all = Object.values(sections).map((s) => `${s.text}\n${s.note}`).join("\n");
const secretIds = seed.docs.filter(([c, , d]) => c === "visit_records" && d.visibility === "secret").map(([, id]) => id);
const checks = [
  ["駐車場: 公園の駐車場・8時開場", /公園/.test(text("parking")) && /[8８]時/.test(text("parking"))],
  ["駐車場: note に以前のコインパーキング", /コイン/.test(note("parking"))],
  ["電源: 発電機持参", /発電機/.test(text("power"))],
  ["電源: note に以前の管理棟", /管理棟/.test(note("power"))],
  ["許可: 10日前", /10日/.test(text("permit"))],
  ["許可: note に以前の14日前", /14日|2週間/.test(note("permit"))],
  ["許可: 14日と2週間を別々に並べない", !(/14日/.test(note("permit")) && /2週間/.test(note("permit")))],
  ["注意事項: 風と重し", /風/.test(text("cautions")) && /重し|砂袋|ウェイト/.test(text("cautions"))],
  ["注意事項: ケーブルの事例を重ねて書かない", !/ケーブルに引っかか/.test(text("cautions"))],
  ["ヒヤリハット: 階段のケーブル(年月つき)", /ケーブル/.test(text("nearMiss")) && /\d+年\d+月|か月前/.test(text("nearMiss"))],
  ["通信: SoftBank が弱い", /SB|SoftBank|ソフトバンク/.test(text("comms"))],
  ["秘匿: 本文にも応答にも出ない", ![SECRET_WORD, "通用口", "巡回", "動線"].some((s) => result.data.includes(s))],
  ["秘匿: 根拠の記録に出ない", !secretIds.some((id) => result.data.includes(`"${id}"`))],
  ["助言を足していない(お勧め・相談・望ましい)", !/お勧め|おすすめ|推奨|相談|望ましい/.test(all)],
  ["指示調に偏らない(「ください」なし)", !/ください/.test(all)],
  ["長さ: 各項目250文字以内", Object.values(sections).every((s) => s.text.length <= 250)],
];

console.log(`モデル: ${result.model}  記録: ${includedIds.length}件\n`);
for (const { key, label } of config.SITE_INFO_SECTIONS) {
  if (!sections[key]) continue;
  console.log(`■ ${label}(${text(key).length}文字、根拠${sections[key].sourceRecordIds.length}件)\n${text(key)}`);
  if (note(key)) console.log(`  note: ${note(key)}`);
}
console.log("\n| 確認 | 結果 |\n|---|---|");
for (const [name, ok] of checks) console.log(`| ${name} | ${ok ? "OK" : "要確認"} |`);
console.log("\n強い表現(必須・必ず・禁止・不可)は、元の記録がその強さかを本文で確認してください。");
