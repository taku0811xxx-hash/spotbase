// アップロード前の「撮影メタデータが残っていないか」の確認の単体テスト。
import { test } from "node:test";
import assert from "node:assert/strict";
import { containsImageMetadata } from "../../lib/exifGuard.ts";

const a = (s) => [...s].map((c) => c.charCodeAt(0));
const le32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255];
const webp = (chunks) => {
  const body = chunks.flatMap(([name, data]) => [...a(name), ...le32(data.length), ...data, ...(data.length & 1 ? [0] : [])]);
  return new Uint8Array([...a("RIFF"), ...le32(4 + body.length), ...a("WEBP"), ...body]);
};

test("JPEG: APP1 の Exif があれば検出する", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 20, ...a("Exif"), 0, 0, 1, 2, 3, 4]);
  assert.equal(containsImageMetadata(jpeg), true);
});
test("JPEG: メタデータの無い JPEG は通す", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, ...a("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
  assert.equal(containsImageMetadata(jpeg), false);
});
test("WebP: EXIF / XMP チャンクを検出し、画像だけなら通す", () => {
  assert.equal(containsImageMetadata(webp([["VP8 ", [1, 2, 3]], ["EXIF", [1, 2]]])), true);
  assert.equal(containsImageMetadata(webp([["VP8 ", [1, 2, 3]], ["XMP ", [9]]])), true);
  assert.equal(containsImageMetadata(webp([["VP8 ", [1, 2, 3, 4, 5]]])), false);
  assert.equal(containsImageMetadata(webp([["VP8X", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], ["VP8 ", [1, 2, 3]]])), false);
});
test("XMP パケットを検出する", () => {
  const b = new Uint8Array([1, 2, ...a("http://ns.adobe.com/xap/1.0/"), 3]);
  assert.equal(containsImageMetadata(b), true);
});
