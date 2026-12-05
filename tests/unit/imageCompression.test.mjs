// 写真の圧縮: 作り直した結果が使われること。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeUnder } from "../../lib/imageCompression.ts";

const encoder = async (q, scale) => ({ size: Math.round(1_000_000 * q * scale * scale), q, scale });

test("上限に収まる最初の結果を返す(品質を下げた後は寸法を縮める)", async () => {
  assert.equal((await encodeUnder(encoder, 0.8, 900_000)).blob.q, 0.8);
  assert.equal((await encodeUnder(encoder, 0.8, 600_000)).blob.q, 0.6);
  const small = await encodeUnder(encoder, 0.8, 200_000);
  assert.ok(small.blob.size <= 200_000 && small.scale < 1);
});
