"use client";

// pro: 詳細パネルの「過去の対応履歴」。一覧はタイトル行だけで、詳細は開いたときに1件ずつ取得する。
// 保存済みの一覧を先に出し、画面に戻ったとき・表示中の60秒ごと・自分の保存直後に取り直す(リアルタイム通信は使わない)。
// 詳細を開いている間は差し替えず、知らせるだけ。入力フォームの中身には触らない。
import Icon from "@/components/icons/Icon";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import type { Pin } from "@/lib/pins";
import {
  cachedRecordList, deleteRecord, fetchContactHistory, fetchRecordDetail, fetchRecordList, fetchRecordVersion, listProductions,
  RECORDS_CHANGED_EVENT, cacheReactions, sendReaction, type Production, type RecordDetail, type RecordList, type RecordTitle,
} from "@/lib/records";
import type { ContactEntry } from "@/lib/contactModel";
import { kindLabel } from "@/lib/recordKinds";
import { canModifyRecord } from "@/lib/recordModel";
import RecordForm from "./RecordForm";
import RecordDetailView from "./RecordDetailView";
import ContactHistory from "./ContactHistory";
import { offerUndo } from "@/lib/trash";
import RecordReactions from "./RecordReactions";
import Toast, { type ToastState } from "@/components/Toast";
import { applyReaction, NO_REACTIONS, summarizeReactions, type ReactionSummary, type ReactionType } from "@/lib/reactionModel";

export default function SiteRecords({ pin }: { pin: Pin }) {
  const { user, profile } = useAuth();
  const [list, setList] = useState<RecordList | null>(null);
  const [productions, setProductions] = useState<Production[]>([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState<{ record?: RecordDetail } | null>(null);
  const [opened, setOpened] = useState<Record<string, RecordDetail | null>>({}); // null は取得中
  const [contacts, setContacts] = useState<{ entries: ContactEntry[] | null } | null>(null);

  const [toast, setToast] = useState<ToastState>(null);
  const [pending, setPending] = useState<Record<string, boolean>>({}); // 反応を送信中の記録
  const [ticks, setTicks] = useState<Record<string, number>>({}); // 反応の一覧を取り直す合図
  const [stale, setStale] = useState(false); // 開いている詳細があるので、差し替えを待っている
  // 非同期の処理から、今の表示内容を参照する
  const view = useRef({ list, reading: false });
  view.current = { list, reading: Object.keys(opened).length > 0 || !!contacts };

  // force: 開いている詳細があっても差し替える(自分の操作のとき)
  const load = useCallback(async (force = true) => {
    if (!user) return;
    try {
      const [next, p] = await Promise.all([fetchRecordList(pin.id), listProductions()]);
      if (!force && view.current.reading) return setStale(true);
      setList(next);
      setProductions(p);
      setStale(false);
      setError("");
    } catch (err) {
      console.warn("対応履歴の取得に失敗しました", err);
      setError("過去の対応履歴を取得できませんでした");
    }
  }, [user, pin.id]);

  // 変更があるかだけを軽く確かめ、変わっていれば取り直す
  const check = useCallback(async () => {
    const { list: current } = view.current;
    if (!user || document.visibilityState !== "visible") return;
    if (!current) return load(false);
    try {
      if ((await fetchRecordVersion(pin.id)) === current.version) return;
      if (view.current.reading) setStale(true);
      else await load(false);
    } catch (err) {
      console.warn("対応履歴の更新の確認に失敗しました", err);
    }
  }, [user, pin.id, load]);

  // 開いている詳細と連絡先履歴も取り直す
  const refresh = useCallback(async (ids: string[], withContacts: boolean) => {
    await load();
    const results = await Promise.allSettled(ids.map((id) => fetchRecordDetail(id)));
    setOpened(Object.fromEntries(results.flatMap((r, i) => (r.status === "fulfilled" ? [[ids[i], r.value]] : []))));
    if (withContacts) fetchContactHistory(pin.id).then((entries) => setContacts((c) => c && { entries })).catch(() => setContacts(null));
  }, [load, pin.id]);

  const openRef = useRef({ ids: [] as string[], contacts: false });
  openRef.current = { ids: Object.keys(opened), contacts: !!contacts };

  useEffect(() => {
    if (!user) return;
    const cached = cachedRecordList(pin.id) ?? null;
    setList(cached);
    view.current = { list: cached, reading: false };
    load(false); // 版が同じでも、反応の数は変わりうるので取り直す
    const own = () => refresh(openRef.current.ids, openRef.current.contacts);
    const timer = setInterval(check, 60_000); // 非表示の間は check が何もしない
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    window.addEventListener(RECORDS_CHANGED_EVENT, own);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener(RECORDS_CHANGED_EVENT, own);
    };
  }, [user, pin.id, check, refresh, load]);

  const setSummary = (id: string, reactions: ReactionSummary) => {
    cacheReactions(pin.id, id, reactions);
    setList((l) => l && { ...l, records: l.records.map((r) => (r.id === id ? { ...r, reactions } : r)) });
  };

  // 先に画面へ反映し、失敗したら元に戻す
  async function react(r: RecordTitle, type: ReactionType, on: boolean, note = "") {
    if (!user || pending[r.id]) return false;
    const before = r.reactions ?? NO_REACTIONS;
    setPending((p) => ({ ...p, [r.id]: true }));
    setSummary(r.id, applyReaction(before, type, on));
    try {
      const next = await sendReaction(r.id, type, on, note);
      setSummary(r.id, summarizeReactions(next.entries, user.uid));
      setTicks((t) => ({ ...t, [r.id]: (t[r.id] ?? 0) + 1 }));
      return true;
    } catch (err) {
      setSummary(r.id, before);
      setToast({ type: "error", message: err instanceof Error ? err.message : "反映できませんでした" });
      return false;
    } finally {
      setPending((p) => ({ ...p, [r.id]: false }));
    }
  }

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
    if (!window.confirm("この記録を削除しますか?(ゴミ箱に移ります)")) return;
    try {
      await deleteRecord(id);
      drop(id);
      offerUndo("record", id);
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
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {list === null && !error && <p className="text-ink-sub">読み込み中...</p>}
      {stale && (
        <button type="button" className="sb-card-alert w-full p-3 text-left font-bold"
          onClick={() => refresh(Object.keys(opened), !!contacts)}>
          新しい記録があります(押すと更新します)
        </button>
      )}
      <ContactHistory open={!!contacts} entries={contacts?.entries ?? null} onToggle={toggleContacts} />
      {list?.records.length === 0 && <p className="text-ink-sub">対応履歴はまだありません</p>}
      {list?.records.map((r) => {
        const detail = opened[r.id];
        const open = r.id in opened;
        const reactions = r.reactions ?? NO_REACTIONS;
        const own = r.mine;
        return (
          <article key={r.id} id={`record-${r.id}`} className="sb-card space-y-2 p-3">
            <div className="flex items-center gap-2">
              <p className="min-w-0 flex-1 break-words">
                {r.secret && <span role="img" aria-label="秘匿" title="秘匿" className="mr-1"><Icon name="lock" /></span>}
                <span className="font-bold tabular-nums">{r.visitDate}</span>
                {" / "}{kindLabel(r.kind)}{" / "}{productionName(r)}{" / "}
                {r.authorName}{r.authorJobType && `(${r.authorJobType})`}
                {reactions.outdated > 0 && (
                  <span className={`ml-2 inline-flex items-center gap-1 rounded-full border px-2 text-sm font-bold ${
                    reactions.myOutdated ? "border-alert-line bg-alert-line text-white" : "border-alert-line bg-alert-bg text-alert-text"}`}>
                    <Icon name="warning" />指摘あり
                  </span>
                )}
              </p>
              <button type="button" disabled={own || pending[r.id]} aria-pressed={reactions.myHelpful}
                aria-label={`役に立った ${reactions.helpful}件`} title={own ? "自分の記録には押せません" : "役に立った"}
                className={`sb-btn shrink-0 gap-1 !px-3 tabular-nums ${reactions.myHelpful ? "!bg-accent !text-white" : ""}`}
                onClick={() => react(r, "helpful", !reactions.myHelpful)}>
                <Icon name="thumb_up" />{reactions.helpful}
              </button>
              <button type="button" className="sb-btn shrink-0" aria-expanded={open} onClick={() => toggle(r.id)}>
                {open ? "閉じる" : "詳細"}
              </button>
            </div>
            {open && !detail && <p className="text-ink-sub">読み込み中...</p>}
            {detail && (
              <>
                <RecordDetailView record={detail} />
                <RecordReactions recordId={r.id} uid={user?.uid ?? ""} summary={reactions} tick={ticks[r.id] ?? 0}
                  pending={!!pending[r.id]} onSummary={(s) => setSummary(r.id, s)}
                  onOutdated={(on, note) => react(r, "outdated", on, note)} />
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
          onClose={() => setForm(null)} onSaved={() => setForm(null)} />
      )}
    </div>
  );
}
