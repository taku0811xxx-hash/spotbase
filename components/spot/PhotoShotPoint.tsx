"use client";

// 「ここトレ！」スポット詳細: 撮影ポイント(同じように撮るための情報)。
//  shot があれば、ミニ地図(スポット・撮影位置・画角の扇形)と、焦点距離・画角・向き・立ち位置のメモを出す。
//  shot が無ければセクションごと隠す。ただし投稿者本人には「撮影ポイントを追加」を出す。
import dynamic from "next/dynamic";
import { useState } from "react";
import { Camera } from "lucide-react";
import PhotoShotEditor from "@/components/PhotoShotEditor";
import PhotoModal from "@/components/PhotoModal";
import { updatePhotoSpotShot } from "@/lib/photoSpots";
import { compassLabel, draftFromExif, draftToShot, fovFromFocal35, sanitizeShot, type ShotDraft } from "@/lib/photoShot";
import type { PhotoSpot } from "@/lib/types/photoSpot";

const PhotoShotMap = dynamic(() => import("@/components/spot/PhotoShotMap"), {
  ssr: false,
  loading: () => <div className="h-48 rounded-photo-control bg-photo-surface-sub" />,
});

export default function PhotoShotPoint({ spot, isOwner }: { spot: PhotoSpot; isOwner: boolean }) {
  const [saved, setSaved] = useState<{ id: string; shot: ReturnType<typeof sanitizeShot> } | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // 追加直後は、保存した値を使う(一覧の再取得を待たない)
  const shot = saved && saved.id === spot.id ? saved.shot : sanitizeShot(spot.shot);

  async function save(draft: ShotDraft) {
    setError("");
    const next = draftToShot(draft);
    try {
      const stored = await updatePhotoSpotShot(spot, next ?? null);
      setSaved({ id: spot.id, shot: stored });
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存できませんでした。時間をおいてもう一度お試しください。");
    }
  }

  // 撮影ポイントを削除する(shot フィールドを消す)。削除後は「撮影ポイントを追加」の導線に戻る
  async function remove() {
    setDeleting(true);
    setError("");
    try {
      await updatePhotoSpotShot(spot, null);
      setSaved({ id: spot.id, shot: undefined });
      setConfirmDelete(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "削除できませんでした。時間をおいてもう一度お試しください。");
    } finally {
      setDeleting(false);
    }
  }

  if (editing) {
    // 既存の投稿には写真の EXIF が残っていないので、保存済みの撮影設定だけを初期値にする
    const seed = draftFromExif(
      {
        fNumber: spot.exif?.fNumber,
        exposureTime: spot.exif?.exposureTime,
        iso: spot.exif?.iso,
        focalLengthMm: spot.exif?.focalLength ? parseFloat(spot.exif.focalLength) || undefined : undefined,
        ...(shot ?? {}),
        position: shot?.position,
        bearing: shot?.bearing,
      },
      { lat: spot.lat, lng: spot.lng }
    );
    return (
      <section className="flex-shrink-0 space-y-2" aria-label="撮影ポイントを追加">
        <PhotoShotEditor
          spot={{ lat: spot.lat, lng: spot.lng }}
          initial={shot ? { ...seed.draft, note: shot.note ?? "" } : seed.draft}
          auto={{ ...seed.auto, position: false, bearing: null, bearingFromMagnetic: false }}
          onConfirm={save}
          onSkip={() => setEditing(false)}
        />
        {error && <p className="text-sm text-photo-danger">{error}</p>}
      </section>
    );
  }

  if (!shot) {
    if (!isOwner) return null;
    return (
      <section className="bg-photo-surface rounded-photo-card border border-photo-line p-4 flex-shrink-0" aria-label="撮影ポイント">
        <h3 className="text-sm font-semibold text-photo-body flex items-center gap-1.5">
          <Camera size={16} className="text-photo-accent" /> 撮影ポイント
        </h3>
        <p className="text-xs text-photo-muted mt-1">どこから・どの向き・何mmで撮ったかを残すと、ほかの人が同じように撮れます。</p>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="mt-2 min-h-11 px-4 rounded-photo-control border border-photo-accent-line text-photo-accent text-sm font-semibold"
        >
          撮影ポイントを追加
        </button>
      </section>
    );
  }

  const fov = shot.fovHorizontalDeg ?? fovFromFocal35(shot.focalLength35mm);
  const settings = [
    shot.aperture !== undefined ? `F${shot.aperture}` : null,
    shot.shutter ? `${shot.shutter}` : null,
    shot.iso !== undefined ? `ISO ${shot.iso}` : null,
  ].filter(Boolean);

  return (
    <section className="bg-photo-surface rounded-photo-card border border-photo-line p-4 flex-shrink-0 space-y-3" aria-label="撮影ポイント">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-photo-body flex items-center gap-1.5">
          <Camera size={16} className="text-photo-accent" /> 撮影ポイント
        </h3>
        {isOwner && (
          <div className="flex items-center">
            <button type="button" onClick={() => setEditing(true)} className="min-h-11 px-2 text-xs font-semibold text-photo-accent">
              編集
            </button>
            <button type="button" onClick={() => setConfirmDelete(true)} className="min-h-11 px-2 text-xs font-semibold text-photo-danger-light">
              削除
            </button>
          </div>
        )}
      </div>

      {shot.position && (
        <PhotoShotMap
          spot={{ lat: spot.lat, lng: spot.lng }}
          position={shot.position}
          bearing={shot.bearing ?? null}
          fovDeg={fov ?? null}
          className="h-48"
        />
      )}
      {shot.position && (
        <p className="text-photo-caption text-photo-faint">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-photo-accent-solid align-middle mr-1" />スポット
          <span className="inline-block w-2.5 h-2.5 rounded-[3px] border-2 border-photo-accent-solid bg-photo-surface align-middle mx-1 ml-3" />
          撮影位置 ・ 扇形は写る範囲
        </p>
      )}

      <dl className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-photo-control bg-photo-surface-sub py-2">
          <dt className="text-photo-caption text-photo-faint">焦点距離</dt>
          <dd className="text-sm font-bold text-photo-heading tabular-nums">
            {shot.focalLength35mm !== undefined ? `${shot.focalLength35mm}mm` : shot.focalLengthMm !== undefined ? `${shot.focalLengthMm}mm` : "—"}
          </dd>
          {shot.focalLength35mm !== undefined && <dd className="text-photo-caption text-photo-faint">35mm換算</dd>}
        </div>
        <div className="rounded-photo-control bg-photo-surface-sub py-2">
          <dt className="text-photo-caption text-photo-faint">画角(水平)</dt>
          <dd className="text-sm font-bold text-photo-heading tabular-nums">{fov !== undefined ? `${fov}°` : "—"}</dd>
        </div>
        <div className="rounded-photo-control bg-photo-surface-sub py-2">
          <dt className="text-photo-caption text-photo-faint">向き</dt>
          <dd className="text-sm font-bold text-photo-heading">{shot.bearing !== undefined ? compassLabel(shot.bearing) : "—"}</dd>
          {shot.bearing !== undefined && <dd className="text-photo-caption text-photo-faint tabular-nums">{shot.bearing}°</dd>}
        </div>
      </dl>

      {settings.length > 0 && <p className="text-xs text-photo-muted tabular-nums">{settings.join(" / ")}</p>}
      {shot.note && <p className="text-sm text-photo-body bg-photo-surface-sub rounded-photo-control px-3 py-2">{shot.note}</p>}
      {error && <p className="text-sm text-photo-danger">{error}</p>}
      {confirmDelete && (
        <PhotoModal onClose={() => setConfirmDelete(false)} dismissible={!deleting} nested portal placement="sheet" overlayClassName="p-0 sm:p-4" panelClassName="p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]">
          <h4 className="text-base font-bold text-photo-ink">撮影ポイントを削除しますか?</h4>
          <p className="text-sm text-photo-muted mt-2">
            撮影位置・向き・焦点距離・メモを、この投稿から削除します。元に戻せません。あとで「撮影ポイントを追加」からもう一度入力できます。
          </p>
          <div className="mt-4 flex gap-2">
            <button type="button" disabled={deleting} onClick={() => setConfirmDelete(false)} className="flex-1 min-h-12 rounded-photo-control border border-photo-line-strong text-photo-body">
              キャンセル
            </button>
            <button type="button" disabled={deleting} onClick={remove} className="flex-1 min-h-12 rounded-photo-control bg-photo-danger text-white font-bold disabled:opacity-50">
              {deleting ? "削除中..." : "削除する"}
            </button>
          </div>
        </PhotoModal>
      )}
    </section>
  );
}
