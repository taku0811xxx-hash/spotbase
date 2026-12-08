import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { listMemberChanges } from "@/lib/memberServer";

// 管理者専用: 自組織の、最近の権限変更。
export async function GET(req: NextRequest) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "member-changes", limit: 60 } });
  if (!auth.ok) return auth.response;
  return NextResponse.json({ changes: await listMemberChanges(auth.profile.organizationId) });
}
