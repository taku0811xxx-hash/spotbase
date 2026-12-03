import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { safeFetch } from "@/lib/safeFetch";
import { buildOverpassQuery, isSparse, overpassToGeoJson, type OverpassResponse, type OverviewCollection } from "@/lib/siteOverview/toGeoJson";
import { FAILURE_MESSAGES, fetchOverpass, type FailureKind } from "@/lib/siteOverview/fetchOverpass";
import { getCachedOverview, prefetchOverview, type CacheTarget, type LiveResult } from "@/lib/siteOverview/cache";
import { firestoreCacheStore } from "@/lib/siteOverview/firestoreStore";
import { parseOverviewParams } from "@/lib/siteOverview/validate";

// 事前確認の簡易見取り図用。OSMデータをOverpass APIからサーバー経由で取得し、
// 組織ごとに Firestore へ30日キャッシュする(現場座標をブラウザから外部へ直接送らないため)。
// 混雑時の Overpass は応答まで30〜46秒かかる(Vercel Hobby の Fluid compute の上限300秒以内)
export const maxDuration = 60;

async function fetchLive(t: CacheTarget): Promise<LiveResult<OverviewCollection, FailureKind>> {
  try {
    const result = await fetchOverpass(buildOverpassQuery(t.lat, t.lng, t.radius), (url, timeoutMs) =>
      safeFetch(url, {
        timeoutMs,
        maxBytes: 3 * 1024 * 1024,
        maxRedirects: 0,
        headers: { "User-Agent": "SpotBase-site-overview/1.0", Accept: "application/json" },
      })
    );
    if (!result.ok) {
      console.error("site-overview failed:", result.kind, result.detail);
      return { ok: false, kind: result.kind };
    }
    return { ok: true, geojson: overpassToGeoJson(result.data as OverpassResponse), partial: result.partial };
  } catch (err) {
    console.error("site-overview failed:", err instanceof Error ? err.message : err);
    return { ok: false, kind: "unavailable" };
  }
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const refresh = sp.get("refresh") === "1";
  const prefetch = sp.get("prefetch") === "1";
  // 事前取得と「更新」は、通常の閲覧とは別枠で数える
  const rateLimit = refresh
    ? { key: "site-overview-refresh", limit: 3 }
    : prefetch
      ? { key: "site-overview-prefetch", limit: 10 }
      : { key: "site-overview", limit: 10 };
  const auth = await verifyRequest(req, { rateLimit });
  if (!auth.ok) return auth.response;

  const parsed = parseOverviewParams({ lat: sp.get("lat"), lng: sp.get("lng"), radius: sp.get("radius") });
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const p = parsed.value;

  // 組織は認証済みプロフィールから決める(クライアントの入力は使わない)
  const options = {
    store: firestoreCacheStore(),
    organizationId: auth.profile.organizationId,
    target: p,
    fetchLive,
  };

  // 事前取得でも応答前に取得を終える(応答後の処理はサーバーレスでは保証されないため)
  if (prefetch) return NextResponse.json({ status: await prefetchOverview(options) });

  const result = await getCachedOverview({ ...options, refresh });
  if (!result.ok) {
    return NextResponse.json({ error: FAILURE_MESSAGES[result.kind], kind: result.kind }, { status: 502 });
  }
  const { geojson, partial, fetchedAt, stale, refreshFailed } = result;
  return NextResponse.json({
    center: { lat: p.lat, lng: p.lng }, radius: p.radius, geojson, sparse: isSparse(geojson),
    partial, fetchedAt, stale, refreshFailed,
  });
}
