"use client";

import { SHOW_BREAKING_ALERT_BAR } from "@/lib/config";
import { useEffect, useRef, useState } from "react";
import {
  PIN_FILTER_KEYWORD_OPTIONS,
  type PinAttributeFilters,
  type PinUpdatedWithin,
} from "@/lib/pins";

interface Props {
  filters: PinAttributeFilters;
  onChange: (filters: PinAttributeFilters) => void;
  matchCount: number; // 現在の絞り込み条件に該当する現場数(ボタン・パネルに表示)
  compact?: boolean; // アイコンのみのボタンにする(スマホ)
}

const UPDATED_WITHIN_OPTIONS: { id: PinUpdatedWithin; label: string }[] = [
  { id: "all", label: "すべて" },
  { id: "7d", label: "7日以内" },
  { id: "30d", label: "30日以内" },
  { id: "365d", label: "今年" },
];

// フリーワード検索バーとは別枠の「絞り込み」ボタン + ドロップダウンパネル。
// タグ的なキーワード・図面有無・最終更新日の3条件を組み合わせて現場ピンを絞り込む。
export default function PinAttributeFilter({ filters, onChange, matchCount, compact = false }: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClickOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const activeCount =
    filters.keywords.length +
    (filters.hasDrawings ? 1 : 0) +
    (filters.updatedWithin !== "all" ? 1 : 0);

  function toggleKeyword(keyword: string) {
    onChange({
      ...filters,
      keywords: filters.keywords.includes(keyword)
        ? filters.keywords.filter((k) => k !== keyword)
        : [...filters.keywords, keyword],
    });
  }

  function resetFilters() {
    onChange({ keywords: [], hasDrawings: false, updatedWithin: "all" });
  }

  return (
    <div className="relative flex-shrink-0" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={activeCount > 0 ? `絞り込み(${activeCount}件の条件)` : "絞り込み"}
        className={`${compact ? "sb-icon-btn" : "sb-btn"} ${
          activeCount > 0 ? "!bg-accent !border-accent !text-white" : ""
        }`}
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M4 6h16M7 12h10M10 18h4" />
        </svg>
        {!compact && <span className={SHOW_BREAKING_ALERT_BAR ? "hidden lg:inline" : undefined}>絞り込み</span>}
        {activeCount > 0 && <span className="text-sm">{activeCount}</span>}
      </button>

      {open && (
        <div className="sb-panel absolute right-0 mt-2 w-80 max-w-[calc(100vw-24px)] z-[9999] p-4 space-y-4 text-ink">
          <div className="flex items-center justify-between">
            <p className="font-display text-lg font-bold">絞り込み条件</p>
            {activeCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="sb-btn-quiet"
              >
                条件をクリア
              </button>
            )}
          </div>

          {/* タグ/カテゴリ絞り込み: 現場情報の文中にキーワードが含まれる現場だけに
              絞り込む簡易実装(複数選択時はすべてを満たす現場のみ表示)。 */}
          <div className="space-y-1.5">
            <p className="text-sm font-bold text-ink-sub">タグ</p>
            <div className="flex flex-wrap gap-2">
              {PIN_FILTER_KEYWORD_OPTIONS.map((keyword) => (
                <button
                  key={keyword}
                  type="button"
                  onClick={() => toggleKeyword(keyword)}
                  aria-pressed={filters.keywords.includes(keyword)}
                  className="sb-chip"
                >
                  {keyword}
                </button>
              ))}
            </div>
          </div>

          {/* 図面有無 */}
          <label className="flex items-center gap-3 min-h-[var(--sb-ctl-h)] text-[length:var(--sb-text-ui)] cursor-pointer">
            <input
              type="checkbox"
              checked={filters.hasDrawings}
              onChange={(e) => onChange({ ...filters, hasDrawings: e.target.checked })}
              className="w-5 h-5 accent-accent"
            />
            図面ありの現場のみ表示
          </label>

          {/* 最終更新日 */}
          <div className="space-y-1.5">
            <p className="text-sm font-bold text-ink-sub">最終更新日</p>
            <div className="flex flex-wrap gap-2">
              {UPDATED_WITHIN_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange({ ...filters, updatedWithin: opt.id })}
                  aria-pressed={filters.updatedWithin === opt.id}
                  className="sb-chip"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <p className="text-sm text-ink-sub border-t border-rule pt-3">
            該当する現場: {matchCount}件
          </p>
        </div>
      )}
    </div>
  );
}
