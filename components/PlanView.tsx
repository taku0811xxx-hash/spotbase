"use client";

// 「ここトレ！」プランタブ本体。
// Step1: スポット選択(保存済み/今月のおすすめ) → Step2: 狙える作例 →
// Step3: 機材チェックリスト → Step4: タイムスケジュール+Googleマップナビ。
import PhotoStatus from "@/components/PhotoStatus";
import { useBlockedUserIds } from "@/lib/moderation";
import { useEffect, useMemo, useState } from "react";
import { Calendar, Camera, CheckSquare, Clock, ChevronLeft, Navigation, Square } from "lucide-react";
import AroundLocations from "@/components/AroundLocations";
import { useAuth } from "@/components/AuthProvider";
import { getAllPhotoSpots, getPhotoSpotPhotos, filterVisibleSpots } from "@/lib/photoSpots";
import { useSavedPhotoKeys } from "@/lib/hooks/usePhotoInteractions";
import { getSunTimes } from "@/lib/sunCalc";
import type { PhotoSpot } from "@/lib/types/photoSpot";
import { getSpotTitle } from "@/lib/spotTitle";
import { seasonMonths } from "@/lib/photoBestTime";

// 撮影月(1〜12)。投稿者のおすすめの季節 → 撮影月 → 投稿月の順(lib/photoBestTime.ts)
const spotMonths = seasonMonths;

// "1/250" → 0.004 / "2" → 2 (秒)
function parseShutter(s?: string): number | null {
  if (!s) return null;
  const [a, b] = s.replace("s", "").split("/");
  const n = b ? Number(a) / Number(b) : Number(a);
  return isFinite(n) && n > 0 ? n : null;
}

function focalMm(s?: string): number | null {
  const n = parseFloat(s ?? "");
  return isFinite(n) ? n : null;
}

function buildGearList(spot: PhotoSpot): { item: string; reason: string }[] {
  const photos = getPhotoSpotPhotos(spot);
  const exifs = photos.map((p) => p.exif).filter(Boolean);
  const longExposure = exifs.some((e) => (parseShutter(e?.exposureTime) ?? 0) >= 0.5);
  const tele = exifs.some((e) => (focalMm(e?.focalLength) ?? 0) >= 85) || spot.equipmentTags?.includes("望遠");
  const wide = exifs.some((e) => {
    const f = focalMm(e?.focalLength);
    return f !== null && f <= 24;
  }) || spot.equipmentTags?.includes("広角");
  const night =
    exifs.some((e) => e?.timeOfDay === "夜景") || spot.subjectTags?.includes("夜景");
  const list: { item: string; reason: string }[] = [];
  if (longExposure || night || spot.equipmentTags?.includes("三脚使用可")) list.push({ item: "三脚", reason: "長秒露光・夜景向き" });
  if (longExposure) list.push({ item: "NDフィルター", reason: "長秒露光の作例あり" });
  if (night) list.push({ item: "レリーズ / リモコン", reason: "ブレ防止" }, { item: "懐中電灯", reason: "暗所での足元・操作用" });
  if (tele) list.push({ item: "望遠レンズ", reason: "望遠での作例あり" });
  if (wide) list.push({ item: "広角レンズ", reason: "広角での作例あり" });
  list.push({ item: "予備バッテリー", reason: "必携" }, { item: "SDカード", reason: "必携" });
  return list;
}

function fmt(d: Date | null): string {
  return d ? `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : "--:--";
}

// targetTime: 「この時間に撮りに行く」から渡された、ベストタイムの開始時刻("HH:MM")。あれば、現地到着(30 分前)と撮影開始を入れる。
function buildTimeline(spot: PhotoSpot, targetTime: string | null): { time: string; label: string }[] {
  let day = new Date();
  let t = getSunTimes(day, spot.lat, spot.lng);
  if (t.sunset && t.sunset.getTime() < Date.now()) {
    day = new Date(day.getTime() + 86400000);
    t = getSunTimes(day, spot.lat, spot.lng);
  }
  const shift = (d: Date | null, min: number) => (d ? new Date(d.getTime() + min * 60000) : null);
  const golden = t.goldenHourEveningStart ?? shift(t.sunset, -60);
  const base = [
    { time: fmt(shift(golden, -30)), label: "現地到着・機材セッティング" },
    { time: fmt(golden), label: "ゴールデンアワー開始" },
    { time: fmt(t.sunset), label: "日没" },
    { time: fmt(t.duskBlueHourStart), label: "マジックアワー(ブルーアワー)開始" },
    { time: fmt(t.duskBlueHourEnd), label: "撮影終了の目安" },
  ];
  const m = targetTime ? /^([01]\d|2[0-3]):([0-5]\d)$/.exec(targetTime) : null;
  if (!m) return base;
  const mins = Number(m[1]) * 60 + Number(m[2]);
  const hm = (v: number) => `${String(Math.floor((((v % 1440) + 1440) % 1440) / 60)).padStart(2, "0")}:${String((((v % 1440) + 1440) % 1440) % 60).padStart(2, "0")}`;
  // ベストタイムが日没の前後(3 時間以内)なら、既定の日没基準の予定にベストタイムの 2 行を足して時刻順に並べる。
  // 朝焼けなど日没と離れているときは、ベストタイムを中心にした予定にする(日没基準の行は混ぜない)。
  const sunsetMin = t.sunset ? t.sunset.getHours() * 60 + t.sunset.getMinutes() : null;
  const extra = [
    { time: hm(mins - 30), label: "現地到着・機材セッティング(ベストタイムの30分前)" },
    { time: targetTime as string, label: "ベストタイム開始(撮影開始)" },
  ];
  if (sunsetMin !== null && Math.abs(mins - sunsetMin) <= 180) {
    return [...base.filter((b) => b.label !== "現地到着・機材セッティング"), ...extra].sort((a, b) => a.time.localeCompare(b.time));
  }
  return extra;
}

function navUrl(spot: PhotoSpot): string {
  const lot = spot.parkingLots?.find((l) => l.lat != null && l.lng != null);
  const dest = lot ? `${lot.lat},${lot.lng}` : `${spot.lat},${spot.lng}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`;
}

export default function PlanView() {
  const { user } = useAuth();
  const blockedUserIds = useBlockedUserIds(user?.uid);
  const savedKeys = useSavedPhotoKeys();
  const [spots, setSpots] = useState<PhotoSpot[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [step, setStep] = useState(1);
  const [selected, setSelected] = useState<PhotoSpot | null>(null);
  // /plan?t=HH:MM(スポット詳細の「この時間に撮りに行く」から。ベストタイムの開始時刻)
  const [targetTime, setTargetTime] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());

  function retry() {
    setLoading(true);
    setFetchError(false);
    setRetryKey((k) => k + 1);
  }

  useEffect(() => {
    getAllPhotoSpots()
      .then((all) => {
        setSpots(all);
        // /plan?spot=<id> (スポット詳細の「この時間に撮りに行く」)で来たら、そのスポットの Step 4 から始める。
        // 見える範囲のスポットだけを対象にする(非公開・ブロック済みは除く)
        const qs = new URLSearchParams(window.location.search);
        const id = qs.get("spot");
        setTargetTime(qs.get("t"));
        const target = id ? filterVisibleSpots(all, user?.uid, blockedUserIds).find((v) => v.id === id) : undefined;
        if (target) {
          setSelected(target);
          setStep(4);
        }
      })
      .catch((e) => {
        console.error("ここトレ！: スポット取得に失敗しました", e);
        setFetchError(true);
      })
      .finally(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryKey]);

  const visible = useMemo(() => filterVisibleSpots(spots, user?.uid, blockedUserIds), [spots, user, blockedUserIds]);
  const month = new Date().getMonth() + 1;
  const savedIds = useMemo(() => new Set(savedKeys.map((k) => k.split(":")[0])), [savedKeys]);
  const savedSpots = useMemo(() => visible.filter((s) => savedIds.has(s.id)), [visible, savedIds]);
  const mine = useMemo(() => visible.filter((s) => user && s.postedBy === user.uid), [visible, user]);
  const seasonal = useMemo(() => visible.filter((s) => spotMonths(s).includes(month)), [visible, month]);

  function pick(spot: PhotoSpot) {
    setSelected(spot);
    setChecked(new Set());
    setStep(2);
  }

  const card = "bg-photo-surface rounded-photo-card border border-photo-line-soft shadow-photo-card";
  const SpotRow = ({ spot }: { spot: PhotoSpot }) => (
    <button onClick={() => pick(spot)} className={`${card} w-full flex items-center gap-3 p-2 text-left`}>
      {spot.photoUrls[0] && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={spot.photoUrls[0]} alt={getSpotTitle(spot)} className="w-16 h-16 rounded-photo-control object-cover flex-shrink-0" />
      )}
      <div className="min-w-0">
        <p className="text-sm font-semibold text-photo-heading truncate">{getSpotTitle(spot)}</p>
        <p className="text-photo-caption text-photo-faint truncate">{spot.address}</p>
      </div>
    </button>
  );

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-photo-ink flex items-center gap-2">
          <Calendar size={18} className="text-photo-accent-solid" /> 撮影プラン
        </h2>
        <p className="text-xs text-photo-faint mt-0.5">スポット選び〜機材〜当日の時間割までをまとめて準備</p>
      </div>

      {step > 1 && selected && (
        <div className="flex items-center gap-2">
          <button onClick={() => setStep(step - 1)} className="text-photo-muted flex items-center text-xs font-semibold">
            <ChevronLeft size={16} /> 戻る
          </button>
          <span className="text-xs text-photo-faint">Step {step}/4 ・ {getSpotTitle(selected)}</span>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-5">
          {loading && <PhotoStatus kind="loading" tone="faint" className="py-6" />}
          {fetchError && <PhotoStatus kind="error" onRetry={retry} className="py-6" />}
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-photo-heading">🍂 {month}月におすすめの人気撮影スポット</h3>
            {seasonal.length === 0 ? (
              <p className="text-xs text-photo-faint">この時期に撮影された投稿はまだありません。</p>
            ) : (
              <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1">
                {seasonal.slice(0, 12).map((s) => (
                  <button key={s.id} onClick={() => pick(s)} className={`${card} w-40 flex-shrink-0 overflow-hidden text-left`}>
                    {s.photoUrls[0] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={s.photoUrls[0]} alt={getSpotTitle(s)} className="w-full h-24 object-cover" />
                    )}
                    <div className="p-2">
                      <p className="text-xs font-semibold text-photo-heading truncate">{getSpotTitle(s)}</p>
                      <p className="text-photo-nav text-photo-accent-solid">今が旬</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
          {[
            { title: "🔖 保存したスポット", list: savedSpots },
            { title: "📷 マイ投稿", list: mine },
          ].map(
            ({ title, list }) =>
              list.length > 0 && (
                <section key={title} className="space-y-2">
                  <h3 className="text-sm font-bold text-photo-heading">{title}</h3>
                  {list.map((s) => (
                    <SpotRow key={s.id} spot={s} />
                  ))}
                </section>
              )
          )}
        </div>
      )}

      {step === 2 && selected && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-photo-heading flex items-center gap-1.5">
            <Camera size={16} /> 狙える作例・アングル
          </h3>
          {getPhotoSpotPhotos(selected).map((p, i) => (
            <div key={i} className={`${card} overflow-hidden`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={p.locationName} className="w-full h-44 object-cover" />
              <div className="p-3 text-xs text-photo-body-sub flex flex-wrap gap-x-3 gap-y-1">
                {p.exif?.focalLength && <span>焦点距離 {p.exif.focalLength}</span>}
                {p.exif?.fNumber && <span>F{p.exif.fNumber}</span>}
                {p.exif?.exposureTime && <span>SS {p.exif.exposureTime}</span>}
                {p.exif?.iso && <span>ISO {p.exif.iso}</span>}
                {p.exif?.timeOfDay && <span>{p.exif.timeOfDay}</span>}
                {p.memo && <p className="w-full text-photo-muted">{p.memo}</p>}
              </div>
            </div>
          ))}
          <button onClick={() => setStep(3)} className="w-full py-2.5 text-sm font-semibold rounded-photo-control bg-photo-accent-solid text-photo-on-amber">
            次へ: 必要機材
          </button>
        </div>
      )}

      {step === 3 && selected && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-photo-heading">持ち物チェックリスト</h3>
          {buildGearList(selected).map(({ item, reason }) => {
            const on = checked.has(item);
            return (
              <button
                key={item}
                onClick={() => {
                  const next = new Set(checked);
                  if (on) next.delete(item);
                  else next.add(item);
                  setChecked(next);
                }}
                className={`${card} w-full flex items-center gap-3 p-3 text-left`}
              >
                {on ? <CheckSquare size={20} className="text-photo-accent-solid" /> : <Square size={20} className="text-gray-300" />}
                <span className={`text-sm ${on ? "line-through text-photo-faint" : "text-photo-heading"}`}>{item}</span>
                <span className="ml-auto text-photo-nav text-photo-faint">{reason}</span>
              </button>
            );
          })}
          <button onClick={() => setStep(4)} className="w-full py-2.5 text-sm font-semibold rounded-photo-control bg-photo-accent-solid text-photo-on-amber">
            次へ: タイムスケジュール
          </button>
        </div>
      )}

      {step === 4 && selected && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-photo-heading flex items-center gap-1.5">
            <Clock size={16} /> 当日のタイムスケジュール(目安)
          </h3>
          <div className={`${card} p-4 space-y-3`}>
            {buildTimeline(selected, targetTime).map(({ time, label }) => (
              <div key={label} className="flex items-center gap-3">
                <span className="text-sm font-bold text-photo-accent w-14 tabular-nums">{time}</span>
                <span className="text-sm text-photo-body">{label}</span>
              </div>
            ))}
            <p className="text-photo-nav text-photo-faint">現地への移動時間を考慮し、余裕を持って出発してください。</p>
          </div>
          <AroundLocations spotId={selected.id} lat={selected.lat} lng={selected.lng} />
          <a
            href={navUrl(selected)}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold rounded-photo-control bg-photo-link text-photo-on-accent"
          >
            <Navigation size={16} /> Googleマップでナビを開始
          </a>
        </div>
      )}
    </div>
  );
}
