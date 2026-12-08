"use client";

// 管理者画面: メンバーの招待と、保留中の招待の一覧。
import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/authFetch";
import { INVITATION_DAYS, invitationGuide, type InviteAccessLevel } from "@/lib/invites";
import type { ToastState } from "@/components/Toast";

type Row = {
  id: string;
  email: string;
  category: string;
  accessLevel: InviteAccessLevel;
  status: "pending" | "expired";
  lastSentAtMs: number | null;
  expiresAtMs: number;
};

const ACCESS_LABEL = { member: "一般ユーザー", admin: "管理者" };
const DELIVERY_MESSAGE = {
  sent: "招待のメールを送りました",
  existing: "すでにアカウントがあります。本人が、次にログインすると、招待が表示されます",
  failed: "招待は保存しましたが、メールを送れませんでした。1分ほど待って「再送」してください",
};
const fmt = (ms: number) => new Date(ms).toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" });
const inputClass =
  "w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent";

export default function InvitationsSection({
  jobTypes,
  onToast,
}: {
  jobTypes: string[];
  onToast: (t: ToastState) => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [email, setEmail] = useState("");
  const [selected, setSelected] = useState("");
  const [accessLevel, setAccessLevel] = useState<InviteAccessLevel>("member");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ email: string; delivery: keyof typeof DELIVERY_MESSAGE } | null>(null);
  const category = jobTypes.includes(selected) ? selected : jobTypes[0];

  const load = useCallback(async () => {
    try {
      const res = await authFetch("/api/admin/invitations");
      if (res.ok) setRows((await res.json()).invitations);
    } catch (err) {
      console.error(err);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function call(url: string, init: RequestInit, failed: string) {
    setBusy(true);
    try {
      const res = await authFetch(url, init);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onToast({ type: "error", message: data.error || failed });
        return null;
      }
      return data;
    } catch (err) {
      console.error(err);
      onToast({ type: "error", message: failed });
      return null;
    } finally {
      setBusy(false);
      load();
    }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setResult(null);
    const to = email.trim().toLowerCase();
    const data = await call(
      "/api/admin/invitations",
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: to, category, accessLevel }) },
      "招待に失敗しました"
    );
    if (!data) return;
    setResult({ email: to, delivery: data.delivery });
    setEmail("");
    setAccessLevel("member");
  }

  async function resend(row: Row) {
    setResult(null);
    const data = await call(`/api/admin/invitations/${row.id}`, { method: "POST" }, "再送に失敗しました");
    if (data) setResult({ email: row.email, delivery: data.delivery });
  }

  async function revoke(row: Row) {
    if (!window.confirm(`${row.email} への招待を取り消しますか?`)) return;
    setResult(null);
    if (await call(`/api/admin/invitations/${row.id}`, { method: "DELETE" }, "取り消しに失敗しました")) {
      onToast({ type: "success", message: "招待を取り消しました" });
    }
  }

  async function copyGuide(to: string) {
    try {
      await navigator.clipboard.writeText(invitationGuide(window.location.origin, to));
      onToast({ type: "success", message: "案内文をコピーしました" });
    } catch {
      onToast({ type: "error", message: "コピーできませんでした" });
    }
  }

  return (
    <section className="bg-white rounded-xl border border-gray-200 p-6 sm:p-8 space-y-4">
      <div>
        <h2 className="font-semibold text-gray-900">メンバーを招待</h2>
        <p className="text-xs text-gray-500 mt-1">
          招待のメールを送ります。名前とパスワードは、招待された人が自分で決めます。招待の期限は{INVITATION_DAYS}日です。
        </p>
      </div>
      <form onSubmit={send} className="space-y-3">
        <label className="block text-sm font-medium text-gray-700">
          メールアドレス
          <input required type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} className={`${inputClass} mt-1.5`} />
        </label>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block text-sm font-medium text-gray-700">
            職種
            <select value={category} onChange={(e) => setSelected(e.target.value)} className={`${inputClass} mt-1.5`}>
              {jobTypes.map((j) => (
                <option key={j} value={j}>{j}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium text-gray-700">
            権限
            <select value={accessLevel} onChange={(e) => setAccessLevel(e.target.value as InviteAccessLevel)} className={`${inputClass} mt-1.5`}>
              <option value="member">一般ユーザー</option>
              <option value="admin">管理者</option>
            </select>
          </label>
        </div>
        <p className="text-xs text-gray-500">
          一般ユーザーは秘匿の記録を自分の分だけ閲覧できます。管理者は秘匿を含むすべての記録を閲覧・管理できます。
        </p>
        <button type="submit" disabled={busy || !email.trim()} className="w-full bg-blue-600 text-white rounded-lg py-2.5 font-medium hover:bg-blue-700 disabled:opacity-50">
          招待を送る
        </button>
      </form>

      {result && (
        <div role="status" className="border border-blue-200 bg-blue-50 rounded-lg p-3 space-y-2">
          <p className="text-sm text-blue-900 break-all">{result.email}: {DELIVERY_MESSAGE[result.delivery]}</p>
          <button type="button" onClick={() => copyGuide(result.email)} className="border border-blue-300 bg-white rounded-lg px-3 py-1.5 text-sm">
            招待の案内文をコピー
          </button>
        </div>
      )}

      {rows.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-gray-900 mb-1">保留中の招待</h3>
          <ul className="divide-y divide-gray-100">
            {rows.map((r) => (
              <li key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                <div className={`min-w-0 ${r.status === "expired" ? "opacity-50" : ""}`}>
                  <p className="text-sm text-gray-900 break-all">{r.email}</p>
                  <p className="text-xs text-gray-500">
                    {r.category} / {ACCESS_LABEL[r.accessLevel]} / {r.status === "expired" ? "期限切れ" : "保留"}
                  </p>
                  <p className="text-xs text-gray-500">
                    送信: {r.lastSentAtMs ? fmt(r.lastSentAtMs) : "メールなし"} / 期限: {fmt(r.expiresAtMs)}
                  </p>
                </div>
                <div className="flex gap-3 text-xs">
                  <button type="button" onClick={() => copyGuide(r.email)} className="text-gray-600 hover:underline">案内文をコピー</button>
                  <button type="button" disabled={busy} onClick={() => resend(r)} className="text-blue-600 hover:underline disabled:opacity-50">再送</button>
                  <button type="button" disabled={busy} onClick={() => revoke(r)} className="text-red-600 hover:underline disabled:opacity-50">取り消し</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
