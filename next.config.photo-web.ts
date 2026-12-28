import type { NextConfig } from "next";

// 「ここトレ！」の Web 版(サーバー描画。Vercel の別プロジェクト)向けの設定。
// scripts/build-photo.mjs --web が一時的に next.config.ts に差し替えて使う。
// iOS 用の静的書き出し(next.config.photo.ts)と、pro(next.config.ts)には影響しない。
//
// Web 版だけのルートは、ファイル名を *.web.tsx / *.web.ts にする(他のビルドでは無視される)。

// サイトの URL(OGP・canonical・sitemap・共有)。ドメインを移すときは、この環境変数を変えて再ビルドする。
const siteUrl = (process.env.NEXT_PUBLIC_PHOTO_SITE_URL ?? "").replace(/\/+$/, "");
if (process.env.VERCEL && !siteUrl) {
  throw new Error("NEXT_PUBLIC_PHOTO_SITE_URL が未設定です(Web版の OGP と sitemap に必要です)");
}

const noindex = [{ key: "X-Robots-Tag", value: "noindex" }];
const siteIsVercelDomain = siteUrl.endsWith(".vercel.app");

const nextConfig: NextConfig = {
  pageExtensions: ["web.tsx", "web.ts", "tsx", "ts", "jsx", "js"],
  env: {
    NEXT_PUBLIC_PHOTO_WEB: "1",
    NEXT_PUBLIC_PHOTO_SITE_URL: siteUrl || "http://localhost:3000",
  },
  images: { unoptimized: true },
  reactStrictMode: false,
  // どのクローラーにも、OGP を <head> に入れて返す(HTML しか読まないもの向け)
  htmlLimitedBots: /.*/,
  // 旧リンク /?spot=<id> は、スポットのページへ(新着20件より古い投稿も開ける)
  async redirects() {
    return [
      {
        source: "/",
        has: [{ type: "query", key: "spot", value: "(?<id>[A-Za-z0-9_-]+)" }],
        destination: "/spot/:id",
        permanent: false,
      },
    ];
  },
  async headers() {
    const rules = ["/mypage", "/plan", "/login", "/signup"].map((source) => ({ source, headers: noindex }));
    // 検索に載せるのは正のドメインだけ(プレビューと、Vercel の既定ドメインは載せない)
    if (process.env.VERCEL_ENV === "preview") return [{ source: "/:path*", headers: noindex }];
    if (siteUrl && !siteIsVercelDomain) {
      return [...rules, { source: "/:path*", has: [{ type: "host" as const, value: ".*\\.vercel\\.app" }], headers: noindex }];
    }
    return rules;
  },
  // photo には pro 用の日本語フォントを含めない。
  webpack: (config, { webpack }) => {
    config.plugins.push(
      new webpack.NormalModuleReplacementPlugin(/^@\/lib\/fonts\/mode-fonts$/, "@/lib/fonts/mode-fonts.photo")
    );
    return config;
  },
  // pro 専用のルートを退避してビルドするため、型チェックは `tsc --noEmit`(全体)で行う。
  typescript: { ignoreBuildErrors: true },
};

export default nextConfig;
