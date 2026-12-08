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
import { INVITE_EXPIRY_DAYS } from "@/lib/invites";
import PageHeader from "@/components/PageHeader";
import Toast, { type ToastState } from "@/components/Toast";

type OrgUser = {
  uid: string;
  name: string;
  email: string;
  category: string;
  accessLevel: "admin" | "member";
};

type InviteRow = {
  id: string;
  status: "pending" | "used" | "revoked" | "expired";
  category: string;
  email: string;
  createdAtMs: number;
  expiresAtMs: number;
  usedAtMs: number | null;
};
const INVITE_STATUS_LABEL: Record<InviteRow["status"], string> = {
  pending: "未使用",
  used: "使用済み",
  revoked: "取り消し",
  expired: "期限切れ",
};
const fmt = (ms: number) => new Date(ms).toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" });

const inputClass =
  "w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent";

export default function AdminUsersPage() {
  const router = useRouter();
  const { user, profile, loading: authLoading } = useAuth();

  const [users, setUsers] = useState<OrgUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [toast, setToast] = useState<ToastState>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [jobTypes, setJobTypes] = useState<string[]>([...DEFAULT_JOB_TYPES]);
  const [category, setCategory] = useState(DEFAULT_JOB_TYPES[0]);
  const [accessLevel, setAccessLevel] = useState<"admin" | "member">("member");
  const [submitting, setSubmitting] = useState(false);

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

  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteCategory, setInviteCategory] = useState(DEFAULT_JOB_TYPES[0]);
  const [inviteDays, setInviteDays] = useState<number>(7);
  const [inviteBusy, setInviteBusy] = useState(false);
  // 発行直後の1回だけ表示するリンク(以降は再表示できない)
  const [issuedLink, setIssuedLink] = useState<string | null>(null);

  async function loadInvites() {
    try {
      const res = await authFetch("/api/admin/invites");
      const data = await res.json();
      if (res.ok) setInvites(data.invites);
    } catch (err) {
      console.error(err);
    }
  }

  async function issueInvite() {
    setInviteBusy(true);
    try {
      const res = await authFetch("/api/admin/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail, category: inviteCategory, expiresInDays: inviteDays, accessLevel: "member" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "error", message: data.error || "招待の発行に失敗しました" });
        return;
      }
      setIssuedLink(`${window.location.origin}/join/${data.token}`);
      setInviteEmail("");
      loadInvites();
    } catch (err) {
      console.error(err);
      setToast({ type: "error", message: "招待の発行に失敗しました" });
    } finally {
      setInviteBusy(false);
    }
  }

  async function copyIssuedLink() {
    if (!issuedLink) return;
    try {
      await navigator.clipboard.writeText(issuedLink);
      setToast({ type: "success", message: "リンクをコピーしました" });
    } catch {
      setToast({ type: "error", message: "コピーできませんでした。手動で選択してコピーしてください" });
    }
  }

  async function revokeInvite(id: string) {
    if (!window.confirm("この招待を取り消しますか?")) return;
    try {
      const res = await authFetch(`/api/admin/invites/${encodeURIComponent(id)}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setToast({ type: "error", message: data.error || "取り消しに失敗しました" });
      else setToast({ type: "success", message: "招待を取り消しました" });
      loadInvites();
    } catch (err) {
      console.error(err);
      setToast({ type: "error", message: "取り消しに失敗しました" });
    }
  }

  function applyJobTypes(list: string[]) {
    setJobTypes(list);
    setCategory((c) => (list.includes(c) ? c : list[0]));
    setInviteCategory((c) => (list.includes(c) ? c : list[0]));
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

  useEffect(() => {
    if (profile?.accessLevel === "admin") {
      loadJobTypes();
      loadUsers();
      loadInvites();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSubmitting(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/admin/create-user", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ name, email, password, category, accessLevel }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "error", message: data.error || "作成に失敗しました" });
        return;
      }
      setToast({ type: "success", message: `${name}さんのアカウントを作成しました` });
      setName("");
      setEmail("");
      setPassword("");
      setCategory(jobTypes[0]);
      setAccessLevel("member");
      loadUsers();
    } catch (err) {
      console.error(err);
      setToast({ type: "error", message: "作成に失敗しました" });
    } finally {
      setSubmitting(false);
    }
  }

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
        <section className="bg-white rounded-xl border border-gray-200 p-6 sm:p-8 space-y-4">
          <div>
            <h2 className="font-semibold text-gray-900">新しいメンバーを追加</h2>
            <p className="text-xs text-gray-500 mt-1">
              {profile.organizationName}に所属するメンバーとして、ID(メールアドレス)とパスワードを発行します。
            </p>
          </div>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">名前</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                ID(メールアドレス)
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                初期パスワード(6文字以上)
              </label>
              <input
                required
                type="text"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
              />
              <p className="text-[11px] text-gray-400 mt-1">
                本人には別途伝えてください。ログイン後、本人が変更することも可能です(パスワード再設定リンクから)。
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">職種</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={inputClass}
              >
                {jobTypes.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">権限</label>
              <select
                value={accessLevel}
                onChange={(e) => setAccessLevel(e.target.value as "admin" | "member")}
                className={inputClass}
              >
                <option value="member">一般ユーザー(秘匿の記録は自分の分だけ閲覧可)</option>
                <option value="admin">管理者(秘匿を含むすべての記録を閲覧・管理)</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-blue-600 text-white rounded-lg py-2.5 font-medium hover:bg-blue-700 transition-colors disabled:opacity-50"
            >
              {submitting ? "作成中..." : "アカウントを作成"}
            </button>
          </form>
        </section>

        <section className="bg-white rounded-xl border border-gray-200 p-6 sm:p-8 space-y-4">
          <div>
            <h2 className="font-semibold text-gray-900">招待リンクを発行</h2>
            <p className="text-xs text-gray-500 mt-1">
              リンクを相手に送ると、招待先のメールアドレスでログインしたアカウントが組織に参加できます(メールは自動送信されません。リンクをコピーして直接お送りください)。
              招待で作れるのは一般ユーザーのみです。管理者アカウントは、上の「新しいメンバーを追加」から作成してください。
            </p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">招待先のメールアドレス</label>
            <input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="相手が登録するアカウントのメールアドレス"
              className={inputClass}
            />
            <p className="text-[11px] text-gray-400 mt-1">
              相手がこのメールアドレスで新規登録(メール認証)したうえでリンクを開くと、参加できます。
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">職種</label>
              <select value={inviteCategory} onChange={(e) => setInviteCategory(e.target.value)} className={inputClass}>
                {jobTypes.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">有効期限</label>
              <select value={inviteDays} onChange={(e) => setInviteDays(Number(e.target.value))} className={inputClass}>
                {INVITE_EXPIRY_DAYS.map((d) => (
                  <option key={d} value={d}>{d}日</option>
                ))}
              </select>
            </div>
          </div>
          <button
            type="button"
            onClick={issueInvite}
            disabled={inviteBusy || !inviteEmail.trim()}
            className="w-full bg-blue-600 text-white rounded-lg py-2.5 font-medium hover:bg-blue-700 transition-colors disabled:opacity-50"
          >
            {inviteBusy ? "発行中..." : "招待リンクを発行"}
          </button>
          {issuedLink && (
            <div className="border border-amber-300 bg-amber-50 rounded-lg p-3 space-y-2">
              <p className="text-xs text-amber-800">
                このリンクは今回しか表示されません。閉じる前に必ずコピーしてください。リンクを知っている人は誰でも登録できます。
              </p>
              <input readOnly value={issuedLink} onFocus={(e) => e.currentTarget.select()} className={inputClass} />
              <div className="flex gap-2">
                <button type="button" onClick={copyIssuedLink} className="flex-1 bg-gray-900 text-white rounded-lg py-2 text-sm">
                  コピー
                </button>
                <button type="button" onClick={() => setIssuedLink(null)} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm">
                  閉じる
                </button>
              </div>
            </div>
          )}
          {invites.length > 0 && (
            <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500 border-b">
                  <th className="py-1.5 font-medium">状態</th>
                  <th className="py-1.5 font-medium">招待先</th>
                  <th className="py-1.5 font-medium">職種</th>
                  <th className="py-1.5 font-medium">発行日時</th>
                  <th className="py-1.5 font-medium">期限</th>
                  <th className="py-1.5" />
                </tr>
              </thead>
              <tbody>
                {invites.map((i) => (
                  <tr key={i.id} className="border-b border-gray-50">
                    <td className="py-1.5 text-gray-900">{INVITE_STATUS_LABEL[i.status]}</td>
                    <td className="py-1.5 text-gray-600 break-all">{i.email}</td>
                    <td className="py-1.5 text-gray-600">{i.category}</td>
                    <td className="py-1.5 text-gray-600">{fmt(i.createdAtMs)}</td>
                    <td className="py-1.5 text-gray-600">{fmt(i.expiresAtMs)}</td>
                    <td className="py-1.5 text-right">
                      {i.status === "pending" && (
                        <button type="button" onClick={() => revokeInvite(i.id)} className="text-xs text-red-600 hover:underline">
                          取り消し
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </section>

        <JobTypesSection jobTypes={jobTypes} onSaved={applyJobTypes} onToast={setToast} />

        <ProductionsSection onToast={setToast} />

        <PlaceMergeSection organizationId={profile.organizationId} onToast={setToast} />

        <TrashSection onToast={setToast} />

        <section className="bg-white rounded-xl border border-gray-200 p-6 sm:p-8">
          <h2 className="font-semibold text-gray-900 mb-3">
            {profile.organizationName}のメンバー
          </h2>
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
                      {u.accessLevel === "admin" ? "管理者" : "一般ユーザー"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
