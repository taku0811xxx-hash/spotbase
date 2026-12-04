"use client";

import { useState, memo, useEffect } from "react";

type Props = {
  onSearch: (query: string) => void;
  onSubmit?: (query: string) => void;
  loading?: boolean;
  onClear?: () => void;
};

const SearchBar = memo(function SearchBar({ onSearch, onSubmit, loading, onClear }: Props) {
  const [value, setValue] = useState("");
  const [isMobile, setIsMobile] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // ハイドレーション後に実行
    setMounted(true);
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      onSubmit?.(value);
    }
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const newValue = e.target.value;
    setValue(newValue);
    onSearch(newValue);

    // 検索キーワードが完全に消された場合、リセット処理を実行
    if (newValue === "") {
      onClear?.();
    }
  }

  return (
    <div className="relative w-full">
      <svg
        aria-hidden="true"
        className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-sub pointer-events-none"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
      >
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.35-4.35" />
      </svg>
      <input
        type="text"
        aria-label="現場名・住所・地名で検索"
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={mounted && isMobile ? "現場名・住所・地名" : "現場名・住所・地名で検索"}
        title="Enterで場所を検索"
        // iOS Safariの自動ズーム防止のため文字サイズは16px(text-base)以上を保つ
        className="sb-input !pl-11 text-base"
      />
      {loading && (
        <span role="status" className="absolute right-3 top-1/2 -translate-y-1/2 bg-wash pl-2 text-sm text-ink-sub">
          検索中...
        </span>
      )}
    </div>
  );
});

export default SearchBar;
