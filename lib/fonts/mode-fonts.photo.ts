// photo(ここトレ！)用のフォント。ビルド時に mode-fonts.ts の代わりに読み込まれる。
import { M_PLUS_Rounded_1c } from "next/font/google";

const rounded = M_PLUS_Rounded_1c({ weight: ["400", "700", "800"], preload: false, adjustFontFallback: false, variable: "--font-mplus" });

export const FONT_VARIABLES = rounded.variable;
