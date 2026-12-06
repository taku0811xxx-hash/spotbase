// お問い合わせの入力の検証と送信間隔の判定(外部依存なし)。画面とAPIで共有する。
export const INQUIRY_SUBJECTS = ["導入のご相談", "デモのご依頼", "機能・料金について", "その他"] as const;
export const INQUIRY_MAX = { name: 50, company: 100, email: 254, message: 2000 };
export const HONEYPOT_FIELD = "website";
export const MIN_FILL_MS = 3000; // 表示から送信までの最短時間
export const SEND_INTERVAL_MS = 60_000; // 同じ送信元・同じメールの最短間隔
export const SEND_LIMIT_PER_DAY = 5;
const DAY = 86_400_000;

export type Inquiry = { name: string; company: string; email: string; subject: string; message: string };

const EMAIL_PATTERN = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;
const LABELS = { name: "お名前", company: "会社名・組織名", email: "メールアドレス", message: "内容" } as const;

// 画面の入力は信用しない。型・長さ・形式をすべて確かめる。
export function parseInquiry(body: unknown): { ok: true; data: Inquiry } | { ok: false; error: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const data = {} as Inquiry;
  for (const key of ["name", "company", "email", "message"] as const) {
    const v = typeof b[key] === "string" ? (b[key] as string).replace(/\r\n?/g, "\n").trim() : "";
    if (!v) return { ok: false, error: `${LABELS[key]}を入力してください` };
    if ([...v].length > INQUIRY_MAX[key]) return { ok: false, error: `${LABELS[key]}は${INQUIRY_MAX[key]}文字以内にしてください` };
    // 内容以外は1行(改行や制御文字を受け付けない)
    if (key !== "message" && /[\u0000-\u001f\u007f]/.test(v)) return { ok: false, error: `${LABELS[key]}に使えない文字があります` };
    data[key] = v;
  }
  if (!EMAIL_PATTERN.test(data.email)) return { ok: false, error: "メールアドレスの形式が正しくありません" };
  if (!INQUIRY_SUBJECTS.includes(b.subject as (typeof INQUIRY_SUBJECTS)[number])) return { ok: false, error: "ご用件を選んでください" };
  data.subject = b.subject as string;
  if (b.agreed !== true) return { ok: false, error: "プライバシーポリシーへの同意が必要です" };
  return { ok: true, data };
}

export type SendCounter = { windowStart: number; count: number; lastAt: number };

// 送ってよければ次のカウンタ、制限中なら null
export function nextSendCounter(
  current: SendCounter | undefined,
  now: number,
  limits: { intervalMs: number; perDay: number } = { intervalMs: SEND_INTERVAL_MS, perDay: SEND_LIMIT_PER_DAY }
): SendCounter | null {
  if (current && now - current.lastAt < limits.intervalMs) return null;
  if (!current || now - current.windowStart >= DAY) return { windowStart: now, count: 1, lastAt: now };
  if (current.count >= limits.perDay) return null;
  return { windowStart: current.windowStart, count: current.count + 1, lastAt: now };
}
