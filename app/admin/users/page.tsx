"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { DEFAULT_JOB_TYPES } from "@/lib/jobTypes";
import JobTypesSection from "@/components/admin/JobTypesSection";
import ProductionsSection from "@/components/admin/ProductionsSection";
import PlaceMergeSection from "@/components/admin/PlaceMergeSection";
import TrashSection from "@/components/admin/TrashSection";
import { authFetch } from "@/lib/authFetch";
import InvitationsSection from "@/components/admin/InvitationsSection";
import PageHeader from "@/components/PageHeader";
import Toast, { type ToastState } from "@/components/Toast";
import ConfirmDialog from "@/components/ConfirmDialog";
import MemberChangesSection from "@/components/admin/MemberChangesSection";
import { ACCESS_LABELS, type AccessLevel } from "@/lib/memberModel";

type OrgUser = {
  uid: string;
  name: string;
  email: string;
  category: string;
  accessLevel: "admin" | "member";
  status: "active" | "disabled";
};

const inputClass =
  "w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent";

export default function AdminUsersPage() {
  const router = useRouter();
  const { user, profile, loading: authLoading } = useAuth();

  const [users, setUsers] = useState<OrgUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [toast, setToast] = useState<ToastState>(null);

  const [jobTypes, setJobTypes] = useState<string[]>([...DEFAULT_JOB_TYPES]);

  const [roleChange, setRoleChange] = useState<{ target: OrgUser; next: AccessLevel } | null>(null);
  const [roleSaving, setRoleSaving] = useState(false);
  const [roleError, setRoleError] = useState("");
  const [changesVersion, setChangesVersion] = useState(0);
  const [statusChange, setStatusChange] = useState<OrgUser | null>(null);
  const [removal, setRemoval] = useState<{ target: OrgUser; byUid: number; byName: number; skipped: number; sameName: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.push("/login");
      return;
    }
    if (profile && profile.accessLevel !== "admin") {
      router.push("/");
    }
  }, [authLoading, user, profile, router]);

  async function loadUsers() {
    if (!user) return;
    setLoadingUsers(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/admin/users", {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json();
      if (res.ok) setUsers(data.users);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingUsers(false);
    }
  }

  function applyJobTypes(list: string[]) {
    setJobTypes(list);
  }

  async function loadJobTypes() {
    try {
      const res = await authFetch("/api/admin/job-types");
      if (res.ok) applyJobTypes((await res.json()).jobTypes);
    } catch (err) {
      console.error(err);
    }
  }

  async function changeMemberJobType(uid: string, value: string) {
    const res = await authFetch(`/api/admin/users/${encodeURIComponent(uid)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category: value }),
    });
    if (!res.ok) {
      setToast({ type: "error", message: "職種の変更に失敗しました" });
      return;
    }
    setUsers((list) => list.map((u) => (u.uid === uid ? { ...u, category: value } : u)));
    setToast({ type: "success", message: "職種を変更しました" });
  }

  async function changeAccessLevel() {
    if (!roleChange) return;
    const { target, next } = roleChange;
    setRoleSaving(true);
    setRoleError("");
    try {
      const res = await authFetch(`/api/admin/users/${encodeURIComponent(target.uid)}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessLevel: next }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || "権限の変更に失敗しました");
      // 自分を下げたときは、この画面を使えなくなるので、読み込み直して移動する
      if (target.uid === user?.uid && next !== "admin") return window.location.assign("/");
      setUsers((list) => list.map((u) => (u.uid === target.uid ? { ...u, accessLevel: next } : u)));
      setChangesVersion((v) => v + 1);
      setToast({ type: "success", message: "権限を変更しました" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "権限の変更に失敗しました";
      setRoleError(message);
      setToast({ type: "error", message });
    } finally {
      setRoleSaving(false);
      setRoleChange(null);
    }
  }

  // 無効化・復帰・削除で共通の呼び出し。失敗は画面に出す
  async function memberAction(path: string, init: RequestInit, failed: string) {
    setBusy(true);
    setRoleError("");
    setNotice("");
    try {
      const res = await authFetch(path, init);
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || failed);
      return data;
    } catch (err) {
      const message = err instanceof Error ? err.message : failed;
      setRoleError(message);
      setToast({ type: "error", message });
      return null;
    } finally {
      setBusy(false);
    }
  }
  const memberPath = (uid: string, what: string) => `/api/admin/users/${encodeURIComponent(uid)}/${what}`;

  async function toggleStatus() {
    if (!statusChange) return;
    const disabled = statusChange.status !== "disabled";
    const ok = await memberAction(memberPath(statusChange.uid, "status"), {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ disabled }),
    }, "変更できませんでした");
    setStatusChange(null);
    if (!ok) return;
    setToast({ type: "success", message: disabled ? "無効にしました" : "有効にしました" });
    setChangesVersion((v) => v + 1);
    loadUsers();
  }

  async function openRemoval(target: OrgUser) {
    const data = await memberAction(memberPath(target.uid, "removal"), {}, "確認できませんでした");
    if (data) setRemoval({ target, ...data });
  }

  async function remove() {
    if (!removal) return;
    const data = await memberAction(memberPath(removal.target.uid, "removal"), { method: "POST" },
      "削除できませんでした。もう一度実行してください");
    setRemoval(null);
    if (!data) return;
    if (!data.done) return setNotice(`${removal.target.name}さんの削除は途中です。処理を続けるには、もう一度実行してください`);
    setToast({ type: "success", message: "削除しました" });
    setChangesVersion((v) => v + 1);
    loadUsers();
  }

  useEffect(() => {
    if (profile?.accessLevel === "admin") {
      loadJobTypes();
      loadUsers();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  if (authLoading || !profile) {
    return (
      <div className="min-h-screen bg-gray-50">
        <PageHeader title="システム設定・管理" />
        <p className="p-4 text-sm text-gray-500">読み込み中...</p>
      </div>
    );
  }

  if (profile.accessLevel !== "admin") {
    return (
      <div className="min-h-screen bg-gray-50">
        <PageHeader title="システム設定・管理" />
        <p className="p-4 text-sm text-gray-500">このページは管理者のみ利用できます。</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      <PageHeader title="システム設定・管理" />

      <div className="max-w-2xl mx-auto p-5 sm:p-10 space-y-6">
        <InvitationsSection jobTypes={jobTypes} onToast={setToast} />

        <section className="bg-white rounded-xl border border-gray-200 p-6 sm:p-8">
          <h2 className="font-semibold text-gray-900 mb-3">
            {profile.organizationName}のメンバー
          </h2>
          <p className="mb-3 text-sm text-gray-500">
            権限の変更は、操作の制限にはすぐに反映されます。相手が開いている画面の表示は、再読み込みするまで変わりません。管理者は最低1人必要です。
          </p>
          {roleError && <p role="alert" className="mb-3 text-sm text-red-700">{roleError}</p>}
          {notice && <p role="status" className="mb-3 text-sm font-bold text-amber-800">{notice}</p>}
          {loadingUsers && <p className="text-sm text-gray-500">読み込み中...</p>}
          {!loadingUsers && users.length === 0 && (
            <p className="text-sm text-gray-500">メンバーがいません</p>
          )}
          {!loadingUsers && users.length > 0 && (
            <ul>
              {users.map((u) => (
                <li key={u.uid} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-gray-100 py-3 text-sm">
                  <div className="min-w-[12rem] flex-1 break-all">
                    <p className="text-gray-900">
                      {u.name}
                      {u.status === "disabled" && (
                        <>(無効)<span className="ml-2 rounded-full border border-gray-400 bg-gray-100 px-2 text-xs font-bold text-gray-700">無効</span></>
                      )}
                    </p>
                    <p className="text-gray-600">{u.email}</p>
                  </div>
                  <label className="flex items-center gap-1 text-xs text-gray-500">
                    職種
                    <select
                      aria-label={`${u.name}さんの職種`}
                      value={u.category}
                      onChange={(e) => changeMemberJobType(u.uid, e.target.value)}
                      className="border border-gray-300 rounded-lg px-2 py-1 text-sm text-gray-900"
                    >
                      {!jobTypes.includes(u.category) && <option value={u.category}>{u.category}</option>}
                      {jobTypes.map((j) => (
                        <option key={j} value={j}>{j}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-1 text-xs text-gray-500">
                    権限
                    <select
                      aria-label={`${u.name}さんの権限`}
                      value={u.accessLevel === "admin" ? "admin" : "member"}
                      onChange={(e) => setRoleChange({ target: u, next: e.target.value as AccessLevel })}
                      className="border border-gray-300 rounded-lg px-2 py-1 text-sm text-gray-900"
                    >
                      {Object.entries(ACCESS_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                  </label>
                  {u.uid !== user?.uid && (
                    <div className="flex gap-2">
                      <button type="button" disabled={busy} onClick={() => setStatusChange(u)} className="sb-btn disabled:opacity-50">
                        {u.status === "disabled" ? "有効にする" : "無効にする"}
                      </button>
                      {u.status === "disabled" && (
                        <button type="button" disabled={busy} onClick={() => openRemoval(u)} className="sb-btn !border-alert-line !text-alert-text disabled:opacity-50">
                          削除
                        </button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <MemberChangesSection version={changesVersion} />

        <JobTypesSection jobTypes={jobTypes} onSaved={applyJobTypes} onToast={setToast} />

        <ProductionsSection onToast={setToast} />

        <PlaceMergeSection organizationId={profile.organizationId} onToast={setToast} />

        <TrashSection onToast={setToast} />

        <ConfirmDialog
          open={!!roleChange}
          title="権限を変更しますか?"
          summary={roleChange ? [
            { label: "対象", value: `${roleChange.target.name}(${roleChange.target.email})${roleChange.target.uid === user?.uid ? " ※あなた自身" : ""}` },
            { label: "権限", value: `${ACCESS_LABELS[roleChange.target.accessLevel === "admin" ? "admin" : "member"]} → ${ACCESS_LABELS[roleChange.next]}` },
          ] : []}
          confirmLabel="権限を変更する"
          submitting={roleSaving}
          onCancel={() => setRoleChange(null)}
          onConfirm={changeAccessLevel}
        />

        <ConfirmDialog
          open={!!statusChange}
          title={statusChange?.status === "disabled" ? "有効にしますか?" : "無効にしますか?"}
          summary={statusChange ? [
            { label: "対象", value: `${statusChange.name}(${statusChange.email})` },
            { label: "起きること", value: statusChange.status === "disabled"
              ? "この組織のデータを、また使えるようになります。名前の表示も元に戻ります。"
              : "この組織のデータを使えなくなり、名前は「退会したメンバー」と表示されます。この人が出した保留中の招待は取り消します。あとで有効に戻せます。ここトレ！には影響しません。" },
          ] : []}
          confirmLabel={statusChange?.status === "disabled" ? "有効にする" : "無効にする"}
          submitting={busy}
          onCancel={() => setStatusChange(null)}
          onConfirm={toggleStatus}
        />

        <ConfirmDialog
          open={!!removal}
          title="メンバーを削除しますか?"
          summary={removal ? [
            { label: "対象", value: `${removal.target.name}(${removal.target.email})` },
            { label: "残るもの", value: "記録や変更履歴などの内容は残ります。名前は「退会したメンバー」になります。" },
            { label: "消えるもの", value: "プロフィールと所属、招待に残るメールアドレス、位置情報" },
            { label: "書き換わる箇所の見込み", value: `本人と特定できる分: ${removal.byUid}件\n名前の一致で書き換える分: ${removal.byName}件` },
            ...(removal.sameName ? [{ label: "書き換えない箇所", value: `同じ名前のメンバーがいるため、名前しか持たない${removal.skipped}件は書き換えません。` }] : []),
            { label: "自由入力の欄", value: "現場管理者名・出動担当名などの手入力の欄や、本文の中の名前は書き換えません。" },
            { label: "注意", value: "元に戻せません。もう一度参加するには、招待が必要です。ここトレ！には影響しません。" },
          ] : []}
          confirmLabel="削除する(元に戻せません)"
          submitting={busy}
          onCancel={() => setRemoval(null)}
          onConfirm={remove}
        />
      </div>
    </div>
  );
}
