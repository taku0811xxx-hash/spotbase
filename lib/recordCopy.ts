// 「前回の記録をコピー」の秘匿の扱い(外部依存なし)。
export const PUBLISH_COPIED_SECRET_MESSAGE =
  "秘匿の記録からコピーした内容です。秘匿を外して保存すると、内容(連絡先を含む)が会社の全員に見えるようになります。秘匿を外しますか?";

// コピー元が秘匿なら、新しい記録も秘匿にする。それ以外は今の設定のまま。
export function afterCopy(source: { visibility: string }, secret: boolean) {
  const fromSecret = source.visibility === "secret";
  return { secret: fromSecret || secret, fromSecret };
}

// 秘匿の切り替えを反映してよいか。秘匿の記録の内容を公開にするときだけ確認する。
export function nextSecret(next: boolean, fromSecret: boolean, confirm: (message: string) => boolean): boolean {
  return !next && fromSecret ? !confirm(PUBLISH_COPIED_SECRET_MESSAGE) : next;
}
