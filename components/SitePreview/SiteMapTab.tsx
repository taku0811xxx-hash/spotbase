"use client";

// 場所の詳細の「見取り図」タブ(pro専用): 航空写真と地図、描き込み、測定、記録の一覧。
// 描き込みの編集はここだけで行う。「大きく開く」は同じ内容を画面いっぱいに描画する。
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { useAuth } from "@/components/AuthProvider";
import {
  KIND_META, MAX_ANNOTATIONS_PER_PIN, MAX_POLYGON_POINTS, canDeleteAnnotation, confirmAnnotation, createAnnotation,
  deleteAnnotation, isPermissionError, measureText, measuredUnit, updateAnnotation,
  type AnnotationDraft, type AnnotationKind, type LatLng, type SiteAnnotation,
} from "@/lib/siteAnnotations";
import AnnotationPanel from "./AnnotationPanel";
import type { DraftState } from "./AnnotationLayer";
import { AERIAL_MIN_ZOOM, type MapView } from "./SiteMap";
import { useSiteAnnotations } from "./useSiteAnnotations";

const SiteMap = dynamic(() => import("./SiteMap"), { ssr: false });

// 国土地理院シームレス空中写真の概ねの提供範囲(日本周辺)
function inJapanArea(lat: number, lng: number) {
  return lat >= 20 && lat <= 46.5 && lng >= 122 && lng <= 154.5;
}

const PRECISE_ZOOM = 17;

type Props = {
  lat: number; lng: number; name: string;
  pinId: string; organizationId: string; category: string;
};

export default function SiteMapTab({ lat, lng, name, pinId, organizationId, category }: Props) {
  const { user, profile } = useAuth();
  const isAdmin = profile?.accessLevel === "admin";
  const { annotations, ready } = useSiteAnnotations(pinId, organizationId, category);
  const japan = inJapanArea(lat, lng);
  const [mode, setMode] = useState<"aerial" | "map">(japan ? "aerial" : "map");
  const [notice, setNotice] = useState<string | null>(
    japan ? null : "この現場は国土地理院の航空写真の提供範囲外のため、地図を表示しています。");
  const [editMode, setEditMode] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [large, setLarge] = useState(false);
  const [zoom, setZoom] = useState(17);
  const viewRef = useRef<MapView | null>(null);
  const onZoom = useCallback((z: number) => setZoom(z), []);

  useEffect(() => {
    if (!large) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setLarge(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [large]);

  const selected = annotations.find((a) => a.id === selectedId) ?? null;
  const actor = user && profile ? { uid: user.uid, name: profile.name ?? "" } : null;
  const fail = (e: unknown) => setMessage(isPermissionError(e)
    ? "保存できませんでした。権限の設定が未反映の可能性があります。"
    : "保存に失敗しました。通信状況を確認してください。");

  const startDraft = (kind: AnnotationKind) => {
    if (annotations.length >= MAX_ANNOTATIONS_PER_PIN) {
      setMessage(`この現場の記録は上限(${MAX_ANNOTATIONS_PER_PIN}件)に達しています。不要な記録を削除してください。`);
      return;
    }
    setMessage(null);
    setSelectedId(null);
    const shape = kind === "dimension" ? "line" : kind === "parking" || kind === "caution" ? "polygon" : "point";
    setDraft({ kind, shape, points: [], label: "", note: "", measuredText: "" });
  };
  const addPoint = (pt: LatLng) =>
    setDraft((d) => {
      if (!d) return d;
      if (d.shape === "point") return { ...d, points: [pt] };
      return d.points.length >= MAX_POLYGON_POINTS ? d : { ...d, points: [...d.points, pt] };
    });
  const movePoint = (i: number, pt: LatLng) =>
    setDraft((d) => (d ? { ...d, points: d.points.map((q, j) => (j === i ? pt : q)) } : d));
  const saveDraft = async () => {
    if (!draft || !actor) return;
    setBusy(true);
    setMessage(null);
    const unit = measuredUnit(draft.shape);
    const body: AnnotationDraft = {
      kind: draft.kind, shape: draft.shape, points: draft.points, label: draft.label.trim(), note: draft.note.trim(),
      measured: unit && draft.measuredText !== "" ? { value: Number(draft.measuredText), unit } : null,
    };
    try {
      if (draft.id) await updateAnnotation(draft.id, actor, body);
      else await createAnnotation(pinId, { organizationId, category }, actor, body);
      setDraft(null);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try { await fn(); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const leaveEdit = () => { setEditMode(false); setDraft(null); setMessage(null); };
  const edit = (a: SiteAnnotation) => {
    setSelectedId(null);
    setDraft({ id: a.id, kind: a.kind, shape: a.shape, points: a.points, label: a.label, note: a.note,
      measuredText: a.measured ? String(a.measured.value) : "" });
  };

  const content = (
    <div className={large ? "flex flex-col h-full gap-2" : "space-y-2"}>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="背景の切り替え" className="flex gap-2">
          {(["aerial", "map"] as const).map((m) => (
            <button key={m} type="button" className="sb-chip" aria-pressed={mode === m}
              disabled={m === "aerial" && !japan} onClick={() => { setNotice(null); setMode(m); }}>
              {m === "aerial" ? "航空写真" : "地図"}
            </button>
          ))}
        </div>
        <div className="ml-auto flex gap-2">
          {ready && (
            <button type="button" onClick={() => (editMode ? leaveEdit() : setEditMode(true))}
              className={editMode ? "sb-btn !bg-ink !text-white" : "sb-btn-primary"}>
              {editMode ? "編集を終える" : "編集モード"}
            </button>
          )}
          <button type="button" className="sb-btn" onClick={() => setLarge((v) => !v)}>
            {large ? "閉じる" : "大きく開く"}
          </button>
        </div>
      </div>
      {notice && <p className="sb-card-alert text-sm font-bold p-3"><span aria-hidden="true">▲ </span>{notice}</p>}
      {!ready && <p className="text-sm text-ink-sub">描き込みを読み込めません。</p>}
      <p className="text-sm text-ink-sub">
        測定値は航空写真による目安です。
        {zoom < PRECISE_ZOOM && <span className="font-bold">拡大すると精度が上がります。</span>}
        {mode === "aerial" && zoom < AERIAL_MIN_ZOOM && " この縮尺では地図を表示しています。"}
      </p>
      <SiteMap
        center={{ lat, lng }}
        mode={mode}
        viewRef={viewRef}
        onZoom={onZoom}
        annotations={annotations}
        selectedId={selectedId}
        onSelect={(id) => { if (!draft) setSelectedId(id); }}
        draft={draft}
        onDraftPoint={addPoint}
        onDraftMove={movePoint}
        className={large ? "flex-1 min-h-[200px]" : "h-[50vh] min-h-[320px]"}
        onAerialError={(r) => { setNotice(`${r}地図に戻しました。`); setMode("map"); }}
      />
      <div className={large ? "max-h-[40%] overflow-y-auto space-y-2 shrink-0" : "space-y-2"}>
        {ready && (selected || draft || editMode || message) && (
          <div className="sb-card p-3">
            <AnnotationPanel
              editMode={editMode}
              draft={draft}
              selected={selected}
              canDelete={!!user && !!selected && canDeleteAnnotation(selected, { uid: user.uid, isAdmin })}
              busy={busy}
              message={message}
              onStartDraft={startDraft}
              onChangeDraft={(patch) => setDraft((d) => (d ? { ...d, ...patch } : d))}
              onUndo={() => setDraft((d) => (d ? { ...d, points: d.points.slice(0, -1) } : d))}
              onSaveDraft={saveDraft}
              onCancelDraft={() => { setDraft(null); setMessage(null); }}
              onConfirm={(a) => actor && run(() => confirmAnnotation(a.id, actor))}
              onEdit={edit}
              onDelete={(a) => {
                if (window.confirm("この描き込みを削除しますか?(元に戻せません)"))
                  run(async () => { await deleteAnnotation(a.id); setSelectedId(null); });
              }}
              onClose={() => setSelectedId(null)}
            />
          </div>
        )}
        {ready && !draft && (annotations.length === 0 ? (
          <p className="text-sm text-ink-sub">記録はまだありません。駐車位置・電源・出入口・寸法などを描き込めます。</p>
        ) : (
          <ul aria-label="記録の一覧" className="space-y-1.5">
            {annotations.map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => setSelectedId(a.id)} aria-pressed={a.id === selectedId}
                  className="sb-card w-full text-left px-3 py-2 text-sm">
                  <span className="font-bold" style={{ color: KIND_META[a.kind].color }}>{KIND_META[a.kind].label}</span>
                  <span className="ml-2 break-words">{a.label || "(ラベルなし)"}</span>
                  {measureText(a) && <span className="block text-ink-sub">{measureText(a)}</span>}
                </button>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );

  if (!large) return content;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`見取り図: ${name}`}
      className="fixed inset-0 z-[10000] bg-paper text-ink p-3">
      {content}
    </div>,
    document.body
  );
}
