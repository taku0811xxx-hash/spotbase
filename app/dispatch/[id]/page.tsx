"use client";

import { StorageImage } from "@/components/StorageFile";
import { authFetch } from "@/lib/authFetch";
import { useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import {
  deleteDispatchRecord,
  getDispatchRecord,
  type DispatchRecord,
} from "@/lib/dispatchRecords";
import PageHeader from "@/components/PageHeader";
import ConfirmDialog from "@/components/ConfirmDialog";
import Toast, { type ToastState } from "@/components/Toast";
import type { RecordDraft } from "@/components/records/RecordForm";
import { useRetired } from "@/lib/useRetired";
import { nameByName } from "@/lib/retiredModel";

// LeafletはSSR非対応なのでクライアント側のみで読み込む
const DispatchTrackMap = dynamic(() => import("@/components/DispatchTrackMap"), { ssr: false });
const RecordForm = dynamic(() => import("@/components/records/RecordForm"), { ssr: false });

export default function DispatchDetailPage() {
  const retired = useRetired();
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [record, setRecord] = useState<DispatchRecord | null | undefined>(undefined);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);
  const [generating, setGenerating] = useState(false);
  const [draft, setDraft] = useState<RecordDraft | null>(null);

  useEffect(() => {
    getDispatchRecord(params.id).then(setRecord);
  }, [params.id]);

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteDispatchRecord(params.id);
      router.push("/dispatch");
    } catch (err) {
      console.error(err);
      setDeleting(false);
      setDeleteConfirmOpen(false);
      setToast({ type: "error", message: "削除に失敗しました" });
    }
  }

  // この出動記録の本文からAIが共通項目を下書きし、記録フォームを開く。保存は本人がフォームで行う。
  // 座標はAIに送らない(フォームの地図の初期位置にだけ使う)。
  async function handleDraftRecord() {
    if (!record) return;
    setGenerating(true);
    const date = (record.createdAt?.toDate?.() ?? new Date()).toLocaleDateString("sv-SE");
    try {
      const res = await authFetch("/api/dispatch-record-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          locationName: record.locationName,
          address: record.address,
          incidentType: record.incidentType,
          title: record.title,
          summary: record.summary,
          siteInfo: record.siteInfo,
          parkingInfo: record.parkingInfo,
          shootingSpots: record.shootingSpots,
          ipTransmissionInfo: record.ipTransmissionInfo,
          fpuInfo: record.fpuInfo,
          hazards: record.hazards,
          notes: record.notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "error", message: data.error || "下書きの作成に失敗しました" });
        return;
      }
      setDraft({
        visitDate: date,
        common: data.common,
        placeName: record.locationName,
        address: record.address ?? "",
        position: record.lat != null && record.lng != null ? { lat: record.lat, lng: record.lng } : null,
      });
    } catch (err) {
      console.error(err);
      setToast({ type: "error", message: "下書きの作成に失敗しました" });
    } finally {
      setGenerating(false);
    }
  }

  if (record === undefined) {
    return (
      <div className="min-h-screen bg-gray-50">
        <PageHeader title="読み込み中..." backHref="/dispatch" backLabel="一覧に戻る" />
        <p className="p-4 text-sm text-gray-500">読み込み中...</p>
      </div>
    );
  }

  if (record === null) {
    return (
      <div className="min-h-screen bg-gray-50">
        <PageHeader title="見つかりません" backHref="/dispatch" backLabel="一覧に戻る" />
        <p className="p-4 text-sm text-gray-500">この出動記録は見つかりませんでした。</p>
      </div>
    );
  }

  const createdAt = record.createdAt?.toDate?.();

  return (
    <div className="min-h-screen bg-gray-50">
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      {draft && (
        <RecordForm
          draft={draft}
          onClose={() => setDraft(null)}
          onSaved={() => {
            setDraft(null);
            setToast({ type: "success", message: "現場記録を保存しました" });
          }}
        />
      )}
      <ConfirmDialog
        open={deleteConfirmOpen}
        title="この出動記録を削除しますか?"
        summary={[{ label: "場所名", value: record.locationName }]}
        confirmLabel="削除する"
        submitting={deleting}
        onCancel={() => setDeleteConfirmOpen(false)}
        onConfirm={handleDelete}
      />
      <PageHeader
        title={record.locationName}
        backHref="/dispatch"
        backLabel="一覧に戻る"
        action={
          <Link
            href={`/dispatch/${record.id}/report`}
            className="bg-blue-600 text-white text-sm font-medium rounded-lg px-4 py-2 shadow-sm hover:bg-blue-700 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] transition-all duration-150"
          >
            報告書を作成
          </Link>
        }
      />

      <div className="max-w-2xl mx-auto p-5 sm:p-10 space-y-5">
        <div className="bg-white rounded-xl border border-gray-200 p-6 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-bold text-gray-900 break-words whitespace-normal">{record.locationName}</h1>
            {record.address && (
              <p className="text-xs text-gray-500 mt-0.5 break-words whitespace-normal">{record.address}</p>
            )}
            {record.incidentType && (
              <p className="text-sm text-gray-600 mt-0.5 break-words whitespace-normal">{record.incidentType}</p>
            )}
            <p className="text-xs text-gray-500 mt-2">
              記録者: {nameByName(retired, record.recordedBy) || "不明"}
              {createdAt && ` / ${createdAt.toLocaleString("ja-JP")}`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 flex-shrink-0 w-full sm:w-auto justify-start sm:justify-end">
            <Link
              href={`/dispatch/${record.id}/edit`}
              className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 hover:bg-gray-50 hover:border-gray-400 transition-all duration-150"
            >
              編集
            </Link>
              <button
                onClick={handleDraftRecord}
                disabled={generating}
                className="flex items-center gap-1.5 text-sm border border-blue-200 text-blue-600 bg-blue-50 rounded-lg px-3 py-1.5 hover:bg-blue-100 hover:border-blue-300 transition-all duration-150 disabled:opacity-50 whitespace-normal sm:whitespace-nowrap"
              >
                {generating && (
                  <svg className="animate-spin flex-shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 0 1 8-8V0C5.4 0 0 5.4 0 12h4z" />
                  </svg>
                )}
                {generating ? "下書きを作成中..." : "現場記録を下書き"}
              </button>
            <button
              onClick={() => setDeleteConfirmOpen(true)}
              className="text-sm border border-red-200 text-red-600 rounded-lg px-3 py-1.5 hover:bg-red-50 hover:border-red-300 transition-all duration-150"
            >
              削除
            </button>
          </div>
        </div>


        {(record.title || record.summary || record.dispatcherName || record.siteManagerName || record.newsSummary) && (
          <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-3">
            <h2 className="font-semibold text-gray-900">出動サマリー</h2>
            {record.title && (
              <div>
                <p className="text-xs text-gray-500 font-medium">タイトル</p>
                <p className="text-sm text-gray-800 whitespace-pre-wrap">{record.title}</p>
              </div>
            )}
            {record.summary && (
              <div>
                <p className="text-xs text-gray-500 font-medium">概要</p>
                <p className="text-sm text-gray-800 whitespace-pre-wrap">{record.summary}</p>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {record.dispatcherName && (
                <div>
                  <p className="text-xs text-gray-500 font-medium">出動者</p>
                  <p className="text-sm text-gray-800">{record.dispatcherName}</p>
                </div>
              )}
              {record.siteManagerName && (
                <div>
                  <p className="text-xs text-gray-500 font-medium">現場管理者</p>
                  <p className="text-sm text-gray-800">{record.siteManagerName}</p>
                </div>
              )}
            </div>
            {record.newsSummary && (
              <div>
                <p className="text-xs text-gray-500 font-medium">関連ニュース</p>
                <p className="text-sm text-gray-800 whitespace-pre-wrap">{record.newsSummary}</p>
                {record.newsUrl && (
                  <a
                    href={record.newsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-blue-600 hover:underline break-all"
                  >
                    {record.newsUrl}
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {record.chatMessages && record.chatMessages.length > 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h2 className="font-semibold text-gray-900 mb-3">
              出動中チャットログ ({record.chatMessages.length}件)
            </h2>
            <div className="space-y-2 max-h-[400px] overflow-y-auto">
              {record.chatMessages.map((msg) => (
                <div key={msg.id} className="text-sm border-b border-gray-50 last:border-0 pb-2 last:pb-0">
                  <div className="flex items-baseline gap-2">
                    <span className="font-medium text-gray-800">{nameByName(retired, msg.sender)}</span>
                    <span className="text-xs text-gray-400">
                      {new Date(msg.timestamp).toLocaleString("ja-JP")}
                    </span>
                  </div>
                  <p className="text-gray-700 whitespace-pre-wrap">{msg.text}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {(record.siteInfo || record.parkingInfo || record.shootingSpots || record.ipTransmissionInfo || record.fpuInfo || record.hazards) && (
          <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
            <h2 className="font-semibold text-gray-900">現場情報</h2>

            {record.siteInfo && (
              <div>
                <p className="text-xs text-gray-500 font-medium">現場情報</p>
                <p className="text-sm text-gray-800 whitespace-pre-wrap">{record.siteInfo}</p>
                {record.sitePhotos && record.sitePhotos.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                    {record.sitePhotos.filter((p) => p.path).map((photo, i) => (
                      <div key={i}>
                        <StorageImage
                          path={photo.path}
                          alt={photo.caption || ""}
                          className="w-full h-20 object-cover rounded border border-gray-200"
                        />
                        {photo.caption && (
                          <p className="text-xs text-gray-500 mt-1">{photo.caption}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {record.parkingInfo && (
              <div>
                <p className="text-xs text-gray-500 font-medium">駐車場所</p>
                <p className="text-sm text-gray-800 whitespace-pre-wrap">{record.parkingInfo}</p>
                {record.parkingPhotos && record.parkingPhotos.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                    {record.parkingPhotos.filter((p) => p.path).map((photo, i) => (
                      <div key={i}>
                        <StorageImage
                          path={photo.path}
                          alt={photo.caption || ""}
                          className="w-full h-20 object-cover rounded border border-gray-200"
                        />
                        {photo.caption && (
                          <p className="text-xs text-gray-500 mt-1">{photo.caption}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {record.shootingSpots && (
              <div>
                <p className="text-xs text-gray-500 font-medium">撮影ポイント</p>
                <p className="text-sm text-gray-800 whitespace-pre-wrap">{record.shootingSpots}</p>
                {record.shootingPhotos && record.shootingPhotos.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                    {record.shootingPhotos.filter((p) => p.path).map((photo, i) => (
                      <div key={i}>
                        <StorageImage
                          path={photo.path}
                          alt={photo.caption || ""}
                          className="w-full h-20 object-cover rounded border border-gray-200"
                        />
                        {photo.caption && (
                          <p className="text-xs text-gray-500 mt-1">{photo.caption}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {record.ipTransmissionInfo && (
              <div>
                <p className="text-xs text-gray-500 font-medium">携帯回線(IP伝送)の状況</p>
                <p className="text-sm text-gray-800 whitespace-pre-wrap">{record.ipTransmissionInfo}</p>
                {record.ipTransmissionPhotos && record.ipTransmissionPhotos.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                    {record.ipTransmissionPhotos.filter((p) => p.path).map((photo, i) => (
                      <div key={i}>
                        <StorageImage
                          path={photo.path}
                          alt={photo.caption || ""}
                          className="w-full h-20 object-cover rounded border border-gray-200"
                        />
                        {photo.caption && (
                          <p className="text-xs text-gray-500 mt-1">{photo.caption}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {record.fpuInfo && (
              <div>
                <p className="text-xs text-gray-500 font-medium">FPU伝送の状況</p>
                <p className="text-sm text-gray-800 whitespace-pre-wrap">{record.fpuInfo}</p>
                {record.fpuPhotos && record.fpuPhotos.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                    {record.fpuPhotos.filter((p) => p.path).map((photo, i) => (
                      <div key={i}>
                        <StorageImage
                          path={photo.path}
                          alt={photo.caption || ""}
                          className="w-full h-20 object-cover rounded border border-gray-200"
                        />
                        {photo.caption && (
                          <p className="text-xs text-gray-500 mt-1">{photo.caption}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {record.hazards && (
              <div>
                <p className="text-xs text-gray-500 font-medium">危険箇所・注意事項</p>
                <p className="text-sm text-gray-800 whitespace-pre-wrap">{record.hazards}</p>
                {record.hazardPhotos && record.hazardPhotos.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                    {record.hazardPhotos.filter((p) => p.path).map((photo, i) => (
                      <div key={i}>
                        <StorageImage
                          path={photo.path}
                          alt={photo.caption || ""}
                          className="w-full h-20 object-cover rounded border border-gray-200"
                        />
                        {photo.caption && (
                          <p className="text-xs text-gray-500 mt-1">{photo.caption}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h2 className="font-semibold text-gray-900 mb-3">チェックポイント</h2>
          {record.checkpoints.length === 0 && (
            <p className="text-sm text-gray-500">記録がありません</p>
          )}
          {record.checkpoints.length > 0 && (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500 border-b">
                  <th className="pb-2 font-medium">コメント</th>
                  <th className="pb-2 font-medium">時刻</th>
                  <th className="pb-2 font-medium">位置</th>
                </tr>
              </thead>
              <tbody>
                {record.checkpoints.map((cp, i) => (
                  <tr key={i} className="border-b border-gray-50 last:border-0">
                    <td className="py-2 font-medium text-gray-800">{cp.comment}</td>
                    <td className="py-2 text-gray-600">
                      {new Date(cp.time).toLocaleString("ja-JP")}
                    </td>
                    <td className="py-2 text-gray-500">
                      {cp.lat.toFixed(5)}, {cp.lng.toFixed(5)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h2 className="font-semibold text-gray-900 mb-2">GPS移動履歴(軌跡)</h2>
          <p className="text-sm text-gray-600">{record.track.length}件のポイントを記録</p>
          {record.track.length > 0 && (
            <p className="text-xs text-gray-400 mt-1">
              {new Date(record.track[0].time).toLocaleTimeString("ja-JP")} 〜{" "}
              {new Date(record.track[record.track.length - 1].time).toLocaleTimeString("ja-JP")}
            </p>
          )}
          {record.track.length > 0 && (
            <div className="mt-3 h-[320px] rounded-lg overflow-hidden border border-gray-200">
              <DispatchTrackMap track={record.track} />
            </div>
          )}
        </div>

        {record.notes?.length > 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-3">
            <h2 className="font-semibold text-gray-900">記録メモ</h2>
            {record.notes.map((note, i) => (
              <div key={i} className="border-t border-gray-100 pt-3 first:border-0 first:pt-0">
                {note.title && (
                  <p className="text-sm font-medium text-gray-800">{note.title}</p>
                )}
                <p className="text-sm text-gray-700 whitespace-pre-wrap mt-0.5">{note.body}</p>
              </div>
            ))}
          </div>
        )}

        {record.photos?.length > 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h2 className="font-semibold text-gray-900 mb-3">現場写真</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {record.photos.filter((p) => p.path).map((photo, i) => (
                <div key={i}>
                  <StorageImage
                    path={photo.path}
                    alt={photo.caption || ""}
                    className="w-full h-28 object-cover rounded border border-gray-200"
                  />
                  {photo.caption && (
                    <p className="text-xs text-gray-500 mt-1">{photo.caption}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {record.equipmentHeaders?.length > 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h2 className="font-semibold text-gray-900 mb-3">持ち出した機材</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-gray-50">
                    {record.equipmentHeaders.map((h, i) => (
                      <th
                        key={i}
                        className="text-left font-medium text-gray-700 px-3 py-2 border-b border-gray-200 whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {record.equipmentRows.map((row, ri) => (
                    <tr key={ri} className="hover:bg-gray-50">
                      {record.equipmentHeaders.map((_, ci) => (
                        <td
                          key={ci}
                          className="px-3 py-2 border-b border-gray-100 text-gray-700 whitespace-nowrap"
                        >
                          {row[ci] ?? ""}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {record.history?.length > 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h2 className="font-semibold text-gray-900 mb-3">編集履歴</h2>
            <ul className="space-y-2">
              {[...record.history].reverse().map((entry, i) => {
                const editedAt = entry.editedAt?.toDate?.();
                return (
                  <li key={i} className="text-xs text-gray-600 border-b border-gray-50 last:border-0 pb-2 last:pb-0">
                    <span className="font-medium text-gray-800">{nameByName(retired, entry.editedBy)}</span>
                    {editedAt && ` が ${editedAt.toLocaleString("ja-JP")} に`}
                    {" "}
                    {entry.changedFields.join("・")} を変更
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
