"use client";

// 「ここトレ！」(photoモード)専用: 未ログインのゲストが「いいね」「保存」「新規投稿」等の
// アクションを行おうとした際に割り込み表示する「会員登録・ログインが必要です」モーダル。
// ボタンからログイン画面(/login)・新規会員登録画面(/signup)へ遷移する。
//
// 呼び出し元(LikeSaveButtonsやトップページのヘッダー等)はギャラリーのgrid/flexレイアウトの
// 奥深くにネストされていることがあるため、そのままDOM上の子として描画すると祖先要素の
// transform/overflow等の影響でfixed配置が崩れる(画面左端に縦長で潰れる)ことがある。
// createPortalでdocument.body直下に描画し、レイアウトの影響を受けないようにする。
import PhotoModal from "@/components/PhotoModal";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  onClose: () => void;
};

export default function AuthModal({ onClose }: Props) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  function goToLogin() {
    onClose();
    try {
      router.push("/login");
    } catch (error) {
      console.error("ここトレ！: ログイン画面への遷移に失敗しました", error);
    }
  }

  function goToSignup() {
    onClose();
    try {
      router.push("/signup");
    } catch (error) {
      console.error("ここトレ！: 新規登録画面への遷移に失敗しました", error);
    }
  }

  if (!mounted) return null;

  return (
    // 地図(Leaflet、z-index:1000)・下部ナビより手前に出す(重ね順は PhotoModal が持つ)
    <PhotoModal
      onClose={onClose}
      portal
      blur
      size="sm"
      overlayClassName="p-4"
      panelClassName="relative p-6 shadow-photo-modal text-center"
    >
        <button
          onClick={onClose}
          className="photo-tap absolute top-4 right-5 text-photo-faint hover:text-photo-body text-xl leading-none"
          aria-label="閉じる"
        >
          ×
        </button>

        <div className="text-3xl mb-2">📸</div>
        <h2 className="text-lg font-bold text-photo-ink mb-1">会員登録・ログインが必要です</h2>
        <p className="text-sm text-photo-muted mb-6">
          無料会員登録をして、お気に入りの写真や撮影スポットを保存・投稿しよう！
        </p>

        <div className="space-y-2.5">
          <button
            onClick={goToLogin}
            className="w-full rounded-photo-control py-2.5 text-sm font-semibold text-photo-on-accent photo-gradient-accent hover:shadow-photo-float transition-shadow"
          >
            ログイン
          </button>
          <button
            onClick={goToSignup}
            className="w-full flex items-center justify-center gap-2 border border-photo-line-strong rounded-photo-control py-2.5 text-sm font-semibold text-photo-body hover:bg-photo-surface-sub transition-colors"
          >
            新規会員登録
          </button>
        </div>

        <button
          onClick={onClose}
          className="mt-4 text-xs text-photo-faint hover:text-photo-body-sub underline"
        >
          今はしない
        </button>
    </PhotoModal>
  );
}
