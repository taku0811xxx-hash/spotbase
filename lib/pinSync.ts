import { doc, Timestamp, updateDoc } from "firebase/firestore";
import { authFetch } from "@/lib/authFetch";
import { db } from "./firebase";
import { getDispatchRecordsNear } from "./dispatchRecords";
import { getAllPins, createPin } from "./pins";
import { runPinSync, type PinSummary } from "./pinSyncCore";

type Scope = { organizationId: string; category: string; isAdmin: boolean };

function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a1 = (lat1 * Math.PI) / 180;
  const a2 = (lat2 * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a1) * Math.cos(a2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// 出動記録を保存した直後に呼び出す。同じ場所付近の出動記録をすべて集めてAIに要約させ、
// 既にその場所の現場記録(ピン)があればAI要約欄(aiProposal)だけを更新し、なければ新規作成する。
// 手入力の欄は書き換えない(lib/pinSyncCore.ts)。
// エラーが起きても出動記録自体の保存には影響させない(呼び出し側でcatchする想定)。
export async function syncPinFromDispatch(
  params: {
    locationName: string;
    address: string;
    lat: number;
    lng: number;
    organizationId: string;
    category: string;
    recordedBy: string;
  },
  scope: Scope
): Promise<void> {
  const nearbyDispatches = await getDispatchRecordsNear(params.lat, params.lng, scope);
  if (nearbyDispatches.length === 0) return;

  const summarize = async (pinId?: string): Promise<PinSummary | null> => {
    let res: Response;
    try {
      res = await authFetch("/api/generate-pin-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locationName: params.locationName,
          address: params.address,
          pinId,
          records: nearbyDispatches.map((r) => ({
            date: r.createdAt?.toDate?.()?.toLocaleDateString("ja-JP") ?? "",
            incidentType: r.incidentType,
            parkingInfo: r.parkingInfo,
            shootingSpots: r.shootingSpots,
            ipTransmissionInfo: r.ipTransmissionInfo,
            fpuInfo: r.fpuInfo,
            hazards: r.hazards,
            notes: r.notes,
          })),
        }),
      });
    } catch (fetchError) {
      // Safari の「TypeError: Load failed」などの通信エラーをキャッチ
      // 現場記録(ピン)自動統合の失敗は、出動記録自体の保存には影響させない
      const errorMessage = fetchError instanceof Error ? fetchError.message : String(fetchError);
      console.error("現場記録自動統合 - ネットワークエラー（fetch失敗）:", {
        error: errorMessage,
        errorName: fetchError instanceof Error ? fetchError.name : "Unknown",
      });
      return null;
    }
    if (!res.ok) {
      console.error("現場記録自動統合 - HTTPエラー:", { status: res.status, statusText: res.statusText });
      return null;
    }
    const { summary } = await res.json();
    return summary as PinSummary;
  };

  await runPinSync({
    summarize,
    // 同じ場所(半径300m以内)の既存の現場記録のうち、いちばん近いもの
    findNearbyPinId: async () => {
      const pins = await getAllPins(scope);
      return pins
        .map((p) => ({ id: p.id, distance: distanceMeters(p.lat, p.lng, params.lat, params.lng) }))
        .filter((x) => x.distance <= 300)
        .sort((a, b) => a.distance - b.distance)[0]?.id;
    },
    createPin: (fields) =>
      createPin({
        name: params.locationName,
        address: params.address,
        lat: params.lat,
        lng: params.lng,
        ...fields,
        photos: [],
        parkingPhotos: [],
        shootingPhotos: [],
        hazardPhotos: [],
        drawings: [],
        organizationId: params.organizationId,
        category: params.category,
        recordedBy: params.recordedBy,
      }, "dispatch-sync"),
    saveSuggestion: (pinId, summary) =>
      updateDoc(doc(db, "pins", pinId), {
        "aiProposal.content.pinSummary": summary,
        "aiProposal.generatedAt": Timestamp.now(),
      }),
  });
}
