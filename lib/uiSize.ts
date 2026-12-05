// 地図ピンの倍率。基準の44pxに対する --sb-pin-size(app/globals.css)の比。
// Leaflet のアイコンは寸法を JS で指定するため、CSS のトークンをここで読み取る。
// 読み込み時の値を使うので、画面幅を切り替えた場合は再読み込みで反映される。
export function pinScale(): number {
  if (typeof document === "undefined") return 1;
  const size = parseFloat(getComputedStyle(document.body).getPropertyValue("--sb-pin-size"));
  return size > 0 ? size / 44 : 1;
}
