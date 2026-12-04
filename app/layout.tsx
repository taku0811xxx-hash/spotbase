import type { Metadata, Viewport } from "next";
import { Fraunces, M_PLUS_Rounded_1c, Noto_Sans_JP, Shippori_Mincho_B1 } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/components/AuthProvider";
import ProProfileGate from "@/components/ProProfileGate";
import PhotoAuthErrorToast from "@/components/PhotoAuthErrorToast";
import { APP_MODE, APP_MODE_META } from "@/lib/config";

// フォントは next/font でビルド時に取得して自己ホストする(実行時に Google へアクセスしない)。
// 日本語フォントは分割ファイルが多いため preload せず、使う文字の分だけ読み込ませる。
const notoSans = Noto_Sans_JP({ weight: ["400", "500", "700"], preload: false, variable: "--font-noto" });
const mincho = Shippori_Mincho_B1({ weight: ["700", "800"], preload: false, variable: "--font-mincho" });
const fraunces = Fraunces({ weight: "900", style: "italic", preload: false, variable: "--font-fraunces" });
const rounded = M_PLUS_Rounded_1c({ weight: ["400", "700", "800"], preload: false, adjustFontFallback: false, variable: "--font-mplus" });

const FONT_VARIABLES =
  APP_MODE === "photo"
    ? `${rounded.variable} ${fraunces.variable}`
    : `${notoSans.variable} ${mincho.variable} ${fraunces.variable}`;

// ブラウザタブのタイトル・検索エンジン向け説明文もAPP_MODEに応じて切り替える。
// title.defaultがこのレイアウト自体のタイトル、title.templateはサブページが
// `export const metadata = { title: "ページ名" }` を持つ場合に
// 「ページ名 | ここトレ！」のように展開されるテンプレート。
export const metadata: Metadata = {
  title: {
    default: APP_MODE_META[APP_MODE].title,
    template: APP_MODE_META[APP_MODE].titleTemplate,
  },
  description: APP_MODE_META[APP_MODE].description,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1.0,
  maximumScale: 1.0,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className={`h-full antialiased ${FONT_VARIABLES}`}>
      <body className={`min-h-full flex flex-col ${APP_MODE === "photo" ? "font-rounded" : "sb-pro"}`}>
        <AuthProvider>
          {children}
          {APP_MODE === "photo" && <PhotoAuthErrorToast />}
          <ProProfileGate />
        </AuthProvider>
      </body>
    </html>
  );
}
