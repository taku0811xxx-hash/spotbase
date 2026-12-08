"use client";

import Icon from "@/components/icons/Icon";
import { useEffect, useRef, useState, memo } from "react";

type SheetState = "peek" | "half" | "full";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: string;
  isPeekable?: boolean; // true = peek/half/full states; false = full only
  peekHeight?: number; // px (default: 70)
  onStateChange?: (state: SheetState) => void;
}

const BottomSheet = memo(function BottomSheet({
  isOpen,
  onClose,
  children,
  title,
  isPeekable = false,
  peekHeight = 70,
  onStateChange,
}: Props) {
  const [state, setState] = useState<SheetState>(isPeekable ? "peek" : "full");
  const sheetRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);
  const [startY, setStartY] = useState(0);

  useEffect(() => {
    // Only apply overflow:hidden on mobile (width < 768px)
    const isMobile = typeof window !== "undefined" && window.innerWidth < 768;

    if (isOpen && isMobile) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "auto";
    }
    return () => {
      document.body.style.overflow = "auto";
    };
  }, [isOpen]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!isPeekable) return;
    setStartY(e.clientY);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!isPeekable) return;
    setStartY(e.touches[0].clientY);
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (!isPeekable) return;
    handleDragEnd(e.clientY);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!isPeekable) return;
    handleDragEnd(e.changedTouches[0].clientY);
  };

  const handleDragEnd = (endY: number) => {
    if (!sheetRef.current) return;
    const diff = startY - endY; // positive = upward

    if (state === "peek") {
      if (diff > 50) {
        // Swipe up from peek -> half
        setState("half");
        onStateChange?.("half");
      }
    } else if (state === "half") {
      if (diff > 50) {
        // Swipe up from half -> full
        setState("full");
        onStateChange?.("full");
      } else if (diff < -50) {
        // Swipe down from half -> peek
        setState("peek");
        onStateChange?.("peek");
      }
    } else if (state === "full") {
      if (diff < -50) {
        // Swipe down from full -> half
        setState("half");
        onStateChange?.("half");
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed bottom-0 left-0 right-0 z-40 md:hidden pointer-events-none shadow-lg md:shadow-none"
      style={{ maxHeight: "100vh", height: state === "full" || !isPeekable ? "85vh" : state === "half" ? "50vh" : `${peekHeight}px` }}
    >
      {/* Backdrop is removed - no darkening effect when sheet is expanded */}

      {/* Bottom Sheet */}
      <div
        ref={sheetRef}
        className="absolute bottom-0 left-0 right-0 bg-paper text-ink rounded-t-panel border-[1.5px] border-b-0 border-ink shadow-float overflow-hidden transition-all duration-300 pointer-events-auto flex flex-col"
        style={{ touchAction: "pan-y", height: state === "full" || !isPeekable ? "85vh" : state === "half" ? "50vh" : `${peekHeight}px` }}
      >
        {/* Handle - ドラッグ可能領域に限定
            見た目のつまみ線は細いままだが、指でつかみやすいようタッチ判定領域は
            上下に大きめのパディング(py-4)を取って拡張している */}
        <div
          ref={handleRef}
          className="flex shrink-0 justify-center items-center min-h-12 cursor-grab active:cursor-grabbing pointer-events-auto"
          role="slider"
          aria-label="ボトムシートの高さを調整"
          onMouseDown={handleMouseDown}
          onTouchStart={handleTouchStart}
          onMouseUp={handleMouseUp}
          onTouchEnd={handleTouchEnd}
          style={{ touchAction: "none" }}
        >
          <div className="w-14 h-1.5 bg-chip-line rounded-full" />
        </div>

        {/* Title Bar - ドラッグ可能領域に含める */}
        {title && (
          <div
            className="sticky top-0 bg-paper border-b border-rule px-4 py-2 flex items-center justify-between z-10 pointer-events-auto cursor-grab active:cursor-grabbing"
            onMouseDown={handleMouseDown}
            onTouchStart={handleTouchStart}
            onMouseUp={handleMouseUp}
            onTouchEnd={handleTouchEnd}
            style={{ touchAction: "none" }}
          >
            <h2 className="font-display font-bold text-lg pointer-events-none min-w-0 truncate">{title}</h2>
            {!isPeekable && (
              <button
                onClick={onClose}
                className="sb-icon-btn pointer-events-auto"
                aria-label="閉じる"
              >
                <Icon name="close" size={20} />
              </button>
            )}
          </div>
        )}

        {/* Content */}
        <div
          className={`${state === "peek" ? "px-4 py-2" : "px-4 pb-6 flex-1 min-h-0"} ${state !== "peek" ? "overflow-y-auto" : "overflow-hidden"}`}
          style={{ touchAction: "pan-y", WebkitOverflowScrolling: "touch" }}
        >
          {children}
        </div>
      </div>
    </div>
  );
});

export default BottomSheet;
