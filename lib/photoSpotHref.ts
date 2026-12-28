// スポットの詳細への移動先。Web版はスポットのページ、アプリ(静的書き出し)はホームの詳細表示。
export const photoSpotHref = (id: string): string =>
  process.env.NEXT_PUBLIC_PHOTO_WEB === "1" ? `/spot/${encodeURIComponent(id)}` : `/?spot=${encodeURIComponent(id)}`;
