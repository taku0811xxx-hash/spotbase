// APIルート(Route Handler)共通の認証・認可・簡易レート制限ヘルパー。
//
// 使い方:
//   const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "ai", limit: 10 } });
//   if (!auth.ok) return auth.response;
//   const { uid, profile } = auth;
//
// - Authorization: Bearer <Firebase IDトークン> を Admin SDK で検証する(未認証は401)。
// - users/{uid} が存在しないユーザー(photo会員など)は403。
// - admin: true の場合は users の accessLevel === "admin" のみ許可(403)。
// - rateLimit: ユーザー(uid)単位・キー単位の固定ウィンドウ制限(超過は429)。
//   カウンタはサーバーインスタンスのメモリ上にあるため、Vercelのサーバーレスでは
//   インスタンスごと・コールドスタートで0に戻る「ベストエフォート」の制限。
//   厳密に制限したい場合はFirestore/Redis等の共有ストアへ置き換えること。

import { NextResponse, type NextRequest } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebaseAdmin";
import { timed } from "@/lib/perf";
import { DISABLED_ERROR_CODE, DISABLED_MESSAGE, isDisabled } from "@/lib/memberModel";

export type VerifiedProfile = {
  organizationId: string;
  category: string;
  accessLevel: "admin" | "member";
  name?: string;
  organizationName?: string;
};

export type VerifyResult =
  | { ok: true; uid: string; profile: VerifiedProfile }
  | { ok: false; response: NextResponse };

type RateLimitOption = { key: string; limit: number; windowMs?: number };

const buckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(uid: string, opt: RateLimitOption): boolean {
  const now = Date.now();
  const windowMs = opt.windowMs ?? 60_000;
  const id = `${opt.key}:${uid}`;
  const b = buckets.get(id);
  if (!b || b.resetAt <= now) {
    buckets.set(id, { count: 1, resetAt: now + windowMs });
    // メモリ肥大防止: 期限切れエントリを時々掃除する
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    }
    return true;
  }
  if (b.count >= opt.limit) return false;
  b.count += 1;
  return true;
}

// uid 以外の単位(組織など)で数える固定ウィンドウ制限。同じくインスタンスごとのベストエフォート。
export function withinRateLimit(id: string, limit: number, windowMs: number): boolean {
  return checkRateLimit(id, { key: "shared", limit, windowMs });
}

function fail(status: number, error: string, code?: string): VerifyResult {
  return { ok: false, response: NextResponse.json({ error, ...(code && { code }) }, { status }) };
}

// 参加用API専用: allowNoOrg: true を明示したときだけ、組織に属さないアカウントも通す
// (この場合は uid だけを返す。組織の判定は呼び出し側のトランザクション内で行う)。
// 既定(allowNoOrg 未指定)は「組織なしは403」。admin と同時には指定できない。
export type VerifyResultNoOrg = { ok: true; uid: string } | { ok: false; response: NextResponse };

export async function verifyRequest(
  req: NextRequest | Request,
  opts: { allowNoOrg: true; admin?: never; rateLimit?: RateLimitOption }
): Promise<VerifyResultNoOrg>;
export async function verifyRequest(
  req: NextRequest | Request,
  opts?: { admin?: boolean; rateLimit?: RateLimitOption; allowNoOrg?: false }
): Promise<VerifyResult>;
export async function verifyRequest(
  req: NextRequest | Request,
  opts: { admin?: boolean; rateLimit?: RateLimitOption; allowNoOrg?: boolean } = {}
): Promise<VerifyResult | VerifyResultNoOrg> {
  const idToken = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!idToken) return fail(401, "認証情報がありません");

  let uid: string;
  try {
    uid = (await timed("auth.verifyIdToken", getAdminAuth().verifyIdToken(idToken))).uid;
  } catch (err) {
    console.error("verifyIdToken failed:", err instanceof Error ? err.message : err);
    return fail(401, "認証に失敗しました");
  }

  const snap = await timed("auth.users", getAdminDb().collection("users").doc(uid).get(), () => 1);
  const data = snap.data();
  // 無効のメンバーは、参加用を含むすべてのAPIで拒否する
  if (isDisabled(data)) return fail(403, DISABLED_MESSAGE, DISABLED_ERROR_CODE);

  if (opts.allowNoOrg === true) {
    if (opts.rateLimit && !checkRateLimit(uid, opts.rateLimit)) {
      return fail(429, "リクエストが多すぎます。しばらく待ってからお試しください");
    }
    return { ok: true, uid };
  }

  // 組織に属さない(organizationId が欠落・空・文字列以外)アカウントは、この共通ヘルパー経由の
  // 全APIで403。「空同士が等しい」比較が起きないよう、ここで必ず弾く。
  if (!snap.exists || !data || typeof data.organizationId !== "string" || data.organizationId.trim() === "") {
    return fail(403, "この操作を行う権限がありません");
  }
  const profile: VerifiedProfile = {
    organizationId: data.organizationId,
    category: data.category,
    accessLevel: data.accessLevel === "admin" ? "admin" : "member",
    name: data.name,
    organizationName: data.organizationName,
  };
  if (opts.admin && profile.accessLevel !== "admin") {
    return fail(403, "管理者のみ実行できます");
  }
  if (opts.rateLimit && !checkRateLimit(uid, opts.rateLimit)) {
    return fail(429, "リクエストが多すぎます。しばらく待ってからお試しください");
  }
  return { ok: true, uid, profile };
}

// pinId が呼び出しユーザーの組織のピンであることを確認する(Admin SDKでpinsを更新する前に使う)。
export async function canAccessPin(profile: VerifiedProfile, pinId: string): Promise<boolean> {
  const snap = await getAdminDb().collection("pins").doc(pinId).get();
  const pin = snap.data();
  if (!snap.exists || !pin) return false;
  return pin.organizationId === profile.organizationId && !pin.deletedAt;
}
