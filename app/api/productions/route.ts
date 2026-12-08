import { NextRequest, NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { isRecordKind } from "@/lib/recordKinds";
import { canSeeProduction, parseProductionName } from "@/lib/productionModel";

// 作品マスタの一覧。秘匿作品は作成者と管理者にだけ返す。
export async function GET(req: NextRequest) {
  const auth = await verifyRequest(req);
  if (!auth.ok) return auth.response;
  const actor = { uid: auth.uid, isAdmin: auth.profile.accessLevel === "admin" };
  const snap = await getAdminDb().collection("productions")
    .where("organizationId", "==", auth.profile.organizationId).get();
  const productions = snap.docs
    .map((d) => ({ id: d.id, data: d.data() }))
    .filter(({ data }) => !data.deletedAt && canSeeProduction(data, actor))
    .map(({ id, data }) => ({
      id, name: data.name, kind: data.kind, secret: data.secret === true,
      defaultSecret: data.defaultSecret === true, disabled: data.disabled === true, mergedInto: data.mergedInto ?? null,
    }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), "ja"));
  return NextResponse.json({ productions });
}

// 作品マスタへの登録(同じ組織の全員)。自分に見える同じ名前・種別があれば、それを返す。
export async function POST(req: NextRequest) {
  const auth = await verifyRequest(req, { rateLimit: { key: "production-create", limit: 30 } });
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => null);
  const name = parseProductionName(body?.name);
  if (!name || !isRecordKind(body?.kind)) {
    return NextResponse.json({ error: "作品名(100文字以内)と種別を入力してください" }, { status: 400 });
  }
  const { organizationId } = auth.profile;
  const secret = body.secret === true;
  const actor = { uid: auth.uid, isAdmin: auth.profile.accessLevel === "admin" };
  const col = getAdminDb().collection("productions");
  const same = await col.where("organizationId", "==", organizationId).where("name", "==", name).get();
  // 他人の秘匿作品は、存在も知らせない(新しく登録される)
  const found = same.docs.find((d) => {
    const p = d.data();
    return p.kind === body.kind && !p.disabled && !p.deletedAt && (p.secret === true) === secret && canSeeProduction(p, actor);
  });
  if (found) return NextResponse.json({ id: found.id, name });
  const ref = await col.add({
    organizationId, name, kind: body.kind, secret, defaultSecret: secret,
    disabled: false, mergedInto: null, createdBy: auth.uid, createdAt: Timestamp.now(),
  });
  return NextResponse.json({ id: ref.id, name });
}
