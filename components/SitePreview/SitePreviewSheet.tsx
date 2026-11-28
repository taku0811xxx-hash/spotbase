"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { authFetch } from "@/lib/authFetch";
import { APP_MODE } from "@/lib/config";
import type { OverviewCollection } from "@/lib/siteOverview/toGeoJson";
import OverviewCanvas from "./OverviewCanvas";

const SiteMap = dynamic(() => import("./SiteMap"), { ssr: false });

type Mode = "map" | "aerial" | "overview";
type Overview = { center: { lat: number; lng: number }; radius: number; geojson: OverviewCollection; sparse: boolean };

// 国土地理院シームレス空中写真の概ねの提供範囲(日本周辺)
function inJapanArea(lat: number, lng: number) {
  return lat >= 20 && lat <= 46.5 && lng >= 122 && lng <= 154.5;
}

type Props = { lat: number; lng: number; name: string; onClose: () => void };

export default function SitePreviewSheet({ lat, lng, name, onClose }: Props) {
  const [mode, setMode] = useState<Mode>("map");
  const [notice, setNotice] = useState<string | null>(null);
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const select = (m: Mode) => {
    if (m === "aerial" && !inJapanArea(lat, lng)) {
      setNotice("この現場は国土地理院の航空写真の提供範囲外のため、地図を表示しています。");
      setMode("map");
      return;
    }
    setNotice(null);
    setMode(m);
    if (m === "overview") loadOverview();
  };

  const loadOverview = () => {
    if (data || loading) return;
    setLoading(true);
    setError(null);
    authFetch(`/api/site-overview?lat=${lat}&lng=${lng}&radius=250`)
      .then(async (res) => {
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error ?? "取得に失敗しました");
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

  return (
    <div className="fixed inset-0 z-[3000] flex items-end md:items-center justify-center bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-label="事前確認"
        className="bg-white w-full md:max-w-3xl max-h-[92vh] overflow-y-auto rounded-t-2xl md:rounded-2xl p-4 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold truncate">事前確認:{name}</h2>
          <button onClick={onClose} aria-label="閉じる" className="text-gray-500 hover:bg-gray-100 rounded px-2 py-1">✕</button>
        </div>
        <div className="flex gap-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => select(t.id)}
              className={`flex-1 text-sm rounded-lg py-2 ${mode === t.id ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-700"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {notice && <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">{notice}</p>}

        {mode !== "overview" && (
          <SiteMap
            key={mode}
            center={{ lat, lng }}
            mode={mode}
            onAerialError={(r) => {
              setNotice(`${r}地図に戻しました。`);
              setMode("map");
            }}
          />
        )}

        {mode === "overview" && (
          <div>
            {loading && <p className="text-sm text-gray-500 py-8 text-center">見取り図を生成中…</p>}
            {error && <p className="text-sm text-red-600 py-4">{error}</p>}
            {data && (
              <>
                {data.sparse && (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2 mb-2">
                    この地域は地図データが乏しく、見取り図の情報が十分ではありません。「航空写真」タブで周辺をご確認ください。
                  </p>
                )}
                <OverviewCanvas center={data.center} radius={data.radius} geojson={data.geojson} />
                <p className="text-xs text-gray-600 mt-2">
                  OpenStreetMap のデータに基づく概略図です。実際と異なる場合があります。電源・回線の情報は含みません。
                </p>
                <p className="text-xs text-gray-500">© OpenStreetMap contributors</p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
