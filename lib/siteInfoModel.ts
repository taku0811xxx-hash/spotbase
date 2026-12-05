// 現場情報の確定項目(外部依存なし)。人の操作だけで変わる。AIの提案は別に保存する。
export const MAX_SECTION_TEXT = 3000;

export type Section = {
  text: string;
  status: "confirmed" | "unconfirmed";
  version: number;
  confirmedBy: string | null;
  confirmedByName: string;
  confirmedAt: number | null;
  verifiedBy: string | null;
  verifiedByName: string;
  lastVerifiedAt: number | null;
  sourceRecordIds: string[];
  sourceWithdrawn: boolean; // 根拠の記録が秘匿・削除になった(内容を人が見直す)
};

export const EMPTY_SECTION: Section = {
  text: "", status: "unconfirmed", version: 0,
  confirmedBy: null, confirmedByName: "", confirmedAt: null,
  verifiedBy: null, verifiedByName: "", lastVerifiedAt: null,
  sourceRecordIds: [], sourceWithdrawn: false,
};

type Actor = { uid: string; name: string };
export type SectionChange =
  | { action: "save"; text: string; sourceRecordIds?: string[] }
  | { action: "verify" };
export type SectionResult =
  | { ok: true; section: Section }
  | { ok: false; reason: "conflict" | "empty" };

// baseVersion は利用者が見ていた版。違えば保存しない(確認だけの操作も、見ていない内容は確認しない)。
export function applySectionChange(
  current: Section | undefined, change: SectionChange, baseVersion: number, actor: Actor, now: number
): SectionResult {
  const section = current ?? EMPTY_SECTION;
  if (section.version !== baseVersion) return { ok: false, reason: "conflict" };
  if (change.action === "verify") {
    if (section.status !== "confirmed") return { ok: false, reason: "empty" };
    // 本文と版は変えない
    return { ok: true, section: { ...section, verifiedBy: actor.uid, verifiedByName: actor.name, lastVerifiedAt: now, sourceWithdrawn: false } };
  }
  const text = change.text.trim();
  const confirmed = text !== "";
  return {
    ok: true,
    section: {
      text, status: confirmed ? "confirmed" : "unconfirmed", version: section.version + 1,
      confirmedBy: confirmed ? actor.uid : null, confirmedByName: confirmed ? actor.name : "", confirmedAt: confirmed ? now : null,
      verifiedBy: confirmed ? actor.uid : null, verifiedByName: confirmed ? actor.name : "", lastVerifiedAt: confirmed ? now : null,
      sourceRecordIds: change.sourceRecordIds ?? section.sourceRecordIds, sourceWithdrawn: false,
    },
  };
}

export function isStaleSection(section: Pick<Section, "status" | "lastVerifiedAt">, days: number, now = Date.now()): boolean {
  return section.status === "confirmed" && !!section.lastVerifiedAt && now - section.lastVerifiedAt > days * 86400000;
}
