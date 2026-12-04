"use client";

import { useEffect, useRef, useState } from "react";
import type { BreakingAlert } from "@/lib/breaking/parseLocation";
import type { Incident } from "@/lib/incidents";

type Props = {
  alerts: BreakingAlert[];
  incidents: Incident[];
  loading: boolean;
  failed: boolean; // 速報APIの取得失敗。「0件」と区別して表示する
  variant: "chip" | "strip"; // PCヘッダー内 / スマホの帯
  onSelect: (lat: number, lng: number) => void;
};

// 緊急速報の表示。取得済みのデータを並べるだけで、新しい通信はしない。
export default function BreakingAlertBar({ alerts, incidents, loading, failed, variant, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClickOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const items = [
    ...incidents.map((i) => ({
      key: `incident-${i.id}`,
      tag: i.category as string,
      title: i.title,
      lat: i.latitude,
      lng: i.longitude,
    })),
    ...alerts.map((a) => ({
      key: `alert-${a.id}`,
      tag: a.status === "verified" ? "確認済み" : "未確認",
      title: a.title,
      lat: a.lat,
      lng: a.lng,
    })),
  ];
  const count = items.length;
  const label = count > 0 ? `緊急速報 ${count}件` : failed ? "速報を取得できません" : loading ? "速報を確認中" : "速報なし";
  const tone = count > 0 || failed ? "bg-alert-bg border-alert-line text-alert-text" : "bg-wash border-chip-line text-ink-sub";

  return (
    <div ref={wrapRef} className={variant === "strip" ? "relative w-full" : "relative flex-shrink-0"}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={count === 0}
        aria-expanded={open}
        className={`flex min-h-12 items-center gap-2 text-[15px] font-bold border ${tone} ${
          variant === "strip" ? "w-full px-4 border-x-0" : "rounded-full px-4 whitespace-nowrap"
        }`}
      >
        <span aria-hidden="true">{count > 0 || failed ? "▲" : "○"}</span>
        <span className="whitespace-nowrap">{label}</span>
        {variant === "strip" && count > 0 && <span className="truncate font-medium">{items[0].title}</span>}
      </button>

      {open && count > 0 && (
        <ul
          className={`sb-panel absolute z-[9999] mt-2 max-h-[60vh] overflow-y-auto p-2 ${
            variant === "strip" ? "left-2 right-2" : "right-0 w-96"
          }`}
        >
          {items.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  if (item.lat && item.lng) onSelect(item.lat, item.lng);
                }}
                className="flex w-full min-h-12 items-start gap-2 rounded-card px-3 py-3 text-left text-[15px] text-ink hover:bg-wash"
              >
                <span className="flex-shrink-0 font-bold text-alert-text">[{item.tag}]</span>
                <span className="min-w-0 break-words">{item.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
