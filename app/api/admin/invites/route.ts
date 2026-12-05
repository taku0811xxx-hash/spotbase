import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { generateInviteToken, hashInviteToken } from "@/lib/inviteToken";
import {
  buildInviteDoc, effectiveStatus, isInviteCategory, isValidEmail, parseExpiryDays,
  type InviteDoc,
} from "@/lib/invites";
import { getOrgJobTypes } from "@/lib/jobTypesServer";

// 管理者専用: 招待の発行(POST)と一覧(GET)。組織IDは常に認証済みプロフィールから決める。

export async function POST(req: NextRequest) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "invite-create", limit: 20 } });
  if (!auth.ok) return auth.response;
  const { uid, profile } = auth;

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) ?? {};
  } catch {
    return NextResponse.json({ error: "入力が正しくありません" }, { status: 400 });
  }
  // 招待で作れるのは member のみ。それ以外の指定は拒否する。
  if (body.accessLevel !== undefined && body.accessLevel !== "member") {
    return NextResponse.json({ error: "招待で発行できるのは一般ユーザーのみです" }, { status: 400 });
  }
  if (!isInviteCategory(body.category, await getOrgJobTypes(profile.organizationId))) {
    return NextResponse.json({ error: "職種が正しくありません" }, { status: 400 });
  }
  if (!isValidEmail(body.email)) {
    return NextResponse.json({ error: "招待先のメールアドレスが正しくありません" }, { status: 400 });
  }
  const days = parseExpiryDays(body.expiresInDays);
  if (days === null) {
    return NextResponse.json({ error: "有効期限が正しくありません" }, { status: 400 });
  }

  const token = generateInviteToken();
  const now = Date.now();
  const doc = buildInviteDoc({
    tokenHash: hashInviteToken(token),
    email: body.email,
    organizationId: profile.organizationId, // クライアント入力は使わない
    organizationName: profile.organizationName ?? "",
    category: body.category,
    createdBy: uid, // 発行した管理者のuid
    nowMs: now,
    expiryDays: days,
  });
  try {
    const ref = await getAdminDb().collection("invites").add(doc);
    // トークンはこのレスポンスでのみ返す(DBにはハッシュしか無いため再表示できない)
    return NextResponse.json({ id: ref.id, token, expiresAtMs: doc.expiresAtMs });
  } catch (err) {
    console.error("invite create failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "招待の発行に失敗しました" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const auth = await verifyRequest(req, { admin: true });
  if (!auth.ok) return auth.response;
  try {
    const snap = await getAdminDb()
      .collection("invites")
      .where("organizationId", "==", auth.profile.organizationId)
      .get();
    const now = Date.now();
    const invites = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as InviteDoc) }))
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 100)
      .map((i) => ({
        id: i.id,
        status: effectiveStatus(i, now),
        category: i.category,
        email: i.email ?? "", // 自組織の管理者にだけ返す
        createdAtMs: i.createdAtMs,
        expiresAtMs: i.expiresAtMs,
        usedAtMs: i.usedAtMs ?? null,
      })); // tokenHash・作成者uid等は返さない
    return NextResponse.json({ invites });
  } catch (err) {
    console.error("invite list failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "招待の取得に失敗しました" }, { status: 500 });
  }
}
