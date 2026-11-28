// 現場中心を原点とした局所座標(等距離投影)。y は北が上になるよう反転する。
// 簡易見取り図(OverviewCanvas)と描き込み(AnnotationSvgLayer)で同じ式を共有する。
export function makeProjector(c: { lat: number; lng: number }, half: number, size: number) {
  const kx = 111320 * Math.cos((c.lat * Math.PI) / 180);
  const ky = 110540;
  const s = size / (half * 2);
  return (lng: number, lat: number): [number, number] => [
    size / 2 + (lng - c.lng) * kx * s,
    size / 2 - (lat - c.lat) * ky * s,
  ];
}
