import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { checkIpRateLimit, getClientIp } from "@/lib/rateLimitIp";
import { hashInviteToken } from "@/lib/inviteToken";
import { canClaim, isValidTokenFormat, maskEmail, type InviteDoc } from "@/lib/invites";

// 未認証: 招待リンクが有効かと、組織名・招待先メールの伏せたヒントだけを返す(内部情報・作成者・分類は返さない)。
// 無効な理由(期限切れ/使用済み/取り消し/存在しない)は区別せず valid:false のみ。
export async function POST(req: NextRequest) {
  if (!checkIpRateLimit("join-verify", getClientIp(req), 30, 60_000)) {
    return NextResponse.json({ error: "リクエストが多すぎます。しばらく待ってからお試しください" }, { status: 429 });
  }
  try {
    const body = await req.json().catch(() => null);
    const token = body?.token;
    if (!isValidTokenFormat(token)) return NextResponse.json({ valid: false });
    const snap = await getAdminDb()
      .collection("invites")
      .where("tokenHash", "==", hashInviteToken(token))
      .limit(1)
      .get();
    const inv = snap.docs[0]?.data() as InviteDoc | undefined;
    if (!inv || !canClaim(inv, Date.now())) return NextResponse.json({ valid: false });
    return NextResponse.json({
      valid: true,
      organizationName: inv.organizationName,
      emailHint: maskEmail(inv.email ?? ""), // 招待先メールの一部を伏せたもの(例: a***@gmail.com)
    });
  } catch (err) {
    console.error("join verify failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ valid: false });
  }
}
