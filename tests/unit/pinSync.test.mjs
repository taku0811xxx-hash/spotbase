// 出動記録の反映が、現場の手入力を上書きしないことの単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runPinSync } from "../../lib/pinSyncCore.ts";

const summary = { parkingInfo: "AI駐車", shootingSpots: "", ipTransmissionInfo: "AI回線", fpuInfo: "", hazards: "AI注意" };

function fakeDeps(existingId, result = summary) {
  const calls = [];
  return {
    calls,
    deps: {
      findNearbyPinId: async () => existingId,
      summarize: async (pinId) => { calls.push(["summarize", pinId]); return result; },
      createPin: async (fields) => { calls.push(["createPin", fields]); return "new1"; },
      saveSuggestion: async (pinId, s) => { calls.push(["saveSuggestion", pinId, s]); },
    },
  };
}

test("既存の現場があるときは、要約の依頼だけで現場への書き込みをしない", async () => {
  const { calls, deps } = fakeDeps("p1");
  await runPinSync(deps);
  assert.deepEqual(calls, [["summarize", "p1"]]);
});

test("新しい現場でも、AIの文章は手入力欄に入れず要約欄に保存する", async () => {
  const { calls, deps } = fakeDeps(undefined);
  await runPinSync(deps);
  assert.deepEqual(Object.values(calls[1][1]), ["", "", "", "", ""]);
  assert.deepEqual(calls[2], ["saveSuggestion", "new1", summary]);
});

test("要約に失敗したら、現場を作らない", async () => {
  const { calls, deps } = fakeDeps(undefined, null);
  await runPinSync(deps);
  assert.equal(calls.length, 1);
});

test("呼び出し側: 現場の更新(updatePin)を使わず、書き込むのは aiProposal だけ", () => {
  const sync = readFileSync("lib/pinSync.ts", "utf8");
  assert.doesNotMatch(sync, /updatePin|setDoc/);
  assert.equal(sync.match(/updateDoc\(/g)?.length, 1);
  assert.match(sync, /updateDoc\(doc\(db, "pins", pinId\), \{\s*"aiProposal\.content\.pinSummary": summary,\s*"aiProposal\.generatedAt"/);
});
