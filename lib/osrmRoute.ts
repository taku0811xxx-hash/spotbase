// 道路に沿った経路の、外部への問い合わせはここ1か所にまとめる(外部依存なし)。
// 機密の移動経路の座標を外部へ送らないため、pro では無効(公開デモサーバーへ送信しない)。
// 将来、自前の経路サーバーに切り替える場合は、このファイルを差し替える。
// pro 以外は従来どおり OSRM の公開デモサーバーを使う。

// デモサーバーの応答が遅くても地図の表示を止めないよう、短めに設定する
const OSRM_TIMEOUT_MS = 5000;

export function isRoadRoutingEnabled(mode: string): boolean {
  return mode !== "pro";
}

// 2点間の経路形状([lat,lng][])を返す。無効・取得できない場合は null(呼び出し側は直線で結ぶ)
export async function fetchRoadRoute(
  mode: string,
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
  fetcher: typeof fetch = fetch
): Promise<[number, number][] | null> {
  if (!isRoadRoutingEnabled(mode)) return null;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);
  try {
    const url =
      `https://router.project-osrm.org/route/v1/driving/` +
      `${a.lng},${a.lat};${b.lng},${b.lat}?geometries=geojson&overview=full`;
    const res = await fetcher(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      code?: string;
      routes?: { geometry?: { coordinates?: [number, number][] } }[];
    };
    if (data.code !== "Ok") return null;
    const coords = data.routes?.[0]?.geometry?.coordinates;
    if (!coords || coords.length < 2) return null;
    // OSRMは[経度, 緯度]の順で返すため、[緯度, 経度]に変換する
    return coords.map(([lng, lat]) => [lat, lng] as [number, number]);
  } catch (error) {
    console.warn("[経路補間] OSRMルート取得に失敗しました(直線/破線にフォールバックします):", error);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}
