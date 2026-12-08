"use client";

import { useEffect, useRef, useState } from "react";
import { authFetch } from "@/lib/authFetch";
import { cleanJobTypes, duplicateJobTypes, splitPastedJobTypes } from "@/lib/jobTypesEdit";
import Icon from "@/components/icons/Icon";
import type { ToastState } from "@/components/Toast";

// orig は保存済みの名前(追加した行は null)。
type Row = { id: number; value: string; orig: string | null };

const iconButton =
  "w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-lg text-ink-sub hover:bg-wash disabled:opacity-30";

// 管理者画面: 会社の職種一覧の編集(1つの職種につき1つの入力欄)。
export default function JobTypesSection({ jobTypes, onSaved, onToast }: {
  jobTypes: string[];
  onSaved: (list: string[]) => void;
  onToast: (t: ToastState) => void;
}) {
  const nextId = useRef(0);
  const newRow = (value = "", orig: string | null = null): Row => ({ id: nextId.current++, value, orig });
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const inputs = useRef(new Map<number, HTMLInputElement>());
  const focusId = useRef<number | null>(null);

  useEffect(() => setRows(jobTypes.map((j) => newRow(j, j))), [jobTypes]);
  useEffect(() => {
    if (focusId.current === null) return;
    inputs.current.get(focusId.current)?.focus();
    focusId.current = null;
  }, [rows]);

  const values = rows.map((r) => r.value);
  const duplicates = duplicateJobTypes(values);
  const cleaned = cleanJobTypes(values);
  // 保存済みの名前のうち、一覧から消えるもの(名前の変更は行の下に出すので除く)
  const removed = jobTypes.filter((j) => !cleaned.includes(j) && !rows.some((r) => r.orig === j && r.value.trim()));

  function addRow(at: number) {
    const row = newRow();
    focusId.current = row.id;
    setRows((list) => [...list.slice(0, at), row, ...list.slice(at)]);
  }
  function removeRow(index: number) {
    const rest = rows.filter((_, i) => i !== index);
    const next = rest.length ? rest : [newRow()];
    focusId.current = next[Math.max(0, index - 1)].id;
    setRows(next);
  }
  function move(index: number, step: -1 | 1) {
    setRows((list) => {
      const next = [...list];
      [next[index], next[index + step]] = [next[index + step], next[index]];
      return next;
    });
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>, index: number) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return; // 日本語変換の確定には反応しない
    if (e.key === "Enter") {
      e.preventDefault();
      addRow(index + 1);
    } else if (e.key === "Backspace" && rows[index].value === "" && rows.length > 1) {
      e.preventDefault();
      removeRow(index);
    }
  }
  function onPaste(e: React.ClipboardEvent<HTMLInputElement>, index: number) {
    const el = e.currentTarget;
    const parts = splitPastedJobTypes(el.value, el.selectionStart ?? 0, el.selectionEnd ?? 0, e.clipboardData.getData("text"));
    if (!parts) return;
    e.preventDefault();
    const added = parts.map((v, i) => (i === 0 ? { ...rows[index], value: v } : newRow(v)));
    focusId.current = added[added.length - 1].id;
    setRows([...rows.slice(0, index), ...added, ...rows.slice(index + 1)]);
  }

  async function save() {
    setBusy(true);
    try {
      const res = await authFetch("/api/admin/job-types", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobTypes: cleaned }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast({ type: "error", message: data.error || "保存に失敗しました" });
        return;
      }
      onSaved(data.jobTypes);
      onToast({ type: "success", message: "職種の一覧を保存しました" });
    } catch (err) {
      console.error(err);
      onToast({ type: "error", message: "保存に失敗しました" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="bg-white rounded-xl border border-gray-200 p-6 sm:p-8 space-y-3">
      <div>
        <h2 className="font-semibold text-gray-900">職種の一覧</h2>
        <p className="text-[13px] text-gray-500 mt-1">
          30件まで、各20文字以内です。名前の変更や削除をしても、登録済みのメンバー・発行済みの招待・過去の記録の職種は変わりません。
        </p>
      </div>
      <ol className="space-y-2">
        {rows.map((r, i) => {
          const label = r.value.trim() || `${i + 1}行目`;
          const duplicated = duplicates.includes(r.value.trim());
          return (
            <li key={r.id}>
              <div className="flex items-center gap-1">
                <input
                  ref={(el) => { if (el) inputs.current.set(r.id, el); else inputs.current.delete(r.id); }}
                  aria-label={`職種 ${i + 1}`}
                  aria-invalid={duplicated || undefined}
                  value={r.value}
                  onChange={(e) => setRows(rows.map((x) => (x.id === r.id ? { ...x, value: e.target.value } : x)))}
                  onKeyDown={(e) => onKeyDown(e, i)}
                  onPaste={(e) => onPaste(e, i)}
                  className={`flex-1 min-w-0 min-h-10 border rounded-lg px-3 py-2 text-sm ${duplicated ? "border-alert-line bg-alert-bg" : "border-gray-300"}`}
                />
                <button type="button" className={iconButton} aria-label={`${label}を上へ`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <Icon name="arrow_upward" size={20} />
                </button>
                <button type="button" className={iconButton} aria-label={`${label}を下へ`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
                  <Icon name="arrow_downward" size={20} />
                </button>
                <button type="button" className={iconButton} aria-label={`${label}を削除`} onClick={() => removeRow(i)}>
                  <Icon name="delete" size={20} />
                </button>
              </div>
              {r.orig !== null && r.value.trim() !== "" && r.value.trim() !== r.orig && (
                <p className="text-[13px] text-ink-sub mt-1">
                  「{r.orig}」から変更。登録済みのメンバーや過去の記録は「{r.orig}」のままです。
                </p>
              )}
            </li>
          );
        })}
      </ol>
      <button type="button" onClick={() => addRow(rows.length)}
        className="min-h-10 inline-flex items-center gap-1 border border-gray-300 rounded-lg px-3 text-sm">
        <Icon name="add" size={20} />
        職種を追加
      </button>
      {removed.length > 0 && (
        <p className="text-[13px] text-ink-sub">
          削除: {removed.join("、")}。登録済みのメンバーや過去の記録の職種は、そのまま表示されます。
        </p>
      )}
      {duplicates.length > 0 && (
        <p role="alert" className="text-[13px] text-alert-text">
          同じ職種があります: {duplicates.join("、")}。1つにしてから保存してください。
        </p>
      )}
      <button type="button" onClick={save} disabled={busy || duplicates.length > 0}
        className="w-full bg-blue-600 text-white rounded-lg py-2.5 font-medium disabled:opacity-50">
        {busy ? "保存中..." : "職種の一覧を保存"}
      </button>
    </section>
  );
}
