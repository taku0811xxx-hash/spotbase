"use client";

import { useEffect, useState } from "react";
import L from "leaflet";
import { useMap } from "react-leaflet";

// 地図の上に浮かぶ要素のホイールを地図へ伝えない(要素内のスクロールはそのまま)。
// ref に渡して使う。同じ要素に何度呼んでも二重登録されない。
export function blockWheelZoom(el: HTMLElement | null) {
  if (!el) return;
  el.dataset.noWheelZoom = "";
  L.DomEvent.disableScrollPropagation(el);
}

// 地図を含むページ(または外枠の要素)が縦にスクロールできるか
function hasScrollableAncestor(el: HTMLElement) {
  if (document.documentElement.scrollHeight > window.innerHeight + 1) return true;
  for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return true;
  }
  return false;
}

// ホイール拡大縮小の補助(MapContainer の中に置く)。
// - ズームボタン等の Leaflet コントロール上では拡大縮小しない。
// - ページ自体が縦にスクロールできる画面(PCレイアウトで高さ600px未満など)では、
//   Ctrl / ⌘ を押しているときだけ拡大縮小し、それ以外はページのスクロールを優先する。
export default function MapWheelGuard() {
  const map = useMap();
  const [hint, setHint] = useState("");

  useEffect(() => {
    const container = map.getContainer();
    blockWheelZoom(container.querySelector<HTMLElement>(".leaflet-control-container"));

    let timer: number | undefined;
    function handleWheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey) return setHint("");
      if (!hasScrollableAncestor(container)) return;
      if ((e.target as Element).closest("[data-no-wheel-zoom], .leaflet-popup")) return;
      // Leaflet に渡さない。preventDefault しないのでページはスクロールする。
      e.stopPropagation();
      setHint(/Mac/.test(navigator.userAgent) ? "⌘" : "Ctrl");
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setHint(""), 1500);
    }
    // Leaflet より先に受け取るため capture で登録する
    container.addEventListener("wheel", handleWheel, { capture: true, passive: true });
    return () => {
      container.removeEventListener("wheel", handleWheel, { capture: true });
      window.clearTimeout(timer);
    };
  }, [map]);

  if (!hint) return null;
  return (
    <div role="status" className="pointer-events-none absolute inset-0 z-[3000] flex items-center justify-center">
      <p className="sb-panel px-4 py-2 text-sm font-bold text-ink">{hint}キーを押しながらスクロールで拡大縮小</p>
    </div>
  );
}
