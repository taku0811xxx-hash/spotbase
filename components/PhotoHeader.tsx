"use client";

// 「ここトレ！」(photoモード)専用のスマホ向けヘッダー。
// グラデーションの背景+アプリタイトルを中央に置くだけの構成(ハンバーガーメニュー・
// ユーザー情報は出さない。ログアウトはマイページのプロフィールカードから行う)。
// 上部のセーフエリア(ノッチ/Dynamic Island)は globals.css の .app-header が確保する。
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

type Props = {
  title?: string;
  // 指定すると、左端に「戻る」リンクを出す(ログイン・登録画面からホームへ戻る導線)
  backHref?: string;
};

export default function PhotoHeader({ title = "ここトレ！", backHref }: Props) {
  return (
    <div className="app-header relative z-(--z-photo-chrome) photo-gradient-header flex-shrink-0">
      <div className="relative w-full max-w-full box-border px-3 pt-3 pb-3 flex items-center justify-center">
        {backHref && (
          <Link
            href={backHref}
            aria-label="ホームへ戻る"
            className="absolute left-1 top-1/2 -translate-y-1/2 flex items-center justify-center w-11 h-11 text-photo-on-accent"
          >
            <ChevronLeft size={24} />
          </Link>
        )}
        <h1 className="font-rounded text-xl font-extrabold tracking-wide text-photo-on-accent drop-shadow-sm">{title}</h1>
      </div>
    </div>
  );
}
