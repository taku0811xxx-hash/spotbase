// 「ここトレ！」の退会で、共有の Firebase Auth アカウントを消すかどうかの判定(純粋な関数)。
// SpotBase(pro)と Auth を共有するため、users/{uid} があれば Auth は残す。

// 自分の users/{uid} の読み取り結果。「無い」と「読めなかった」は区別する。
export type ProProfileRead = { ok: true; exists: boolean } | { ok: false };

// keep: Auth を残す / delete: Auth も削除する / abort: 何も消さずに中止する
export type WithdrawDecision = "keep" | "delete" | "abort";

export function decideWithdraw(read: ProProfileRead): WithdrawDecision {
  if (!read.ok) return "abort";
  // 組織の所属や権限は問わない(ドキュメントがあれば残す)
  return read.exists ? "keep" : "delete";
}

export const WITHDRAW_CHECK_FAILED = "withdraw/check-failed";
export const WITHDRAW_CHECK_FAILED_MESSAGE = "確認できませんでした。しばらくしてからもう一度お試しください";

export function withdrawNotice(authDeleted: boolean): string {
  return authDeleted
    ? "アカウントを削除しました。"
    : "ここトレ！の利用を終了しました。同じアカウントで、SpotBase にログインできます。";
}
