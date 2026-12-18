"use client";

// 「ここトレ！」(photoモード)専用: 季節のおすすめ提案〜撮影計画までを案内する「プラン」タブ。
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { APP_MODE } from "@/lib/config";
import { PHOTO_BOTTOM_NAV_SAFE_PADDING_CLASS } from "@/components/PhotoBottomNav";
import PhotoShell from "@/components/PhotoShell";
import PlanView from "@/components/PlanView";

export default function PlanPage() {
  const router = useRouter();

  useEffect(() => {
    if (APP_MODE !== "photo") router.push("/");
  }, [router]);

  if (APP_MODE !== "photo") return null;

  return (
    <PhotoShell layout="scroll">
      <div className={`flex-1 max-w-2xl w-full mx-auto p-4 sm:p-6 ${PHOTO_BOTTOM_NAV_SAFE_PADDING_CLASS}`}>
        <PlanView />
      </div>
    </PhotoShell>
  );
}
