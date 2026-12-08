// 対応履歴へのアクション(役に立った / 情報が古い・違うかも)の判定(外部依存なし)。
// 記録を読めるかは、lib/recordView.ts の canReadRecord(と場所の削除)で先に判定する。
export const REACTION_TYPES = ["helpful", "outdated"] as const;
export type ReactionType = (typeof REACTION_TYPES)[number];
export const NOTE_MAX = 100;

// (記録、利用者、種類)で1件に決まるID(何度押しても増えない)
export const reactionId = (recordId: string, uid: string, type: ReactionType) => `${recordId}|${uid}|${type}`;

export function parseReactionInput(body: unknown): { type: ReactionType; on: boolean; note: string } | null {
  const b = (body ?? {}) as { type?: unknown; on?: unknown; note?: unknown };
  if (!REACTION_TYPES.includes(b.type as ReactionType) || typeof b.on !== "boolean") return null;
  if (b.note !== undefined && typeof b.note !== "string") return null;
  const note = ((b.note as string | undefined) ?? "").replace(/\s+/g, " ").trim();
  if ([...note].length > NOTE_MAX || (note && b.type !== "outdated")) return null;
  return { type: b.type as ReactionType, on: b.on, note };
}

export type ReactionDenied = "notfound" | "own";
// 取り消しは、自分の記録かどうかに関係なくできる
export function reactionDenied(
  readable: boolean, authorUid: unknown, uid: string, input: { type: ReactionType; on: boolean }
): ReactionDenied | null {
  if (!readable) return "notfound";
  return input.on && input.type === "helpful" && authorUid === uid ? "own" : null;
}

// 指摘を消せるのは、管理者と、記録の作成者
export const canResolveOutdated = (authorUid: unknown, who: { uid: string; isAdmin: boolean }) =>
  who.isAdmin || authorUid === who.uid;

export type ReactionSummary = { helpful: number; outdated: number; myHelpful: boolean; myOutdated: boolean };
export const NO_REACTIONS: ReactionSummary = { helpful: 0, outdated: 0, myHelpful: false, myOutdated: false };

export function summarizeReactions(items: readonly { uid?: unknown; type?: unknown }[], uid: string): ReactionSummary {
  const s = { ...NO_REACTIONS };
  for (const r of items) {
    if (r.type === "helpful") { s.helpful++; if (r.uid === uid) s.myHelpful = true; }
    if (r.type === "outdated") { s.outdated++; if (r.uid === uid) s.myOutdated = true; }
  }
  return s;
}

// 押した直後の見た目(楽観的な更新)
export function applyReaction(s: ReactionSummary, type: ReactionType, on: boolean): ReactionSummary {
  const mine = type === "helpful" ? "myHelpful" : "myOutdated";
  return s[mine] === on ? s : { ...s, [mine]: on, [type]: Math.max(0, s[type] + (on ? 1 : -1)) };
}

export type ReactionEntry = { uid: string; name: string; jobType: string; type: ReactionType; note: string; createdAt: number };
export type ReactionList = { entries: ReactionEntry[]; canResolve: boolean };
