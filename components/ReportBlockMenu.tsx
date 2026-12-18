"use client";

// 「ここトレ！」専用: 投稿・投稿者に対する「通報」「ブロック」メニュー(3点リーダー)。
// App Store審査ガイドライン1.2(UGC)対応。自分の投稿には表示しない。
import { useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal, X } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import Toast, { type ToastState } from "@/components/Toast";
import { blockUser, REPORT_REASONS, submitReport, type ReportReason } from "@/lib/moderation";

type Props = {
  spotId: string;
  postedBy: string;
  postedByName?: string;
  onRequestLogin?: () => void;
  onBlocked?: () => void; // ブロック直後(詳細を閉じる等)
};

type Step = null | "menu" | "report-post" | "report-user" | "block";

export default function ReportBlockMenu({ spotId, postedBy, postedByName, onRequestLogin, onBlocked }: Props) {
  const { photoProfile } = useAuth();
  const [step, setStep] = useState<Step>(null);
  const [reason, setReason] = useState<ReportReason>(REPORT_REASONS[0]);
  const [detail, setDetail] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);

  if (photoProfile && photoProfile.uid === postedBy) return null;

  function close() {
    setStep(null);
    setDetail("");
    setReason(REPORT_REASONS[0]);
  }

  function open() {
    if (!photoProfile) {
      onRequestLogin?.();
      if (!onRequestLogin) setToast({ type: "error", message: "通報・ブロックにはログインが必要です" });
      return;
    }
    setStep("menu");
  }

  async function handleReport(targetType: "post" | "user") {
    setBusy(true);
    try {
      await submitReport({
        targetType,
        targetId: targetType === "post" ? spotId : postedBy,
        targetUid: postedBy,
        reason,
        detail,
      });
      close();
      setToast({ type: "success", message: "通報を受け付けました。運営にて確認いたします" });
    } catch (e) {
      console.error("ここトレ！: 通報の送信に失敗しました", e);
      setToast({ type: "error", message: "送信に失敗しました。時間をおいて再度お試しください" });
    } finally {
      setBusy(false);
    }
  }

  async function handleBlock() {
    setBusy(true);
    try {
      await blockUser(postedBy);
      close();
      setToast({ type: "success", message: "ユーザーをブロックしました" });
      onBlocked?.();
    } catch (e) {
      console.error("ここトレ！: ブロックに失敗しました", e);
      setToast({ type: "error", message: "ブロックに失敗しました" });
    } finally {
      setBusy(false);
    }
  }

  const sheet =
    step &&
    createPortal(
      <div className="fixed inset-0 z-[10001] bg-photo-overlay flex items-end sm:items-center justify-center" onClick={close}>
        <div
          className="bg-photo-surface w-full sm:max-w-md rounded-t-photo-sheet sm:rounded-photo-sheet p-5 space-y-4"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-photo-ink">
              {step === "menu" && "この投稿について"}
              {step === "report-post" && "投稿を通報"}
              {step === "report-user" && "ユーザーを通報"}
              {step === "block" && "ユーザーをブロック"}
            </h3>
            <button onClick={close} aria-label="閉じる" className="text-photo-faint hover:text-photo-body-sub">
              <X size={20} />
            </button>
          </div>

          {step === "menu" && (
            <div className="space-y-2">
              <button onClick={() => setStep("report-post")} className="w-full text-left px-4 py-3 rounded-photo-control border border-photo-line text-sm text-photo-heading">
                この投稿を通報
              </button>
              <button onClick={() => setStep("report-user")} className="w-full text-left px-4 py-3 rounded-photo-control border border-photo-line text-sm text-photo-heading">
                このユーザーを通報
              </button>
              <button onClick={() => setStep("block")} className="w-full text-left px-4 py-3 rounded-photo-control border border-photo-danger-line text-sm text-photo-danger">
                このユーザーをブロック
              </button>
            </div>
          )}

          {(step === "report-post" || step === "report-user") && (
            <>
              <div className="flex flex-wrap gap-2">
                {REPORT_REASONS.map((r) => (
                  <button
                    key={r}
                    onClick={() => setReason(r)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-photo-pill border ${
                      reason === r ? "bg-photo-accent-solid text-photo-on-accent border-photo-accent-solid" : "border-photo-line text-photo-body-sub"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <textarea
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                maxLength={500}
                rows={3}
                placeholder="補足があればご記入ください(任意)"
                className="w-full border border-photo-line-strong rounded-photo-control px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
              <button
                onClick={() => handleReport(step === "report-post" ? "post" : "user")}
                disabled={busy}
                className="w-full rounded-photo-control py-2.5 text-sm font-semibold text-photo-on-accent bg-photo-accent-solid disabled:opacity-50"
              >
                {busy ? "送信中..." : "通報する"}
              </button>
            </>
          )}

          {step === "block" && (
            <>
              <p className="text-sm text-photo-body">
                {postedByName ? `「${postedByName}」さんを` : "このユーザーを"}ブロックしますか？相手の投稿が表示されなくなります
              </p>
              <div className="flex gap-2">
                <button onClick={close} disabled={busy} className="flex-1 border border-photo-line-strong text-photo-body rounded-photo-control py-2.5 text-sm font-medium">
                  キャンセル
                </button>
                <button onClick={handleBlock} disabled={busy} className="flex-1 bg-photo-danger text-photo-on-accent rounded-photo-control py-2.5 text-sm font-semibold disabled:opacity-50">
                  {busy ? "処理中..." : "ブロックする"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>,
      document.body
    );

  return (
    <>
      <button
        onClick={open}
        aria-label="通報・ブロック"
        className="p-1.5 rounded-photo-pill text-photo-muted hover:bg-photo-page flex items-center gap-1"
      >
        <MoreHorizontal size={18} />
      </button>
      {sheet}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}
