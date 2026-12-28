import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthProvider } from "@/components/AuthProvider";
import UndoToast from "@/components/UndoToast";
import ProProfileGate from "@/components/ProProfileGate";
import PhotoAuthErrorToast from "@/components/PhotoAuthErrorToast";
import { APP_MODE, APP_MODE_META } from "@/lib/config";
// photo のビルドでは mode-fonts.photo.ts に差し替わる
import { FONT_VARIABLES } from "@/lib/fonts/mode-fonts";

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

// pro / walk は従来どおり拡大を禁止する。photo(ここトレ！)だけは、小さな文字を
// 拡大して読めるよう、ズームを許可する(ビルド時のモードで決まる)。
export const viewport: Viewport =
  APP_MODE === "photo"
    ? {
        width: "device-width",
        initialScale: 1.0,
        viewportFit: "cover",
        themeColor: "#0f1115",
        colorScheme: "dark",
      }
    : {
        width: "device-width",
        initialScale: 1.0,
        maximumScale: 1.0,
        userScalable: false,
        viewportFit: "cover",
      };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className={`h-full antialiased ${FONT_VARIABLES}`}>
      <body className={`min-h-full flex flex-col ${APP_MODE === "photo" ? "font-rounded sb-photo" : "sb-pro"}`}>
        <AuthProvider>
          {children}
          {APP_MODE === "photo" && <PhotoAuthErrorToast />}
          <ProProfileGate />
          {APP_MODE === "pro" && <UndoToast />}
        </AuthProvider>
      </body>
    </html>
  );
}
