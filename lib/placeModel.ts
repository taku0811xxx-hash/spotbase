// 場所の名寄せと統合(外部依存なし。しきい値は呼び出し側が lib/placeConfig.ts から渡す)。
type Place = { id: string; name: string; lat: number; lng: number; aliases?: string[]; mergedInto?: string | null };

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
    .filter((p) => p.id !== target.id && !p.mergedInto)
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
