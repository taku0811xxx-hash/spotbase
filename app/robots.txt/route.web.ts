// 「ここトレ！」Web版だけの robots.txt。
// 検索に出さないページは、クロールを止めずに X-Robots-Tag: noindex で指定する(next.config.photo-web.ts)。
export function GET() {
  const body = `User-agent: *\nAllow: /\n\nSitemap: ${process.env.NEXT_PUBLIC_PHOTO_SITE_URL}/sitemap.xml\n`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
