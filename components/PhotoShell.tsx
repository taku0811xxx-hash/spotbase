"use client";

// 「ここトレ！」(photoモード)専用: 画面の共通の枠。
// ページ枠(背景・高さ)+ヘッダー+下部ナビ+「投稿」「ログイン」のモーダルをまとめて持つ。
// 各ページはこの中に本文だけを置く。本文の下端には、下部ナビの高さ分の余白
// (PHOTO_BOTTOM_NAV_SAFE_PADDING_CLASS)を自分で付けること。
// ログインを求めたいときは、ref 経由で requestLogin() を呼ぶ(イベントハンドラ内で使う)。
import { useImperativeHandle, useState, type Ref } from "react";
import { useAuth } from "@/components/AuthProvider";
import AuthModal from "@/components/AuthModal";
import PhotoBottomNav from "@/components/PhotoBottomNav";
import PhotoHeader from "@/components/PhotoHeader";
import PhotoUploadModal from "@/components/PhotoUploadModal";

export type PhotoShellHandle = {
  // ログインモーダルを開く
  requestLogin: () => void;
};

type Props = {
  children: React.ReactNode;
  // fixed: 画面の高さに固定(ホーム・地図。本文側でスクロールする) / scroll: 内容に合わせて伸びる
  layout?: "fixed" | "scroll";
  // 投稿が完了したとき(一覧の再取得など)。省略時は何もしない
  onPosted?: () => void | Promise<void>;
  ref?: Ref<PhotoShellHandle>;
};

export default function PhotoShell({ children, layout = "scroll", onPosted, ref }: Props) {
  const { user } = useAuth();
  const [showUpload, setShowUpload] = useState(false);
  const [initialFiles, setInitialFiles] = useState<File[]>([]);
  const [showAuth, setShowAuth] = useState(false);

  useImperativeHandle(ref, () => ({ requestLogin: () => setShowAuth(true) }), []);

  return (
    <div
      className={`w-full max-w-full overflow-x-hidden flex flex-col bg-photo-page ${
        layout === "fixed" ? "h-[100dvh]" : "min-h-[100dvh]"
      }`}
    >
      <PhotoHeader />
      {children}
      <PhotoBottomNav
        onRequestUpload={() => {
          if (!user) {
            setShowAuth(true);
            return false;
          }
          return true;
        }}
        onFilesSelected={(files) => {
          setInitialFiles(files);
          setShowUpload(true);
        }}
      />
      {showUpload && (
        <PhotoUploadModal
          initialFiles={initialFiles}
          onClose={() => setShowUpload(false)}
          onCreated={() => {
            void onPosted?.();
          }}
        />
      )}
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
    </div>
  );
}
