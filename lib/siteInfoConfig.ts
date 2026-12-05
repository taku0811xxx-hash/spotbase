// 現場情報の項目と鮮度の設定。key は記録の共通項目(lib/recordKinds.ts)と同じ。表示順もこの順。
export const SITE_INFO_SECTIONS = [
  { key: "cautions", label: "注意事項" },
  { key: "nearMiss", label: "ヒヤリハット" },
  { key: "parking", label: "駐車場" },
  { key: "power", label: "電源" },
  { key: "comms", label: "通信" },
  { key: "permit", label: "許可" },
  { key: "logistics", label: "周辺ロジ" },
] as const;
// 最終確認日からこの日数が経つと「要再確認」
export const STALE_AFTER_DAYS = 365;

// AI要約: 材料にする記録の上限(新しい順)と、送る文字数の上限
export const SUMMARY_MAX_RECORDS = 30;
export const SUMMARY_MAX_FIELD_CHARS = 400;
export const SUMMARY_MAX_MATERIAL_CHARS = 24000;
export const SUMMARY_MAX_OUTPUT_TOKENS = 3000;
// レート制限(サーバーインスタンスごとのベストエフォート)
export const SUMMARY_USER_LIMIT_PER_MINUTE = 3;
export const SUMMARY_ORG_LIMIT_PER_HOUR = 30;
