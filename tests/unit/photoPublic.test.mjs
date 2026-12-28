// Web版の公開ページの関数の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decodeFields, isMissingResponse, isStorageUrl, isValidSpotId, shareSpotUrl, sitemapXml, spotDescription, spotUrl, toPublicSpot,
} from "../../lib/photoPublic.ts";
import { canDecode, isHeic } from "../../lib/photoFile.ts";

const url = "https://firebasestorage.googleapis.com/v0/b/x/o/a.jpg?alt=media";
const base = { visibility: "public", lat: 35.6, lng: 139.7, photoUrls: [url], name: "橋" };

test("REST の値を変換する", () => {
  assert.deepEqual(
    decodeFields({
      s: { stringValue: "a" }, i: { integerValue: "3" }, d: { doubleValue: 1.5 }, b: { booleanValue: false },
      t: { timestampValue: "2026-01-01T00:00:00Z" }, n: { nullValue: null },
      a: { arrayValue: { values: [{ integerValue: "1" }] } }, e: { arrayValue: {} },
      m: { mapValue: { fields: { x: { stringValue: "y" } } } },
    }),
    { s: "a", i: 3, d: 1.5, b: false, t: "2026-01-01T00:00:00Z", n: null, a: [1], e: [], m: { x: "y" } }
  );
});

test("公開の投稿だけをページにする", () => {
  assert.equal(toPublicSpot("s1", base).id, "s1");
  assert.equal(toPublicSpot("s1", { ...base, visibility: "private" }), null);
  assert.equal(toPublicSpot("s1", { ...base, visibility: undefined }), null);
  assert.equal(toPublicSpot("s1", { ...base, lat: undefined }), null);
});

test("画像は Firebase Storage の URL だけを使う", () => {
  assert.equal(isStorageUrl("https://example.com/a.jpg"), false);
  assert.equal(isStorageUrl("http://127.0.0.1:9287/a"), false);
  assert.equal(isStorageUrl("http://127.0.0.1:9287/a", true), true);
  const spot = toPublicSpot("s1", { ...base, photoUrls: ["javascript:alert(1)", url], photos: [{ url: "https://evil.test/a" }, { url }] });
  assert.deepEqual(spot.photoUrls, [url]);
  assert.equal(spot.photos.length, 1);
  assert.equal(toPublicSpot("s1", { ...base, photoUrls: ["https://evil.test/a"] }), null);
});

test("ID と URL", () => {
  assert.equal(isValidSpotId("Hsv0MiIpoVWzJR1eKe0c"), true);
  for (const bad of ["", "a/b", "../x", "a?b", "a".repeat(129)]) assert.equal(isValidSpotId(bad), false, bad);
  assert.equal(spotUrl("https://kokotore.example.test/", "s1"), "https://kokotore.example.test/spot/s1");
  assert.equal(spotUrl("", "s1"), null);
  assert.equal(shareSpotUrl("https://k.test", { id: "s1", visibility: "private" }), null);
  assert.equal(shareSpotUrl("https://k.test", { id: "s1", visibility: "public" }), "https://k.test/spot/s1");
});

test("説明文は、入力された項目だけを並べる", () => {
  const full = spotDescription({ bestTime: { start: "16:00", end: "17:30" }, shootingRule: "permission" }, "港区");
  assert.match(full, /^港区 ・ おすすめの時間帯 16:00–17:30 ・ 撮影は要許可・有料/);
  assert.equal(spotDescription({}, ""), "どこから、どの向きで撮ればいいかが分かります。");
});

test("ルールでの拒否と存在しないIDは 404、API キーの制限などはエラーのまま", () => {
  assert.equal(isMissingResponse(404, null), true);
  assert.equal(isMissingResponse(403, { error: { status: "PERMISSION_DENIED" } }), true);
  assert.equal(isMissingResponse(403, { error: { details: [{ reason: "API_KEY_HTTP_REFERRER_BLOCKED" }] } }), false);
  assert.equal(isMissingResponse(500, null), false);
  assert.equal(isMissingResponse(200, null), false);
});

test("HEIC の判定(type が空でも拡張子で分かる)。ほかの形式はそのまま通す", async () => {
  assert.equal(isHeic({ name: "IMG.HEIC", type: "" }), true);
  assert.equal(isHeic({ name: "a", type: "image/heif" }), true);
  assert.equal(isHeic({ name: "a.jpg", type: "image/jpeg" }), false);
  assert.equal(await canDecode({ name: "a.jpg", type: "image/jpeg" }), true);
});

test("sitemap は、渡した公開の投稿と固定ページを載せ、不正な ID は載せない", () => {
  const xml = sitemapXml("https://k.test/", [{ id: "s1", postedAt: "2026-01-01T00:00:00Z" }, { id: "a/b" }]);
  assert.match(xml, /<loc>https:\/\/k\.test\/spot\/s1<\/loc><lastmod>2026-01-01T00:00:00Z<\/lastmod>/);
  assert.equal((xml.match(/<url>/g) ?? []).length, 3);
});
