// アンケートの入力の検証と集計(外部依存なし)。画面とAPIで共有する。クライアントの検証は信用しない。
import type { SurveyQuestion } from "./surveyContent";

// lib/inquiryModel.ts の EMAIL_PATTERN と同じ(単体テストが拡張子なしの import を解決できないため、ここに置く)
const EMAIL_PATTERN = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;

// 保存した回答の削除期限(保存時刻 + 保存日数)。Firestore に Date を渡すと Timestamp として保存される。
export const surveyExpireAt = (now: number, days: number) => new Date(now + days * 86_400_000);

export const SURVEY_HONEYPOT = "website";
export const SURVEY_MIN_FILL_MS = 5000; // 表示から送信までの最短時間
// 同じ職場(同じIP)から複数人が回答することがあるので、IPごとの制限はお問い合わせより緩くする
export const SURVEY_IP_LIMIT = { intervalMs: 10_000, perDay: 20 };

export type SurveyAnswer = string | string[] | number;
export type SurveyData = { answers: Record<string, SurveyAnswer>; email?: string };

const CONTROL = /[\u0000-\u001f\u007f]/;
const isEmpty = (v: unknown) =>
  v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && v.length === 0);

export function parseSurvey(
  body: unknown,
  questions: readonly SurveyQuestion[]
): { ok: true; data: SurveyData } | { ok: false; error: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const raw = (b.answers && typeof b.answers === "object" && !Array.isArray(b.answers) ? b.answers : {}) as Record<string, unknown>;
  const data: SurveyData = { answers: {} };
  for (const q of questions) {
    const v = raw[q.id];
    if (isEmpty(v)) {
      if (q.required) return { ok: false, error: `「${q.label}」は必須です` };
      continue;
    }
    const bad = { ok: false as const, error: `「${q.label}」の入力が正しくありません` };
    if (q.type === "single") {
      if (typeof v !== "string" || !q.options?.includes(v)) return bad;
      data.answers[q.id] = v;
    } else if (q.type === "multi") {
      if (!Array.isArray(v) || v.length > (q.options?.length ?? 0) || v.some((x) => typeof x !== "string" || !q.options?.includes(x))) return bad;
      const chosen = new Set(v as string[]);
      data.answers[q.id] = q.options!.filter((o) => chosen.has(o)); // 重複は除き、選択肢の順に並べる
    } else if (q.type === "scale") {
      if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 5) return bad;
      data.answers[q.id] = v;
    } else if (q.type === "text") {
      if (typeof v !== "string") return bad;
      const t = v.replace(/\r\n?/g, "\n").trim();
      if ([...t].length > (q.maxLength ?? 1000)) return { ok: false, error: `「${q.label}」は${q.maxLength ?? 1000}文字以内にしてください` };
      data.answers[q.id] = t;
    } else {
      if (typeof v !== "string") return bad;
      const t = v.trim();
      if (t.length > 254 || CONTROL.test(t) || !EMAIL_PATTERN.test(t)) return { ok: false, error: "メールアドレスの形式が正しくありません" };
      data.email = t; // メールは回答とは分けて持つ(集計に使わない)
    }
  }
  return { ok: true, data };
}

export type QuestionStat =
  | { id: string; label: string; kind: "choice"; answered: number; counts: { option: string; count: number; pct: number }[] }
  | { id: string; label: string; kind: "scale"; answered: number; average: number | null; counts: { option: string; count: number; pct: number }[] };

// 選択式と5段階の集計。割合は、その質問に答えた人数に対するもの(複数選択は合計が100%を超える)
export function aggregateSurvey(
  rows: { answers?: Record<string, unknown> }[],
  questions: readonly SurveyQuestion[]
): QuestionStat[] {
  const out: QuestionStat[] = [];
  for (const q of questions) {
    if (q.type !== "single" && q.type !== "multi" && q.type !== "scale") continue;
    const options = q.type === "scale" ? ["1", "2", "3", "4", "5"] : [...(q.options ?? [])];
    const counts = new Map(options.map((o) => [o, 0]));
    let answered = 0;
    let sum = 0;
    for (const r of rows) {
      const v = r.answers?.[q.id];
      const picks = (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]).map(String).filter((x) => counts.has(x));
      if (picks.length === 0) continue;
      answered++;
      for (const p of picks) counts.set(p, (counts.get(p) ?? 0) + 1);
      if (q.type === "scale") sum += Number(picks[0]);
    }
    const list = options.map((option) => ({ option, count: counts.get(option) ?? 0, pct: answered ? Math.round(((counts.get(option) ?? 0) / answered) * 1000) / 10 : 0 }));
    out.push(q.type === "scale"
      ? { id: q.id, label: q.label, kind: "scale", answered, average: answered ? Math.round((sum / answered) * 100) / 100 : null, counts: list }
      : { id: q.id, label: q.label, kind: "choice", answered, counts: list });
  }
  return out;
}
