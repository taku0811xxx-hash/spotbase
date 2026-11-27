// SSRF対策(lib/safeFetch.ts)の単体テスト。実行: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { isBlockedIp, parseSafeUrl, safeFetch, UnsafeUrlError } from "../../lib/safeFetch.ts";

test("isBlockedIp: 内部・予約アドレスは拒否", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254",
    "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fd00:ec2::254",
    "::ffff:127.0.0.1", "::ffff:169.254.169.254", "::ffff:7f00:1", "64:ff9b::a9fe:a9fe", "2002:7f00:1::", "not-an-ip"]) {
    assert.equal(isBlockedIp(ip), true, ip);
  }
});
test("isBlockedIp: 公開アドレスは許可", () => {
  for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "93.184.216.34", "2606:4700:4700::1111"]) {
    assert.equal(isBlockedIp(ip), false, ip);
  }
});
test("parseSafeUrl: スキーム・認証情報・ポート・内部ホスト名", () => {
  assert.doesNotThrow(() => parseSafeUrl("https://www.nhk.or.jp/news/x.html"));
  for (const u of ["file:///etc/passwd", "ftp://example.com/", "gopher://x/", "javascript:alert(1)",
    "http://user:pw@example.com/", "http://example.com:22/", "http://localhost/", "http://foo.internal/",
    "http://127.0.0.1/", "http://[::1]/", "http://169.254.169.254/latest/meta-data/", "http://2130706433/",
    "http://0x7f.0.0.1/", "not a url"]) {
    assert.throws(() => parseSafeUrl(u), UnsafeUrlError, u);
  }
});
test("safeFetch: ループバックのサーバーには接続しない(許可ポートに偽装しても拒否)", async () => {
  const srv = http.createServer((_, res) => res.end("secret"));
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const port = srv.address().port;
  try {
    await assert.rejects(safeFetch(`http://127.0.0.1:${port}/`, { allowedPorts: [port] }), UnsafeUrlError);
    // DNS経由(localhostに解決される名前)も接続時の検証で拒否される
    await assert.rejects(safeFetch(`http://127.0.0.1.nip.io:${port}/`, { allowedPorts: [port] }));
  } finally {
    srv.close();
  }
});
