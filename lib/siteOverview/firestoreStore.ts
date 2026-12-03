// site_overview_cache の読み書き(Admin SDK。ルールではクライアントを全拒否)。
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { CACHE_COLLECTION, type CacheDoc, type CacheStore } from "./cache";

const TIME_KEYS = ["fetchedAt", "expiresAt", "prefetchAt"] as const;

export function firestoreCacheStore(): CacheStore {
  const ref = (id: string) => getAdminDb().collection(CACHE_COLLECTION).doc(id);
  return {
    async get(id) {
      const d = (await ref(id).get()).data();
      if (!d) return null;
      const out: Record<string, unknown> = { ...d };
      for (const k of TIME_KEYS) if (d[k] instanceof Timestamp) out[k] = d[k].toMillis();
      return out as CacheDoc;
    },
    async merge(id, doc) {
      const out: Record<string, unknown> = { ...doc };
      for (const k of TIME_KEYS) if (doc[k] !== undefined) out[k] = Timestamp.fromMillis(doc[k]);
      await ref(id).set(out, { merge: true });
    },
  };
}
