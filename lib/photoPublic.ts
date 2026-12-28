// 「ここトレ！」Web版の公開ページで使う、副作用のない関数(単体テストの対象)。
// サーバーは Firestore の REST API を認証なしで読むので、その値の変換と、公開用の文章をここで作る。
import type { PhotoSpot } from "./types/photoSpot";

export const isValidSpotId = (id: string): boolean => /^[A-Za-z0-9_-]{1,128}$/.test(id);

type FirestoreValue = Record<string, unknown>;

export function decodeValue(value: FirestoreValue): unknown {
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("timestampValue" in value) return value.timestampValue;
  if ("arrayValue" in value) return ((value.arrayValue as { values?: FirestoreValue[] }).values ?? []).map(decodeValue);
  if ("mapValue" in value) return decodeFields((value.mapValue as { fields?: Record<string, FirestoreValue> }).fields);
  if ("geoPointValue" in value) return value.geoPointValue;
  return null;
}

export function decodeFields(fields: Record<string, FirestoreValue> = {}): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, decodeValue(v)]));
}

// 公開ページで画像として使うのは、Firebase Storage の URL だけ(photoUrls は利用者が書ける値)
export function isStorageUrl(url: unknown, emulator = false): url is string {
  if (typeof url !== "string") return false;
  return url.startsWith("https://firebasestorage.googleapis.com/") || (emulator && url.startsWith("http://127.0.0.1:9287/"));
}

// 公開の投稿だけを PhotoSpot にする。非公開・必須項目なしは null(404 にする)
export function toPublicSpot(id: string, fields: Record<string, unknown>, emulator = false): PhotoSpot | null {
  if (fields.visibility !== "public") return null;
  if (typeof fields.lat !== "number" || typeof fields.lng !== "number") return null;
  const photoUrls = (Array.isArray(fields.photoUrls) ? fields.photoUrls : []).filter((u) => isStorageUrl(u, emulator));
  const photos = (Array.isArray(fields.photos) ? fields.photos : []).filter((p) =>
    isStorageUrl((p as { url?: unknown })?.url, emulator)
  );
  if (photoUrls.length === 0) return null; // 表示できる写真が無いページは作らない
  return {
    ...(fields as unknown as PhotoSpot),
    id,
    name: typeof fields.name === "string" ? fields.name : "",
    address: typeof fields.address === "string" ? fields.address : "",
    photoUrls,
    ...(Array.isArray(fields.photos) ? { photos: photos as PhotoSpot["photos"] } : {}),
    postedAt: typeof fields.postedAt === "string" ? fields.postedAt : null,
  };
}

// 検索結果と SNS のプレビューに出す説明。未入力の項目は省く
export function spotDescription(spot: PhotoSpot, area: string): string {
  const time = /^\d{1,2}:\d{2}$/;
  const { start, end } = spot.bestTime ?? { start: "", end: "" };
  const parts = [
    area,
    time.test(start) && time.test(end) ? `おすすめの時間帯 ${start}–${end}` : "",
    spot.shootingRule === "permission" ? "撮影は要許可・有料" : spot.shootingRule === "ok" ? "撮影OK" : "",
    "どこから、どの向きで撮ればいいかが分かります。",
  ];
  return parts.filter(Boolean).join(" ・ ");
}

export function spotUrl(siteUrl: string | undefined, id: string): string | null {
  const base = (siteUrl ?? "").replace(/\/+$/, "");
  return base && isValidSpotId(id) ? `${base}/spot/${id}` : null;
}

// 共有してよい公開ページの URL。非公開の投稿は 404 になるので、出さない
export function shareSpotUrl(siteUrl: string | undefined, spot: { id: string; visibility?: string }): string | null {
  return spot.visibility === "public" ? spotUrl(siteUrl, spot.id) : null;
}

// Firestore REST の応答を「無い(404 を返す)」とみなすか。ルールでの拒否(非公開・存在しないID)は 403。
// API キーの制限などの設定ミスも 403 になるので、理由(ErrorInfo)が付くものはエラーのままにする
// (全ページが 404 になって検索から消えるのを防ぐ)。
export function isMissingResponse(status: number, body: unknown): boolean {
  if (status === 404) return true;
  if (status !== 403) return false;
  const error = (body as { error?: { details?: { reason?: string }[] } })?.error;
  return !error?.details?.some((d) => d.reason);
}

// sitemap.xml の本文。URL にできない ID は載せない
export function sitemapXml(siteUrl: string, spots: { id: string; postedAt?: string }[]): string {
  const site = siteUrl.replace(/\/+$/, "");
  const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const entry = (loc: string, lastmod?: string) =>
    `<url><loc>${escape(loc)}</loc>${lastmod ? `<lastmod>${escape(lastmod)}</lastmod>` : ""}</url>`;
  const urls = [
    entry(`${site}/`),
    entry(`${site}/map`),
    ...spots.flatMap(({ id, postedAt }) => {
      const url = spotUrl(site, id);
      return url ? [entry(url, postedAt)] : [];
    }),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}
