"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "./AuthProvider";
import { deleteAnnotationsForPin } from "@/lib/siteAnnotations";
import { deletePin, type Pin, type PinDrawing, type PinExif } from "@/lib/pins";
import { APP_MODE } from "@/lib/config";
import { StorageFileLink, StorageImage } from "./StorageFile";
import SpotRecordsTab from "./spot/SpotRecordsTab";
import ConfirmDialog from "./ConfirmDialog";
const SitePreviewSheet = dynamic(() => import("./SitePreview/SitePreviewSheet"), { ssr: false });
import Toast, { type ToastState } from "./Toast";

function PhotoGrid({ paths, alt }: { paths: string[]; alt: string }) {
  if (paths.length === 0) return null;
  return (
    <div className="grid grid-cols-2 gap-2 mt-2">
      {paths.map((path) => (
        <StorageImage
          key={path}
          path={path}
          alt={alt}
          className="rounded-card border border-rule object-cover w-full h-[var(--sb-thumb-h)]"
        />
      ))}
    </div>
  );
}

function Field({
  label,
  value,
  photoPaths,
  alt,
}: {
  label: string;
  value?: string;
  photoPaths?: string[];
  alt: string;
}) {
  if (!value && (!photoPaths || photoPaths.length === 0)) return null;
  return (
    <div>
      <p className="text-sm font-bold text-ink-sub">{label}</p>
      {value && <p className="whitespace-pre-wrap">{value}</p>}
      {photoPaths && <PhotoGrid paths={photoPaths} alt={alt} />}
    </div>
  );
}

// 撮影機材・撮影条件(EXIF)の表示枠。photoモード専用。
// 現時点では自動抽出機能はなく、値が入っていれば表示し、なければ空状態を出す
// (将来、画像アップロード時のEXIF自動読み取りに対応する想定のプレースホルダー)。
function ExifSection({ exif }: { exif?: PinExif }) {
  const hasAny =
    !!exif &&
    (exif.camera || exif.lens || exif.fNumber !== undefined || exif.iso !== undefined || exif.exposureTime || exif.shotAt);

  return (
    <div className="border-t border-gray-100 pt-4">
      <p className="text-xs text-gray-500 mb-2">撮影情報(EXIF)</p>
      {hasAny && exif ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm text-gray-700">
          {exif.camera && (
            <>
              <dt className="text-gray-400">カメラ</dt>
              <dd>{exif.camera}</dd>
            </>
          )}
          {exif.lens && (
            <>
              <dt className="text-gray-400">レンズ</dt>
              <dd>{exif.lens}</dd>
            </>
          )}
          {exif.fNumber !== undefined && (
            <>
              <dt className="text-gray-400">F値</dt>
              <dd>F{exif.fNumber}</dd>
            </>
          )}
          {exif.iso !== undefined && (
            <>
              <dt className="text-gray-400">ISO</dt>
              <dd>{exif.iso}</dd>
            </>
          )}
          {exif.exposureTime && (
            <>
              <dt className="text-gray-400">シャッター速度</dt>
              <dd>{exif.exposureTime}</dd>
            </>
          )}
          {exif.shotAt && (
            <>
              <dt className="text-gray-400">撮影日時</dt>
              <dd>{exif.shotAt.toDate().toLocaleString("ja-JP")}</dd>
            </>
          )}
        </dl>
      ) : (
        <p className="text-sm text-gray-400">
          カメラ・レンズ・F値・ISO・撮影時間帯などのEXIF情報は未登録です
        </p>
      )}
    </div>
  );
}

// 「基本情報・注意事項」タブの中身。旧仕様の固定フィールド(parkingInfo等)は
// PinForm.tsx(現在の入力画面)が実際に使い続けている項目のため、
// 中身が空でない限りそのまま表示を継続する(空項目はFieldコンポーネント側で
// 自動的に非表示になるため、レイアウト崩れは発生しない)。
//
// photoモード時は、放送・報道クルー向け項目(駐車場所/伝送状況等)を出さず、
// 写真を大きく見せた上で「説明」(hazards)「撮影アドバイス」(shootingSpots)と
// EXIF情報欄のみを表示する、フォトスポット共有アプリ向けのレイアウトにする。
function BasicInfoTab({ pin, isPhotoMode }: { pin: Pin; isPhotoMode: boolean }) {
  if (isPhotoMode) {
    return (
      <div className="space-y-5">
        {pin.photoUrls && pin.photoUrls.length > 0 ? (
          <div className="space-y-3">
            {pin.photoUrls.map((url) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={url}
                src={url}
                alt={pin.name}
                className="w-full rounded-xl border border-gray-200 object-cover max-h-[32rem]"
              />
            ))}
          </div>
        ) : (
          <p className="text-sm text-gray-400">まだ写真が登録されていません</p>
        )}

        {pin.hazards && (
          <div>
            <p className="text-xs text-gray-500 mb-1">説明</p>
            <p className="whitespace-pre-wrap">{pin.hazards}</p>
          </div>
        )}

        {pin.shootingSpots && (
          <div>
            <p className="text-xs text-gray-500 mb-1">撮影アドバイス</p>
            <p className="whitespace-pre-wrap">{pin.shootingSpots}</p>
          </div>
        )}

        <ExifSection exif={pin.exif} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {(pin.hazards || (pin.hazardPhotoPaths?.length ?? 0) > 0) && (
        <div className="sb-card-alert p-[var(--sb-card-pad)]">
          <h2 className="font-display text-lg font-bold">
            <span aria-hidden="true">▲ </span>危険箇所・注意事項
          </h2>
          {pin.hazards && <p className="mt-2 whitespace-pre-wrap break-words">{pin.hazards}</p>}
          {pin.hazardPhotoPaths && <PhotoGrid paths={pin.hazardPhotoPaths} alt={`${pin.name} 危険箇所`} />}
        </div>
      )}

      {(pin.photoPaths?.length ?? 0) > 0 && (
        <div>
          <h2 className="font-display text-lg font-bold">現場全体の写真</h2>
          <PhotoGrid paths={pin.photoPaths ?? []} alt={pin.name} />
        </div>
      )}

      <Field
        label="駐車場所"
        value={pin.parkingInfo}
        photoPaths={pin.parkingPhotoPaths}
        alt={`${pin.name} 駐車場所`}
      />
      <Field
        label="撮影ポイント"
        value={pin.shootingSpots}
        photoPaths={pin.shootingPhotoPaths}
        alt={`${pin.name} 撮影ポイント`}
      />
      <Field label="携帯回線(IP伝送)の状況" value={pin.ipTransmissionInfo} alt={pin.name} />
      <Field label="FPU伝送の状況" value={pin.fpuInfo} alt={pin.name} />
      {pin.signalInfo && (
        <Field label="電波状況(旧項目)" value={pin.signalInfo} alt={pin.name} />
      )}

      {!pin.parkingInfo &&
        !pin.shootingSpots &&
        !pin.ipTransmissionInfo &&
        !pin.fpuInfo &&
        !pin.hazards &&
        !pin.photoPaths?.length && (
          <p className="text-[length:var(--sb-text-ui)] text-ink-sub">まだ基本情報が登録されていません</p>
        )}

      {APP_MODE === "pro" && <AiSummarySection pin={pin} />}
    </div>
  );
}

// 出動記録からAIがまとめた内容。手入力の欄とは別に保存されているため、AIによる要約と分かる形で表示する。
function AiSummarySection({ pin }: { pin: Pin }) {
  const summary = pin.aiProposal?.content?.pinSummary;
  if (!summary) return null;
  const items = [
    ["駐車場所", summary.parkingInfo],
    ["撮影ポイント", summary.shootingSpots],
    ["携帯回線(IP伝送)の状況", summary.ipTransmissionInfo],
    ["FPU伝送の状況", summary.fpuInfo],
    ["危険箇所・注意事項", summary.hazards],
  ].filter(([, value]) => value);
  if (items.length === 0) return null;
  return (
    <section className="rounded-lg border border-dashed border-chip-line p-[var(--sb-card-pad)]">
      <h2 className="font-display text-lg font-bold">AIによる要約</h2>
      <p className="text-sm text-ink-sub">出動記録から自動作成した内容です。未確認のため、原本もご確認ください。</p>
      {items.map(([label, value]) => (
        <div key={label} className="mt-2">
          <p className="text-sm font-bold text-ink-sub">{label}</p>
          <p className="whitespace-pre-wrap break-words">{value}</p>
        </div>
      ))}
    </section>
  );
}

// 「図面管理」タブの中身。「最新図面(最新版)」を大きく表示し、それ以外は
// 「過去の図面履歴」としてアップロード日時・アップロード者付きで一覧表示する。
function DrawingsTab({ drawings }: { drawings?: PinDrawing[] }) {
  // パスを持たない旧データは表示しない
  const stored = (drawings ?? []).filter((d) => d.path);
  if (stored.length === 0) {
    return <p className="text-sm text-gray-400">図面はまだ登録されていません</p>;
  }

  const sorted = [...stored].sort(
    (a, b) => b.uploadedAt.toMillis() - a.uploadedAt.toMillis()
  );
  const latest = sorted.find((d) => d.isLatest) ?? sorted[0];
  const history = sorted.filter((d) => d.id !== latest.id);
  const isPdf = latest.fileName.toLowerCase().endsWith(".pdf");

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-xs font-medium text-gray-600">最新図面(最新版)</p>
        {isPdf ? (
          <StorageFileLink
            path={latest.path}
            className="w-full flex items-center justify-between gap-2 text-sm bg-blue-50 border border-blue-100 rounded-lg px-3 py-3 hover:bg-blue-100 transition-colors"
          >
            <span className="truncate">📄 {latest.fileName}</span>
            <span className="text-[11px] text-blue-600 flex-shrink-0">開く / ダウンロード</span>
          </StorageFileLink>
        ) : (
          <StorageFileLink path={latest.path} className="block w-full">
            <StorageImage
              path={latest.path}
              alt={latest.fileName}
              className="rounded-lg border border-gray-200 w-full max-h-96 object-contain bg-gray-50"
            />
          </StorageFileLink>
        )}
        <p className="text-[11px] text-gray-400">
          {latest.uploadedAt.toDate().toLocaleString("ja-JP")} / {latest.uploadedBy}
        </p>
      </div>

      {history.length > 0 && (
        <div>
          <p className="text-xs font-medium text-gray-600 mb-1.5">過去の図面履歴</p>
          <ul className="space-y-1.5">
            {history.map((d) => (
              <li key={d.id}>
                <StorageFileLink
                  path={d.path}
                  className="w-full flex items-center justify-between gap-2 text-xs bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 hover:bg-gray-100 transition-colors"
                >
                  <span className="truncate">{d.fileName}</span>
                  <span className="text-gray-400 flex-shrink-0">
                    {d.uploadedAt.toDate().toLocaleDateString("ja-JP")} / {d.uploadedBy}
                  </span>
                </StorageFileLink>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// 固定タブ(基本情報・図面管理)のid。customFieldsから動的に増えるタブは
// `field:${項目名}` という文字列で表す(SiteRecordForm.tsxの動的タブと同じ方式)。
const SiteRecords =
  process.env.NEXT_PUBLIC_APP_MODE !== "photo" && process.env.NEXT_PUBLIC_APP_MODE !== "walk"
    ? dynamic(() => import("@/components/records/SiteRecords"), { ssr: false })
    : null;
const SiteStatsBadges =
  process.env.NEXT_PUBLIC_APP_MODE !== "photo" && process.env.NEXT_PUBLIC_APP_MODE !== "walk"
    ? dynamic(() => import("@/components/records/SiteStatsBadges"), { ssr: false })
    : null;

type FixedTab = "basic" | "visits" | "drawings" | "records";
const DYNAMIC_FIELD_PREFIX = "field:";

// pro のタブに出す短い名前。正式名称は title と aria-label に残す。
const SHORT_TAB_LABELS: Record<string, string> = {
  "基本情報・注意事項": "基本・注意",
  "図面管理": "図面",
  "報告書・対応履歴": "報告書",
  "搬入・駐車場": "搬入・駐車",
  "電源・設備": "電源",
  "周辺環境": "周辺",
};

const FIXED_TABS: { id: FixedTab; label: string }[] = [
  { id: "basic", label: "基本情報・注意事項" },
  { id: "visits", label: "訪問記録" },
  { id: "drawings", label: "図面管理" },
  { id: "records", label: "報告書・対応履歴" },
];

type Props = {
  pin: Pin;
  // 地図画面のピン選択パネルなど、埋め込み表示として使う場合に指定する。
  // 未指定時(=/pin/[pinId]の単独ページ)はルーター遷移で代用する。
  onClose?: () => void;
  onDeleted?: () => void;
};

export default function PinDetail({ pin, onClose, onDeleted }: Props) {
  const router = useRouter();
  const recordedAt = pin.recordedAt?.toDate?.();
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);
  const [tab, setTab] = useState<string>("basic");
  const [previewOpen, setPreviewOpen] = useState(false);
  const { user, profile } = useAuth();

  const isPhotoMode = APP_MODE === "photo";
  const customFields = pin.customFields ?? [];
  // photoモードでは「図面管理」タブを出さない(フォトスポット共有アプリに図面管理は不要なため)
  const fixedTabs = isPhotoMode ? FIXED_TABS.filter((t) => t.id === "basic") : FIXED_TABS;

  async function handleDelete() {
    setDeleting(true);
    try {
      // 描き込みの後始末はピン削除より先に(削除後は親ピンの確認ができず権限判定が通らないため)。ベストエフォート。
      if (APP_MODE === "pro" && user && profile && pin.organizationId) {
        await deleteAnnotationsForPin(
          pin.id,
          { organizationId: pin.organizationId, category: pin.category, isAdmin: profile.accessLevel === "admin" },
          { uid: user.uid }
        );
      }
      await deletePin(pin.id);
      if (onDeleted) {
        onDeleted();
      } else {
        router.push("/");
      }
    } catch (err) {
      console.error(err);
      setDeleting(false);
      setDeleteConfirmOpen(false);
      setToast({ type: "error", message: "削除に失敗しました" });
    }
  }

  return (
    <div className={`max-w-4xl mx-auto p-4 sm:p-5 space-y-[var(--sb-panel-gap)] text-ink ${isPhotoMode ? "" : "sb-detail"}`}>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      <ConfirmDialog
        open={deleteConfirmOpen}
        title="この現場情報を削除しますか?"
        summary={[{ label: "現場名", value: pin.name }]}
        confirmLabel="削除する"
        submitting={deleting}
        onCancel={() => setDeleteConfirmOpen(false)}
        onConfirm={handleDelete}
      />

      {APP_MODE === "pro" && previewOpen && (
        <SitePreviewSheet lat={pin.lat} lng={pin.lng} name={pin.name} pinId={pin.id}
          organizationId={pin.organizationId} category={pin.category} onClose={() => setPreviewOpen(false)} />
      )}

      <div className="flex items-start gap-3">
        {isPhotoMode ? (
          // photoモードでは管理IDを出さず、タイトルと住所を前面に出す
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-[length:var(--sb-text-heading)] font-extrabold leading-tight break-words">{pin.name}</h1>
            <p className="mt-1 text-base break-words">{pin.address}</p>
            {recordedAt && (
              <p className="mt-1 text-sm text-ink-sub">最終更新: {recordedAt.toLocaleDateString("ja-JP")}</p>
            )}
          </div>
        ) : (
          <div className="min-w-0 flex-1">
            <h1 title={pin.name} className="sb-detail-name font-display font-extrabold leading-tight break-words">{pin.name}</h1>
            <p className="sb-detail-meta mt-1 break-words">{pin.address}</p>
            {(pin.referenceId || recordedAt) && (
              <p className="sb-detail-meta text-ink-sub break-all">
                {[pin.referenceId && `ID: ${pin.referenceId}`, recordedAt && `最終更新: ${recordedAt.toLocaleDateString("ja-JP")}`]
                  .filter(Boolean)
                  .join(" ・ ")}
              </p>
            )}
          </div>
        )}
        {onClose && (
          <button onClick={onClose} className="sb-icon-btn" aria-label="閉じる" title="閉じる">
            ✕
          </button>
        )}
      </div>

      {SiteStatsBadges && !isPhotoMode && <SiteStatsBadges siteId={pin.id} />}

      <div className="sb-detail-actions flex flex-wrap items-center gap-2">
        {APP_MODE === "pro" && (
          <button onClick={() => setPreviewOpen(true)} className="sb-btn-primary flex-1">
            事前確認
          </button>
        )}
        <Link href={`/pin/${pin.id}/edit`} className="sb-btn">
          編集
        </Link>
        {/* pro の場所の削除は管理者だけ(firestore.rules と同じ) */}
        {(APP_MODE !== "pro" || profile?.accessLevel === "admin") && (
          <button onClick={() => setDeleteConfirmOpen(true)} className="sb-btn-quiet">
            削除
          </button>
        )}
      </div>

      {/* タブ。pro は折り返して全部表示する。photo は従来どおり横スクロール(右端のフェードで続きを示す)。
          基本情報・図面管理は固定タブ、customFieldsの各項目は動的タブ。 */}
      <div className={isPhotoMode ? "relative" : "sb-detail-tabs"}>
        <div role="tablist" className={isPhotoMode ? "flex gap-2 overflow-x-auto py-1 pl-0.5 pr-12" : "flex flex-wrap gap-1.5"}>
          {[
            ...fixedTabs,
            ...customFields.map((f) => ({ id: `${DYNAMIC_FIELD_PREFIX}${f.key}`, label: f.key })),
          ].map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                title={t.label}
                aria-label={isPhotoMode ? undefined : t.label}
                // 長い独自項目名でもはみ出さないよう、pro は幅の上限と文字の折り返しを許す
                className={isPhotoMode ? "sb-tab" : "sb-tab max-w-full !whitespace-normal break-all"}
              >
                {isPhotoMode ? t.label : SHORT_TAB_LABELS[t.label] ?? t.label}
              </button>
          ))}
        </div>
        {isPhotoMode && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-paper to-transparent" />
        )}
      </div>

      <div className="min-w-0">
          {tab === "basic" && <BasicInfoTab pin={pin} isPhotoMode={isPhotoMode} />}
          {tab === "visits" && SiteRecords && !isPhotoMode && <SiteRecords key={pin.id} pin={pin} />}
          {tab === "drawings" && <DrawingsTab drawings={pin.drawings} />}
          {tab === "records" && !isPhotoMode && <SpotRecordsTab pin={pin} />}
          {tab.startsWith(DYNAMIC_FIELD_PREFIX) &&
            (() => {
              const key = tab.slice(DYNAMIC_FIELD_PREFIX.length);
              const field = customFields.find((f) => f.key === key);
              if (!field) return null;
              return (
                <div>
                  <p className="text-sm font-bold text-ink-sub mb-1">{field.key}</p>
                  <p className="whitespace-pre-wrap break-words">{field.value}</p>
                </div>
              );
            })()}
      </div>
    </div>
  );
}
