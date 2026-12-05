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
