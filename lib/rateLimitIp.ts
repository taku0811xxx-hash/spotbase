// 未認証APIのIP単位レート制限(固定ウィンドウ・メモリ上)。
// Vercelのサーバーレスではインスタンスごと・コールドスタートで0に戻るベストエフォート。
const buckets = new Map<string, { count: number; resetAt: number }>();

export function checkIpRateLimit(
  key: string,
  ip: string,
  limit: number,
  windowMs: number,
  now: number = Date.now()
): boolean {
  const id = `${key}:${ip}`;
  const b = buckets.get(id);
  if (!b || b.resetAt <= now) {
    buckets.set(id, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    }
    return true;
  }
  if (b.count >= limit) return false;
  b.count += 1;
  return true;
}

export function resetIpRateLimitForTest() {
  buckets.clear();
}

// x-forwarded-for の先頭(Vercelが付与するクライアントIP)を使う。取得できなければ "unknown"。
export function getClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  const first = xff?.split(",")[0]?.trim();
  return first || req.headers.get("x-real-ip") || "unknown";
}
