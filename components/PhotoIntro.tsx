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
  // public/onboarding/hero.webp が無い(読み込み失敗)ときは、グラデーション+シルエットで出す
  const [heroFailed, setHeroFailed] = useState(false);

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
      className="fixed inset-0 z-(--z-photo-modal) flex flex-col overflow-y-auto bg-[#0f1115]"
    >
      {/* 空: 上=深い藍 → 紫がかった赤 → 地平線近くの橙。画像ファイルは使わず CSS と SVG で描く。
          public/onboarding/hero.webp があれば背景に敷き、上から暗いグラデーションを重ねる
          (無ければ 404 で onError となり、グラデーション+街のシルエットを出す)。 */}
      <div
        className="relative flex-1 min-h-[52dvh] overflow-hidden"
        style={{ background: "linear-gradient(to bottom, #2b2f66 0%, #4a3a7a 32%, #8d4570 60%, #cf6f5a 82%, #f0a04a 100%)" }}
      >
        {!heroFailed && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src="/onboarding/hero.webp"
            alt=""
            aria-hidden
            onError={() => setHeroFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
        {!heroFailed && (
          <div
            aria-hidden
            className="absolute inset-0"
            style={{ background: "linear-gradient(to bottom, rgba(15,17,21,0.75) 0%, rgba(15,17,21,0.45) 45%, rgba(15,17,21,0.85) 100%)" }}
          />
        )}

        {heroFailed && (
          <>
            {/* 地平線の近くの太陽の淡い光(ぼかした円) */}
            <div
              aria-hidden
              className="absolute left-1/2 -translate-x-1/2 bottom-[22%] w-[90%] aspect-square rounded-full"
              style={{
                background: "radial-gradient(circle, rgba(255,240,180,0.8) 0%, rgba(255,226,150,0.4) 22%, rgba(255,210,130,0) 52%)",
                transform: "translate(-50%, 50%)",
                filter: "blur(6px)",
              }}
            />
            {/* 東京の街のシルエット(ビル群+タワー)。下端を #0F1115 で塗りつぶし、下の説明欄につなぐ */}
            <svg
              aria-hidden
              viewBox="0 0 400 130"
              preserveAspectRatio="xMidYMax slice"
              className="absolute inset-x-0 bottom-0 w-full h-[26%] min-h-24"
            >
              <path
                fill="#0f1115"
                d="M0 130 V92 h14 V80 h12 V96 h10 V70 h16 V88 h8 V60 h14 V84 h10 V74 h18 V94 h12 V66 h14 V90 h10 V82 h12
                   V96 h8 V58 h10 V96 h6 L190 96 L196 40 L199 6 L201 40 L207 96 h10 V76 h14 V92 h10 V64 h16 V86 h12 V72 h12 V94 h10
                   V54 h18 V88 h10 V78 h14 V96 h8 V68 h12 V90 h14 V62 h14 V84 h10 V76 h14 V94 h12 V70 h12 V88 h10 V80 h12 V96 H400 V130 Z"
              />
              {/* タワーの展望台 */}
              <rect x="193" y="52" width="14" height="5" fill="#0f1115" />
              <rect x="195" y="36" width="10" height="4" fill="#0f1115" />
            </svg>
          </>
        )}

        {/* 文字は画面の上から 2〜3 割。背景の暗い部分だけに載せ、明るい地平線側には重ねない */}
        <div className="relative px-6 pt-[calc(env(safe-area-inset-top)+16dvh)] max-w-md mx-auto">
          <h1 id="photo-intro-title" className="text-3xl font-bold leading-tight text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.45)]">
            東京の風景を、
            <br />
            一番いい時間に。
          </h1>
          <p className="mt-4 text-base text-[#e5e7eb] drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]">
            日の出・日の入りに合わせて、いまから行ける撮影スポットと、いちばんきれいな時間帯がわかります。
          </p>
        </div>
      </div>

      {/* 下: 位置情報の説明とボタン(#0F1115 の上なので、文字は常に読める) */}
      <div className="bg-[#0f1115] px-6 pt-4 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
        <div className="max-w-md mx-auto">
          <div className="flex gap-2.5 text-sm text-photo-muted">
            <MapPin size={18} className="flex-shrink-0 mt-0.5 text-photo-accent" aria-hidden />
            <p>
              <span className="font-semibold text-photo-heading">位置情報を使う理由: </span>
              いまいる場所の近くのスポットを、地図の中心に出すために使います。位置情報は端末の中だけで使い、サーバーには送りません。許可しなくても、地図から探せます。
            </p>
          </div>
          <div className="mt-5 space-y-2">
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
      </div>
    </div>
  );
}
