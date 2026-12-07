"use client";

// pro: 詳細パネルの「現場情報」。上に確定項目、下に過去の対応履歴。
// 本文はすべてテキストとして描画する。AIの提案は別枠に出し、人が反映を選ぶ。
import { useCallback, useEffect, useState } from "react";
import type { Pin } from "@/lib/pins";
import { RECORDS_CHANGED_EVENT } from "@/lib/records";
import { changeSection, getSiteInfo, updateSummary, type SectionAction, type SiteInfo } from "@/lib/siteInfo";
import { SITE_INFO_SECTIONS, STALE_AFTER_DAYS } from "@/lib/siteInfoConfig";
import { EMPTY_SECTION, isStaleSection, MAX_SECTION_TEXT, type Section } from "@/lib/siteInfoModel";
import type { Proposal } from "@/lib/siteSummaryModel";
import SiteRecords from "@/components/records/SiteRecords";
import SectionHistory from "./SectionHistory";

const date = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString("ja-JP") : "");

function Badge({ children, strong }: { children: React.ReactNode; strong?: boolean }) {
  return (
    <span className={`rounded-full border px-2 text-sm ${strong ? "border-ink font-bold" : "border-chip-line bg-wash"}`}>
      {children}
    </span>
  );
}

function showRecord(id: string) {
  const el = document.getElementById(`record-${id}`);
  el?.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')?.click();
  el?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function Sources({ ids }: { ids: string[] }) {
  if (ids.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-x-2 text-sm">
      根拠:
      {ids.map((id, i) => (
        <button key={id} type="button" className="underline" onClick={() => showRecord(id)}>記録{i + 1}</button>
      ))}
    </span>
  );
}

function SectionCard({ siteId, sectionKey, label, section, proposal, reload }: {
  siteId: string; sectionKey: string; label: string; section: Section; proposal?: Proposal; reload: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<{ text: string; baseVersion: number } | null>(null);
  const [conflict, setConflict] = useState<{ current: Section | null; mine: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState(false);
  const stale = isStaleSection(section, STALE_AFTER_DAYS);
  const alert = sectionKey === "cautions" && !!section.text;

  async function send(action: SectionAction, baseVersion: number, text?: string) {
    setBusy(true);
    setError("");
    try {
      const reply = await changeSection(siteId, sectionKey, action, baseVersion, text);
      if (reply.ok) {
        setDraft(null);
        setConflict(null);
      } else if (reply.conflict) {
        // 自分の入力は残したまま、最新の内容と並べて選んでもらう
        setConflict({ current: reply.conflict.current, mine: text ?? "" });
        if (action !== "save") setError(reply.error);
      } else {
        setError(reply.error);
      }
      await reload();
    } catch {
      setError("通信に失敗しました");
    } finally {
      setBusy(false);
    }
  }

  const latest = conflict?.current ?? EMPTY_SECTION;
  return (
    <section className={`space-y-2 p-3 ${alert ? "sb-card-alert" : "sb-card"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-display font-extrabold">{label}</h3>
        {section.status === "confirmed" ? <Badge>確定</Badge> : proposal ? <Badge strong>AI案</Badge> : <Badge>未確認</Badge>}
        {stale && <Badge strong>要再確認</Badge>}
      </div>
      {section.text && <p className="whitespace-pre-wrap break-words">{section.text}</p>}
      {section.status === "confirmed" && (
        <p className="text-sm">
          最終確認 {date(section.lastVerifiedAt)}({section.verifiedByName}) ・ 確定 {section.confirmedByName}
        </p>
      )}
      {section.sourceWithdrawn && (
        <p role="alert" className="text-sm font-bold">根拠の記録が非公開か削除になりました。内容を確認してください。</p>
      )}
      <Sources ids={section.sourceWithdrawn ? [] : section.sourceRecordIds} />

      {proposal && !draft && !conflict && (
        <div className="space-y-1 rounded-lg border border-dashed border-chip-line bg-paper p-2 text-ink">
          <p className="text-sm font-bold">
            {section.status === "confirmed" ? "更新の提案" : "AI案(未確認)"} ・ 最新の根拠 {proposal.latestVisitDate}
          </p>
          <p className="whitespace-pre-wrap break-words">{proposal.text}</p>
          {proposal.note && <p className="whitespace-pre-wrap break-words text-sm">{proposal.note}</p>}
          <Sources ids={proposal.sourceRecordIds} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="sb-btn" disabled={busy} onClick={() => send("apply", section.version, proposal.text)}>
              {section.status === "confirmed" ? "反映" : "確認して確定"}
            </button>
            <button type="button" className="sb-btn-quiet" disabled={busy} onClick={() => send("dismiss", section.version)}>無視</button>
          </div>
        </div>
      )}

      {conflict ? (
        <div className="space-y-2 text-ink">
          <p role="alert" className="font-bold">他の人が更新しました。保存していません。</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="sb-card p-2">
              <p className="text-sm font-bold">最新の内容({latest.confirmedByName || "空"})</p>
              <p className="whitespace-pre-wrap break-words">{latest.text}</p>
            </div>
            <div className="sb-card p-2">
              <p className="text-sm font-bold">あなたの入力</p>
              <p className="whitespace-pre-wrap break-words">{conflict.mine}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {conflict.mine && (
              <button type="button" className="sb-btn" disabled={busy} onClick={() => send("save", latest.version, conflict.mine)}>
                自分の内容で上書き
              </button>
            )}
            <button type="button" className="sb-btn" onClick={() => { setConflict(null); setDraft(null); setError(""); }}>
              最新を採用
            </button>
            {conflict.mine && (
              <button type="button" className="sb-btn" onClick={() => {
                setDraft({ text: [latest.text, conflict.mine].filter(Boolean).join("\n").slice(0, MAX_SECTION_TEXT), baseVersion: latest.version });
                setConflict(null);
              }}>
                内容を統合して直す
              </button>
            )}
          </div>
        </div>
      ) : draft ? (
        <div className="space-y-2">
          <textarea aria-label={`${label}の内容`} rows={4} maxLength={MAX_SECTION_TEXT} value={draft.text}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            className="w-full rounded-lg border border-gray-300 bg-paper px-3 py-2 text-ink" />
          <div className="flex gap-2">
            <button type="button" className="sb-btn" disabled={busy} onClick={() => send("save", draft.baseVersion, draft.text)}>
              保存して確定
            </button>
            <button type="button" className="sb-btn-quiet" onClick={() => setDraft(null)}>やめる</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {section.status === "confirmed" && (
            <button type="button" className="sb-btn" disabled={busy} onClick={() => send("verify", section.version)}>確認しました</button>
          )}
          <button type="button" className="sb-btn-quiet" onClick={() => setDraft({ text: section.text, baseVersion: section.version })}>
            編集
          </button>
          {section.version > 0 && (
            <button type="button" className="sb-btn-quiet" aria-expanded={history} onClick={() => setHistory((v) => !v)}>履歴</button>
          )}
        </div>
      )}
      {history && <SectionHistory siteId={siteId} section={sectionKey} version={section.version} />}
      {error && <p role="alert" className="text-sm font-bold">{error}</p>}
    </section>
  );
}

export default function SiteInfoPanel({ pin }: { pin: Pin }) {
  const [info, setInfo] = useState<SiteInfo | null>(null);
  const [updating, setUpdating] = useState(false);
  const [message, setMessage] = useState("");

  const reload = useCallback(async () => setInfo(await getSiteInfo(pin.id)), [pin.id]);
  useEffect(() => {
    reload();
    window.addEventListener(RECORDS_CHANGED_EVENT, reload);
    return () => window.removeEventListener(RECORDS_CHANGED_EVENT, reload);
  }, [reload]);

  async function summarize() {
    setUpdating(true);
    setMessage("");
    try {
      const result = await updateSummary(pin.id);
      setMessage(result.unchanged ? "変更なし(前回から記録が変わっていません)"
        : result.count ? "更新の提案を作りました。内容を確認して反映してください。" : "提案できる内容はありませんでした");
      await reload();
    } catch (err) {
      setMessage(`${err instanceof Error ? err.message : "要約を更新できませんでした"}。記録と確定した情報は変わっていません。`);
    } finally {
      setUpdating(false);
    }
  }

  return (
    <div className="space-y-3">
      {/* 場所の基本情報に手入力された注意事項(従来の欄)も、開いてすぐ見えるようにする */}
      {pin.hazards && (
        <div className="sb-card-alert p-3">
          <p className="text-sm font-bold">基本情報の危険箇所・注意事項</p>
          <p className="whitespace-pre-wrap break-words">{pin.hazards}</p>
        </div>
      )}
      {info === null ? (
        <p className="text-ink-sub">読み込み中...</p>
      ) : (
        SITE_INFO_SECTIONS.map((s) => (
          <SectionCard key={`${pin.id}-${s.key}`} siteId={pin.id} sectionKey={s.key} label={s.label}
            section={info.sections[s.key] ?? EMPTY_SECTION} proposal={info.proposals[s.key]} reload={reload} />
        ))
      )}
      <div className="space-y-1">
        <button type="button" className="sb-btn w-full" onClick={summarize} disabled={updating}>
          {updating ? "要約を作成中..." : "要約を更新"}
        </button>
        <p className="text-sm text-ink-sub">秘匿でない記録の本文から、AIが項目ごとの案を作ります。</p>
        {message && <p role="status">{message}</p>}
      </div>
      <h2 className="font-display text-lg font-extrabold">過去の対応履歴</h2>
      <SiteRecords key={pin.id} pin={pin} />
    </div>
  );
}
