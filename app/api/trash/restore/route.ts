import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { TRASH_TYPES, type TrashType } from "@/lib/trashModel";
import { restoreItem } from "@/lib/trashServer";

// ゴミ箱からの復元。記録は本人と管理者、場所と作品は管理者(判定は restoreItem)。
export async function POST(req: NextRequest) {
  const auth = await verifyRequest(req, { rateLimit: { key: "trash-restore", limit: 60 } });
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => null);
  if (!TRASH_TYPES.includes(body?.type) || typeof body.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(body.id)) {
    return NextResponse.json({ error: "入力が正しくありません" }, { status: 400 });
  }
  const result = await restoreItem(auth, body.type as TrashType, body.id);
  return result.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: result.error }, { status: result.status });
}
