"use client";

// 「ここトレ！」マイページ専用: アカウント削除(退会)の確認モーダル。
import { useState } from "react";
import { deleteAccountErrorMessage, deletePhotoAccount } from "@/lib/photoAccountDeletion";
import { withdrawNotice } from "@/lib/withdrawModel";

export default function DeleteAccountModal({ onClose, onDeleted }: { onClose: () => void; onDeleted: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleDelete() {
    setBusy(true);
    setError("");
    try {
      const { authDeleted } = await deletePhotoAccount(password);
      // ログアウトで画面が移るため、案内は画面に依存しない alert で出す
      window.alert(withdrawNotice(authDeleted));
      onDeleted();
    } catch (e) {
      console.error("ここトレ！: アカウント削除に失敗しました", e);
      setError(deleteAccountErrorMessage(e));
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[10000] bg-photo-overlay flex items-end sm:items-center justify-center" onClick={busy ? undefined : onClose}>
      <div
        className="bg-photo-surface w-full sm:max-w-md rounded-t-photo-sheet sm:rounded-photo-sheet p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-bold text-photo-ink">アカウントを削除</h3>
        <p className="text-sm text-photo-body leading-relaxed">
          ここトレ！に投稿した写真、自分メモ、プロフィールが消去され、アカウントも削除されます。
          同じアカウントで SpotBase を利用している場合は、アカウントは残り、SpotBase には引き続きログインできます。
          本当に削除しますか？この操作は取り消せません。
        </p>
        <div>
          <label className="block text-xs text-photo-muted mb-1">確認のためパスワードを入力してください</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full border border-photo-line-strong rounded-photo-control px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
          />
        </div>
        {error && <p className="text-sm text-photo-danger">{error}</p>}
        <div className="flex gap-2">
          <button onClick={onClose} disabled={busy} className="flex-1 border border-photo-line-strong text-photo-body rounded-photo-control py-2.5 text-sm font-medium">
            キャンセル
          </button>
          <button
            onClick={handleDelete}
            disabled={busy || !password}
            className="flex-1 bg-photo-danger text-photo-on-accent rounded-photo-control py-2.5 text-sm font-semibold disabled:opacity-50"
          >
            {busy ? "削除中..." : "削除する"}
          </button>
        </div>
      </div>
    </div>
  );
}
