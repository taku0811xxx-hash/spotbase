"use client";

// 「ここトレ！」(photoモード)専用: モーダル・ボトムシートの共通部品(幕+パネル)。
// 幕の色・重ね順・パネルの角丸はここだけで決める(トークンは app/globals.css)。
// pro と共有する ConfirmDialog などには使わない。
import { createPortal } from "react-dom";

type Props = {
  onClose: () => void;
  children: React.ReactNode;
  // center: 常に画面中央 / sheet: スマホでは下から出るシート、sm 以上では中央
  placement?: "center" | "sheet";
  // パネルの最大幅。sm=24rem / md=28rem / lg=42rem / xl=42rem(md 以上は 64rem)
  size?: "sm" | "md" | "lg" | "xl";
  // false の間は、幕のタップでは閉じない(通信中など)
  dismissible?: boolean;
  // モーダルの上に重ねるシート(重ね順を一段上げる)
  nested?: boolean;
  // 幕にぼかしを掛ける
  blur?: boolean;
  // body 直下へポータルで描画する(Leaflet などより前面に出したい場合)
  portal?: boolean;
  // 幕(外側)に足すクラス。余白(p-4 など)を指定する
  overlayClassName?: string;
  // パネルに足すクラス。余白・高さ・影などを指定する
  panelClassName?: string;
  labelledBy?: string;
};

const SIZE_CLASS = {
  center: { sm: "max-w-sm", md: "max-w-md", lg: "max-w-2xl", xl: "max-w-2xl md:max-w-5xl" },
  sheet: { sm: "sm:max-w-sm", md: "sm:max-w-md", lg: "sm:max-w-2xl", xl: "sm:max-w-2xl md:max-w-5xl" },
} as const;

export default function PhotoModal({
  onClose,
  children,
  placement = "center",
  size = "sm",
  dismissible = true,
  nested = false,
  blur = false,
  portal = false,
  overlayClassName = "",
  panelClassName = "",
  labelledBy,
}: Props) {
  const z = nested ? "z-(--z-photo-modal-nested)" : "z-(--z-photo-modal)";
  const align = placement === "sheet" ? "items-end sm:items-center" : "items-center";
  const radius = placement === "sheet" ? "rounded-t-photo-sheet sm:rounded-photo-sheet" : "rounded-photo-sheet";
  const node = (
    <div
      className={`fixed inset-0 ${z} flex ${align} justify-center bg-photo-overlay ${blur ? "backdrop-blur-sm" : ""} ${overlayClassName}`}
      onClick={dismissible ? onClose : undefined}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={`bg-photo-surface w-full ${SIZE_CLASS[placement][size]} ${radius} ${panelClassName}`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
        {/* 下から出るシートは、ホームバー(セーフエリア)の分だけ下に余白を足す */}
        {placement === "sheet" && <div aria-hidden className="h-[env(safe-area-inset-bottom)] sm:hidden" />}
      </div>
    </div>
  );
  if (portal && typeof document !== "undefined") return createPortal(node, document.body);
  return node;
}
