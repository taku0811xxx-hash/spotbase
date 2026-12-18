"use client";

// 「ここトレ！」(photoモード)専用: 投稿一覧の取得に失敗したときの表示(再読み込みボタン付き)。
export default function PhotoFetchError({ onRetry, className = "" }: { onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={`flex flex-col items-center justify-center gap-3 text-center text-sm text-photo-muted ${className}`}>
      <p>写真を読み込めませんでした。通信状況を確認して、もう一度お試しください。</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 rounded-photo-control bg-photo-accent-solid text-photo-on-accent text-sm font-semibold"
        >
          再読み込み
        </button>
      )}
    </div>
  );
}
