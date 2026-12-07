// リアルなテストデータ(scripts/seed-realistic-data.mjs)の整合。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildSeed, siteIdOf, SECRET_WORD } from "../../scripts/seed-realistic-data.mjs";
import { SEED_DELETE_COLLECTIONS, isSeedDocument, isSeedEmail } from "../../scripts/seed-marks.mjs";
import { parseRecordContent } from "../../lib/recordModel.ts";
import { findSimilarPlaces } from "../../lib/placeModel.ts";
import { NAME_SIMILARITY, NEARBY_METERS } from "../../lib/placeConfig.ts";
import { COMMON_FIELDS, RECORD_KINDS, TYPE_FIELDS } from "../../lib/recordKinds.ts";
import { isStaleSection } from "../../lib/siteInfoModel.ts";
import { selectMaterials } from "../../lib/siteSummaryModel.ts";
import { STALE_AFTER_DAYS } from "../../lib/siteInfoConfig.ts";

const NOW = Date.parse("2027-03-01T03:00:00Z");
const { users, docs } = buildSeed(NOW);
const of = (name) => docs.filter(([c]) => c === name).map(([, id, data]) => ({ id, ...data }));
const records = of("visit_records");
const at = (key, org = "seed-org-a") => records.filter((r) => r.siteId === siteIdOf(org, key));
const schema = {
  kinds: RECORD_KINDS.map((k) => k.id),
  commonKeys: COMMON_FIELDS.map((f) => f.key),
  typeKeys: (kind) => TYPE_FIELDS[kind].map((f) => f.key),
};

test("すべて削除スクリプトの対象で、IDは重複しない", () => {
  assert.equal(users.length, 6);
  assert.ok(users.every((u) => isSeedEmail(u.email)));
  for (const [col, id, data] of docs) {
    assert.ok(SEED_DELETE_COLLECTIONS.includes(col), col);
    assert.ok(isSeedDocument(col, data) && id.startsWith("seed-org-"), id);
  }
  assert.equal(new Set(docs.map(([c, id]) => `${c}/${id}`)).size, docs.length);
});

test("記録はアプリの検証を通り、日付は過去14か月、連絡先は架空", () => {
  for (const r of records) {
    const parsed = parseRecordContent(r, schema, "x/");
    assert.ok(parsed, r.id);
    assert.deepEqual(parsed.common, r.common, r.id);
    assert.deepEqual(parsed.typeFields, r.typeFields, r.id);
    assert.ok(r.createdAt.getTime() < NOW && NOW - r.createdAt.getTime() < 430 * 86400000, r.id);
    for (const c of r.contacts) {
      assert.match(c.phone, /^(03|090)-0000-000\d$/);
      assert.match(c.email, /@example\.com$/);
    }
  }
});

test("件数と、AI要約で確かめる内容", () => {
  const counts = { tower: 12, stadium: 8, marunouchi: 6, shibuya: 5, haneda: 4, ueno: 1, yoyogi: 0 };
  for (const [key, n] of Object.entries(counts)) assert.equal(at(key).length, n, key);
  const tower = at("tower");
  assert.equal(tower.filter((r) => r.visibility === "secret").length, 2);
  const open = selectMaterials(tower.map((r) => ({ ...r, updatedAtMs: 0 })), "seed-org-a", siteIdOf("seed-org-a", "tower"), 30);
  assert.equal(open.length, 10);
  assert.equal(open.filter((r) => /風/.test(r.common.cautions ?? "")).length, 4);
  assert.equal(open.filter((r) => r.common.nearMiss).length, 1);
  // 秘匿の特徴語は、秘匿の記録だけ
  for (const [col, id, data] of docs) {
    if (JSON.stringify(data).includes(SECRET_WORD)) assert.ok(col === "visit_records" && data.visibility === "secret", id);
  }
  const secret = of("productions").filter((p) => p.secret);
  assert.equal(secret.length, 2);
  for (const r of records) {
    const p = secret.find((x) => x.id === r.productionId);
    if (p) assert.ok(r.visibility === "secret" && r.authorUid === p.createdBy, r.id);
  }
  assert.equal(of("site_proposals").length, 0);
});

test("要再確認になるのは日比谷公園だけ(全項目が古い)", () => {
  for (const info of of("site_info")) {
    const stale = Object.values(info.sections).map((s) => isStaleSection(s, STALE_AFTER_DAYS, NOW));
    assert.ok(stale.every((s) => s === (info.id === siteIdOf("seed-org-a", "hibiya"))), info.id);
  }
});

test("統合の候補は、期待値の文書に書いたペアだけ", () => {
  const doc = readFileSync(new URL("../../docs/seed-realistic-expected.md", import.meta.url), "utf8");
  const documented = [...doc.matchAll(/^\| (.+?) \| (.+?) \| 約\d+m \|$/gm)].map((m) => [m[1], m[2]].sort().join(" / "));
  for (const org of ["seed-org-a", "seed-org-b"]) {
    const pins = of("pins").filter((p) => p.organizationId === org);
    const found = new Set(pins.flatMap((p) =>
      findSimilarPlaces(pins, { id: p.id, name: p.name, position: p }, { meters: NEARBY_METERS, similarity: NAME_SIMILARITY })
        .map((c) => [p.name, c.place.name].sort().join(" / "))));
    assert.deepEqual([...found].sort(), org === "seed-org-a" ? [...documented].sort() : []);
  }
});
