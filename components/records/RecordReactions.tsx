"use client";

// pro: 記録の詳細に出す、アクションの一覧と操作。名前とひとことは、テキストとして描画する。
import { useEffect, useState } from "react";
import { dismissOutdated, fetchReactions } from "@/lib/records";
import { NOTE_MAX, summarizeReactions, type ReactionList, type ReactionSummary } from "@/lib/reactionModel";

const who = (e: { name: string; jobType: string; createdAt: number }) =>
  `${e.name}${e.jobType && `(${e.jobType})`} ${new Date(e.createdAt).toLocaleDateString("ja-JP")}`;

// tick: 押す操作がサーバーに反映されるたびに変わり、一覧を取り直す
export default function RecordReactions({ recordId, uid, summary, tick, pending, onOutdated, onSummary }: {
  recordId: string; uid: string; summary: ReactionSummary; tick: number; pending: boolean;
  onOutdated: (on: boolean, note: string) => Promise<boolean>; onSummary: (s: ReactionSummary) => void;
}) {
  const [list, setList] = useState<ReactionList | null>(null);
  const [note, setNote] = useState("");
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState("");

  const show = (next: ReactionList) => {
    setList(next);
    setError("");
    onSummary(summarizeReactions(next.entries, uid));
  };

  useEffect(() => {
    let live = true;
    fetchReactions(recordId).then((next) => live && show(next)).catch(() => live && setError("反応の一覧を取得できませんでした"));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordId, tick]);

  async function dismiss(targetUid: string) {
    if (!window.confirm("この指摘を消しますか?(元に戻せません)")) return;
    try {
      show(await dismissOutdated(recordId, targetUid));
    } catch (err) {
      setError(err instanceof Error ? err.message : "指摘を消せませんでした");
    }
  }

  const helpful = list?.entries.filter((e) => e.type === "helpful") ?? [];
  const outdated = list?.entries.filter((e) => e.type === "outdated") ?? [];
  return (
    <div className="space-y-2 border-t border-rule pt-2">
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {helpful.length > 0 && (
        <div>
          <p className="text-sm font-bold">役に立った({helpful.length})</p>
          <ul className="text-sm">{helpful.map((e) => <li key={e.uid} className="break-words">{who(e)}</li>)}</ul>
        </div>
      )}
      {outdated.length > 0 && (
        <div className="sb-card-alert px-3 py-2">
          <p className="text-sm font-bold">指摘: 情報が古い・違うかも({outdated.length})</p>
          <ul className="space-y-1 text-sm">
            {outdated.map((e) => (
              <li key={e.uid} className="flex items-start gap-2">
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {e.note && <p>{e.note}</p>}
                  <p className="text-ink-sub">{who(e)}</p>
                </div>
                {list?.canResolve && (
                  <button type="button" className="sb-btn-quiet shrink-0" onClick={() => dismiss(e.uid)}>指摘を消す</button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {summary.myOutdated ? (
        <button type="button" className="sb-btn-quiet" disabled={pending} onClick={() => onOutdated(false, "")}>
          自分の指摘を取り消す
        </button>
      ) : writing ? (
        <form className="space-y-2" onSubmit={async (e) => {
          e.preventDefault();
          setWriting(false);
          if (await onOutdated(true, note)) setNote("");
          else setWriting(true);
        }}>
          <label className="block text-sm font-bold">
            ひとこと(任意・{NOTE_MAX}文字まで)
            <input className="mt-1 w-full rounded border border-chip-line bg-white px-3 py-2 text-base font-normal"
              value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="sb-btn" disabled={pending}>指摘する</button>
            <button type="button" className="sb-btn-quiet" onClick={() => setWriting(false)}>やめる</button>
          </div>
        </form>
      ) : (
        <button type="button" className="sb-btn" disabled={pending} onClick={() => setWriting(true)}>
          情報が古い・違うかも
        </button>
      )}
    </div>
  );
}
