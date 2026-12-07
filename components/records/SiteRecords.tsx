"use client";

// pro: 詳細パネルの「過去の対応履歴」。一覧はタイトル行だけで、詳細は開いたときに1件ずつ取得する。
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import type { Pin } from "@/lib/pins";
import {
  cachedRecordList, deleteRecord, fetchContactHistory, fetchRecordDetail, fetchRecordList, listProductions,
  RECORDS_CHANGED_EVENT, type Production, type RecordDetail, type RecordList, type RecordTitle,
} from "@/lib/records";
import type { ContactEntry } from "@/lib/contactModel";
import { kindLabel } from "@/lib/recordKinds";
import { canModifyRecord } from "@/lib/recordModel";
import RecordForm from "./RecordForm";
import RecordDetailView from "./RecordDetailView";
import ContactHistory from "./ContactHistory";

export default function SiteRecords({ pin }: { pin: Pin }) {
  const { user, profile } = useAuth();
  const [list, setList] = useState<RecordList | null>(null);
  const [productions, setProductions] = useState<Production[]>([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState<{ record?: RecordDetail } | null>(null);
  const [opened, setOpened] = useState<Record<string, RecordDetail | null>>({}); // null は取得中
  const [contacts, setContacts] = useState<{ entries: ContactEntry[] | null } | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const [next, p] = await Promise.all([fetchRecordList(pin.id), listProductions()]);
      setList(next);
      setProductions(p);
      setError("");
    } catch (err) {
      console.warn("対応履歴の取得に失敗しました", err);
      setError("過去の対応履歴を取得できませんでした");
    }
  }, [user, pin.id]);

  useEffect(() => {
    if (!user) return;
    setList(cachedRecordList(pin.id) ?? null);
    load();
    window.addEventListener(RECORDS_CHANGED_EVENT, load);
    return () => window.removeEventListener(RECORDS_CHANGED_EVENT, load);
  }, [load, user, pin.id]);

  const drop = (id: string) => setOpened((o) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id)));

  async function toggle(id: string) {
    if (id in opened) return drop(id);
    setOpened((o) => ({ ...o, [id]: null }));
    try {
      const detail = await fetchRecordDetail(id);
      setOpened((o) => (id in o ? { ...o, [id]: detail } : o));
    } catch {
      drop(id);
      setError("記録の詳細を取得できませんでした");
    }
  }

  async function toggleContacts() {
    if (contacts) return setContacts(null);
    setContacts({ entries: null });
    try {
      const entries = await fetchContactHistory(pin.id);
      setContacts((c) => c && { entries });
    } catch {
      setContacts(null);
      setError("連絡先履歴を取得できませんでした");
    }
  }

  async function remove(id: string) {
    if (!window.confirm("この記録を削除しますか?")) return;
    try {
      await deleteRecord(id);
      drop(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "削除に失敗しました");
    }
  }

  const byId = new Map(productions.map((p) => [p.id, p]));
  // 統合された作品は、統合先の名前で出す
  const productionName = (r: RecordTitle) => {
    const own = r.productionId ? byId.get(r.productionId) : undefined;
    return (own?.mergedInto ? byId.get(own.mergedInto)?.name : own?.name) || r.productionName || "作品の指定なし";
  };
  const canModify = (r: RecordDetail) => !!user && !!profile && canModifyRecord(
    { organizationId: profile.organizationId, authorUid: r.authorUid },
    { uid: user.uid, organizationId: profile.organizationId, isAdmin: profile.accessLevel === "admin" });

  return (
    <div className="space-y-3">
      <button type="button" className="sb-btn w-full" onClick={() => setForm({})}>＋ この場所に記録を追加</button>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {list === null && !error && <p className="text-ink-sub">読み込み中...</p>}
      <ContactHistory open={!!contacts} entries={contacts?.entries ?? null} onToggle={toggleContacts} />
      {list?.records.length === 0 && <p className="text-ink-sub">対応履歴はまだありません</p>}
      {list?.records.map((r) => {
        const detail = opened[r.id];
        const open = r.id in opened;
        return (
          <article key={r.id} id={`record-${r.id}`} className="sb-card space-y-2 p-3">
            <div className="flex items-center gap-2">
              <p className="min-w-0 flex-1 break-words">
                {r.secret && <span role="img" aria-label="秘匿" title="秘匿" className="mr-1">🔒</span>}
                <span className="font-bold tabular-nums">{r.visitDate}</span>
                {" / "}{kindLabel(r.kind)}{" / "}{productionName(r)}{" / "}
                {r.authorName}{r.authorJobType && `(${r.authorJobType})`}
              </p>
              <button type="button" className="sb-btn shrink-0" aria-expanded={open} onClick={() => toggle(r.id)}>
                {open ? "閉じる" : "詳細"}
              </button>
            </div>
            {open && !detail && <p className="text-ink-sub">読み込み中...</p>}
            {detail && (
              <>
                <RecordDetailView record={detail} />
                {canModify(detail) && (
                  <div className="flex gap-2">
                    <button type="button" className="sb-btn" onClick={() => setForm({ record: detail })}>編集</button>
                    <button type="button" className="sb-btn-quiet" onClick={() => remove(r.id)}>削除</button>
                  </div>
                )}
              </>
            )}
          </article>
        );
      })}
      {form && (
        <RecordForm pins={[pin]} initialPin={pin} record={form.record}
          onClose={() => setForm(null)} onSaved={() => { setForm(null); setOpened({}); setContacts(null); }} />
      )}
    </div>
  );
}
