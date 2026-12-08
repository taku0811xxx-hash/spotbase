// 職種一覧の編集画面で使う純粋な関数。件数と文字数の検証は lib/jobTypes.ts の normalizeJobTypes(サーバー)。

// 保存する形: 前後の空白を除き、空の行を除く。
export function cleanJobTypes(rows: string[]): string[] {
  return rows.map((x) => x.trim()).filter(Boolean);
}

// 2回以上現れる職種名(前後の空白は無視)。
export function duplicateJobTypes(rows: string[]): string[] {
  const list = cleanJobTypes(rows);
  return [...new Set(list.filter((x, i) => list.indexOf(x) !== i))];
}

// 入力欄の選択範囲に複数行を貼り付けたときの、行の分け方。改行がなければ null(通常の貼り付け)。
export function splitPastedJobTypes(value: string, start: number, end: number, pasted: string): string[] | null {
  if (!/[\r\n]/.test(pasted)) return null;
  const parts = cleanJobTypes((value.slice(0, start) + pasted + value.slice(end)).split(/\r\n|\r|\n/));
  return parts.length ? parts : [""];
}
