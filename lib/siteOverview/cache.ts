// 簡易見取り図の取得結果キャッシュ(サーバー専用)。保存先と Overpass 取得は呼び出し側から渡す。
// 相対 import を持たないこと(単体テストが .ts を直接読み込むため)。
import { gunzipSync, gzipSync } from "node:zlib";

export const CACHE_COLLECTION = "site_overview_cache";
export const CACHE_TTL_MS = 30 * 24 * 60 * 60_000;
export const MAX_CACHE_BYTES = 900_000; // Firestore の1ドキュメント上限(1MiB)に余裕を持たせる
export const PREFETCH_COOLDOWN_MS = 2 * 60_000;
export const REFRESH_MIN_AGE_MS = 60_000;
// 丸めた座標(最大約72mのずれ)を中心に取得しても端が欠けないよう、取得半径を広げる
export const FETCH_MARGIN_M = 75;

export type CacheTarget = { lat: number; lng: number; radius: number };
export type CacheDoc = {
  organizationId: string;
  data?: Uint8Array; // GeoJSON を gzip したもの
  fetchedAt?: number; // ミリ秒
  expiresAt?: number;
  partial?: boolean;
  prefetchAt?: number; // 事前取得を最後に試みた時刻(結果や失敗は保存しない)
};
export type CacheStore = {
  get(id: string): Promise<CacheDoc | null>;
  merge(id: string, doc: CacheDoc): Promise<void>;
};

// 座標は小数3桁、半径は50m刻み
export function cacheTarget(p: CacheTarget): CacheTarget {
  return { lat: Number(p.lat.toFixed(3)), lng: Number(p.lng.toFixed(3)), radius: Math.ceil(p.radius / 50) * 50 };
}
// 組織IDを含め、組織をまたいで共有しない
export function cacheDocId(organizationId: string, p: CacheTarget): string {
  const t = cacheTarget(p);
  return `${encodeURIComponent(organizationId)}_${t.lat.toFixed(3)}_${t.lng.toFixed(3)}_${t.radius}`;
}

export type LiveResult<G, K> = { ok: true; geojson: G; partial: boolean } | { ok: false; kind: K };
export type CachedResult<G, K> =
  | { ok: true; geojson: G; partial: boolean; fetchedAt: number; stale: boolean; refreshFailed: boolean }
  | { ok: false; kind: K };

type Entry<G> = { geojson: G; partial: boolean; fetchedAt: number; expiresAt: number };

function decode<G>(doc: CacheDoc | null, organizationId: string): Entry<G> | null {
  if (!doc?.data || !doc.fetchedAt || !doc.expiresAt || doc.organizationId !== organizationId) return null;
  try {
    const geojson = JSON.parse(gunzipSync(doc.data).toString("utf8")) as G;
    return { geojson, partial: doc.partial === true, fetchedAt: doc.fetchedAt, expiresAt: doc.expiresAt };
  } catch {
    return null;
  }
}

// キャッシュの読み書きに失敗しても、取得自体は止めない
const warn = (e: unknown) => console.error("site-overview cache:", e instanceof Error ? e.message : e);

type Options<G, K> = {
  store: CacheStore;
  organizationId: string; // 認証済みプロフィールの値を渡すこと
  target: CacheTarget;
  fetchLive: (t: CacheTarget) => Promise<LiveResult<G, K>>;
  refresh?: boolean;
  now?: () => number;
};

const inFlight = new Map<string, Promise<unknown>>();

export async function getCachedOverview<G, K>(o: Options<G, K>): Promise<CachedResult<G, K>> {
  const now = o.now ?? Date.now;
  const id = cacheDocId(o.organizationId, o.target);
  const old = decode<G>(await o.store.get(id).catch((e) => (warn(e), null)), o.organizationId);
  const fromCache = (e: Entry<G>, stale: boolean, refreshFailed: boolean) =>
    ({ ok: true as const, geojson: e.geojson, partial: e.partial, fetchedAt: e.fetchedAt, stale, refreshFailed });

  // 「更新」でも、取得直後のものは取り直さない(連打対策)
  if (old && old.expiresAt > now() && (!o.refresh || now() - old.fetchedAt < REFRESH_MIN_AGE_MS)) {
    return fromCache(old, false, false);
  }

  // 同じインスタンス内で同じキーの取得が進行中なら、相乗りする
  let pending = inFlight.get(id) as Promise<CachedResult<G, K>> | undefined;
  if (!pending) {
    pending = (async (): Promise<CachedResult<G, K>> => {
      const t = cacheTarget(o.target);
      const live = await o.fetchLive({ ...t, radius: t.radius + FETCH_MARGIN_M });
      if (!live.ok) return live; // 失敗はキャッシュしない
      const fetchedAt = now();
      const data = gzipSync(JSON.stringify(live.geojson));
      if (data.byteLength <= MAX_CACHE_BYTES) {
        await o.store
          .merge(id, { organizationId: o.organizationId, data, fetchedAt, expiresAt: fetchedAt + CACHE_TTL_MS, partial: live.partial })
          .catch(warn);
      }
      return { ok: true, geojson: live.geojson, partial: live.partial, fetchedAt, stale: false, refreshFailed: false };
    })().finally(() => inFlight.delete(id));
    inFlight.set(id, pending);
  }
  const result = await pending;
  if (result.ok || !old) return result;
  const expired = old.expiresAt <= now();
  return fromCache(old, expired, !expired);
}

// ピン保存時の事前取得。有効なキャッシュがあるか、直近に試みていれば何もしない。
export async function prefetchOverview<G, K>(o: Options<G, K>): Promise<"cached" | "cooldown" | "fetched" | "failed"> {
  const now = o.now ?? Date.now;
  const id = cacheDocId(o.organizationId, o.target);
  const doc = await o.store.get(id).catch((e) => (warn(e), null));
  const old = decode<G>(doc, o.organizationId);
  if (old && old.expiresAt > now()) return "cached";
  if (doc?.prefetchAt && now() - doc.prefetchAt < PREFETCH_COOLDOWN_MS) return "cooldown";
  await o.store.merge(id, { organizationId: o.organizationId, prefetchAt: now() }).catch(warn);
  const r = await getCachedOverview(o);
  return r.ok && !r.stale ? "fetched" : "failed";
}
