import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { APP_MODE } from "@/lib/config";
import { subscribeAnnotations, type SiteAnnotation } from "@/lib/siteAnnotations";

// 現場の描き込みの購読。ready が false なのは、ルール未デプロイ等で読めないとき。
export function useSiteAnnotations(pinId: string, organizationId: string, category: string) {
  const { profile } = useAuth();
  const isAdmin = profile?.accessLevel === "admin";
  const [annotations, setAnnotations] = useState<SiteAnnotation[]>([]);
  const [ready, setReady] = useState(true);
  useEffect(() => {
    if (APP_MODE !== "pro" || !profile || !pinId) return;
    return subscribeAnnotations(
      pinId,
      { organizationId, category, isAdmin },
      (list) => { setAnnotations(list); setReady(true); },
      (e) => {
        console.error("site_annotations", e);
        setReady(false);
        setAnnotations([]);
      }
    );
  }, [pinId, organizationId, category, isAdmin, profile]);
  return { annotations, ready };
}
