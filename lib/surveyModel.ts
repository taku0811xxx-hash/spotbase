// アンケートの入力の検証と集計(外部依存なし)。画面とAPIで共有する。クライアントの検証は信用しない。
import type { SurveyAudience, SurveyQuestion } from "./surveyContent";

// lib/inquiryModel.ts の EMAIL_PATTERN と同じ(単体テストが拡張子なしの import を解決できないため、ここに置く)
const EMAIL_PATTERN = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;

// 保存した回答の削除期限(保存時刻 + 保存日数)。Firestore に Date を渡すと Timestamp として保存される。
export const surveyExpireAt = (now: number, days: number) => new Date(now + days * 86_400_000);

export const SURVEY_HONEYPOT = "website";
export const SURVEY_MIN_FILL_MS = 5000; // 表示から送信までの最短時間
// 同じ職場(同じIP)から複数人が回答することがあるので、IPごとの制限はお問い合わせより緩くする
export const SURVEY_IP_LIMIT = { intervalMs: 10_000, perDay: 20 };

export type SurveyAnswer = string | string[] | number;
export type SurveyData = { answers: Record<string, SurveyAnswer>; email?: string; contact?: string; audience?: SurveyAudience };
export type SurveyBranch = { id: string; managerValue: string };

export const surveyAudience = (answers: Record<string, unknown>, branch: SurveyBranch): SurveyAudience | undefined => {
  const v = answers[branch.id];
  return typeof v !== "string" || !v ? undefined : v === branch.managerValue ? "manager" : "field";
};

// 複数選択の、押したあとの選択。排他の選択肢を選ぶとほかが外れ、ほかを選ぶと排他の選択肢が外れる。
// 上限まで選んでいるときは、新しい選択を受け付けない
export function toggleOption(current: readonly string[], option: string, exclusive?: string, max?: number): string[] {
  if (current.includes(option)) return current.filter((o) => o !== option);
  if (option === exclusive) return [option];
  const kept = current.filter((o) => o !== exclusive);
  return max && kept.length >= max ? [...current] : [...kept, option];
}

// 外した選択肢を含む回答か(更新前の画面のまま送信した)
export const usesRetiredOption = (answers: unknown, questions: readonly SurveyQuestion[]) =>
  questions.some((q) => q.retiredOptions?.some((o) => [(answers as Record<string, unknown> | null)?.[q.id]].flat().includes(o)));

// いまの回答で表示する質問(分岐と showIf)。画面とサーバーで同じ判定を使う
export function visibleQuestions(
  answers: Record<string, unknown>,
  questions: readonly SurveyQuestion[],
  branch: SurveyBranch
): SurveyQuestion[] {
  const audience = surveyAudience(answers, branch);
  return questions.filter((q) =>
    (!q.audience || q.audience === audience) && (!q.afterBranch || !!audience) && (!q.showIf || answers[q.showIf.id] === q.showIf.value));
}

const CONTROL = /[\u0000-\u001f\u007f]/;
const isEmpty = (v: unknown) =>
  v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && v.length === 0);

export function parseSurvey(
  body: unknown,
  questions: readonly SurveyQuestion[],
  { branch, otherMax = 200 }: { branch?: SurveyBranch; otherMax?: number } = {}
): { ok: true; data: SurveyData } | { ok: false; error: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const raw = (b.answers && typeof b.answers === "object" && !Array.isArray(b.answers) ? b.answers : {}) as Record<string, unknown>;
  const data: SurveyData = { answers: {} };
  let shown = questions;
  if (branch && questions.some((q) => q.id === branch.id)) {
    shown = visibleQuestions(raw, questions, branch);
    // 表示されないはずの質問への回答は、黙って捨てずに拒否する
    const hidden = questions.find((q) => !shown.includes(q) && !isEmpty(raw[q.id]));
    if (hidden) return { ok: false, error: `「${hidden.label}」は、選んだ内容では回答できません` };
    if (questions.some((q) => q.audience)) data.audience = surveyAudience(raw, branch); // 分岐のない版は区分を持たない
  }
  for (const q of questions) {
    if (!q.otherOption) continue;
    const v = raw[`${q.id}_other`];
    if (isEmpty(v)) continue;
    const picked = q.type === "multi" ? Array.isArray(raw[q.id]) && (raw[q.id] as unknown[]).includes(q.otherOption) : raw[q.id] === q.otherOption;
    if (typeof v !== "string" || !picked || CONTROL.test(v.trim())) return { ok: false, error: `「${q.label}」の入力が正しくありません` };
    if ([...v.trim()].length > otherMax) return { ok: false, error: `「${q.label}」のその他は${otherMax}文字以内にしてください` };
    data.answers[`${q.id}_other`] = v.trim();
  }
  for (const q of shown) {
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
      if (q.exclusiveOption && chosen.has(q.exclusiveOption) && chosen.size > 1) return { ok: false, error: `「${q.label}」の「${q.exclusiveOption}」は、ほかの選択肢と同時に選べません` };
      if (q.maxSelections && chosen.size > q.maxSelections) return { ok: false, error: `「${q.label}」は${q.maxSelections}つまで選べます` };
      data.answers[q.id] = q.options!.filter((o) => chosen.has(o)); // 重複は除き、選択肢の順に並べる
    } else if (q.type === "scale") {
      if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 5) return bad;
      data.answers[q.id] = v;
    } else if (q.type === "text") {
      if (typeof v !== "string") return bad;
      const t = v.replace(/\r\n?/g, "\n").trim();
      if ([...t].length > (q.maxLength ?? 1000)) return { ok: false, error: `「${q.label}」は${q.maxLength ?? 1000}文字以内にしてください` };
      data.answers[q.id] = t;
    } else if (q.type === "contact") {
      if (typeof v !== "string" || CONTROL.test(v.trim())) return bad;
      const t = v.trim();
      if ([...t].length > (q.maxLength ?? 200)) return { ok: false, error: `「${q.label}」は${q.maxLength ?? 200}文字以内にしてください` };
      data.contact = t; // 連絡先は個人情報。回答とは分けて持つ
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
  | { id: string; label: string; kind: "choice"; answered: number; counts: OptionCount[] }
  | { id: string; label: string; kind: "scale"; answered: number; average: number | null; counts: OptionCount[] };
export type OptionCount = { option: string; count: number; pct: number; group?: string }; // group: 見出し。"" は見出しなし
export const RETIRED_GROUP = "以前の選択肢";

// 選択式と5段階の集計。割合は、その質問に答えた人数に対するもの(複数選択は合計が100%を超える)
export function aggregateSurvey(
  rows: { answers?: Record<string, unknown> }[],
  questions: readonly SurveyQuestion[]
): QuestionStat[] {
  const out: QuestionStat[] = [];
  for (const q of questions) {
    if (q.type !== "single" && q.type !== "multi" && q.type !== "scale") continue;
    const options = q.type === "scale" ? ["1", "2", "3", "4", "5"] : [...(q.options ?? []), ...(q.retiredOptions ?? [])];
    // 役割だけは、リストに無い保存済みの値も、そのまま数えて出す
    if (ROLE_IDS.includes(q.id)) for (const r of rows) {
      const v = r.answers?.[q.id];
      if (typeof v === "string" && v && !options.includes(v)) options.push(v);
    }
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
    const list = options
      .filter((option) => !q.retiredOptions?.includes(option) || counts.get(option)) // 外した選択肢は、回答があるときだけ出す
      .map((option) => ({
        option, count: counts.get(option) ?? 0, pct: answered ? Math.round(((counts.get(option) ?? 0) / answered) * 1000) / 10 : 0,
        ...(q.optionGroups ? { group: q.retiredOptions?.includes(option) ? RETIRED_GROUP : (q.optionGroups.find((g) => g.options.includes(option))?.title ?? "") } : {}),
      }));
    out.push(q.type === "scale"
      ? { id: q.id, label: q.label, kind: "scale", answered, average: answered ? Math.round((sum / answered) * 100) / 100 : null, counts: list }
      : { id: q.id, label: q.label, kind: "choice", answered, counts: list });
  }
  return out;
}

export type SurveyRow = {
  version?: number; // 無ければ版1
  audience?: string;
  answers?: Record<string, unknown>;
  email?: string; // 版1の連絡先
  contact?: string;
  createdAt?: number;
};
export const surveyVersionOf = (r: SurveyRow) => r.version ?? 1;
// 役割の質問ID(版1は role、版2からは q2)
const ROLE_IDS = ["q2", "role"];
const roleOf = (r: SurveyRow) => r.answers?.q2 ?? r.answers?.role;
// 役割の絞り込みの選択肢: その版の選択肢と、リストに無い保存済みの値
export function roleOptions(rows: readonly SurveyRow[], questions: readonly SurveyQuestion[]): string[] {
  const listed = questions.find((q) => ROLE_IDS.includes(q.id))?.options ?? [];
  const saved = rows.map(roleOf).filter((v): v is string => typeof v === "string" && v !== "");
  return [...new Set([...listed, ...saved])];
}
export const wantsInterview = (r: SurveyRow) => r.answers?.interview === "はい";

// 全角・半角と大文字・小文字をそろえて比べる
const fold = (s: string) => s.normalize("NFKC").toLowerCase();
export const includesKeyword = (text: string, keyword: string) => fold(text).includes(fold(keyword.trim()));

// 回答のうち、本人が文章で書いた部分(自由記述と「その他」の内容)
export function freeTexts(r: SurveyRow, questions: readonly SurveyQuestion[]): string[] {
  return questions.flatMap((q) => [q.type === "text" ? q.id : "", q.otherOption ? `${q.id}_other` : ""])
    .map((id) => r.answers?.[id])
    .filter((v): v is string => typeof v === "string" && v !== "");
}

export type SurveyFilter = {
  version: number;
  audience?: string;
  role?: string; // 役割の回答そのもの
  interview?: "" | "yes" | "no"; // no は「はい」以外(未回答を含む)
  keyword?: string;
  order?: "new" | "old";
};

export function filterSurveyRows<T extends SurveyRow>(
  rows: readonly T[],
  { version, audience, role, interview, keyword, order = "new" }: SurveyFilter,
  questions: readonly SurveyQuestion[] = []
): T[] {
  return rows
    .filter((r) =>
      surveyVersionOf(r) === version &&
      (!audience || r.audience === audience) &&
      (!role || roleOf(r) === role) &&
      (!interview || wantsInterview(r) === (interview === "yes")) &&
      (!keyword?.trim() || freeTexts(r, questions).some((t) => includesKeyword(t, keyword))))
    .sort((a, b) => ((a.createdAt ?? 0) - (b.createdAt ?? 0)) * (order === "old" ? 1 : -1));
}

export function summarizeSurvey(rows: readonly SurveyRow[]) {
  return {
    total: rows.length,
    field: rows.filter((r) => r.audience === "field").length,
    manager: rows.filter((r) => r.audience === "manager").length,
    interview: rows.filter(wantsInterview).length,
    latestAt: rows.length ? Math.max(...rows.map((r) => r.createdAt ?? 0)) : null,
  };
}

// 回答者ごとのカードを、最初は折りたたむか
export const isLongAnswer = (texts: readonly string[]) =>
  texts.join("").length > 200 || texts.reduce((n, t) => n + t.split("\n").length, 0) > 6;
