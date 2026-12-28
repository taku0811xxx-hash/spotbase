// 「ここトレ！」撮影のルール(任意の入力)の検査。外部に依存しない純粋な関数
// (単体テスト: tests/unit/photoRule.test.mjs)。
import type { PhotoSpotShootingRule } from "./types/photoSpot";

export const RULE_NOTE_MAX = 80;
export const PROHIBITED_MESSAGE = "撮影禁止の場所は投稿できません";

export const SHOOTING_RULE_OPTIONS: { value: PhotoSpotShootingRule; label: string }[] = [
  { value: "ok", label: "撮影OK" },
  { value: "permission", label: "要許可・有料" },
  { value: "prohibited", label: "撮影禁止" },
];

// 保存・表示の前に整える。ルールが未選択・不正なら、メモも含めて何も返さない
export function sanitizeShootingRule(
  rule: unknown,
  note: unknown
): { shootingRule?: PhotoSpotShootingRule; ruleNote?: string } {
  const found = SHOOTING_RULE_OPTIONS.find((o) => o.value === rule);
  if (!found) return {};
  const text = typeof note === "string" ? note.trim().slice(0, RULE_NOTE_MAX) : "";
  return { shootingRule: found.value, ...(text ? { ruleNote: text } : {}) };
}
