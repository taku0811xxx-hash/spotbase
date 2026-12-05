import { NextRequest, NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { isRecordKind } from "@/lib/recordKinds";
import { parseProductionName } from "@/lib/productionModel";

// 作品マスタへの登録(同じ組織の全員)。同じ名前・種別があれば、それを返す。
export async function POST(req: NextRequest) {
  const auth = await verifyRequest(req, { rateLimit: { key: "production-create", limit: 30 } });
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => null);
  const name = parseProductionName(body?.name);
  if (!name || !isRecordKind(body?.kind)) {
    return NextResponse.json({ error: "作品名(100文字以内)と種別を入力してください" }, { status: 400 });
  }
  const { organizationId } = auth.profile;
  const col = getAdminDb().collection("productions");
  const same = await col.where("organizationId", "==", organizationId).where("name", "==", name).get();
  const found = same.docs.find((d) => d.data().kind === body.kind && !d.data().disabled);
  if (found) return NextResponse.json({ id: found.id, name });
  const ref = await col.add({
    organizationId, name, kind: body.kind, defaultSecret: body.defaultSecret === true,
    disabled: false, mergedInto: null, createdBy: auth.uid, createdAt: Timestamp.now(),
  });
  return NextResponse.json({ id: ref.id, name });
}
