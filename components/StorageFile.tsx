"use client";

// Storage のパスから写真・図面を表示する共通部品(pro)。
import { useEffect, useRef, useState } from "react";
import { getObjectUrl } from "@/lib/orgStorage";

type ImageProps = {
  path: string;
  alt: string;
  className?: string;
  eager?: boolean; // 印刷する画面では、画面外の画像もすぐ読み込む
  draggable?: boolean;
};

// 画面に近づいたときに読み込む。
export function StorageImage({ path, alt, className = "", eager = false, draggable }: ImageProps) {
  const holder = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(eager);
  const [loaded, setLoaded] = useState<{ path: string; url: string | null } | null>(null);

  useEffect(() => {
    const el = holder.current;
    if (visible || !el) return;
    const observer = new IntersectionObserver(
      (entries) => entries.some((e) => e.isIntersecting) && setVisible(true),
      { rootMargin: "200px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    getObjectUrl(path).then(
      (url) => alive && setLoaded({ path, url }),
      (err) => {
        console.warn("画像の取得に失敗しました", err);
        if (alive) setLoaded({ path, url: null });
      }
    );
    return () => {
      alive = false;
    };
  }, [path, visible]);

  const current = loaded?.path === path ? loaded : null;
  if (current?.url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={current.url} alt={alt} className={className} draggable={draggable} />;
  }
  return (
    <span ref={holder} role="img" aria-label={alt} className={`flex min-h-14 items-center justify-center bg-gray-100 text-xs text-gray-400 ${className}`}>
      {current ? "読み込めません" : "読み込み中…"}
    </span>
  );
}

// 図面・添付を別タブで開くボタン。押したときに取得する。
export function StorageFileLink({ path, className = "", children }: { path: string; className?: string; children: React.ReactNode }) {
  const [failed, setFailed] = useState(false);

  async function open() {
    setFailed(false);
    // 取得を待ってから開くとブロックされるため、先に空のタブを開く
    const tab = window.open("", "_blank");
    try {
      const url = await getObjectUrl(path);
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else {
        window.location.href = url;
      }
    } catch (err) {
      console.warn("ファイルの取得に失敗しました", err);
      tab?.close();
      setFailed(true);
    }
  }

  return (
    <button type="button" onClick={open} className={`text-left ${className}`}>
      {children}
      {failed && <span className="ml-2 text-xs text-red-600">開けませんでした</span>}
    </button>
  );
}
