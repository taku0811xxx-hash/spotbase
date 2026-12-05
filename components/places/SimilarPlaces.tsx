"use client";

// 新しい場所を登録する前に、近い・名前が似ている既存の場所を示す(pro)。
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { getAllPins, type Pin } from "@/lib/pins";
import { NAME_SIMILARITY, NEARBY_METERS } from "@/lib/placeConfig";
import { findSimilarPlaces } from "@/lib/placeModel";

export default function SimilarPlaces({ pins: given, name, position, onUse }: {
  pins?: Pin[]; // 渡さなければ自分が見られる一覧を読み込む
  name: string;
  position: { lat: number; lng: number } | null;
  onUse: (pin: Pin) => void;
}) {
  const { profile } = useAuth();
  const [loaded, setLoaded] = useState<Pin[]>([]);
  useEffect(() => {
    if (given || !profile) return;
    getAllPins({ organizationId: profile.organizationId, category: profile.category, isAdmin: profile.accessLevel === "admin" })
      .then(setLoaded)
      .catch((e) => console.warn("場所の取得に失敗しました", e));
  }, [given, profile]);

  const found = findSimilarPlaces(given ?? loaded, { name, position }, { meters: NEARBY_METERS, similarity: NAME_SIMILARITY }).slice(0, 5);
  if (found.length === 0) return null;
  return (
    <div role="status" className="sb-card-alert space-y-2 p-3">
      <p className="font-bold">似た場所がすでに登録されています</p>
      {found.map(({ place, meters }) => (
        <div key={place.id} className="sb-card flex flex-wrap items-center justify-between gap-2 p-2 text-ink">
          <div className="min-w-0">
            <p className="font-bold break-words">{place.name}</p>
            <p className="text-sm text-ink-sub break-words">
              {place.address}{meters !== null && ` ・ 約${meters}m`}
            </p>
          </div>
          <button type="button" className="sb-btn" onClick={() => onUse(place)}>既存の場所に記録する</button>
        </div>
      ))}
    </div>
  );
}
