// pro / walk 用のフォント。photo のビルドでは mode-fonts.photo.ts に差し替える
// (next/font は読み込まれたモジュールの分をすべて出力するため、条件分岐では分けられない)。
// 差し替え設定: next.config.photo.ts(build:photo) / next.config.ts(dev:photo)
import { Noto_Sans_JP, Shippori_Mincho_B1 } from "next/font/google";

// next/font でビルド時に取得して自己ホストする(実行時に Google へアクセスしない)。
// 日本語フォントは分割ファイルが多いため preload せず、使う文字の分だけ読み込ませる。
const notoSans = Noto_Sans_JP({ weight: ["400", "500", "700"], preload: false, variable: "--font-noto" });
const mincho = Shippori_Mincho_B1({ weight: ["700", "800"], preload: false, variable: "--font-mincho" });

export const FONT_VARIABLES = `${notoSans.variable} ${mincho.variable}`;
