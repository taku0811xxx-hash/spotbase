"use client";

import { useMemo, memo } from "react";
import type { Pin } from "@/lib/pins";

interface Props {
  pins: Pin[];
  selectedFilter: string | null;
  onFilterChange: (parentLocation: string | null) => void;
}

// ピンの parentLocation を取得（フォールバック処理付き）
function getParentLocation(pin: Pin): string {
  if (pin.parentLocation) {
    return pin.parentLocation;
  }

  // parentLocation が空の場合、name から自動抽出
  // スペース区切りの最初の単語を抽出
  const nameParts = pin.name.trim().split(/\s+/);
  if (nameParts.length > 0 && nameParts[0].length > 0) {
    return nameParts[0];
  }

  return "その他";
}

const QuickLocationFilter = memo(function QuickLocationFilter({
  pins,
  selectedFilter,
  onFilterChange,
}: Props) {
  // ユニークな parentLocation を集計
  const uniqueLocations = useMemo(() => {
    const locations = new Map<string, number>();
    pins.forEach((pin) => {
      const location = getParentLocation(pin);
      locations.set(location, (locations.get(location) || 0) + 1);
    });
    return Array.from(locations.entries()).sort((a, b) => b[1] - a[1]);
  }, [pins]);

  if (uniqueLocations.length === 0) {
    return null;
  }

  return (
    <div className="w-full box-border overflow-x-auto pointer-events-auto">
      <div className="flex items-center gap-2 w-max px-3 py-1.5 pr-8">
        {/* すべてフィルター */}
        <button
          onClick={() => onFilterChange(null)}
          aria-pressed={selectedFilter === null}
          className="sb-chip shadow-float"
        >
          すべて
        </button>

        {/* 建物・地名フィルター */}
        {uniqueLocations.map(([location, count]) => (
          <button
            key={location}
            onClick={() => onFilterChange(location)}
            aria-pressed={selectedFilter === location}
            className="sb-chip shadow-float"
          >
            {location} ({count})
          </button>
        ))}
      </div>
    </div>
  );
});

export default QuickLocationFilter;
