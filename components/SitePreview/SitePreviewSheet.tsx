"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { authFetch } from "@/lib/authFetch";
import { APP_MODE } from "@/lib/config";
import type { OverviewCollection } from "@/lib/siteOverview/toGeoJson";
import { useAuth } from "@/components/AuthProvider";
import {
  MAX_ANNOTATIONS_PER_PIN, MAX_POLYGON_POINTS, canDeleteAnnotation, confirmAnnotation, createAnnotation,
  deleteAnnotation, formatDaysAgo, isPermissionError, subscribeAnnotations, updateAnnotation,
  type AnnotationKind, type LatLng, type SiteAnnotation,
} from "@/lib/siteAnnotations";
import OverviewCanvas from "./OverviewCanvas";
import AnnotationPanel from "./AnnotationPanel";
import type { DraftState } from "./AnnotationLayer";

const SiteMap = dynamic(() => import("./SiteMap"), { ssr: false });

type Mode = "map" | "aerial" | "overview";
type Overview = { center: { lat: number; lng: number }; radius: number; geojson: OverviewCollection; sparse: boolean; partial?: boolean; fetchedAt?: number; stale?: boolean; refreshFailed?: boolean };

// 国土地理院シームレス空中写真の概ねの提供範囲(日本周辺)
function inJapanArea(lat: number, lng: number) {
  return lat >= 20 && lat <= 46.5 && lng >= 122 && lng <= 154.5;
}

type Props = {
  lat: number; lng: number; name: string; onClose: () => void;
  pinId: string; organizationId: string; category: string;
};

const NOT_READY = "描き込み機能は準備中です";

export default function SitePreviewSheet({ lat, lng, name, onClose, pinId, organizationId, category }: Props) {
  const { user, profile } = useAuth();
  const isAdmin = profile?.accessLevel === "admin";
  const [annotations, setAnnotations] = useState<SiteAnnotation[]>([]);
  const [annReady, setAnnReady] = useState(true); // false: ルール未デプロイ等で購読できない
  const [editMode, setEditMode] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (APP_MODE !== "pro" || !profile || !pinId) return;
    return subscribeAnnotations(
      pinId,
      { organizationId, category, isAdmin },
      (list) => { setAnnotations(list); setAnnReady(true); },
      (e) => {
        console.error("site_annotations", e);
        setAnnReady(false);
        setAnnotations([]);
      }
    );
  }, [pinId, organizationId, category, isAdmin, profile]);

  const selected = useMemo(() => annotations.find((a) => a.id === selectedId) ?? null, [annotations, selectedId]);
  const actor = user && profile ? { uid: user.uid, name: profile.name ?? "" } : null;

  const fail = (e: unknown) => setMessage(isPermissionError(e) ? NOT_READY : "保存に失敗しました。通信状況を確認してください。");

  const startDraft = (kind: AnnotationKind) => {
    if (annotations.length >= MAX_ANNOTATIONS_PER_PIN) {
      setMessage(`この現場の記録は上限(${MAX_ANNOTATIONS_PER_PIN}件)に達しています。不要な記録を削除してください。`);
      return;
    }
    setMessage(null);
    setSelectedId(null);
    setDraft({ kind, shape: kind === "parking" || kind === "caution" ? "polygon" : "point", points: [], label: "", note: "" });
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
    const body = { kind: draft.kind, shape: draft.shape, points: draft.points, label: draft.label.trim(), note: draft.note.trim() };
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
  const lastUpdated = annotations.reduce((m, a) => Math.max(m, a.updatedAt?.toMillis() ?? 0), 0);
  const [mode, setMode] = useState<Mode>("map");
  const [notice, setNotice] = useState<string | null>(null);
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tooLarge, setTooLarge] = useState(false);

  const select = (m: Mode) => {
    if (m === "aerial" && !inJapanArea(lat, lng)) {
      setNotice("この現場は国土地理院の航空写真の提供範囲外のため、地図を表示しています。");
      setMode("map");
      return;
    }
    setNotice(null);
    if (m === "overview") leaveEdit();
    setMode(m);
    if (m === "overview") loadOverview();
  };

  // refresh: キャッシュを使わずに取り直す。失敗しても表示中の見取り図は残す
  const loadOverview = (radius = 250, refresh = false) => {
    if (loading || (data && !refresh)) return;
    setLoading(true);
    setError(null);
    setTooLarge(false);
    authFetch(`/api/site-overview?lat=${lat}&lng=${lng}&radius=${radius}${refresh ? "&refresh=1" : ""}`)
      .then(async (res) => {
        const j = await res.json().catch(() => ({}));
        if (!res.ok) {
          setTooLarge(j.kind === "too_large");
          throw new Error(j.error ?? "取得に失敗しました");
        }
        setData(j as Overview);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "取得に失敗しました"))
      .finally(() => setLoading(false));
  };

  if (APP_MODE !== "pro") return null;

  const tabs: { id: Mode; label: string }[] = [
    { id: "map", label: "地図" },
    { id: "aerial", label: "航空写真" },
    { id: "overview", label: "簡易見取り図" },
  ];

  // body直下に描画する(詳細パネル内だとヘッダーの下に潜るため)
  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-end md:items-center justify-center bg-ink/50" onClick={onClose}>
      <div
        role="dialog"
        aria-label="事前確認"
        className="sb-panel text-ink w-full md:max-w-3xl max-h-[92dvh] overflow-y-auto !rounded-t-panel max-md:!rounded-b-none p-[var(--sb-modal-pad)] space-y-[var(--sb-modal-gap)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold truncate min-w-0">事前確認:{name}</h2>
          <button onClick={onClose} aria-label="閉じる" className="sb-icon-btn">✕</button>
        </div>
        <div role="tablist" className="flex gap-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => select(t.id)}
              role="tab"
              aria-selected={mode === t.id}
              className="sb-tab !flex-1 !px-2"
            >
              {t.label}
            </button>
          ))}
        </div>
        {notice && <p className="sb-card-alert text-sm font-bold p-3"><span aria-hidden="true">▲ </span>{notice}</p>}

        <div className="sb-card text-sm px-3 py-2 flex items-center gap-2 max-sm:flex-wrap">
          {!annReady ? (
            <span className="text-ink-sub">{NOT_READY}</span>
          ) : annotations.length > 0 ? (
            <span className="text-ink-sub">この現場には {annotations.length} 件の記録があります(最終更新: {formatDaysAgo(Math.max(0, Math.floor((Date.now() - lastUpdated) / 86400000)))})</span>
          ) : (
            <span className="text-ink-sub">この現場の記録はまだありません。駐車位置・電源・出入口などを描き込んでおくと、次回以降の事前確認に役立ちます。</span>
          )}
          {annReady && mode !== "overview" && (
            <button type="button" onClick={() => (editMode ? leaveEdit() : setEditMode(true))}
              className={`ml-auto shrink-0 ${editMode ? "sb-btn !bg-ink !text-white" : "sb-btn-primary"}`}>
              {editMode ? "編集を終える" : "編集モード"}
            </button>
          )}
        </div>

        {mode !== "overview" && (
          <SiteMap
            key={mode}
            center={{ lat, lng }}
            mode={mode}
            annotations={annotations}
            selectedId={selectedId}
            onSelect={(id) => { if (!draft) setSelectedId(id); }}
            draft={draft}
            onDraftPoint={addPoint}
            onDraftMove={movePoint}
            onAerialError={(r) => {
              setNotice(`${r}地図に戻しました。`);
              setMode("map");
            }}
          />
        )}

        {mode === "overview" && (
          <div>
            {loading && (
              <p role="status" className={`text-sm text-ink-sub text-center ${data ? "py-2" : "py-8"}`}>
                {data ? "見取り図を更新中…" : "見取り図を生成中…"}
                <br />
                混雑時は、最大1分ほどかかります。待つ間に「地図」「航空写真」タブへ切り替えられます。
              </p>
            )}
            {error && (
              <div className="py-4 space-y-2">
                <p className="text-sm font-bold text-alert-text">{error}</p>
                <button type="button" onClick={() => loadOverview(tooLarge ? 150 : 250, !!data)}
                  className="sb-btn-primary">
                  {tooLarge ? "範囲を150mに縮めて再試行" : "再試行"}
                </button>
              </div>
            )}
            {data && (
              <>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-sm text-ink-sub">
                    {data.fetchedAt ? `取得日: ${new Date(data.fetchedAt).toLocaleDateString("ja-JP")}` : ""}
                  </span>
                  <button type="button" disabled={loading} onClick={() => loadOverview(data.radius, true)}
                    className="sb-btn disabled:opacity-50">
                    更新
                  </button>
                </div>
                {(data.stale || data.refreshFailed) && (
                  <p className="sb-card-alert text-sm font-bold p-3 mb-2">
                    <span aria-hidden="true">▲ </span>
                    {data.stale
                      ? "古い情報です。最新の地図データを取得できなかったため、以前に取得した見取り図を表示しています。"
                      : "更新できなかったため、前回取得した見取り図を表示しています。"}
                  </p>
                )}
                {data.sparse && (
                  <p className="sb-card-alert text-sm font-bold p-3 mb-2">
                    <span aria-hidden="true">▲ </span>
                    この地域は地図データが乏しく、見取り図の情報が十分ではありません。「航空写真」タブで周辺をご確認ください。
                  </p>
                )}
                {data.partial && (
                  <p className="sb-card-alert text-sm font-bold p-3 mb-2">
                    <span aria-hidden="true">▲ </span>
                    建物や道路が多い地域のため、一部のデータが欠けている可能性があります。「航空写真」タブも併せてご確認ください。
                  </p>
                )}
                <OverviewCanvas center={data.center} radius={data.radius} geojson={data.geojson}
                  annotations={annotations} selectedId={selectedId} onSelect={setSelectedId} />
                <p className="text-sm text-ink-sub mt-2">
                  OpenStreetMap のデータに基づく概略図です。実際と異なる場合があります。電源・回線の情報は含みません。
                </p>
                <p className="text-sm text-ink-sub">© OpenStreetMap contributors</p>
              </>
            )}
          </div>
        )}

        {annReady && (selected || draft || editMode || message) && (
          <div className="sticky bottom-0 z-[1001] -mx-[var(--sb-modal-pad)] -mb-[var(--sb-modal-pad)] px-[var(--sb-modal-pad)] py-[var(--sb-modal-pad)] bg-paper border-t border-ink shadow-float">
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
              onEdit={(a) => {
                setSelectedId(null);
                setDraft({ id: a.id, kind: a.kind, shape: a.shape, points: a.points, label: a.label, note: a.note });
              }}
              onDelete={(a) => {
                if (window.confirm("この描き込みを削除しますか?(元に戻せません)"))
                  run(async () => { await deleteAnnotation(a.id); setSelectedId(null); });
              }}
              onClose={() => setSelectedId(null)}
            />
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
