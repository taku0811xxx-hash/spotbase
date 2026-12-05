"use client";

import { useEffect, useRef, useState } from "react";
import type { BreakingAlert } from "@/lib/breaking/parseLocation";
import type { Incident } from "@/lib/incidents";

const STALE_AFTER_MS = 6 * 60 * 60 * 1000; // 最新の速報がこれより古ければ注意表示

// APIのJSON経由(seconds / _seconds)とFirestoreのTimestampの両方を読む
function toMillis(t: unknown): number {
  if (!t || typeof t !== "object") return typeof t === "string" ? Date.parse(t) || 0 : 0;
  const v = t as { toMillis?: () => number; seconds?: number; _seconds?: number };
  if (typeof v.toMillis === "function") return v.toMillis();
  return (v.seconds ?? v._seconds ?? 0) * 1000;
}

function formatTime(ms: number) {
  const d = new Date(ms);
  const time = d.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? time : `${d.getMonth() + 1}/${d.getDate()} ${time}`;
}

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
  const latest = Math.max(
    0,
    ...incidents.map((i) => toMillis(i.updatedAt) || toMillis(i.detectedAt)),
    ...alerts.map((a) => toMillis(a.updatedAt) || toMillis(a.createdAt))
  );
  const stale = failed || (latest > 0 && Date.now() - latest >= STALE_AFTER_MS);
  const label = count > 0 ? `緊急速報 ${count}件` : stale ? "緊急速報" : loading ? "速報を確認中" : "速報なし";
  const note = stale ? "最終取得が古い可能性があります" : "";
  const time = latest > 0 ? `最終取得 ${formatTime(latest)}` : "";
  const warn = count > 0 || stale;
  const tone = warn ? "bg-alert-bg border-alert-line text-alert-text" : "bg-wash border-chip-line text-ink-sub";

  return (
    <div ref={wrapRef} className={variant === "strip" ? "relative w-full" : "relative flex-shrink-0"}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={count === 0}
        aria-expanded={open}
        aria-label={[label, note, time].filter(Boolean).join("、")}
        title={[label, note, time].filter(Boolean).join("、")}
        className={`flex min-h-[var(--sb-ctl-h)] items-center gap-2 text-left text-[length:var(--sb-text-ui)] font-bold border ${tone} ${
          variant === "strip" ? "w-full px-4 py-1 border-x-0" : "rounded-full px-4"
        }`}
      >
        <span aria-hidden="true">{warn ? "▲" : "○"}</span>
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="whitespace-nowrap">{label}</span>
          {variant === "strip" ? (
            <>
              {note && <span className="text-sm">{note}</span>}
              {time && <span className="text-sm font-normal">{time}</span>}
            </>
          ) : stale ? (
            // PCヘッダーは2行に収める。狭い幅では短い表記にする(全文は title / aria-label)
            <span className="text-sm whitespace-nowrap">
              <span className="xl:hidden">古い可能性</span>
              <span className="hidden xl:inline">{note}</span>
              {latest > 0 && ` ${formatTime(latest)}`}
            </span>
          ) : (
            time && <span className="text-sm font-normal whitespace-nowrap">{time}</span>
          )}
        </span>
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
                className="flex w-full min-h-[var(--sb-ctl-h)] items-start gap-2 rounded-card px-3 py-3 text-left text-[length:var(--sb-text-ui)] text-ink hover:bg-wash"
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
