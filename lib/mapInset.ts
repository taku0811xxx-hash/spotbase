// 地図の上に重なる左メニュー(data-map-left-panel)を避けて、見えている領域を基準に地図を動かす。
// 幅は画面上のメニューを測る(幅の指定はメニュー側の1か所だけ)。
// PC(マウス操作・幅1024px以上)以外と、メニューが無いときは 0(従来どおり)。
import type { LatLng, Map as LeafletMap } from "leaflet";

export function leftInset(map: LeafletMap): number {
  if (!window.matchMedia("(pointer: fine) and (min-width: 1024px)").matches) return 0;
  const panel = document.querySelector("[data-map-left-panel]");
  const box = panel?.getBoundingClientRect();
  if (!box?.width) return 0;
  return Math.max(0, box.right - map.getContainer().getBoundingClientRect().left);
}

// latlng が見えている領域の中心に来るときの、地図の中心
export function insetCenter(map: LeafletMap, latlng: LatLng, zoom: number): LatLng {
  const inset = leftInset(map);
  return inset ? map.unproject(map.project(latlng, zoom).subtract([inset / 2, 0]), zoom) : latlng;
}

// fitBounds / flyToBounds 用の余白
export const insetPadding = (map: LeafletMap, pad = 0) => ({
  paddingTopLeft: [pad + leftInset(map), pad] as [number, number],
  paddingBottomRight: [pad, pad] as [number, number],
});
