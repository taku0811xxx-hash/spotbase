import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { listTrash } from "@/lib/trashServer";

// 管理者専用: 自分の組織のゴミ箱の一覧。
export async function GET(req: NextRequest) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "trash-list", limit: 60 } });
  if (!auth.ok) return auth.response;
  return NextResponse.json({ entries: await listTrash(auth.profile.organizationId) });
}
