import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { readVersion, viewerOf } from "@/lib/recordsRead";

// 場所の記録に変更があるかの軽い確認(最終更新時刻だけ。他の組織の場所は 0)。
export async function GET(req: NextRequest) {
  const auth = await verifyRequest(req, { rateLimit: { key: "record-changes", limit: 240 } });
  if (!auth.ok) return auth.response;
  const siteId = req.nextUrl.searchParams.get("siteId") ?? "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(siteId)) return NextResponse.json({ error: "現場が見つかりません" }, { status: 404 });
  return NextResponse.json({ version: await readVersion(viewerOf(auth), siteId) });
}
