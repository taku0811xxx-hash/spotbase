import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { safeFetch } from "@/lib/safeFetch";
import { buildOverpassQuery, isSparse, overpassToGeoJson, type OverpassResponse } from "@/lib/siteOverview/toGeoJson";
import { FAILURE_MESSAGES, fetchOverpass } from "@/lib/siteOverview/fetchOverpass";
import { cacheKey, parseOverviewParams } from "@/lib/siteOverview/validate";

// 事前確認の簡易見取り図用。OSMデータをOverpass APIからサーバー経由で取得する
// (現場座標をブラウザから外部へ直接送らないため)。
// 混雑時の Overpass は応答まで30〜46秒かかる(Vercel Hobby の Fluid compute の上限300秒以内)
export const maxDuration = 60;

const CACHE_TTL_MS = 5 * 60_000;
const CACHE_MAX = 200;
const cache = new Map<string, { at: number; body: unknown }>();

export async function GET(req: NextRequest) {
  const auth = await verifyRequest(req, { rateLimit: { key: "site-overview", limit: 10 } });
  if (!auth.ok) return auth.response;

  const sp = req.nextUrl.searchParams;
  const parsed = parseOverviewParams({ lat: sp.get("lat"), lng: sp.get("lng"), radius: sp.get("radius") });
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const p = parsed.value;

  const key = cacheKey(p);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return NextResponse.json(hit.body);

  try {
    const result = await fetchOverpass(buildOverpassQuery(p.lat, p.lng, p.radius), (url, timeoutMs) =>
      safeFetch(url, {
        timeoutMs,
        maxBytes: 3 * 1024 * 1024,
        maxRedirects: 0,
        headers: { "User-Agent": "SpotBase-site-overview/1.0", Accept: "application/json" },
      })
    );
    if (!result.ok) {
      console.error("site-overview failed:", result.kind, result.detail);
      return NextResponse.json({ error: FAILURE_MESSAGES[result.kind], kind: result.kind }, { status: 502 });
    }
    const geojson = overpassToGeoJson(result.data as OverpassResponse);
    const body = { center: { lat: p.lat, lng: p.lng }, radius: p.radius, geojson, sparse: isSparse(geojson), partial: result.partial };
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
    cache.set(key, { at: Date.now(), body });
    return NextResponse.json(body);
  } catch (err) {
    console.error("site-overview failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: FAILURE_MESSAGES.unavailable, kind: "unavailable" }, { status: 502 });
  }
}
