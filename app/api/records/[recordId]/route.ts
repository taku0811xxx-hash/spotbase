import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { readDetail, viewerOf } from "@/lib/recordsRead";
import { parseRecordContent, RECORD_ID_RE } from "@/lib/recordModel";
import { RECORD_ERRORS, RECORD_SCHEMA, recordPathPrefix, writeRecord, type RecordResult } from "@/lib/recordsServer";

// 現場記録の詳細(GET)、更新(PATCH)と論理削除(DELETE)。本人と管理者のみ。変更前の内容は record_revisions に残す。
type Ctx = { params: Promise<{ recordId: string }> };

function reply(result: RecordResult) {
  if (result === "ok") return NextResponse.json({ ok: true });
  const [status, error] = RECORD_ERRORS[result];
  return NextResponse.json({ error }, { status });
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await verifyRequest(req, { rateLimit: { key: "record-read", limit: 120 } });
  if (!auth.ok) return auth.response;
  const { recordId } = await ctx.params;
  // 取り込んだ短いIDの記録も読めるようにする
  const record = /^[A-Za-z0-9_-]{1,64}$/.test(recordId) ? await readDetail(viewerOf(auth), recordId) : null;
  return record ? NextResponse.json({ record }) : reply("notfound");
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const auth = await verifyRequest(req, { rateLimit: { key: "record-write", limit: 60 } });
  if (!auth.ok) return auth.response;
  const { recordId } = await ctx.params;
  if (!RECORD_ID_RE.test(recordId)) return reply("notfound");
  const current = (await getAdminDb().collection("visit_records").doc(recordId).get()).data();
  if (!current || current.organizationId !== auth.profile.organizationId) return reply("notfound");
  // 写真の置き場所は、編集者ではなく記録の作成者のパス
  const content = parseRecordContent(await req.json().catch(() => null), RECORD_SCHEMA,
    recordPathPrefix(current.organizationId, current.siteId, current.authorUid, recordId),
    new Set<string>([...(current.photos ?? []), ...(current.drawings ?? [])].map((f: { path: string }) => f.path)));
  // 権限の判定はトランザクション内。入力の誤りは本人と管理者にだけ返す
  if (!content) {
    const mine = current.authorUid === auth.uid || auth.profile.accessLevel === "admin";
    return mine ? NextResponse.json({ error: "入力が正しくありません" }, { status: 400 }) : reply("notfound");
  }
  return reply(await writeRecord(auth, recordId, { type: "update", content }));
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const auth = await verifyRequest(req, { rateLimit: { key: "record-write", limit: 60 } });
  if (!auth.ok) return auth.response;
  const { recordId } = await ctx.params;
  if (!RECORD_ID_RE.test(recordId)) return reply("notfound");
  return reply(await writeRecord(auth, recordId, { type: "delete" }));
}
