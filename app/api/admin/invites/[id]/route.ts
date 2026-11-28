import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { belongsToOrg, type InviteDoc } from "@/lib/invites";

// 管理者専用: 招待の取り消し。自組織の招待のみ。他組織・存在しないIDはどちらも404。
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "invite-revoke", limit: 30 } });
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;
  if (!id || id.length > 128 || id.includes("/")) {
    return NextResponse.json({ error: "招待が見つかりません" }, { status: 404 });
  }
  const db = getAdminDb();
  const ref = db.collection("invites").doc(id);
  try {
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const inv = snap.data() as InviteDoc | undefined;
      if (!snap.exists || !inv || !belongsToOrg(inv, auth.profile.organizationId)) return "notfound" as const;
      if (inv.status === "used") return "used" as const;
      if (inv.status !== "revoked") tx.update(ref, { status: "revoked", revokedAtMs: Date.now() });
      return "ok" as const;
    });
    if (result === "notfound") return NextResponse.json({ error: "招待が見つかりません" }, { status: 404 });
    if (result === "used") return NextResponse.json({ error: "使用済みの招待は取り消せません" }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("invite revoke failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "取り消しに失敗しました" }, { status: 500 });
  }
}
