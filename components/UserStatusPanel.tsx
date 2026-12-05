"use client";

import { useEffect, useRef, useState } from "react";
import type { UserProfile } from "@/lib/userProfile";
import type { CrewStatus } from "@/lib/dummyCrew";
import { CREW_STATUS_STYLE } from "./statusStyle";

// GPSトラッキングのON/OFFトグルをUI上に表示するかどうか。
// 現時点では位置情報共有UIを画面から非表示にする方針のためfalse。
// 内部ロジック(gpsTracking等)は保持したまま、UIのみ切り替えられるようにしておく。
const SHOW_GPS_TOGGLE = false;

// 自分の状態チップ(常に「待機中」になるため非表示)。true に戻すと再表示する。
const SHOW_USER_STATUS: boolean = false;

interface Props {
  profile: UserProfile | null;
  gpsTracking: boolean;
  gpsAcquiring?: boolean;
  onToggleGpsTracking?: () => void;
  status?: CrewStatus; // 自分の状態(表示のみ)
}

// ヘッダー右側の「ユーザーステータス」ドロップダウンパネル。
// ユーザー情報の表示 + GPSトラッキングON/OFFをまとめて行う。
// (クルー出動ステータス「待機中」等の切替UIは廃止済み)
export default function UserStatusPanel({
  profile,
  gpsTracking,
  gpsAcquiring = false,
  onToggleGpsTracking,
  status,
}: Props) {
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

  const displayName = profile?.name || "ユーザー";
  const roleLabel = profile?.category || "";
  const accessLabel = profile?.accessLevel === "admin" ? "管理者" : "一般";

  return (
    <div className="relative z-[9998]" ref={wrapRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="sb-icon-btn"
        aria-expanded={open}
        aria-label={`アカウント(${displayName})`}
        title={displayName}
      >
        <span aria-hidden="true">{displayName.slice(0, 1)}</span>
      </button>

      {open && (
        <div className="sb-panel absolute right-0 mt-2 w-72 z-[9999] pointer-events-auto overflow-hidden text-ink">
          {/* ユーザー情報 */}
          <div className="px-5 py-4">
            <p className="text-base font-bold truncate">{displayName}</p>
            {SHOW_USER_STATUS && status && (
              <p className="mt-2 inline-flex items-center gap-2 rounded-full border border-chip-line bg-wash px-3 py-1 text-sm font-bold">
                <span aria-hidden="true" style={{ color: CREW_STATUS_STYLE[status].color }}>
                  {CREW_STATUS_STYLE[status].shape}
                </span>
                {status}
              </p>
            )}
            <p className="text-sm text-ink-sub mt-1 truncate">
              {roleLabel}
              {roleLabel && "（"}
              権限: {accessLabel}
              {roleLabel && "）"}
            </p>
            {profile?.organizationName && (
              <p className="text-sm text-ink-sub mt-1 truncate">{profile.organizationName}</p>
            )}
          </div>

          {/* GPSトラッキング ON/OFF:
              UIからは非表示にしているが、内部ロジック(gpsTracking/gpsAcquiring state、
              onToggleGpsTracking、watchPositionによる位置取得等)は削除せず保持している。
              将来の「ロケクルー管理」「現場メンバーの位置把握」機能で再利用する想定。
              SHOW_GPS_TOGGLE を true に戻せばUIを再表示できる。 */}
          {SHOW_GPS_TOGGLE && (
            <div className="px-4 py-3 border-t border-rule flex items-center justify-between gap-2">
              <div>
                <p className="text-[length:var(--sb-text-ui)] font-bold">GPSトラッキング</p>
                <p className="text-sm text-ink-sub mt-0.5">
                  {gpsAcquiring ? "測位中..." : gpsTracking ? "ON(位置情報を共有中)" : "OFF"}
                </p>
              </div>
              <button
                onClick={onToggleGpsTracking}
                disabled={gpsAcquiring}
                role="switch"
                aria-checked={gpsTracking}
                title="位置情報の自動取得(GPS追跡)を切り替え"
                className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors duration-200 ${
                  gpsAcquiring
                    ? "bg-amber-600 cursor-wait opacity-90"
                    : gpsTracking
                      ? "bg-green-600"
                      : "bg-gray-600"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform duration-200 ${
                    gpsTracking ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
