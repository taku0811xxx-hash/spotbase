"use client";

import { memo } from "react";
import Link from "next/link";
import UserStatusPanel from "./UserStatusPanel";
import type { UserProfile } from "@/lib/userProfile";
import type { CrewStatus } from "@/lib/dummyCrew";

interface Props {
  profile: UserProfile | null;
  status?: CrewStatus;
  onToggleMenu?: () => void;
  gpsTracking?: boolean; // GPS追跡ON/OFF
  gpsAcquiring?: boolean; // GPS測位中フラグ(ボタンをローディング表示・disabledにする)
  onToggleGpsTracking?: () => void;
  onNewSiteRecord?: () => void; // 「＋現場記録」モーダルを開く(未指定ならボタンを出さない)
  search?: React.ReactNode;
  filter?: React.ReactNode;
  alert?: React.ReactNode;
}

// SpotBase(pro)専用のヘッダー内容。「ここトレ！」は PhotoHeaderNav を使う。
// 外側の器(PC: 地図に浮かぶ丸角バー / スマホ: 上部ヘッダー)は app/page.tsx 側で用意する。
//
// 注意(z-index): Leaflet地図(コントロール z-index:1000、独自オーバーレイは最大 z-[2000])より
// 手前にドロップダウンを出すため、呼び出し側の外側コンテナを z-[9999] にしておくこと。
const HeaderNav = memo(function HeaderNav({
  profile,
  status,
  onToggleMenu,
  gpsTracking = false,
  gpsAcquiring = false,
  onToggleGpsTracking,
  onNewSiteRecord,
  search,
  filter,
  alert,
}: Props) {
  return (
    <div className="flex w-full items-center gap-2 text-ink">
      <button onClick={onToggleMenu} className="sb-icon-btn" title="メニュー" aria-label="メニューを開く">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>
      <Link
        href="/"
        className={`font-display text-2xl font-extrabold leading-[var(--sb-icon-size)] ${search ? "hidden lg:block px-1" : "mr-auto"}`}
      >
        SpotBase
      </Link>

      {search && <div className="flex-1 min-w-0">{search}</div>}
      {filter}
      {alert}
      {onNewSiteRecord && (
        <button onClick={onNewSiteRecord} className="sb-btn-primary">
          ＋ 現場記録
        </button>
      )}
      <UserStatusPanel
        profile={profile}
        status={status}
        gpsTracking={gpsTracking}
        gpsAcquiring={gpsAcquiring}
        onToggleGpsTracking={onToggleGpsTracking}
      />
    </div>
  );
});

export default HeaderNav;
