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
          {loadingUsers && <p className="text-sm text-gray-500">読み込み中...</p>}
          {!loadingUsers && users.length === 0 && (
            <p className="text-sm text-gray-500">メンバーがいません</p>
          )}
          {!loadingUsers && users.length > 0 && (
            <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500 border-b">
                  <th className="py-1.5 font-medium">名前</th>
                  <th className="py-1.5 font-medium">ID(メール)</th>
                  <th className="py-1.5 font-medium">職種</th>
                  <th className="py-1.5 font-medium">権限</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.uid} className="border-b border-gray-50">
                    <td className="py-1.5 text-gray-900">{u.name}</td>
                    <td className="py-1.5 text-gray-600">{u.email}</td>
                    <td className="py-1.5 text-gray-600">
                      <select
                        aria-label={`${u.name}さんの職種`}
                        value={u.category}
                        onChange={(e) => changeMemberJobType(u.uid, e.target.value)}
                        className="border border-gray-300 rounded-lg px-2 py-1"
                      >
                        {!jobTypes.includes(u.category) && <option value={u.category}>{u.category}</option>}
                        {jobTypes.map((j) => (
                          <option key={j} value={j}>{j}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-1.5 text-gray-600">
                      <select
                        aria-label={`${u.name}さんの権限`}
                        value={u.accessLevel === "admin" ? "admin" : "member"}
                        onChange={(e) => setRoleChange({ target: u, next: e.target.value as AccessLevel })}
                        className="border border-gray-300 rounded-lg px-2 py-1"
                      >
                        {Object.entries(ACCESS_LABELS).map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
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
      </div>
    </div>
  );
}
