// Overpass の取得(再試行と失敗分類)。外部依存なし(fetch は呼び出し側から渡す)。
// 2026-12 の実測: overpass-api.de は混雑時、約1秒で 502 を返すか、30〜46秒待たせて 200 を返す。
// そのため1回の待ち時間は45秒、全体は55秒(ルートの maxDuration=60 以内)にしている。

// 問い合わせ先は本家だけ。現場の座標(放送前は機密のことがある)を第三者のサーバーに送らないため、
// ミラーは使わない。2回目は、即時の「混雑」だった場合に少し間を置いた再試行。
const PRIMARY = "https://overpass-api.de/api/interpreter";
export const OVERPASS_ATTEMPTS = [
  { url: PRIMARY, timeoutMs: 45_000 },
  { url: PRIMARY, timeoutMs: 45_000 },
];
export const RETRY_DELAY_MS = 5_000;
export const OVERPASS_BUDGET_MS = 55_000;
const MIN_ATTEMPT_MS = 5_000;
export const ELEMENT_LIMIT = 1500; // クエリの out geom の件数上限

export type FailureKind = "busy" | "too_large" | "unavailable";
export const FAILURE_MESSAGES: Record<FailureKind, string> = {
  busy: "地図データの提供元が混雑しています。1〜2分待ってから再試行してください",
  too_large: "この範囲は地図データが多すぎて取得できません。範囲を縮めて再試行してください",
  unavailable: "地図データを取得できませんでした。時間をおいてお試しください",
};

type Fetcher = (url: string, timeoutMs: number) => Promise<{ status: number; body: string; truncated: boolean }>;
export type OverpassResult =
  | { ok: true; data: { elements: unknown[] }; partial: boolean }
  | { ok: false; kind: FailureKind; detail: string }; // detail はサーバーログ用(画面に出さない)

function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    p,
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("deadline")), ms); }),
  ]).finally(() => clearTimeout(timer));
}

export async function fetchOverpass(query: string, fetcher: Fetcher,
  now: () => number = Date.now,
  sleep: (ms: number) => Promise<unknown> = (ms) => new Promise((r) => setTimeout(r, ms))
): Promise<OverpassResult> {
  const deadline = now() + OVERPASS_BUDGET_MS;
  const log: string[] = [];
  let busy = false;
  for (const [i, a] of OVERPASS_ATTEMPTS.entries()) {
    if (i > 0 && deadline - now() >= RETRY_DELAY_MS + MIN_ATTEMPT_MS) await sleep(RETRY_DELAY_MS);
    const timeout = Math.min(a.timeoutMs, deadline - now());
    if (timeout < MIN_ATTEMPT_MS) break;
    const host = new URL(a.url).hostname;
    let res;
    try {
      res = await withDeadline(fetcher(`${a.url}?data=${encodeURIComponent(query)}`, timeout), timeout);
    } catch (e) {
      busy = true;
      log.push(`${host}: ${e instanceof Error ? e.message : "error"}`);
      continue;
    }
    if (res.status !== 200) {
      if ([429, 502, 503, 504].includes(res.status)) busy = true;
      log.push(`${host}: HTTP ${res.status}`);
      continue;
    }
    // サイズ超過は再試行しても同じ結果になるので、すぐ打ち切る
    if (res.truncated) return { ok: false, kind: "too_large", detail: `${host}: size limit` };
    let json: { elements?: unknown; remark?: unknown };
    try {
      json = JSON.parse(res.body);
    } catch {
      log.push(`${host}: invalid JSON`);
      continue;
    }
    // Overpass は実行時エラーでも 200 を返し、remark に理由を書く(結果は欠けている)
    const remark = typeof json?.remark === "string" ? json.remark : "";
    if (/runtime error/i.test(remark)) {
      if (/out of memory/i.test(remark)) return { ok: false, kind: "too_large", detail: `${host}: out of memory` };
      busy = true;
      log.push(`${host}: runtime error`);
      continue;
    }
    if (!Array.isArray(json?.elements)) {
      log.push(`${host}: no elements`);
      continue;
    }
    return { ok: true, data: { elements: json.elements }, partial: json.elements.length >= ELEMENT_LIMIT };
  }
  return { ok: false, kind: busy ? "busy" : "unavailable", detail: log.join(" / ") };
}
