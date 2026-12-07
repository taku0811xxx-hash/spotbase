// 現場情報カードの表示用(外部依存なし)。保存データは変えない。

// 今年は「12/7」、それ以外は「2025/12/7」。値は時刻(ms)か "YYYY-MM-DD"。
export function shortDate(value: number | string | null | undefined, now = new Date()): string {
  if (!value) return "";
  const day = typeof value === "string" ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  const d = day ? new Date(+day[1], +day[2] - 1, +day[3]) : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const md = `${d.getMonth() + 1}/${d.getDate()}`;
  return d.getFullYear() === now.getFullYear() ? md : `${d.getFullYear()}/${md}`;
}

// 名前の先頭の組織名を外す。組織名そのもののほか、組織名が「テスト放送A」のように
// 英字1文字で終わるときの「A佐藤」も外す(「Alice」のように英字が続く名前は変えない)。
export function shortName(name: string, organizationName = ""): string {
  let rest = name;
  const letter = /(?<![A-Za-zＡ-Ｚ])[A-ZＡ-Ｚ]$/.exec(organizationName)?.[0];
  if (organizationName && name.startsWith(organizationName)) rest = name.slice(organizationName.length);
  else if (letter && name.startsWith(letter) && !/^[A-Za-zＡ-Ｚａ-ｚ]/.test(name.slice(1))) rest = name.slice(1);
  return rest.replace(/^[\s_・\-]+/, "") || name;
}
