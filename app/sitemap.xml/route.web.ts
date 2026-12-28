// 「ここトレ！」Web版だけの sitemap。公開の投稿だけを載せる。
// (sitemap.ts の形式は *.web.ts では働かないので、Route Handler にする)
import { listPublicSpotIds } from "@/lib/photoPublicServer";
import { sitemapXml } from "@/lib/photoPublic";

// ビルド時には取得しない(取得の結果は listPublicSpotIds 側で1時間キャッシュする)
export const dynamic = "force-dynamic";

export async function GET() {
  const xml = sitemapXml(process.env.NEXT_PUBLIC_PHOTO_SITE_URL!, await listPublicSpotIds());
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
