"use client";

// 描き込みの操作パネル(ボトムシート。親ダイアログの下端に固定して片手で届くようにする)。
// ラベル・メモ・作成者名はすべて React のテキストとして描画する(HTML として解釈しない)。
import {
  ANNOTATION_KINDS, KIND_META, MAX_LABEL, MAX_NOTE, MAX_POLYGON_POINTS, MIN_POLYGON_POINTS,
  daysAgo, formatDaysAgo, isStale, type AnnotationKind, type SiteAnnotation,
} from "@/lib/siteAnnotations";
import type { DraftState } from "./AnnotationLayer";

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

const btn = "min-h-12 px-4 rounded-xl text-base font-medium disabled:opacity-50";
const fmtDate = (t: { toDate: () => Date } | null) => (t ? t.toDate().toLocaleDateString("ja-JP") : "—");

export default function AnnotationPanel(p: Props) {
  const { draft, selected } = p;

  if (draft) {
    const n = draft.points.length;
    const m = KIND_META[draft.kind];
    const ready = draft.shape === "point" ? n === 1 : n >= MIN_POLYGON_POINTS;
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <span className="text-white text-sm font-bold rounded-full px-3 py-1" style={{ background: m.color }}>{m.label}</span>
          <div className="flex rounded-lg overflow-hidden border border-gray-300 text-sm">
            {(["point", "polygon"] as const).map((s) => (
              <button key={s} type="button"
                onClick={() => p.onChangeDraft({ shape: s, points: s === "point" ? draft.points.slice(0, 1) : draft.points })}
                className={`px-3 py-2 ${draft.shape === s ? "bg-blue-600 text-white" : "bg-white text-gray-700"}`}>
                {s === "point" ? "点" : "範囲"}
              </button>
            ))}
          </div>
        </div>
        <p className="text-sm text-gray-700">
          {draft.shape === "point"
            ? (n ? "地図をタップ(長押し)で位置を変更、ドラッグでも動かせます。" : "地図をタップ(または長押し)して点を置いてください。")
            : `頂点を順にタップしてください(${n}/${MAX_POLYGON_POINTS})。${n < MIN_POLYGON_POINTS ? `あと${MIN_POLYGON_POINTS - n}点以上必要です。` : "ドラッグで微調整できます。"}`}
        </p>
        <input value={draft.label} maxLength={MAX_LABEL} onChange={(e) => p.onChangeDraft({ label: e.target.value })}
          placeholder={`ラベル(短い名前・${MAX_LABEL}文字まで)`} className="w-full border rounded-lg px-3 py-3 text-base" />
        <textarea value={draft.note} maxLength={MAX_NOTE} rows={3} onChange={(e) => p.onChangeDraft({ note: e.target.value })}
          placeholder={`メモ(${MAX_NOTE}文字まで)`} className="w-full border rounded-lg px-3 py-2 text-base" />
        <div className="flex gap-2">
          {draft.shape === "polygon" && (
            <button type="button" className={`${btn} bg-gray-100 text-gray-800`} disabled={!n || p.busy} onClick={p.onUndo}>1点戻す</button>
          )}
          <button type="button" className={`${btn} bg-gray-100 text-gray-800`} disabled={p.busy} onClick={p.onCancelDraft}>やめる</button>
          <button type="button" className={`${btn} flex-1 bg-blue-600 text-white`} disabled={!ready || p.busy} onClick={p.onSaveDraft}>
            {p.busy ? "保存中…" : "保存"}
          </button>
        </div>
        {p.message && <p className="text-sm text-red-600">{p.message}</p>}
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
          {stale && <span className="text-xs bg-amber-100 text-amber-800 border border-amber-300 rounded px-2 py-0.5">要確認</span>}
          <button type="button" onClick={p.onClose} aria-label="閉じる" className="ml-auto px-3 py-2 text-gray-500">✕</button>
        </div>
        {selected.note && <p className="text-sm text-gray-800 whitespace-pre-wrap break-words">{selected.note}</p>}
        <p className="text-xs text-gray-600">
          最終確認: {fmtDate(selected.lastConfirmedAt)}({formatDaysAgo(d)})
          {stale && "・長く確認されていません"}
        </p>
        <p className="text-xs text-gray-500">
          作成: {selected.createdByName || "不明"}({fmtDate(selected.createdAt)}) / 更新: {selected.updatedByName || "不明"}({fmtDate(selected.updatedAt)})
        </p>
        <div className="flex gap-2 flex-wrap">
          <button type="button" className={`${btn} flex-1 bg-green-600 text-white`} disabled={p.busy} onClick={() => p.onConfirm(selected)}>確認した</button>
          {p.editMode && (
            <>
              <button type="button" className={`${btn} bg-gray-100 text-gray-800`} disabled={p.busy} onClick={() => p.onEdit(selected)}>編集・移動</button>
              {p.canDelete && (
                <button type="button" className={`${btn} bg-red-50 text-red-700 border border-red-200`} disabled={p.busy} onClick={() => p.onDelete(selected)}>削除</button>
              )}
            </>
          )}
        </div>
        {p.message && <p className="text-sm text-red-600">{p.message}</p>}
      </div>
    );
  }

  if (!p.editMode) return p.message ? <p className="text-sm text-red-600">{p.message}</p> : null;

  return (
    <div className="space-y-2">
      <p className="text-sm text-gray-700">追加する種類を選んでください(既存の記録はタップで選択)。</p>
      <div className="grid grid-cols-3 gap-2">
        {ANNOTATION_KINDS.map((k) => (
          <button key={k} type="button" onClick={() => p.onStartDraft(k)}
            className="min-h-14 rounded-xl border-2 text-sm font-bold flex flex-col items-center justify-center"
            style={{ borderColor: KIND_META[k].color, color: KIND_META[k].color }}>
            <span className="text-lg leading-none">{KIND_META[k].icon}</span>
            {KIND_META[k].label}
          </button>
        ))}
      </div>
      {p.message && <p className="text-sm text-red-600">{p.message}</p>}
    </div>
  );
}
