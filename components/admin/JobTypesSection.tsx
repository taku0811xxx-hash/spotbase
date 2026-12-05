"use client";

import { useEffect, useState } from "react";
import { authFetch } from "@/lib/authFetch";
import type { ToastState } from "@/components/Toast";

// 管理者画面: 会社の職種一覧の編集(1行に1職種)。
export default function JobTypesSection({ jobTypes, onSaved, onToast }: {
  jobTypes: string[];
  onSaved: (list: string[]) => void;
  onToast: (t: ToastState) => void;
}) {
  const [text, setText] = useState(jobTypes.join("\n"));
  const [busy, setBusy] = useState(false);
  useEffect(() => setText(jobTypes.join("\n")), [jobTypes]);

  async function save() {
    setBusy(true);
    try {
      const res = await authFetch("/api/admin/job-types", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobTypes: text.split("\n") }),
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
        <p className="text-xs text-gray-500 mt-1">
          1行に1つ入力します(30件まで、各20文字以内)。一覧から消しても、登録済みのメンバーや記録の職種は変わりません。
        </p>
      </div>
      <textarea
        aria-label="職種の一覧"
        rows={8}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
      />
      <button type="button" onClick={save} disabled={busy}
        className="w-full bg-blue-600 text-white rounded-lg py-2.5 font-medium disabled:opacity-50">
        {busy ? "保存中..." : "職種の一覧を保存"}
      </button>
    </section>
  );
}
