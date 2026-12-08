"use client";

import Icon from "@/components/icons/Icon";
import { useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { UserProfile } from "@/lib/userProfile";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  profile: UserProfile | null;
  onLogout: () => void;
}

/**
 * MobileMenuPortal
 * ハンバーガーメニューを React Portal で document.body 直下にレンダリング
 * 親要素のスタッキングコンテキスト（transform, filter, overflow等）の影響を完全に遮断
 *
 * 【スタッキングコンテキスト解放】
 * - document.body 直下に配置 → ヘッダーの relative/z-index の制約から解放
 * - z-[99999] で全要素の上に表示
 *
 * 【ハイドレーション対応】
 * - useEffect で mounted フラグを設定 → SSR/クライアント差分を回避
 * - mounted false 時は null を返す → hydration mismatch を防止
 */
export default function MobileMenuPortal({ isOpen, onClose, profile, onLogout }: Props) {
  const [mounted, setMounted] = useState(false);
  // isOpen が false になった直後もスライドアウトのアニメーションを最後まで
  // 見せるため、実際にDOMから外すのはトランジション完了後まで遅延させる
  const [shouldRender, setShouldRender] = useState(false);
  // 実際に translate-x-0 / translate-x-full を切り替えるための表示フラグ。
  // shouldRender と同時に true にしてしまうと、マウント直後の初期スタイルが
  // 既に「開いた状態」になり、ブラウザがアニメーションさせるべき差分を
  // 検知できず開くときだけスライドインが飛んでしまう(見た目上瞬間表示)。
  // そのため一度「閉じた状態(translate-x-full)」でマウントしてから、
  // 次のフレームで「開いた状態」に切り替えることで必ず遷移を発生させる。
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setShouldRender(true);
      // マウント直後の1フレーム目はまだ translate-x-full のまま描画させ、
      // 次のタスクで visible を true にして transition を発火させる。
      // requestAnimationFrame の代わりに setTimeout を使うのは、バック
      // グラウンドタブ等で rAF がスロットリングされ得る環境でも確実に
      // 「一度 translate-x-full で描画してから切り替える」ことを保証するため。
      const timer = setTimeout(() => setVisible(true), 10);
      return () => clearTimeout(timer);
    }

    // 閉じる操作: まず即座に visible を false にしてスライドアウトを開始し、
    // duration-300 (300ms) のアニメーションが終わってからアンマウントする
    setVisible(false);
    const timer = setTimeout(() => setShouldRender(false), 300);
    return () => clearTimeout(timer);
  }, [isOpen]);

  const pathname = usePathname();
  // 開いたら閉じるボタンへ移し、キーボードでそのまま項目を選べるようにする
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (visible) closeRef.current?.focus();
  }, [visible]);

  // ハイドレーション完了まで何も表示しない
  if (!mounted) {
    return null;
  }

  // document.body が存在することを確認
  if (typeof window === "undefined" || !document.body) {
    return null;
  }

  if (!shouldRender) {
    return null;
  }

  return createPortal(
    <>
      {/* Backdrop - z-[99998] */}
      <div
        className={`fixed inset-0 bg-ink/60 z-[99998] pointer-events-auto transition-opacity duration-300 ease-in-out ${
          visible ? "opacity-100" : "opacity-0"
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Menu Panel - z-[99999] (最前面) - 左側配置(ハンバーガーが左端のため) - 画面外からスライドイン/アウト */}
      <div
        className={`fixed inset-y-0 left-0 w-72 bg-paper text-ink border-r-[1.5px] border-ink rounded-r-panel z-[99999] shadow-float overflow-y-auto pointer-events-auto transition-transform duration-300 ease-in-out ${
          visible ? "translate-x-0" : "-translate-x-full"
        }`}
        role="navigation"
        aria-label="メニュー"
        style={{ maxHeight: "100vh", overflowY: "auto" }}
      >
        {/* Menu Header */}
        <div className="border-b border-rule px-4 py-4">
          <div className="text-right">
            <button
              ref={closeRef}
              onClick={onClose}
              className="sb-icon-btn"
              aria-label="メニューを閉じる"
            >
              <Icon name="close" size={20} />
            </button>
          </div>
          {profile && (
            <div className="mt-3 text-sm">
              <p className="text-ink-sub">{profile.organizationName}</p>
              <p className="font-bold text-base mt-1">{profile.name}</p>
              <p className="text-ink-sub mt-0.5">{profile.category}</p>
            </div>
          )}
        </div>

        {/* Menu Items */}
        <nav className="space-y-1 px-2 py-4">
          {/* 出動記録一覧(「出動中」「新規出動」はヘッダーに常設のためここには含めない) */}
          <Link
            href="/dispatch"
            className="sb-menu-item"
            aria-current={pathname === "/dispatch" ? "page" : undefined}
            onClick={onClose}
          >
            <Icon name="assignment" size={20} />
              <span>出動記録</span>
          </Link>

          <Link
            href="/dispatch/import"
            className="sb-menu-item"
            aria-current={pathname === "/dispatch/import" ? "page" : undefined}
            onClick={onClose}
          >
            <Icon name="description" size={20} />
              <span>報告書</span>
          </Link>

          {/* 管理者メニュー */}
          {profile?.accessLevel === "admin" && (
            <>
              <div className="border-t border-rule my-2" />
              <div className="px-4 py-2 text-[13px] text-ink-sub font-bold">
                管理者
              </div>
              <Link
                href="/admin/users"
                className="sb-menu-item"
            aria-current={pathname === "/admin/users" ? "page" : undefined}
                onClick={onClose}
              >
                <Icon name="settings" size={20} />
              <span>システム設定・管理</span>
              </Link>
              <Link
                href="/admin/activity"
                className="sb-menu-item"
            aria-current={pathname === "/admin/activity" ? "page" : undefined}
                onClick={onClose}
              >
                <Icon name="bar_chart" size={20} />
              <span>クルー別集計</span>
              </Link>
              <Link
                href="/admin/backup"
                className="sb-menu-item"
            aria-current={pathname === "/admin/backup" ? "page" : undefined}
                onClick={onClose}
              >
                <Icon name="cloud_download" size={20} />
              <span>バックアップ</span>
              </Link>
            </>
          )}

          {/* ログアウト */}
          <div className="border-t border-rule my-2" />
          <button
            onClick={() => {
              onClose();
              onLogout();
            }}
            className="sb-menu-item"
          >
            <Icon name="logout" size={20} />
              <span>ログアウト</span>
          </button>
        </nav>
      </div>
    </>,
    document.body
  );
}
