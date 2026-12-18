"use client";

// 「ここトレ！」初回起動の紹介画面。位置情報を使う理由を説明してから、
// 「近くのスポットを見る」(→地図で現在地の許可を求める)か「あとで」(→許可を求めずに地図)を選ぶ。
// 一度選んだら、端末に記録して二度と出さない(lib/photoIntro.ts)。
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin } from "lucide-react";
import { readPhotoIntro, writePhotoIntro } from "@/lib/photoIntro";

export default function PhotoIntro() {
  const router = useRouter();
  const [show, setShow] = useState(false);

  useEffect(() => {
    let alive = true;
    readPhotoIntro().then((v) => {
      if (alive && v === null) setShow(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!show) return null;

  async function choose(choice: "location" | "later") {
    await writePhotoIntro(choice);
    setShow(false);
    router.push("/map");
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-intro-title"
      className="fixed inset-0 z-(--z-photo-modal) bg-photo-page flex flex-col px-6 pt-[calc(env(safe-area-inset-top)+3rem)] pb-[calc(env(safe-area-inset-bottom)+1.5rem)] overflow-y-auto"
    >
      <div className="flex-1 flex flex-col justify-center max-w-md w-full mx-auto">
        <div className="w-16 h-16 rounded-full photo-gradient-accent flex items-center justify-center text-photo-on-amber mb-6">
          <MapPin size={32} aria-hidden />
        </div>
        <h1 id="photo-intro-title" className="text-3xl font-bold text-photo-ink leading-tight">
          東京の風景を、
          <br />
          一番いい時間に。
        </h1>
        <p className="mt-4 text-base text-photo-body">
          日の出・日の入りに合わせて、いまから行ける撮影スポットと、いちばんきれいな時間帯がわかります。
        </p>
        <div className="mt-6 rounded-photo-card border border-photo-line bg-photo-surface p-4">
          <p className="text-sm font-semibold text-photo-heading">位置情報を使う理由</p>
          <p className="mt-1 text-sm text-photo-muted">
            いまいる場所の近くのスポットを、地図の中心に出すために使います。位置情報は端末の中だけで使い、サーバーには送りません。許可しなくても、地図から探せます。
          </p>
        </div>
      </div>

      <div className="max-w-md w-full mx-auto mt-8 space-y-2">
        <button
          type="button"
          onClick={() => choose("location")}
          className="w-full min-h-12 rounded-photo-control photo-gradient-accent text-photo-on-amber font-bold"
        >
          近くのスポットを見る
        </button>
        <button
          type="button"
          onClick={() => choose("later")}
          className="w-full min-h-12 rounded-photo-control border border-photo-line-strong text-photo-body font-medium"
        >
          あとで。地図から探す
        </button>
      </div>
    </div>
  );
}
