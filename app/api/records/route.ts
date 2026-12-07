import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { readContactHistory, readTitles, viewerOf } from "@/lib/recordsRead";
import { parseRecordContent, RECORD_ID_RE } from "@/lib/recordModel";
import { RECORD_ERRORS, RECORD_SCHEMA, recordPathPrefix, writeRecord } from "@/lib/recordsServer";

// 場所の記録の見出し一覧(?siteId=)。view=contacts は連絡先履歴。詳細は /api/records/[recordId]。
export async function GET(req: NextRequest) {
  const auth = await verifyRequest(req, { rateLimit: { key: "record-read", limit: 120 } });
  if (!auth.ok) return auth.response;
  const siteId = req.nextUrl.searchParams.get("siteId") ?? "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(siteId)) return NextResponse.json({ error: "現場が見つかりません" }, { status: 404 });
  if (req.nextUrl.searchParams.get("view") === "contacts") {
    return NextResponse.json({ entries: await readContactHistory(viewerOf(auth), siteId) });
  }
  return NextResponse.json(await readTitles(viewerOf(auth), siteId));
}

// 現場記録の作成(同じ組織の全員)。IDは写真の保存先を先に決めるためクライアントが採番する。
export async function POST(req: NextRequest) {
  const auth = await verifyRequest(req, { rateLimit: { key: "record-write", limit: 60 } });
  if (!auth.ok) return auth.response;
  const bad = () => NextResponse.json({ error: "入力が正しくありません" }, { status: 400 });
  const body = await req.json().catch(() => null);
  const { id, siteId } = body ?? {};
  if (typeof id !== "string" || !RECORD_ID_RE.test(id)) return bad();
  if (typeof siteId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(siteId)) return bad();
  const content = parseRecordContent(body, RECORD_SCHEMA,
    recordPathPrefix(auth.profile.organizationId, siteId, auth.uid, id));
  if (!content) return bad();
  const result = await writeRecord(auth, id, { type: "create", siteId, content });
  if (result !== "ok") {
    const [status, error] = RECORD_ERRORS[result];
    return NextResponse.json({ error }, { status });
  }
  return NextResponse.json({ id });
}
