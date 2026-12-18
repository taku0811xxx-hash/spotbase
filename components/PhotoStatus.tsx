"use client";

// 「ここトレ！」(photoモード)専用: 読み込み中・空・エラーの共通表示。
// error のときは再読み込みボタン(onRetry)を出す。
type Props = {
  kind: "loading" | "empty" | "error";
  // 省略時は kind ごとの既定の文言
  message?: string;
  onRetry?: () => void;
  // レイアウト(flex-1 や py-10 など)は呼び出し側で指定する
  className?: string;
  // 文字色。既定は muted(gray-500)、補助的な画面では faint(gray-400)
  tone?: "muted" | "faint";
};

const DEFAULT_MESSAGE = {
  loading: "読み込み中...",
  empty: "",
  error: "写真を読み込めませんでした。通信状況を確認して、もう一度お試しください。",
} as const;

export default function PhotoStatus({ kind, message, onRetry, className = "", tone = "muted" }: Props) {
  const toneClass = tone === "faint" ? "text-photo-faint" : "text-photo-muted";
  const text = message ?? DEFAULT_MESSAGE[kind];
  if (kind === "error") {
    return (
      <div role="alert" className={`flex flex-col items-center justify-center gap-3 text-center text-sm ${toneClass} ${className}`}>
        <p>{text}</p>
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
  return (
    <div
      role={kind === "loading" ? "status" : undefined}
      className={`flex items-center justify-center text-center text-sm ${toneClass} ${className}`}
    >
      {text}
    </div>
  );
}
