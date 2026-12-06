import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { HONEYPOT_FIELD, MIN_FILL_MS, nextSendCounter, parseInquiry, type SendCounter } from "@/lib/inquiryModel";
import { isContactFormEnabled, isLpVisible } from "@/lib/lpContent";
import { getClientIp } from "@/lib/rateLimitIp";

// LPのお問い合わせ(公開API。ログイン前の人が使うので verifyRequest の対象外)。
// 保存するのは送信内容・日時・状態だけ。送信元の制限用には、鍵付きハッシュと回数だけを持つ。
const MAX_BODY = 20_000;

const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  if (!isContactFormEnabled() || !isLpVisible()) return fail(404, "受け付けていません");
  // JSON 以外は受けない(他サイトのフォームから直接送れないようにする)
  if (!req.headers.get("content-type")?.startsWith("application/json")) return fail(415, "形式が正しくありません");
  const raw = await req.text();
  if (raw.length > MAX_BODY) return fail(413, "入力が長すぎます");
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) ?? {};
  } catch {
    return fail(400, "形式が正しくありません");
  }
  // 罠欄に入力があれば、成功を装って捨てる
  if (body[HONEYPOT_FIELD]) return NextResponse.json({ ok: true });
  if (typeof body.elapsedMs !== "number" || body.elapsedMs < MIN_FILL_MS) {
    return fail(429, "送信が早すぎます。数秒おいて、もう一度お試しください");
  }
  const parsed = parseInquiry(body);
  if (!parsed.ok) return fail(400, parsed.error);

  const secret = process.env.FIREBASE_PRIVATE_KEY;
  if (!secret) return fail(500, "送信できませんでした");
  const hash = (v: string) => createHmac("sha256", secret).update(v).digest("hex");

  try {
    const db = getAdminDb();
    const limits = db.collection("contact_rate_limits");
    const refs = [
      limits.doc(`ip-${hash(`ip:${getClientIp(req)}`)}`),
      limits.doc(`email-${hash(`email:${parsed.data.email.toLowerCase()}`)}`),
    ];
    const accepted = await db.runTransaction(async (tx) => {
      const now = Date.now();
      const snaps = await tx.getAll(...refs);
      const next = snaps.map((s) => nextSendCounter(s.data() as SendCounter | undefined, now));
      if (next.some((n) => !n)) return false;
      // expireAt は Firestore の TTL ポリシーで古いカウンタを消すためのもの
      next.forEach((n, i) => tx.set(refs[i], { ...n, expireAt: new Date(now + 2 * 86_400_000) }));
      tx.create(db.collection("contact_inquiries").doc(), { ...parsed.data, createdAt: now, status: "open" });
      return true;
    });
    if (!accepted) return fail(429, "短い間に続けて送信されています。時間をおいて、もう一度お試しください");
    return NextResponse.json({ ok: true });
  } catch (err) {
    // 入力内容はログに出さない
    console.error("contact failed:", err instanceof Error ? err.message : "unknown");
    return fail(500, "送信できませんでした。時間をおいて、もう一度お試しください");
  }
}
