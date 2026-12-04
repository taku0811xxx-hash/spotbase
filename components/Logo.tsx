import { APP_MODE } from "@/lib/config";

type Props = {
  className?: string;
  iconOnly?: boolean;
  size?: "sm" | "lg";
  title?: string; // ワードマーク文字列(省略時は"SpotBase"。マルチプロダクト対応でモードごとに差し替え可能)
};

const KOKOTORE_FONT_SIZES = { sm: 20, lg: 40 };

// 写真共有アプリらしい、親しみやすくポップな配色(オレンジ→ピンクのグラデーション)。
// SpotBase本体の銀白グラデーション(GRADIENT)とは意図的に差別化している。
const KOKOTORE_GRADIENT =
  "linear-gradient(135deg, #ff9a56 0%, #ff6f91 50%, #ffb86b 100%)";

// 「ここトレ！」(photoモード)専用のテキストロゴ。SpotBase本体の「SB」モノグラムとは
// 別デザイン(丸ゴシック体+ポップな配色)とし、photoモード上にSpotBaseの表記が
// 一切残らないようにする。
function KokotoreLogo({ className, size }: { className: string; size: "sm" | "lg" }) {
  return (
    <div className={`flex items-center ${className}`}>
      <span
        className="font-extrabold whitespace-nowrap tracking-tight"
        style={{
          fontFamily: "var(--font-mplus), 'Zen Maru Gothic', sans-serif",
          fontSize: KOKOTORE_FONT_SIZES[size],
          lineHeight: 1,
          background: KOKOTORE_GRADIENT,
          WebkitBackgroundClip: "text" as const,
          backgroundClip: "text" as const,
          color: "transparent",
        }}
      >
        ここトレ！
      </span>
    </div>
  );
}

// SpotBaseのロゴ(明朝のワードマーク)。明るい背景に置く前提。
// photoモード("ここトレ！")では専用テキストロゴに差し替える。
export default function Logo({ className = "", iconOnly = false, size = "sm", title = "SpotBase" }: Props) {
  if (APP_MODE === "photo") {
    return <KokotoreLogo className={className} size={size} />;
  }

  return (
    <div className={`flex items-center ${className}`}>
      <span
        className="font-display font-extrabold whitespace-nowrap text-ink"
        style={{ fontSize: size === "lg" ? 40 : 24, lineHeight: "48px", minWidth: 48 }}
      >
        {iconOnly ? "SB" : title}
      </span>
    </div>
  );
}
