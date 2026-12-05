import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { normalizeJobTypes } from "@/lib/jobTypes";
import { getOrgJobTypes } from "@/lib/jobTypesServer";

// 管理者専用: 自組織の職種一覧の取得(GET)と置き換え(PUT)。

export async function GET(req: NextRequest) {
  const auth = await verifyRequest(req, { admin: true });
  if (!auth.ok) return auth.response;
  return NextResponse.json({ jobTypes: await getOrgJobTypes(auth.profile.organizationId) });
}

export async function PUT(req: NextRequest) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "job-types", limit: 30 } });
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => null);
  const jobTypes = normalizeJobTypes(body?.jobTypes);
  if (!jobTypes) {
    return NextResponse.json({ error: "職種は1〜30件、各20文字以内で入力してください" }, { status: 400 });
  }
  const { organizationId } = auth.profile;
  await getAdminDb().collection("org_settings").doc(organizationId).set(
    { organizationId, jobTypes, updatedAt: new Date(), updatedBy: auth.uid },
    { merge: true }
  );
  return NextResponse.json({ jobTypes });
}
