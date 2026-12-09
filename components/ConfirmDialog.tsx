"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type SummaryItem = { label: string; value: string };

type Props = {
  open: boolean;
  title: string;
  summary: SummaryItem[];
  confirmLabel?: string;
  submitting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/**
 * 確認ダイアログ(削除確認・登録確認など)。
 *
 * React Portal で document.body 直下に描画することで、地図(Leaflet)コンテナや
 * 親要素の overflow/transform によるスタッキングコンテキストの影響を受けず、
 * 常に画面の最前面に表示されるようにしている(MobileMenuPortalと同じ方針)。
 * z-[9999] は Leaflet のタイル/コントロール(z-index: 200〜2000程度)より
 * 確実に上に来るよう十分高い値にしている。
 */
export default function ConfirmDialog({
  open,
  title,
  summary,
  confirmLabel = "この内容で登録する",
  submitting,
  onCancel,
  onConfirm,
}: Props) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!open) return null;
  // ハイドレーション完了 + document.body が存在するまでは描画しない
  if (!mounted || typeof window === "undefined" || !document.body) return null;

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center bg-black/40 p-4">
      <div className="sb-panel text-ink w-full max-w-md max-h-[85vh] overflow-y-auto">
        <div className="p-5 border-b border-gray-100">
          <h2 className="font-display text-xl font-bold">{title}</h2>
        </div>

        <div className="p-5 space-y-3">
          {summary.map((item) => (
            <div key={item.label}>
              <p className="text-xs text-gray-500">{item.label}</p>
              <p className="text-sm text-gray-900 whitespace-pre-wrap">
                {item.value || "(未入力)"}
              </p>
            </div>
          ))}
        </div>

        <div className="p-4 border-t border-gray-100 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="sb-btn flex-1 disabled:opacity-50"
          >
            戻る
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={submitting}
            className="sb-btn-primary flex-1 !whitespace-normal disabled:opacity-50"
          >
            {submitting ? "処理中..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
