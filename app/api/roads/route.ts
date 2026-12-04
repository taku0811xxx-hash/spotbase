import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { safeFetch } from "@/lib/safeFetch";
import { fetchOverpass } from "@/lib/siteOverview/fetchOverpass";
import { cachedRoads, parseRoadParams } from "@/lib/roadsQuery";

// 駐車・駐停車の候補道路。座標と利用者のIPを第三者へ広げないため、
// ブラウザから直接ではなくサーバー経由で、Overpass の本家だけに問い合わせる。
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  // 1回の検索で2リクエスト(駐車・駐停車)
  const auth = await verifyRequest(req, { rateLimit: { key: "roads", limit: 20 } });
  if (!auth.ok) return auth.response;

  const params = parseRoadParams(req.nextUrl.searchParams);
  if (!params) return NextResponse.json({ error: "検索条件が不正です" }, { status: 400 });

  const elements = await cachedRoads(auth.profile.organizationId, params, async (query) => {
    try {
      const result = await fetchOverpass(query, (url, timeoutMs) =>
        safeFetch(url, {
          timeoutMs,
          maxBytes: 3 * 1024 * 1024,
          maxRedirects: 0,
          headers: { "User-Agent": "SpotBase-roads/1.0", Accept: "application/json" },
        })
      );
      if (result.ok) return result.data.elements;
      console.error("roads failed:", result.kind, result.detail);
    } catch (err) {
      console.error("roads failed:", err instanceof Error ? err.message : err);
    }
    return null;
  });
  if (elements === null) return NextResponse.json({ error: "道路データを取得できませんでした" }, { status: 502 });
  return NextResponse.json({ elements });
}
