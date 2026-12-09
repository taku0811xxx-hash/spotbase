"use client";

// 描き込みの操作パネル(ボトムシート。親ダイアログの下端に固定して片手で届くようにする)。
// ラベル・メモ・作成者名はすべて React のテキストとして描画する(HTML として解釈しない)。
import Icon from "@/components/icons/Icon";
import {
  ANNOTATION_KINDS, ANNOTATION_SHAPES, KIND_META, MAX_LABEL, MAX_MEASURED, MAX_NOTE, MAX_POLYGON_POINTS, MIN_POINTS,
  daysAgo, estimateText, formatDaysAgo, isStale, measureText, type AnnotationKind, type SiteAnnotation,
} from "@/lib/siteAnnotations";
import type { DraftState } from "./AnnotationLayer";
import { useRetired } from "@/lib/useRetired";
import { nameByUid } from "@/lib/retiredModel";

type Props = {
  editMode: boolean;
  draft: DraftState | null;
  selected: SiteAnnotation | null;
  canDelete: boolean;
  busy: boolean;
  message: string | null;
  onStartDraft: (kind: AnnotationKind) => void;
  onChangeDraft: (patch: Partial<DraftState>) => void;
  onUndo: () => void;
  onSaveDraft: () => void;
  onCancelDraft: () => void;
  onConfirm: (a: SiteAnnotation) => void;
  onEdit: (a: SiteAnnotation) => void;
  onDelete: (a: SiteAnnotation) => void;
  onClose: () => void;
};

const btn = "sb-btn disabled:opacity-50";
const fmtDate = (t: { toDate: () => Date } | null) => (t ? t.toDate().toLocaleDateString("ja-JP") : "—");

export default function AnnotationPanel(p: Props) {
  const retired = useRetired();
  const { draft, selected } = p;

  if (draft) {
    const n = draft.points.length;
    const m = KIND_META[draft.kind];
    const min = MIN_POINTS[draft.shape];
    const needsLabel = draft.kind === "dimension" && !draft.label.trim();
    const measured = Number(draft.measuredText);
    const badMeasured = draft.measuredText !== "" && !(measured >= 0 && measured <= MAX_MEASURED);
    const ready = n >= min && !needsLabel && !badMeasured;
    const value = estimateText(draft);
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <span className="text-white text-sm font-bold rounded-full px-3 py-1" style={{ background: m.color }}>{m.label}</span>
          <div className="flex gap-2">
            {ANNOTATION_SHAPES.filter((s) => !(draft.kind === "dimension" && s === "point")).map((s) => (
              <button key={s} type="button"
                onClick={() => s !== draft.shape && p.onChangeDraft({ shape: s, points: s === "point" ? draft.points.slice(0, 1) : draft.points, measuredText: "" })}
                aria-pressed={draft.shape === s}
                className="sb-chip">
                {s === "point" ? "点" : s === "line" ? "線" : "範囲"}
              </button>
            ))}
          </div>
        </div>
        <p className="text-sm text-ink-sub">
          {draft.shape === "point"
            ? (n ? "地図をタップ(長押し)で位置を変更、ドラッグでも動かせます。" : "地図をタップ(または長押し)して点を置いてください。")
            : `${draft.shape === "line" ? "線の点" : "頂点"}を順にタップしてください(${n}/${MAX_POLYGON_POINTS})。${n < min ? `あと${min - n}点以上必要です。` : "ドラッグで微調整できます。"}`}
        </p>
        <input value={draft.label} maxLength={MAX_LABEL} onChange={(e) => p.onChangeDraft({ label: e.target.value })}
          placeholder={draft.kind === "dimension" ? "名前(必須。例: 正面ゲートの道幅)" : `ラベル(短い名前・${MAX_LABEL}文字まで)`}
          aria-label="名前" aria-required={draft.kind === "dimension"} className="sb-input" />
        {draft.shape !== "point" && (
          <>
            {value && <p className="text-sm font-bold">目安(航空写真): {value}</p>}
            <label className="flex items-center gap-2 text-sm">
              <span className="shrink-0">現地で測った値(任意)</span>
              <input type="number" inputMode="decimal" min={0} step="any" value={draft.measuredText}
                onChange={(e) => p.onChangeDraft({ measuredText: e.target.value })} className="sb-input min-w-0" />
              <span className="shrink-0">{draft.shape === "line" ? "m" : "m²"}</span>
            </label>
          </>
        )}
        <textarea value={draft.note} maxLength={MAX_NOTE} rows={3} onChange={(e) => p.onChangeDraft({ note: e.target.value })}
          placeholder={`メモ(${MAX_NOTE}文字まで)`} className="sb-input !rounded-card py-3" />
        <div className="flex gap-2">
          {draft.shape !== "point" && (
            <button type="button" className={btn} disabled={!n || p.busy} onClick={p.onUndo}>1点戻す</button>
          )}
          <button type="button" className={btn} disabled={p.busy} onClick={p.onCancelDraft}>やめる</button>
          <button type="button" className={"sb-btn-primary flex-1 disabled:opacity-50"} disabled={!ready || p.busy} onClick={p.onSaveDraft}>
            {p.busy ? "保存中…" : "保存"}
          </button>
        </div>
        {p.message && <p className="text-sm font-bold text-alert-text">{p.message}</p>}
      </div>
    );
  }

  if (selected) {
    const m = KIND_META[selected.kind];
    const stale = isStale(selected);
    const d = daysAgo(selected.lastConfirmedAt);
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <span className="text-white text-sm font-bold rounded-full px-3 py-1" style={{ background: m.color }}>{m.label}</span>
          <span className="font-bold truncate">{selected.label || "(ラベルなし)"}</span>
          {stale && <span className="text-sm font-bold sb-card-alert px-2 py-0.5 whitespace-nowrap">▲ 要確認</span>}
          <button type="button" onClick={p.onClose} aria-label="閉じる" className="sb-icon-btn ml-auto"><Icon name="close" size={20} /></button>
        </div>
        {measureText(selected) && <p className="text-sm font-bold">{measureText(selected)}</p>}
        {selected.note && <p className="text-sm text-ink-sub whitespace-pre-wrap break-words">{selected.note}</p>}
        <p className="text-sm text-ink-sub">
          最終確認: {fmtDate(selected.lastConfirmedAt)}({formatDaysAgo(d)})
          {stale && "・長く確認されていません"}
        </p>
        <p className="text-sm text-ink-sub">
          作成: {nameByUid(retired, selected.createdBy, selected.createdByName) || "不明"}({fmtDate(selected.createdAt)}) / 更新: {nameByUid(retired, selected.updatedBy, selected.updatedByName) || "不明"}({fmtDate(selected.updatedAt)})
        </p>
        <div className="flex gap-2 flex-wrap">
          <button type="button" className={"sb-btn-primary flex-1 disabled:opacity-50"} disabled={p.busy} onClick={() => p.onConfirm(selected)}>確認した</button>
          {p.editMode && (
            <>
              <button type="button" className={btn} disabled={p.busy} onClick={() => p.onEdit(selected)}>編集・移動</button>
              {p.canDelete && (
                <button type="button" className={`${btn} !border-alert-line !text-alert-text`} disabled={p.busy} onClick={() => p.onDelete(selected)}>削除</button>
              )}
            </>
          )}
        </div>
        {p.message && <p className="text-sm font-bold text-alert-text">{p.message}</p>}
      </div>
    );
  }

  if (!p.editMode) return p.message ? <p className="text-sm font-bold text-alert-text">{p.message}</p> : null;

  return (
    <div className="space-y-2">
      <p className="text-sm text-ink-sub">追加する種類を選んでください(既存の記録はタップで選択)。</p>
      <div className="grid grid-cols-3 gap-2">
        {ANNOTATION_KINDS.map((k) => (
          <button key={k} type="button" onClick={() => p.onStartDraft(k)}
            className="min-h-[var(--sb-tile-h)] rounded-card border-[3px] bg-paper text-ink text-sm font-bold flex flex-col items-center justify-center"
            style={{ borderColor: KIND_META[k].color }}>
            <span className="text-lg leading-none">{KIND_META[k].icon}</span>
            {KIND_META[k].label}
          </button>
        ))}
      </div>
      {p.message && <p className="text-sm font-bold text-alert-text">{p.message}</p>}
    </div>
  );
}
