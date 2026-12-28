import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // React Leaflet(地図ライブラリ)は開発モードのStrict Mode(コンポーネントを
  // 意図的に二重初期化して副作用のバグを検出する仕組み)と相性が悪く、
  // 地図が壊れて "this.getPane().appendChild" エラーが出ることがあるため無効化している。
  reactStrictMode: false,

  // LP の公開切り替え(サーバー側の LP_ENABLED)を、画面の分岐にも使う。値はビルド時に固定される。
  env: { NEXT_PUBLIC_LP_ENABLED: process.env.LP_ENABLED === "true" ? "true" : "" },

  // dev:photo:web だけ、Web版のルート(*.web.tsx)も読み込む。pro と iOS 用のビルドには影響しない。
  ...(process.env.PHOTO_WEB === "1" && {
    pageExtensions: ["web.tsx", "web.ts", "tsx", "ts", "jsx", "js"],
    env: {
      NEXT_PUBLIC_PHOTO_WEB: "1",
      NEXT_PUBLIC_PHOTO_SITE_URL: process.env.NEXT_PUBLIC_PHOTO_SITE_URL ?? "http://localhost:3000",
    },
  }),

  // dev:photo(Turbopack)でも photo 用フォントを読み込ませる。
  // build:photo 側の差し替えは next.config.photo.ts にある。
  ...(process.env.NEXT_PUBLIC_APP_MODE === "photo" && {
    turbopack: { resolveAlias: { "@/lib/fonts/mode-fonts": "./lib/fonts/mode-fonts.photo.ts" } },
  }),

  // firebase-admin(サーバー専用)を、Next.jsのバンドラーで処理せず
  // そのままNode.jsに読み込ませる設定。これをしないと、firebase-adminが
  // 内部で使っているESM専用パッケージ(jose)とバンドラーの相性問題で、
  // Vercel上で "ERR_REQUIRE_ESM" エラーが発生する。
  // firebase-admin本体だけでなく、その内部依存(認証まわり)も対象に含めている。
  serverExternalPackages: [
    "firebase-admin",
    "google-auth-library",
    "gaxios",
    "gcp-metadata",
    "jose",
    "jwks-rsa",
  ],
};

export default nextConfig;
