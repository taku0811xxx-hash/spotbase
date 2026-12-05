// 職種(旧「分類」。users.category)。権限には使わず、記録の属性として残す。
// 会社ごとの一覧は org_settings/{organizationId}.jobTypes(サーバー専用)。未設定なら初期値。
export const DEFAULT_JOB_TYPES: readonly string[] = [
  "ディレクター", "カメラマン", "音声", "照明", "技術", "AD", "プロデューサー", "制作", "編集", "その他",
];
export const MAX_JOB_TYPES = 30;
export const MAX_JOB_TYPE_LENGTH = 20;

// 管理者の入力を検証して整える。使えない内容なら null。
export function normalizeJobTypes(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) return null;
  const list = [...new Set((v as string[]).map((x) => x.trim()).filter(Boolean))];
  if (list.length === 0 || list.length > MAX_JOB_TYPES) return null;
  return list.some((x) => x.length > MAX_JOB_TYPE_LENGTH) ? null : list;
}
