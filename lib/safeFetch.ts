// サーバー側で「ユーザーが指定したURL」を取得するときのSSRF対策つきfetch。
// ユーザー入力のURLをサーバーから取得するコードは、必ずこの safeFetch を使うこと。
//
// 対策:
//  - スキームは http / https のみ。URL内の認証情報(user:pass@)・許可外ポートは拒否。
//  - ホスト名を解決し、プライベート/ループバック/リンクローカル(169.254.x.x を含む)/
//    メタデータ系/予約アドレスに解決されるものは拒否(IPv4・IPv6・IPv4射影IPv6)。
//  - 検証は「接続時のDNS解決(lookup)」の中で行うため、検証後にDNSを書き換えるリバインディングも防ぐ。
//  - リダイレクトは自動追従せず、各ホップで同じ検証を行う(回数上限あり)。
//  - タイムアウトとレスポンスサイズ上限(超過分は打ち切り)。
// Node.js ランタイム専用(node:http / node:https / node:dns を使う)。

import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";

export class UnsafeUrlError extends Error {}

export type SafeFetchOptions = {
  maxRedirects?: number; // 既定 3
  timeoutMs?: number; // 全体のタイムアウト。既定 10000
  maxBytes?: number; // 本文の最大バイト数。既定 1MB(超過分は切り捨てて truncated: true)
  allowedPorts?: number[]; // 既定 [80, 443]
  headers?: Record<string, string>;
};

export type SafeFetchResult = {
  status: number;
  finalUrl: string;
  headers: http.IncomingHttpHeaders;
  body: string;
  truncated: boolean;
};

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, o) => acc * 256 + Number(o), 0);
}

function inV4(ip: string, base: string, bits: number): boolean {
  const size = 2 ** (32 - bits);
  const b = ipv4ToInt(base);
  const n = ipv4ToInt(ip);
  return n >= b && n < b + size;
}

const BLOCKED_V4: Array<[string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // CGNAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // リンクローカル(クラウドのメタデータ 169.254.169.254 を含む)
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4], // マルチキャスト
  ["240.0.0.0", 4], // 予約・ブロードキャスト
];

// IPv6を8個の16bit値へ展開する(失敗したらnull)。末尾のドット区切りIPv4にも対応。
function parseV6(ip: string): number[] | null {
  let s = ip.split("%")[0].toLowerCase();
  const m = s.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (m) {
    const v4 = m[2].split(".").map(Number);
    s = `${m[1]}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const parts = [...head, ...Array(fill).fill("0"), ...tail].map((h) => parseInt(h, 16));
  return parts.length === 8 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffff)
    ? parts
    : null;
}

// 宛先として禁止すべきIPなら true(不正な文字列も true として扱う)
export function isBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) return BLOCKED_V4.some(([base, bits]) => inV4(ip, base, bits));
  if (net.isIPv6(ip)) {
    const p = parseV6(ip);
    if (!p) return true;
    const v4of = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
    if (p.slice(0, 5).every((x) => x === 0) && (p[5] === 0xffff || p[5] === 0)) {
      // ::ffff:a.b.c.d(IPv4射影)・::a.b.c.d(互換)。:: と ::1 もここで拒否される
      return p[5] === 0 && p[6] === 0 && p[7] <= 1 ? true : isBlockedIp(v4of(p[6], p[7]));
    }
    if (p[0] === 0x64 && p[1] === 0xff9b && p.slice(2, 6).every((x) => x === 0)) {
      return isBlockedIp(v4of(p[6], p[7])); // NAT64
    }
    if ((p[0] & 0xfe00) === 0xfc00) return true; // ユニークローカル(fd00:ec2::254 等のメタデータ含む)
    if ((p[0] & 0xffc0) === 0xfe80) return true; // リンクローカル
    if ((p[0] & 0xff00) === 0xff00) return true; // マルチキャスト
    if (p[0] === 0x2001 && p[1] === 0x0db8) return true; // ドキュメント用
    if (p[0] === 0x2002) return isBlockedIp(v4of(p[1], p[2])); // 6to4
    return false;
  }
  return true;
}

const BLOCKED_HOSTNAME = /(^|\.)(localhost|local|internal|localdomain|home\.arpa)$/i;

// URLを事前検証する(スキーム・認証情報・ポート・明らかな内部ホスト名)。DNS解決後の検証は接続時に行う。
export function parseSafeUrl(raw: string, allowedPorts: number[] = [80, 443]): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError("URLの形式が正しくありません");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeUrlError("http / https のURLのみ指定できます");
  }
  if (url.username || url.password) throw new UnsafeUrlError("認証情報つきURLは指定できません");
  const port = Number(url.port || (url.protocol === "https:" ? 443 : 80));
  if (!allowedPorts.includes(port)) throw new UnsafeUrlError("このポートは指定できません");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (BLOCKED_HOSTNAME.test(host)) throw new UnsafeUrlError("このホストは指定できません");
  if (net.isIP(host) && isBlockedIp(host)) throw new UnsafeUrlError("このアドレスは指定できません");
  return url;
}

// 接続時のDNS解決を検証つきに差し替える(リバインディング対策)
const safeLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 4);
    const list = addresses as dns.LookupAddress[];
    if (list.length === 0 || list.some((a) => isBlockedIp(a.address))) {
      return callback(new UnsafeUrlError("このアドレスは指定できません") as NodeJS.ErrnoException, "", 4);
    }
    if (options.all) return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

function requestOnce(
  url: URL,
  opts: Required<Pick<SafeFetchOptions, "maxBytes">> & { headers: Record<string, string>; deadline: number }
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string; truncated: boolean }> {
  return new Promise((resolve, reject) => {
    const remaining = opts.deadline - Date.now();
    if (remaining <= 0) return reject(new Error("タイムアウトしました"));
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(
      url,
      { method: "GET", lookup: safeLookup, headers: { "Accept-Encoding": "identity", ...opts.headers } },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        let truncated = false;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > opts.maxBytes) {
            truncated = true;
            chunks.push(c.subarray(0, c.length - (size - opts.maxBytes)));
            res.destroy();
            return;
          }
          chunks.push(c);
        });
        const done = () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8"),
            truncated,
          });
        res.on("end", done);
        res.on("close", done); // destroy() による打ち切りもここで完了させる(resolveの二重呼び出しは無害)
        res.on("error", (e) => (truncated ? done() : reject(e)));
      }
    );
    req.setTimeout(remaining, () => req.destroy(new Error("タイムアウトしました")));
    req.on("error", reject);
    req.end();
  });
}

export async function safeFetch(rawUrl: string, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const maxRedirects = options.maxRedirects ?? 3;
  const maxBytes = options.maxBytes ?? 1024 * 1024;
  const allowedPorts = options.allowedPorts ?? [80, 443];
  const deadline = Date.now() + (options.timeoutMs ?? 10_000);

  let url = parseSafeUrl(rawUrl, allowedPorts);
  for (let hop = 0; ; hop++) {
    const res = await requestOnce(url, { maxBytes, headers: options.headers ?? {}, deadline });
    const loc = res.headers.location;
    if (res.status >= 300 && res.status < 400 && loc) {
      if (hop >= maxRedirects) throw new UnsafeUrlError("リダイレクトが多すぎます");
      url = parseSafeUrl(new URL(loc, url).toString(), allowedPorts); // 各ホップで再検証
      continue;
    }
    return { status: res.status, finalUrl: url.toString(), headers: res.headers, body: res.body, truncated: res.truncated };
  }
}
