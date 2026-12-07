"use client";

// pro: スケジュールの表の入力(時刻+内容)。時刻は入力欄を離れたときに HH:MM にそろえる。
import { MAX_SCHEDULE_ROWS, MAX_SCHEDULE_TEXT, normalizeTime, type ScheduleRow } from "@/lib/recordModel";

const box = "rounded-lg border border-gray-300 px-2 py-2";

export default function ScheduleFields({ rows, onChange }: { rows: ScheduleRow[]; onChange: (rows: ScheduleRow[]) => void }) {
  const set = (i: number, patch: Partial<ScheduleRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const move = (i: number, to: number) => {
    const next = [...rows];
    [next[i], next[to]] = [next[to], next[i]];
    onChange(next);
  };
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 font-bold">スケジュール</legend>
      {rows.map((r, i) => {
        const badTime = normalizeTime(r.time) === null;
        // 以前の文章形式(改行や100文字超)は、欠けないように複数行の欄で直す
        const long = r.text.includes("\n") || r.text.length > MAX_SCHEDULE_TEXT;
        return (
          <div key={i} className="space-y-1">
            <div className="flex flex-wrap items-start gap-2">
              <input aria-label={`${i + 1}行目の時刻`} aria-invalid={badTime} placeholder={i === 0 ? "09:00" : undefined} value={r.time} maxLength={5}
                onChange={(e) => set(i, { time: e.target.value })}
                onBlur={() => set(i, { time: normalizeTime(r.time) ?? r.time })}
                className={`${box} w-20 tabular-nums`} />
              {long ? (
                <textarea aria-label={`${i + 1}行目の内容`} rows={4} value={r.text} onChange={(e) => set(i, { text: e.target.value })}
                  className={`${box} min-w-40 flex-1`} />
              ) : (
                <input aria-label={`${i + 1}行目の内容`} placeholder={i === 0 ? "出発" : undefined} maxLength={MAX_SCHEDULE_TEXT} value={r.text}
                  onChange={(e) => set(i, { text: e.target.value })} className={`${box} min-w-40 flex-1`} />
              )}
              <div className="ml-auto flex gap-1">
                <button type="button" className="sb-btn-quiet" aria-label={`${i + 1}行目を上へ`} disabled={i === 0} onClick={() => move(i, i - 1)}>↑</button>
                <button type="button" className="sb-btn-quiet" aria-label={`${i + 1}行目を下へ`} disabled={i === rows.length - 1} onClick={() => move(i, i + 1)}>↓</button>
                <button type="button" className="sb-btn-quiet" aria-label={`${i + 1}行目を削除`} onClick={() => onChange(rows.filter((_, j) => j !== i))}>削除</button>
              </div>
            </div>
            {badTime && <p className="text-sm text-red-700">時刻は「9:00」か「0900」の形で入力してください</p>}
            {r.text.length > MAX_SCHEDULE_TEXT && (
              <p className="text-sm text-ink-sub">直して保存するときは、1行{MAX_SCHEDULE_TEXT}文字以内に分けてください</p>
            )}
          </div>
        );
      })}
      <button type="button" className="sb-btn" disabled={rows.length >= MAX_SCHEDULE_ROWS}
        onClick={() => onChange([...rows, { time: "", text: "" }])}>
        ＋ 行を追加
      </button>
    </fieldset>
  );
}
