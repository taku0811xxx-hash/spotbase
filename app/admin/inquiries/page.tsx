"use client";

// 運営者向け: LPのお問い合わせの一覧。権限の判定はAPI側。本文はテキストとして描画する。
import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/PageHeader";
import { useAuth } from "@/components/AuthProvider";
import { authFetch } from "@/lib/authFetch";

type Row = {
  id: string; name: string; company: string; email: string; subject: string; message: string;
  createdAt: number; status: "open" | "done";
};

export default function InquiriesPage() {
  const { user, loading } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await authFetch("/api/admin/inquiries");
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return setError(body.error ?? "取得できませんでした");
    setError("");
    setRows(body.inquiries);
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) setError("ログインしてください");
    else load().catch(() => setError("通信に失敗しました"));
  }, [loading, user, load]);

  async function toggle(row: Row) {
    const res = await authFetch("/api/admin/inquiries", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: row.id, status: row.status === "open" ? "done" : "open" }),
    });
    if (!res.ok) return setError("状態を変更できませんでした");
    await load();
  }

  return (
    <div className="min-h-screen">
      <PageHeader title="お問い合わせ" />
      <main className="mx-auto max-w-4xl space-y-3 px-4 py-4">
        {error && <p role="alert" className="font-bold text-red-700">{error}</p>}
        {!error && rows === null && <p>読み込み中...</p>}
        {rows?.length === 0 && <p>お問い合わせはまだありません</p>}
        {rows?.map((r) => (
          <article key={r.id} className="sb-card space-y-2 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold">
                {r.status === "open" ? "【未対応】" : "【対応済】"} {r.subject}
              </p>
              <p className="text-sm">{new Date(r.createdAt).toLocaleString("ja-JP")}</p>
            </div>
            <p className="break-words">{r.company} / {r.name}</p>
            <p className="break-all">{r.email}</p>
            <p className="whitespace-pre-wrap break-words">{r.message}</p>
            <button type="button" className="sb-btn" onClick={() => toggle(r)}>
              {r.status === "open" ? "対応済にする" : "未対応に戻す"}
            </button>
          </article>
        ))}
      </main>
    </div>
  );
}
