"use client";

// pro: 詳細パネルの「現場情報」。上に確定項目、下に過去の対応履歴。
// 本文はすべてテキストとして描画する。AIの提案は別枠に出し、人が反映を選ぶ。
import { useCallback, useEffect, useRef, useState } from "react";
import type { Pin } from "@/lib/pins";
import { useAuth } from "@/components/AuthProvider";
import { fetchRecordList, RECORDS_CHANGED_EVENT } from "@/lib/records";
import { shortDate, shortName } from "@/lib/siteInfoDisplay";
import { changeSection, getSiteInfo, updateSummary, type SectionAction, type SiteInfo } from "@/lib/siteInfo";
import { SITE_INFO_SECTIONS, STALE_AFTER_DAYS } from "@/lib/siteInfoConfig";
import { EMPTY_SECTION, isStaleSection, MAX_SECTION_TEXT, type Section } from "@/lib/siteInfoModel";
import type { Proposal } from "@/lib/siteSummaryModel";
import SiteRecords from "@/components/records/SiteRecords";
import SectionHistory from "./SectionHistory";
import { useRetired } from "@/lib/useRetired";
import { nameByUid } from "@/lib/retiredModel";

const MAX_SOURCE_CHIPS = 3;

function Chip({ children, tone }: { children: React.ReactNode; tone?: "ai" | "stale" }) {
  const color = tone === "stale" ? "border-alert-line bg-alert-bg font-bold text-alert-strong"
    : tone === "ai" ? "border-accent-dark bg-paper font-bold text-accent-dark"
    : "border-chip-line bg-wash text-ink";
  return <span className={`shrink-0 rounded-full border px-2 text-[13px] ${color}`}>{children}</span>;
}

// 同じパネル内の対応履歴を開く(詳細パネルが複数描画されていても、表示中の側を使う)
function showRecord(from: HTMLElement, id: string) {
  const el = from.closest("[data-site-info]")?.querySelector<HTMLElement>(`#${CSS.escape(`record-${id}`)}`);
  if (!el) return;
  el.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')?.click();
  el.style.scrollMarginTop = "64px"; // 固定のタブに隠れないように
  el.scrollIntoView({ behavior: "smooth", block: "start" });
}

// 根拠のチップ。表示は記録の訪問日。多いときは「+N」で省略し、押すと全部出す。
function Sources({ ids, dates }: { ids: string[]; dates: Record<string, string> }) {
  const [all, setAll] = useState(false);
  if (ids.length === 0) return null;
  const shown = all ? ids : ids.slice(0, MAX_SOURCE_CHIPS);
  return (
    <span className="ml-auto flex flex-wrap items-center justify-end gap-1">
      {shown.map((id) => (
        <button key={id} type="button" className="sb-info-btn sb-info-source" title="根拠の記録を開く"
          onClick={(e) => showRecord(e.currentTarget, id)}>
          {shortDate(dates[id]) || "記録"}
        </button>
      ))}
      {shown.length < ids.length && (
        <button type="button" className="sb-info-btn sb-info-source" title="残りの根拠を表示" onClick={() => setAll(true)}>
          +{ids.length - shown.length}
        </button>
      )}
    </span>
  );
}

function SectionCard({ siteId, sectionKey, label, section, proposal, dates, reload }: {
  siteId: string; sectionKey: string; label: string; section: Section; proposal?: Proposal;
  dates: Record<string, string>; reload: () => Promise<void>;
}) {
  const orgName = useAuth().profile?.organizationName;
  const retired = useRetired();
  const [draft, setDraft] = useState<{ text: string; baseVersion: number } | null>(null);
  const [conflict, setConflict] = useState<{ current: Section | null; mine: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState(false);
  const stale = isStaleSection(section, STALE_AFTER_DAYS);
  const alert = sectionKey === "cautions" && !!section.text;
  const confirmed = section.status === "confirmed";
  const empty = !section.text && !proposal && !draft && !conflict && !section.sourceWithdrawn;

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
  const edit = () => setDraft({ text: section.text, baseVersion: section.version });
  const historyButton = section.version > 0 && (
    <button type="button" className="sb-info-btn" aria-expanded={history} onClick={() => setHistory((v) => !v)}>履歴</button>
  );
  const extra = (
    <>
      {history && <SectionHistory siteId={siteId} section={sectionKey} version={section.version} />}
      {error && <p role="alert" className="text-[13px] font-bold">{error}</p>}
    </>
  );

  // 空の項目は1行にたたむ
  if (empty) {
    return (
      <section className="sb-card space-y-1 px-3 py-1">
        <div className="flex items-center gap-2">
          <h3 className="font-display font-extrabold">{label}</h3>
          <span className="min-w-0 flex-1 text-[13px] text-ink-sub">未記入</span>
          <button type="button" className="sb-info-btn" onClick={edit}>追加</button>
          {historyButton}
        </div>
        {extra}
      </section>
    );
  }

  const actions = !draft && !conflict && (
    <div className="flex flex-wrap justify-end gap-1.5">
      {confirmed && (
        <button type="button" className="sb-info-btn sb-info-strong" disabled={busy} onClick={() => send("verify", section.version)}>確認しました</button>
      )}
      <button type="button" className="sb-info-btn" onClick={edit}>編集</button>
      {historyButton}
    </div>
  );
  // AI案の帯。確定した内容があればカードの下端に、なければ本文の位置に出す。
  const band = proposal && !draft && !conflict && (
    <div className={`-mx-3 space-y-1 bg-wash px-3 py-2 text-ink ${confirmed ? "-mb-3 rounded-b-[15px]" : ""}`}>
      <div className="flex flex-wrap items-start gap-2">
        {confirmed && <Chip tone="ai">AI案</Chip>}
        <p className="min-w-0 flex-1 basis-48 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{proposal.text}</p>
        <Sources ids={proposal.sourceRecordIds} dates={dates} />
      </div>
      {proposal.note && <p className="whitespace-pre-wrap break-words text-[13px] text-ink-sub">{proposal.note}</p>}
      <div className="flex justify-end gap-1.5">
        <button type="button" className="sb-info-btn sb-info-strong" disabled={busy} onClick={() => send("apply", section.version, proposal.text)}>確定</button>
        <button type="button" className="sb-info-btn" disabled={busy} onClick={() => send("dismiss", section.version)}>無視</button>
      </div>
    </div>
  );

  return (
    <section className={`space-y-1.5 p-3 ${alert ? "sb-card-alert" : "sb-card"}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <h3 className="mr-auto font-display font-extrabold">{label}</h3>
        {confirmed ? <Chip>確定</Chip> : proposal ? <Chip tone="ai">AI案</Chip> : <Chip>未確認</Chip>}
        {stale && <Chip tone="stale">要再確認</Chip>}
      </div>
      {section.text && <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{section.text}</p>}
      {section.sourceWithdrawn && (
        <p role="alert" className="text-[13px] font-bold">根拠の記録が非公開か削除になりました。内容を確認してください。</p>
      )}
      {(confirmed || (!section.sourceWithdrawn && section.sourceRecordIds.length > 0)) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {confirmed && (
            <p className={`min-w-0 flex-1 basis-48 break-words text-[13px] ${alert ? "" : "text-ink-sub"}`}>
              最終確認 {shortDate(section.lastVerifiedAt)} {shortName(nameByUid(retired, section.verifiedBy, section.verifiedByName), orgName)}・確定 {shortName(nameByUid(retired, section.confirmedBy, section.confirmedByName), orgName)}
            </p>
          )}
          <Sources ids={section.sourceWithdrawn ? [] : section.sourceRecordIds} dates={dates} />
        </div>
      )}

      {conflict ? (
        <div className="space-y-2 text-ink">
          <p role="alert" className="font-bold">他の人が更新しました。保存していません。</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="sb-card p-2">
              <p className="text-[13px] font-bold">最新の内容({nameByUid(retired, latest.confirmedBy, latest.confirmedByName) || "空"})</p>
              <p className="whitespace-pre-wrap break-words">{latest.text}</p>
            </div>
            <div className="sb-card p-2">
              <p className="text-[13px] font-bold">あなたの入力</p>
              <p className="whitespace-pre-wrap break-words">{conflict.mine}</p>
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {conflict.mine && (
              <button type="button" className="sb-info-btn" disabled={busy} onClick={() => send("save", latest.version, conflict.mine)}>
                自分の内容で上書き
              </button>
            )}
            <button type="button" className="sb-info-btn" onClick={() => { setConflict(null); setDraft(null); setError(""); }}>
              最新を採用
            </button>
            {conflict.mine && (
              <button type="button" className="sb-info-btn" onClick={() => {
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
          <div className="flex justify-end gap-1.5">
            <button type="button" className="sb-info-btn sb-info-strong" disabled={busy} onClick={() => send("save", draft.baseVersion, draft.text)}>
              保存して確定
            </button>
            <button type="button" className="sb-info-btn" onClick={() => setDraft(null)}>やめる</button>
          </div>
        </div>
      ) : null}

      {confirmed ? (
        <>
          {actions}
          {extra}
          {band}
        </>
      ) : (
        <>
          {band}
          {actions}
          {extra}
        </>
      )}
    </section>
  );
}

// 基本情報の注意事項。2行まで表示し、はみ出すときは押すと全文を出す。
function HazardBanner({ text }: { text: string }) {
  const body = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [clipped, setClipped] = useState(false);
  useEffect(() => {
    const el = body.current;
    if (!el || open) return;
    const observer = new ResizeObserver(() => setClipped(el.scrollHeight > el.clientHeight + 1));
    observer.observe(el);
    return () => observer.disconnect();
  }, [open, text]);
  return (
    <button type="button" className="sb-card-alert flex min-h-10 w-full items-end gap-2 px-3 py-2 text-left"
      aria-expanded={open} disabled={!clipped && !open} onClick={() => setOpen((v) => !v)}>
      <span ref={body} className={`min-w-0 flex-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${open ? "" : "line-clamp-2"}`}>
        <strong className="mr-2 text-[13px]">▲ 基本情報の危険箇所・注意事項</strong>
        {text}
      </span>
      {(clipped || open) && <span className="shrink-0 text-[13px] font-bold underline">{open ? "閉じる" : "全文"}</span>}
    </button>
  );
}

export default function SiteInfoPanel({ pin }: { pin: Pin }) {
  const [info, setInfo] = useState<SiteInfo | null>(null);
  const [updating, setUpdating] = useState(false);
  const [message, setMessage] = useState("");

  const [dates, setDates] = useState<Record<string, string>>({}); // 記録ID → 訪問日

  const reload = useCallback(async () => {
    // 根拠チップの日付。取れなくても本文は出す。
    fetchRecordList(pin.id)
      .then((list) => setDates(Object.fromEntries(list.records.map((r) => [r.id, r.visitDate]))))
      .catch(() => {});
    setInfo(await getSiteInfo(pin.id));
  }, [pin.id]);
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
    <div className="space-y-3" data-site-info>
      <div className="space-y-2">
        {/* 場所の基本情報に手入力された注意事項(従来の欄)も、開いてすぐ見えるようにする */}
        {pin.hazards && <HazardBanner text={pin.hazards} />}
        {info?.counts && info.counts.total > info.counts.used && Object.keys(info.proposals).length > 0 && (
          <p className="text-[13px] text-ink-sub">
            AI案は、記録{info.counts.total}件中、最新{info.counts.used}件をもとにしています。
          </p>
        )}
        {info === null ? (
          <p className="text-ink-sub">読み込み中...</p>
        ) : (
          SITE_INFO_SECTIONS.map((s) => (
            <SectionCard key={`${pin.id}-${s.key}`} siteId={pin.id} sectionKey={s.key} label={s.label}
              section={info.sections[s.key] ?? EMPTY_SECTION} proposal={info.proposals[s.key]} dates={dates} reload={reload} />
          ))
        )}
      </div>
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
