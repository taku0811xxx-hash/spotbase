// 投稿画像の書き出し(lib/imageCompression.ts)を実物のブラウザで動かし、位置情報(Exif)が残らないことと、
// 形式が中身と一致することを確かめる。Chrome が無い環境では省略する。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { chromium } from "playwright-core";
import { containsImageMetadata } from "../../lib/exifGuard.ts";

const source = stripTypeScriptTypes(readFileSync(new URL("../../lib/imageCompression.ts", import.meta.url), "utf8"))
  .replace(/^export /gm, "");

test("GPS 付きの JPEG を投稿用に書き出すと、Exif が残らない", async (t) => {
  const browser = await chromium.launch({ channel: "chrome" }).catch(() => null);
  if (!browser) return t.skip("Chrome が無いため省略");
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ content: source });
    const result = await page.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1600;
      canvas.height = 900;
      canvas.getContext("2d").fillRect(0, 0, 800, 900);
      const jpeg = new Uint8Array(await (await new Promise((r) => canvas.toBlob(r, "image/jpeg"))).arrayBuffer());
      // APP1(Exif): TIFF の IFD0 に GPS IFD へのポインタ、GPS IFD に北緯の "N" を1件
      const tiff = [
        0x4d, 0x4d, 0, 42, 0, 0, 0, 8,
        0, 1, 0x88, 0x25, 0, 4, 0, 0, 0, 1, 0, 0, 0, 26, 0, 0, 0, 0,
        0, 1, 0, 1, 0, 2, 0, 0, 0, 2, 0x4e, 0, 0, 0, 0, 0, 0, 0,
      ];
      const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
      const source = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, body.length + 2, ...body, ...jpeg.slice(2)]);
      const input = new File([source], "IMG_0001.JPG", { type: "image/jpeg" });
      const out = [];
      for (const format of ["webp", "jpeg"]) {
        const { file } = await compressImage(input, { maxWidth: 1200, maxHeight: 1200, format });
        out.push({ name: file.name, type: file.type, bytes: Array.from(new Uint8Array(await file.arrayBuffer())) });
      }
      // pro(lib/orgStorage.ts)の指定: JPEG で、元のファイル名のまま
      const { file: kept } = await compressImage(input, { format: "jpeg", keepName: true });
      return { input: Array.from(source), out, kept: [kept.name, kept.type] };
    });
    assert.equal(containsImageMetadata(new Uint8Array(result.input)), true, "元の画像には Exif がある");
    const [webp, jpeg] = result.out;
    assert.deepEqual([webp.name, webp.type], ["IMG_0001.webp", "image/webp"]);
    assert.deepEqual([jpeg.name, jpeg.type], ["IMG_0001.jpg", "image/jpeg"]);
    assert.equal(Buffer.from(webp.bytes.slice(8, 12)).toString(), "WEBP");
    assert.deepEqual(result.kept, ["IMG_0001.JPG", "image/jpeg"]);
    for (const file of result.out) assert.equal(containsImageMetadata(new Uint8Array(file.bytes)), false, file.type);
  } finally {
    await browser.close();
  }
});
