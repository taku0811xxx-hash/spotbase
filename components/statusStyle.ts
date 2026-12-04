import type { CrewStatus } from "@/lib/dummyCrew";

// クルー状態の見た目(形+色+文字)。色だけで区別しない。
// 色の意味は従来の地図ピンを踏襲(移動中=青、対応中=橙、待機中=緑、帰社中=灰)。
export const CREW_STATUS_STYLE: Record<CrewStatus, { shape: string; color: string; path: string; hollow?: boolean }> = {
  移動中: { shape: "▲", color: "#1d4e89", path: "M22 3 L41 38 L3 38 Z" },
  現場対応中: { shape: "■", color: "#e8590c", path: "M7 7 H37 V37 H7 Z" },
  待機中: { shape: "◆", color: "#2f6b3f", path: "M22 2 L42 22 L22 42 L2 22 Z" },
  帰社中: { shape: "○", color: "#403c35", path: "M22 4 a18 18 0 1 1 -0.01 0 Z", hollow: true },
};
