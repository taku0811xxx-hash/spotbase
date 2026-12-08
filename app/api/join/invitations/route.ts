import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { canAccept, normalizeEmail, type InvitationDoc } from "@/lib/invites";
import { INVITATIONS } from "@/lib/invitationServer";

// 参加用API: ログイン中の本人の、確認済みメールアドレスあての招待だけを返す。
// 未確認のメールには、招待の有無に関係なく verified: false だけを返す。

export async function GET(req: NextRequest) {
  const auth = await verifyRequest(req, { allowNoOrg: true, rateLimit: { key: "join-list", limit: 30 } });
  if (!auth.ok) return auth.response;
  try {
    const account = await getAdminAuth().getUser(auth.uid);
    if (!account.emailVerified || !account.email) return NextResponse.json({ verified: false, invitations: [] });
    const db = getAdminDb();
    const [user, snap] = await Promise.all([
      db.collection("users").doc(auth.uid).get(),
      db.collection(INVITATIONS).where("email", "==", normalizeEmail(account.email)).get(),
    ]);
    const now = Date.now();
    const invitations = snap.docs
      .map((d) => ({ id: d.id, inv: d.data() as InvitationDoc }))
      .filter(({ inv }) =>
        canAccept({ invitation: inv, accountEmail: account.email, emailVerified: true, userDocExists: user.exists, nowMs: now }))
      .map(({ id, inv }) => ({ id, organizationName: inv.organizationName, category: inv.category }));
    return NextResponse.json({ verified: true, invitations });
  } catch (err) {
    console.error("join invitations failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "招待を確認できませんでした" }, { status: 500 });
  }
}
