// 「ここトレ！」Web版だけのスポットのページ(*.web.tsx は photo の Web ビルドだけが読み込む)。
// サーバーで公開の投稿を読み、OGP と本文を出す。非公開・存在しない ID は 404。
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchPublicSpot } from "@/lib/photoPublicServer";
import { spotDescription, spotUrl } from "@/lib/photoPublic";
import { cleanAddress, getSpotTitle } from "@/lib/spotTitle";
import PhotoSpotPublic from "@/components/spot/PhotoSpotPublic";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const spot = await fetchPublicSpot((await params).id);
  if (!spot) notFound();
  const title = `${getSpotTitle(spot)} の撮り方`;
  const description = spotDescription(spot, cleanAddress(spot.address));
  const url = spotUrl(process.env.NEXT_PUBLIC_PHOTO_SITE_URL, spot.id)!;
  const image = spot.photoUrls[0];
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      siteName: "ここトレ！",
      locale: "ja_JP",
      title,
      description,
      url,
      ...(image && { images: [{ url: image, alt: getSpotTitle(spot) }] }),
    },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, ...(image && { images: [image] }) },
  };
}

export default async function SpotPage({ params }: { params: Promise<{ id: string }> }) {
  const spot = await fetchPublicSpot((await params).id);
  if (!spot) notFound();
  return <PhotoSpotPublic spot={spot} />;
}
