import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { TRASH_TYPES } from "@/lib/trashModel";
import { purgeExpired, purgeItem } from "@/lib/trashServer";

// 管理者専用: 完全削除。{ expired: true } は30日を過ぎたものをまとめて、{ type, id } は1件。
export async function POST(req: NextRequest) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "trash-purge", limit: 20 } });
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => null);
  const { organizationId } = auth.profile;
  if (body?.expired === true) return NextResponse.json(await purgeExpired(organizationId));
  if (!TRASH_TYPES.includes(body?.type) || typeof body.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(body.id)) {
    return NextResponse.json({ error: "入力が正しくありません" }, { status: 400 });
  }
  const result = await purgeItem(organizationId, body.type, body.id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ purged: result.done ? 1 : 0, remaining: result.done ? 0 : 1 });
}
