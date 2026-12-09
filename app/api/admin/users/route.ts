import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";

// 管理者専用: 自分と同じ組織のユーザー一覧を取得する。
// (Firestoreのセキュリティルール上、usersコレクションはクライアントから直接
//  一覧取得できないようにしているため、Admin SDK経由で提供する)

export async function GET(req: NextRequest) {
  const auth = await verifyRequest(req, { admin: true });
  if (!auth.ok) return auth.response;
  const callerProfile = auth.profile;

  const snap = await getAdminDb()
    .collection("users")
    .where("organizationId", "==", callerProfile.organizationId)
    .get();

  const users = snap.docs.map((d) => {
    const data = d.data();
    return {
      uid: d.id,
      name: data.name,
      email: data.email,
      category: data.category,
      accessLevel: data.accessLevel,
      status: data.status === "disabled" ? "disabled" : "active",
    };
  });

  return NextResponse.json({ users });
}
