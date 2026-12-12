import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { nextSendCounter, type SendCounter } from "@/lib/inquiryModel";
import { getClientIp } from "@/lib/rateLimitIp";
import { SURVEY_BRANCH, SURVEY_OTHER_MAX, SURVEY_QUESTIONS, SURVEY_RETENTION_DAYS, SURVEY_VERSION } from "@/lib/surveyContent";
import { isSurveyEnabled } from "@/lib/surveyEnabled";
import { parseSurvey, SURVEY_HONEYPOT, SURVEY_IP_LIMIT, SURVEY_MIN_FILL_MS, surveyExpireAt, usesRetiredOption } from "@/lib/surveyModel";

// アンケートの回答(公開API。ログイン前の人が使うので verifyRequest の対象外)。
// 保存するのは版・回答者の区分・回答・任意の連絡先・日時・削除期限(expireAt)だけ。送信元の制限用には、鍵付きハッシュと回数だけを持つ(IPそのものは保存しない)。
const MAX_BODY = 20_000;

const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  if (!isSurveyEnabled()) return fail(404, "受け付けていません");
  if (!req.headers.get("content-type")?.startsWith("application/json")) return fail(415, "形式が正しくありません");
  const raw = await req.text();
  if (raw.length > MAX_BODY) return fail(413, "入力が長すぎます");
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) ?? {};
  } catch {
    return fail(400, "形式が正しくありません");
  }
  if (body[SURVEY_HONEYPOT]) return NextResponse.json({ ok: true }); // 罠欄: 成功を装って捨てる
  if (typeof body.elapsedMs !== "number" || body.elapsedMs < SURVEY_MIN_FILL_MS) {
    return fail(429, "送信が早すぎます。数秒おいて、もう一度お試しください");
  }
  // 古い版の画面を開いたままの送信は受け付けない(版を取り違えて保存しない)
  if (body.version !== SURVEY_VERSION || usesRetiredOption(body.answers, SURVEY_QUESTIONS)) return fail(409, "アンケートが更新されました。ページを再読み込みしてください");
  const parsed = parseSurvey(body, SURVEY_QUESTIONS, { branch: SURVEY_BRANCH, otherMax: SURVEY_OTHER_MAX });
  if (!parsed.ok) return fail(400, parsed.error);

  const secret = process.env.FIREBASE_PRIVATE_KEY;
  if (!secret) return fail(500, "送信できませんでした");
  const hash = (v: string) => createHmac("sha256", secret).update(v).digest("hex");

  try {
    const db = getAdminDb();
    const limits = db.collection("contact_rate_limits"); // お問い合わせと同じカウンタ(接頭辞 survey- で分ける)
    const targets: { ref: FirebaseFirestore.DocumentReference; limit?: { intervalMs: number; perDay: number } }[] = [
      { ref: limits.doc(`survey-ip-${hash(`ip:${getClientIp(req)}`)}`), limit: SURVEY_IP_LIMIT },
    ];
    const { contact } = parsed.data;
    if (contact) targets.push({ ref: limits.doc(`survey-email-${hash(`email:${contact.toLowerCase()}`)}`) });
    const accepted = await db.runTransaction(async (tx) => {
      const now = Date.now();
      const snaps = await tx.getAll(...targets.map((t) => t.ref));
      const next = snaps.map((s, i) => nextSendCounter(s.data() as SendCounter | undefined, now, targets[i].limit));
      if (next.some((n) => !n)) return false;
      next.forEach((n, i) => tx.set(targets[i].ref, { ...n, expireAt: new Date(now + 2 * 86_400_000) }));
      tx.create(db.collection("survey_responses").doc(), { ...parsed.data, version: SURVEY_VERSION, createdAt: now, expireAt: surveyExpireAt(now, SURVEY_RETENTION_DAYS) });
      return true;
    });
    if (!accepted) return fail(429, "短い間に続けて送信されています。時間をおいて、もう一度お試しください");
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("survey failed:", err instanceof Error ? err.message : "unknown"); // 回答はログに出さない
    return fail(500, "送信できませんでした。時間をおいて、もう一度お試しください");
  }
}
