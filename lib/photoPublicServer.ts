// 「ここトレ！」Web版のサーバー側の読み取り。サーバー専用(*.web.tsx / *.web.ts からだけ使う)。
// 認証も Admin の鍵も使わない。読めるものは firestore.rules が未ログインに許す公開の投稿だけ。
import { cache } from "react";
import { decodeFields, isMissingResponse, isValidSpotId, toPublicSpot } from "./photoPublic";
import type { PhotoSpot } from "./types/photoSpot";

const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "";
const emulator = process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === "1" && projectId.startsWith("demo-");
const origin = emulator ? "http://127.0.0.1:8187" : "https://firestore.googleapis.com";
const documents = `${origin}/v1/projects/${projectId}/databases/(default)/documents`;
const key = `key=${encodeURIComponent(process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "")}`;
// API キーに HTTP リファラーの制限があっても通るように、サイトの URL を送る
const headers = { Referer: `${process.env.NEXT_PUBLIC_PHOTO_SITE_URL ?? ""}/` };

// 非公開に変えた投稿をすぐ 404 にするため、キャッシュしない。同じリクエスト内の2回目は cache で省く
export const fetchPublicSpot = cache(async (id: string): Promise<PhotoSpot | null> => {
  if (!isValidSpotId(id)) return null;
  const res = await fetch(`${documents}/photo_spots/${id}?${key}`, { headers, cache: "no-store" });
  const body = await res.json().catch(() => null);
  if (isMissingResponse(res.status, body)) return null;
  if (!res.ok) throw new Error(`photo_spots の取得に失敗しました(${res.status})`);
  return toPublicSpot(id, decodeFields(body?.fields), emulator);
});

// sitemap 用。公開の投稿の ID と投稿日時だけを読む(結果は1時間キャッシュする)
export async function listPublicSpotIds(): Promise<{ id: string; postedAt?: string }[]> {
  const res = await fetch(`${documents}:runQuery?${key}`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "photo_spots" }],
        where: { fieldFilter: { field: { fieldPath: "visibility" }, op: "EQUAL", value: { stringValue: "public" } } },
        select: { fields: [{ fieldPath: "postedAt" }] },
        limit: 10000,
      },
    }),
    next: { revalidate: 3600 },
  });
  if (!res.ok) throw new Error(`photo_spots の一覧の取得に失敗しました(${res.status})`);
  const rows = (await res.json()) as { document?: { name: string; fields?: { postedAt?: { timestampValue?: string } } } }[];
  return rows.flatMap((r) =>
    r.document
      ? [{ id: r.document.name.split("/").pop()!, postedAt: r.document.fields?.postedAt?.timestampValue }]
      : []
  );
}
