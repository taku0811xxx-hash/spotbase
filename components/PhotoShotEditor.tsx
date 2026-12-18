"use client";

// 投稿フォームの「撮影ポイント(任意)」。EXIF から自動入力した値を、投稿者が確認・修正してから保存する。
//  - 自動で入れた項目には「自動」を出す(手で直すと消える)
//  - 撮影位置: EXIF の GPS が初期値。無ければ地図をタップしてピンを置く。ピンはドラッグで直せる
//  - 向き: EXIF の方向、無ければスポットの方向が初期値。扇形の取っ手(または下のスライダー)で直す
//  - 画角は入力させない。35mm換算の焦点距離から計算して表示する
//  - 「この内容にする」を押した値だけが保存される。「使わない」で、すべて破棄する
import dynamic from "next/dynamic";
import { useState } from "react";
import { compassLabel, fovFromFocal35, SHOT_NOTE_MAX, bearingToSpot, type ShotAuto, type ShotDraft } from "@/lib/photoShot";

const PhotoShotMap = dynamic(() => import("@/components/spot/PhotoShotMap"), {
  ssr: false,
  loading: () => <div className="h-56 rounded-photo-control bg-photo-surface-sub" />,
});

type Props = {
  spot: { lat: number; lng: number };
  initial: ShotDraft;
  // 「自動」の印を出すかの比較の基準(省略時は initial)。確定済みの内容を編集し直すとき、写真から読んだ値を渡す
  autoBaseline?: ShotDraft;
  auto: ShotAuto;
  onConfirm: (draft: ShotDraft) => void;
  onSkip: () => void;
};

function AutoBadge() {
  return (
    <span className="ml-1.5 text-photo-caption font-semibold px-1.5 py-0.5 rounded-photo-pill bg-photo-accent/15 text-photo-accent border border-photo-accent-line align-middle">
      自動
    </span>
  );
}

export default function PhotoShotEditor({ spot, initial, autoBaseline, auto, onConfirm, onSkip }: Props) {
  const base = autoBaseline ?? initial;
  const [d, setD] = useState<ShotDraft>(initial);
  const set = <K extends keyof ShotDraft>(k: K, v: ShotDraft[K]) => setD((prev) => ({ ...prev, [k]: v }));

  const fov = fovFromFocal35(Number(d.focalLength35mm));
  const posAuto = auto.position && d.position?.lat === base.position?.lat && d.position?.lng === base.position?.lng;
  const bearingAuto = auto.bearing !== null && d.bearing === base.bearing;
  const textField = (key: "focalLengthMm" | "focalLength35mm" | "aperture" | "shutter" | "iso", label: string, unit: string, inputMode: "decimal" | "numeric" | "text") => (
    <label className="block">
      <span className="text-xs font-semibold text-photo-body">
        {label}
        {auto[key] && d[key] === base[key] && d[key] !== "" && <AutoBadge />}
      </span>
      <div className="mt-1 flex items-center gap-1">
        <input
          type="text"
          inputMode={inputMode}
          value={d[key]}
          onChange={(e) => set(key, e.target.value)}
          className="w-full min-h-11 border border-photo-line-strong rounded-photo-control px-3 tabular-nums"
        />
        {unit && <span className="text-xs text-photo-muted flex-shrink-0">{unit}</span>}
      </div>
    </label>
  );

  return (
    <div className="space-y-4 rounded-photo-card border border-photo-accent-line bg-photo-surface-sub p-4">
      <div>
        <h4 className="text-sm font-bold text-photo-heading">撮影ポイントを確認</h4>
        <p className="text-xs text-photo-muted mt-1">
          写真から読み取れた値を入れています。違うところは直してください。「自動」は、写真から入れた値です。
        </p>
      </div>

      {/* 撮影位置と向き */}
      <div>
        <p className="text-xs font-semibold text-photo-body mb-1">
          撮影した場所と向き
          {posAuto && <AutoBadge />}
        </p>
        <PhotoShotMap
          spot={spot}
          position={d.position}
          bearing={d.bearing}
          fovDeg={fov ?? null}
          editable
          onPositionChange={(p) =>
            setD((prev) => ({
              ...prev,
              position: p,
              // 向きが未設定なら、新しい撮影位置からスポットへの方向を初期値にする
              bearing: prev.bearing ?? bearingToSpot(p, spot),
            }))
          }
          onBearingChange={(deg) => set("bearing", deg)}
        />
        <p className="text-xs text-photo-faint mt-1">
          {d.position
            ? "四角いピンが撮影した場所です。ドラッグで動かせます。丸い取っ手で向きを回せます。"
            : "地図をタップして、撮影した場所にピンを置いてください(あとで動かせます)。"}
        </p>
      </div>

      {d.position && (
        <div>
          {d.bearing === null ? (
            <button
              type="button"
              onClick={() => set("bearing", bearingToSpot(d.position, spot) ?? 0)}
              className="min-h-11 px-4 rounded-photo-control border border-photo-line-strong text-sm text-photo-body"
            >
              向きを指定する
            </button>
          ) : (
            <label className="block">
              <span className="text-xs font-semibold text-photo-body">
                向き: {compassLabel(d.bearing)}({d.bearing}°)
                {bearingAuto && <AutoBadge />}
                {bearingAuto && auto.bearingFromMagnetic && (
                  <span className="ml-1 text-photo-caption text-photo-muted">磁北から補正</span>
                )}
              </span>
              <input
                type="range"
                min={0}
                max={359}
                step={1}
                value={d.bearing}
                onChange={(e) => set("bearing", Number(e.target.value))}
                className="w-full min-h-11 accent-[#f2a33a]"
                aria-label="撮影の向き"
              />
              <span className="text-photo-caption text-photo-faint">
                {auto.bearing === "exif" && bearingAuto
                  ? "写真の方位から入れました"
                  : auto.bearing === "spot" && bearingAuto
                    ? "撮影した場所からスポットの方向を入れました"
                    : "北が 0°、時計回りです"}
              </span>
            </label>
          )}
        </div>
      )}

      {/* 焦点距離・画角・撮影設定 */}
      <div className="grid grid-cols-2 gap-3">
        {textField("focalLengthMm", "焦点距離", "mm", "decimal")}
        {textField("focalLength35mm", "35mm換算", "mm", "decimal")}
        {textField("aperture", "絞り F", "", "decimal")}
        {textField("shutter", "シャッター", "秒", "text")}
        {textField("iso", "ISO", "", "numeric")}
      </div>
      <p className="text-xs text-photo-muted" aria-live="polite">
        {fov !== undefined
          ? `水平画角 約${fov}°(35mm換算 ${d.focalLength35mm}mm から計算)`
          : d.focalLengthMm
            ? `焦点距離 ${d.focalLengthMm}mm(35mm換算が分からないため、画角は表示しません)`
            : "35mm換算の焦点距離がわかると、地図に写る範囲(画角)を表示できます"}
      </p>

      <label className="block">
        <span className="text-xs font-semibold text-photo-body">立ち位置のメモ(任意)</span>
        <textarea
          value={d.note}
          maxLength={SHOT_NOTE_MAX}
          rows={2}
          onChange={(e) => set("note", e.target.value)}
          placeholder="例: 橋の北側の歩道から、柵に寄って撮影"
          className="mt-1 w-full border border-photo-line-strong rounded-photo-control px-3 py-2"
        />
        <span className="text-photo-caption text-photo-faint">
          {d.note.length}/{SHOT_NOTE_MAX}
        </span>
      </label>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onConfirm(d)}
          className="flex-1 min-h-12 rounded-photo-control photo-gradient-accent text-photo-on-amber font-bold"
        >
          この内容にする
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="min-h-12 px-4 rounded-photo-control border border-photo-line-strong text-photo-body text-sm"
        >
          使わない
        </button>
      </div>
    </div>
  );
}
