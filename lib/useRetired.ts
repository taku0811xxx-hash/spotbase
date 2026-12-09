"use client";

// pro: 画面で使う、組織の無効のメンバー。組織の users を1回の問い合わせで読む(記録ごとには読まない)。
import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { useAuth } from "@/components/AuthProvider";
import { db } from "./firebase";
import { APP_MODE } from "./config";
import { buildRetired, NOBODY, type Retired } from "./retiredModel";

const TTL = 30_000;
let cache: { org: string; at: number; value: Promise<Retired> } | null = null;

export function loadRetired(organizationId: string): Promise<Retired> {
  if (cache && cache.org === organizationId && Date.now() - cache.at < TTL) return cache.value;
  const value = getDocs(query(collection(db, "users"), where("organizationId", "==", organizationId)))
    .then((s) => buildRetired(s.docs.map((d) => ({ uid: d.id, ...d.data() }))))
    .catch((e) => {
      console.warn("メンバーの状態を取得できませんでした", e);
      cache = null;
      return NOBODY;
    });
  cache = { org: organizationId, at: Date.now(), value };
  return value;
}

export function useRetired(): Retired {
  const { profile } = useAuth();
  const org = APP_MODE === "pro" ? profile?.organizationId : undefined;
  const [retired, setRetired] = useState<Retired>(NOBODY);
  useEffect(() => {
    if (!org) return;
    let alive = true;
    loadRetired(org).then((r) => alive && setRetired(r));
    return () => { alive = false; };
  }, [org]);
  return retired;
}
