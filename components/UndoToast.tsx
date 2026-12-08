"use client";

// pro: 削除の直後に、画面の下へ「元に戻す」を10秒出す。画面を移っても残るようレイアウトに置く。
import { useEffect, useState } from "react";
import { restore, UNDO_EVENT, type UndoOffer } from "@/lib/trash";

export default function UndoToast() {
  const [offer, setOffer] = useState<UndoOffer | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const show = (e: Event) => {
      setOffer((e as CustomEvent<UndoOffer>).detail);
      setMessage("削除しました。");
    };
    window.addEventListener(UNDO_EVENT, show);
    return () => window.removeEventListener(UNDO_EVENT, show);
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => { setMessage(""); setOffer(null); }, 10_000);
    return () => clearTimeout(timer);
  }, [message, offer]);

  async function undo() {
    const target = offer!;
    setOffer(null);
    try {
      await restore(target.type, target.id);
      setMessage("元に戻しました。");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "元に戻せませんでした");
    }
  }

  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-[100000] flex justify-center px-4">
      {message && (
        <div className="pointer-events-auto flex items-center gap-4 rounded-xl bg-gray-900 px-4 py-3 text-sm text-white shadow-lg">
          <span>{message}</span>
          {offer && <button type="button" onClick={undo} className="font-bold underline">元に戻す</button>}
        </div>
      )}
    </div>
  );
}
