// 場所の名寄せと統合(外部依存なし。しきい値は呼び出し側が lib/placeConfig.ts から渡す)。
type Place = { id: string; name: string; lat: number; lng: number; aliases?: string[]; mergedInto?: string | null; deletedAt?: unknown };

export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
const bigrams = (s: string) => new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));

export function nameSimilarity(a: string, b: string): number {
  const x = normalize(a), y = normalize(b);
  if (!x || !y) return 0;
  if (x === y || (Math.min(x.length, y.length) >= 3 && (x.includes(y) || y.includes(x)))) return 1;
  const p = bigrams(x), q = bigrams(y);
  if (p.size === 0 || q.size === 0) return 0;
  return (2 * [...p].filter((g) => q.has(g)).length) / (p.size + q.size);
}

// 近い、または名前(別名を含む)が似ている場所。近い順。呼び出し側は、利用者が見られる場所だけを渡す。
export function findSimilarPlaces<T extends Place>(
  places: readonly T[],
  target: { id?: string; name: string; position: { lat: number; lng: number } | null },
  opts: { meters: number; similarity: number }
): { place: T; meters: number | null }[] {
  return places
    .filter((p) => p.id !== target.id && !p.mergedInto && !p.deletedAt)
    .map((p) => ({
      place: p,
      meters: target.position ? Math.round(distanceMeters(p, target.position)) : null,
      named: [p.name, ...(p.aliases ?? [])].some((n) => nameSimilarity(n, target.name) >= opts.similarity),
    }))
    .filter((c) => c.named || (c.meters !== null && c.meters <= opts.meters))
    .sort((a, b) => (a.meters ?? Infinity) - (b.meters ?? Infinity))
    .map(({ place, meters }) => ({ place, meters }));
}

type MergePin = { name?: string; address?: string; category?: string; aliases?: string[] };

// 統合で書き換える内容(B=source を A=target へ)。Storage のファイルは動かさない。
export function planMerge(args: {
  sourceId: string;
  targetId: string;
  source: MergePin;
  target: MergePin;
  sourceRecordIds: string[];
  sourceAnnotationIds: string[];
}) {
  const { source, target } = args;
  const aliases = [...new Set([...(target.aliases ?? []), source.name, source.address, ...(source.aliases ?? [])])]
    .filter((a): a is string => !!a && a !== target.name && a !== target.address)
    .slice(0, 50);
  return {
    records: args.sourceRecordIds.map((id) => ({ id, patch: { siteId: args.targetId } })),
    annotations: args.sourceAnnotationIds.map((id) => ({ id, patch: { pinId: args.targetId, category: target.category ?? "" } })),
    targetPatch: { aliases },
    sourcePatch: { mergedInto: args.targetId },
  };
}

// ---- 管理者画面の統合: 2つのプルダウンの絞り込み ----
type MergePlace = Place & { organizationId?: string };
type Thresholds = { meters: number; similarity: number };
export type MergeSide = "target" | "source";
// anchor: 先に選んだ側(全件から選べる)。もう片方は anchor の関連候補に絞る。
export type MergeSelection = { target: string; source: string; anchor: MergeSide | null; showFar: boolean };
export const EMPTY_MERGE_SELECTION: MergeSelection = { target: "", source: "", anchor: null, showFar: false };
export type MergeOption<T> = { place: T; meters: number | null; reasons: ("距離" | "名前")[] };

export const mergeablePlaces = <T extends MergePlace>(places: readonly T[], organizationId: string): T[] =>
  places.filter((p) => p.organizationId === organizationId && !p.mergedInto && !p.deletedAt)
    .sort((a, b) => a.name.localeCompare(b.name, "ja"));

// 候補の条件は findSimilarPlaces のまま。別名はどちらの側にあっても比べる(両方向で判定する)。
export function relatedPlaces<T extends MergePlace>(places: readonly T[], selected: T, opts: Thresholds): MergeOption<T>[] {
  const search = (from: T, list: readonly T[]) =>
    findSimilarPlaces(list, { id: from.id, name: from.name, position: from }, opts);
  const forward = new Set(search(selected, places).map((c) => c.place.id));
  const named = (a: T, b: T) => [b.name, ...(b.aliases ?? [])].some((n) => nameSimilarity(n, a.name) >= opts.similarity);
  return places
    .filter((p) => p.id !== selected.id && !p.mergedInto && !p.deletedAt && (forward.has(p.id) || search(p, [selected]).length > 0))
    .map((place) => {
      const meters = Math.round(distanceMeters(place, selected));
      const reasons: MergeOption<T>["reasons"] = [];
      if (meters <= opts.meters) reasons.push("距離");
      if (named(selected, place) || named(place, selected)) reasons.push("名前");
      return { place, meters, reasons };
    })
    .sort((a, b) => a.meters - b.meters);
}

// side のプルダウンに出す選択肢。places は mergeablePlaces の結果を渡す。
export function mergeOptions<T extends MergePlace>(
  places: readonly T[], selection: MergeSelection, side: MergeSide, opts: Thresholds
): { options: MergeOption<T>[]; filtered: boolean; noRelated: boolean } {
  const plain = (list: readonly T[]) => list.map((place) => ({ place, meters: null, reasons: [] }));
  const anchor = selection.anchor && selection.anchor !== side
    ? places.find((p) => p.id === selection[selection.anchor!]) : undefined;
  if (!anchor) {
    const other = selection[side === "target" ? "source" : "target"];
    return { options: plain(places.filter((p) => p.id !== other)), filtered: false, noRelated: false };
  }
  const related = relatedPlaces(places, anchor, opts);
  const noRelated = related.length === 0;
  if (noRelated && selection.showFar) {
    return { options: plain(places.filter((p) => p.id !== anchor.id)), filtered: false, noRelated };
  }
  return { options: related, filtered: true, noRelated };
}

// 候補から外れた選択はクリアする
function prune<T extends MergePlace>(places: readonly T[], s: MergeSelection, opts: Thresholds): MergeSelection {
  if (!s.anchor) return s;
  const side: MergeSide = s.anchor === "target" ? "source" : "target";
  if (!s[side] || mergeOptions(places, s, side, opts).options.some((o) => o.place.id === s[side])) return s;
  return { ...s, [side]: "" };
}

export function selectMergePlace<T extends MergePlace>(
  places: readonly T[], s: MergeSelection, side: MergeSide, id: string, opts: Thresholds
): MergeSelection {
  const other: MergeSide = side === "target" ? "source" : "target";
  const next = { ...s, [side]: id };
  // 先に選んだ側がなくなったら、残っている側を基準にする
  const anchor = next.anchor && next[next.anchor] ? next.anchor : id ? side : next[other] ? other : null;
  const changed = anchor !== s.anchor || anchor === side;
  return prune(places, { ...next, anchor, showFar: changed ? false : s.showFar }, opts);
}

export function setMergeShowFar<T extends MergePlace>(
  places: readonly T[], s: MergeSelection, showFar: boolean, opts: Thresholds
): MergeSelection {
  return prune(places, { ...s, showFar }, opts);
}
