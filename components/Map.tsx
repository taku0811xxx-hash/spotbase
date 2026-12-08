"use client";

import Icon from "@/components/icons/Icon";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  Pane,
  useMap,
  useMapEvents, ZoomControl
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import MapWheelGuard, { blockWheelZoom } from "./MapWheelGuard";
import { pinScale } from "@/lib/uiSize";
import SitePinLayer from "./SitePinLayer";
import type { Pin } from "@/lib/pins";
import type { RoadSuggestion } from "@/lib/roads";
import type { Incident } from "@/lib/incidents";
import type { BreakingAlert } from "@/lib/breaking/parseLocation";
import type { CrewMember, CrewStatus } from "@/lib/dummyCrew";
import type { PathPoint } from "@/lib/userPathHistory";
import { getDailyLocationHistory, todayDateKey, yesterdayDateKey } from "@/lib/locationHistory";
import { buildRoutePieces, type RoutePiece } from "@/lib/routeInterpolation";
import { isRoadRoutingEnabled } from "@/lib/osrmRoute";
import { APP_MODE } from "@/lib/config";
import { CREW_STATUS_STYLE } from "./statusStyle";
// 気象・災害系レイヤー(ハザードマップ/雨雲レーダー/警報注意報)のON/OFFボタンは
// UIから削除した。タイルレイヤー自体は関連stateが常にfalseのため描画されない
// (Pane構成やz-index調整を壊さないよう、レイヤー本体のコードは維持している)。
import { HazardMapTileLayer } from "./HazardMapLayer";
import { insetCenter, insetPadding, leftInset } from "@/lib/mapInset";
import {
  RainRadarTileLayer,
  RainRadarPreloader,
  RainRadarTimeControl,
  useRainRadarFrames,
  WarningPolygonLayer,
  WarningLabelLayer,
} from "./WeatherLayers";

// 「現在地表示」ボタンをUI上に表示するかどうか。
// 位置情報共有・GPS追跡系のUIを画面から非表示にする方針のためfalse。
// LocateControl自体のロジックは削除せず保持している(将来のロケクルー管理機能で再利用予定)。
const SHOW_LOCATE_CONTROL = false;

// 地図上の「自分自身の現在地マーカー」(青い光暈付きドット)を描画するかどうか。
// 位置情報関連のUIを地図上から完全に取り除く方針のためfalse。
// マーカーの算出ロジック(userLocation/crewMembersからの自己位置特定、
// ポップアップ内容等)は削除せず保持しており、将来の「ロケクルー管理」
// 機能で再利用する想定。trueに戻せば再表示できる。
const SHOW_SELF_LOCATION_MARKER = false;

// すべてのピンを --sb-pin-size の比率で拡大縮小する(中の図形はそのまま)。
const PIN_SCALE = pinScale();
function sizedIcon(options: L.DivIconOptions): L.DivIcon {
  const [w, h] = options.iconSize as [number, number];
  const scaled = (p: L.PointExpression | undefined) => {
    const [x, y] = p as [number, number];
    return [x * PIN_SCALE, y * PIN_SCALE] as [number, number];
  };
  return L.divIcon({
    ...options,
    html: `<div style="position:relative;width:${w}px;height:${h}px;transform:scale(${PIN_SCALE});transform-origin:0 0">${options.html}</div>`,
    iconSize: scaled(options.iconSize),
    iconAnchor: scaled(options.iconAnchor),
    popupAnchor: options.popupAnchor && scaled(options.popupAnchor),
  });
}

// 地図ピン共通のしずく型(約44px幅・濃い縁取り)。中身はコード内の定数だけを入れる。
function dropPinSvg(fill: string, inner: string, width = 44) {
  const height = Math.round((width * 54) / 44);
  return `<svg width="${width}" height="${height}" viewBox="0 0 44 54" xmlns="http://www.w3.org/2000/svg">
    <path d="M22 2C11 2 3 10 3 21c0 14 19 31 19 31s19-17 19-31C41 10 33 2 22 2z" fill="${fill}" stroke="#1c1b19" stroke-width="3"/>
    ${inner}
  </svg>`;
}

function dropPin(fill: string, inner: string, width = 44, className = "") {
  const height = Math.round((width * 54) / 44);
  return sizedIcon({
    className,
    html: dropPinSvg(fill, inner, width),
    iconSize: [width, height],
    iconAnchor: [width / 2, height - 2],
    popupAnchor: [0, -height + 6],
  });
}

// 登録済み現場(青)。選択中は拡大し、朱色+白い内輪で強調する。
const sitePinIcon = dropPin("#1d4e89", '<circle cx="22" cy="21" r="8" fill="#fff"/>');
const selectedSitePinIcon = dropPin(
  "#c2410c",
  '<circle cx="22" cy="21" r="11" fill="#fff"/><circle cx="22" cy="21" r="5" fill="#1c1b19"/>',
  58,
  "sb-pin-selected"
);

// 検索でヒットした「まだ未登録の場所」用の、立体感のある赤いピンアイコン。
// 外部画像に依存せず、SVGで自前描画しているので表示崩れが起きない。
const searchIcon = sizedIcon({
  className: "",
  html: `
    <svg width="32" height="42" viewBox="0 0 32 42" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="pinGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#f87171"/>
          <stop offset="100%" stop-color="#b91c1c"/>
        </linearGradient>
        <radialGradient id="pinHighlight" cx="35%" cy="30%" r="60%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.55"/>
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <ellipse cx="16" cy="39" rx="7" ry="2.2" fill="rgba(0,0,0,0.35)"/>
      <path d="M16 0C7.2 0 0 7.2 0 16c0 11 16 26 16 26s16-15 16-26C32 7.2 24.8 0 16 0z"
            fill="url(#pinGrad)" stroke="#7f1d1d" stroke-width="1"/>
      <path d="M16 0C7.2 0 0 7.2 0 16c0 11 16 26 16 26s16-15 16-26C32 7.2 24.8 0 16 0z"
            fill="url(#pinHighlight)"/>
      <circle cx="16" cy="16" r="6" fill="white" opacity="0.95"/>
    </svg>
  `,
  iconSize: [32, 42],
  iconAnchor: [16, 42],
  popupAnchor: [0, -38],
});

// 速報事案用のアイコン（赤色でパルス点滅効果付き）
const incidentIcon = sizedIcon({
  className: "incident-marker",
  html: `
    <style>
      @keyframes pulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.6; }
      }
      .incident-marker {
        animation: pulse 1.5s ease-in-out infinite;
      }
    </style>
    ${dropPinSvg("#cc0000", '<circle cx="22" cy="21" r="11" fill="#fff"/><text x="22" y="28" text-anchor="middle" font-size="19" font-weight="bold" fill="#990000">!</text>')}
  `,
  iconSize: [44, 54],
  iconAnchor: [22, 52],
  popupAnchor: [0, -48],
});

// 未確認速報ピン用のアイコン（黄色でパルス波紋効果付き）
const breakingAlertIcon = sizedIcon({
  className: "breaking-alert-marker",
  html: `
    <style>
      @keyframes ripple {
        0%, 100% {
          box-shadow: 0 0 0 0 rgba(234, 179, 8, 0.7);
        }
        50% {
          box-shadow: 0 0 0 10px rgba(234, 179, 8, 0);
        }
      }
      .breaking-alert-marker {
        animation: ripple 1.2s ease-in-out infinite;
      }
    </style>
    <svg width="44" height="44" viewBox="0 0 44 44" xmlns="http://www.w3.org/2000/svg">
      <path d="M22 3 L42 40 L2 40 Z" fill="#f59e0b" stroke="#1c1b19" stroke-width="3" stroke-linejoin="round"/>
      <text x="22" y="35" text-anchor="middle" font-size="18" font-weight="bold" fill="#1c1b19">!!</text>
    </svg>
  `,
  iconSize: [44, 44],
  iconAnchor: [22, 40],
  popupAnchor: [0, -38],
});

// 現在地(GPS)用のアイコン。青い光暈付きのドットで、他のピンと混同しないようにする。
const userLocationIcon = sizedIcon({
  className: "",
  html: `
    <div style="position:relative;width:22px;height:22px;">
      <div style="position:absolute;inset:-8px;border-radius:9999px;background:rgba(37,99,235,0.25);"></div>
      <div style="position:absolute;inset:0;border-radius:9999px;background:#2563eb;border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,0.4);"></div>
    </div>
  `,
  iconSize: [22, 22],
  iconAnchor: [11, 11],
  popupAnchor: [0, -11],
});

// クルー用ピンアイコンをキャッシュしつつステータスごとに生成する
// (このファイルは default export のコンポーネント名が `Map` のため、
//  組み込みの Map クラスは globalThis 経由で参照する必要がある)
const crewIconCache = new globalThis.Map<CrewStatus, L.DivIcon>();
function getCrewIcon(status: CrewStatus): L.DivIcon {
  const cached = crewIconCache.get(status);
  if (cached) return cached;

  const st = CREW_STATUS_STYLE[status] ?? CREW_STATUS_STYLE["待機中"];
  // 形と色でステータスを示す(帰社中は中抜きの丸)
  const icon = sizedIcon({
    className: "",
    html: `
      <svg width="44" height="44" viewBox="0 0 44 44" xmlns="http://www.w3.org/2000/svg">
        <title>${status}</title>
        <path d="${st.path}" fill="${st.hollow ? "#faf7f2" : st.color}" stroke="#1c1b19" stroke-width="3" stroke-linejoin="round"/>
        ${st.hollow ? `<circle cx="22" cy="22" r="12" fill="none" stroke="${st.color}" stroke-width="5"/>` : `<circle cx="22" cy="26" r="5" fill="#fff"/>`}
      </svg>
    `,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    popupAnchor: [0, -22],
  });
  crewIconCache.set(status, icon);
  return icon;
}

// クルー移動経路の「滞在ポイント」用アイコン(時計マーク付きの丸ピン)。
// クルー本体のピン(涙型)とは形を変えて区別できるようにする。
const stayPointIcon = sizedIcon({
  className: "",
  html: `
    <svg width="26" height="26" viewBox="0 0 26 26" xmlns="http://www.w3.org/2000/svg">
      <circle cx="13" cy="13" r="11" fill="#ea580c" stroke="#7c2d12" stroke-width="2"/>
      <circle cx="13" cy="13" r="6.5" fill="white"/>
      <path d="M13 8.5v4.8l3.2 1.9" stroke="#ea580c" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `,
  iconSize: [26, 26],
  iconAnchor: [13, 13],
  popupAnchor: [0, -13],
});


type SearchMarker = { lat: number; lng: number; label: string; address: string };

/**
 * Leafletのmapインスタンスが「操作可能な状態」かどうかを判定する。
 *
 * setView/panTo等をコンポーネントのアンマウント後(画面遷移後)や、DOM要素の
 * レンダリングが完了する前に呼び出すと、Leaflet内部で座標キャッシュ
 * (_leaflet_pos)を参照できず "Cannot read properties of undefined
 * (reading '_leaflet_pos')" という実行時エラーになる。
 * これは主に、GPSの非同期コールバック(getCurrentPosition/watchPosition)や
 * setTimeoutが、mapがremove()された後・DOMにコンテナがまだ無い状態で
 * 発火した場合に起きる。呼び出し側は必ずこのガードを通してから
 * map操作を行うこと。
 */
function isMapReady(map: L.Map | null | undefined): boolean {
  if (!map) return false;
  try {
    // map.remove() 済み、またはまだDOMにマウントされていない場合は
    // getContainer() が null/undefined を返す(内部的には _container)
    const container = map.getContainer();
    return !!container && document.body.contains(container);
  } catch {
    // getContainer() 自体が例外を投げるケース(removeされた直後など)
    return false;
  }
}

/**
 * 座標の有効性をチェックするヘルパー関数
 * @param lat - 緯度
 * @param lng - 経度
 * @returns 座標が有効な場合 true、無効な場合 false
 */
function isValidCoordinate(lat: any, lng: any): boolean {
  const numLat = Number(lat);
  const numLng = Number(lng);

  return (
    Number.isFinite(numLat) &&
    Number.isFinite(numLng) &&
    !isNaN(numLat) &&
    !isNaN(numLng) &&
    numLat >= -90 &&
    numLat <= 90 &&
    numLng >= -180 &&
    numLng <= 180
  );
}

/**
 * 座標を堅牢に抽出するヘルパー関数
 * 複数のプロパティ名形式、ネスト構造、GeoJSON、配列形式に対応
 * @param obj - 座標を含むオブジェクト
 * @returns { lat: number, lng: number } | null
 */
function extractLatLng(obj: any): { lat: number; lng: number } | null {
  if (!obj || typeof obj !== "object") {
    return null;
  }

  // 直接のプロパティまたはネストされた座標オブジェクトに対応
  const target = obj.location || obj.coords || obj.geometry || obj;

  let lat = target.lat ?? target.latitude;
  let lng = target.lng ?? target.longitude ?? target.lon;

  // GeoJSON 形式: coordinates: [lng, lat]
  if (Array.isArray(target.coordinates) && target.coordinates.length >= 2) {
    lng = target.coordinates[0];
    lat = target.coordinates[1];
  }

  // 配列形式: [lat, lng]
  if (Array.isArray(target) && target.length >= 2) {
    lat = target[0];
    lng = target[1];
  }

  // 数値に変換
  const numLat = Number(lat);
  const numLng = Number(lng);

  // 厳格なバリデーション
  if (
    Number.isFinite(numLat) &&
    Number.isFinite(numLng) &&
    !isNaN(numLat) &&
    !isNaN(numLng) &&
    numLat >= -90 &&
    numLat <= 90 &&
    numLng >= -180 &&
    numLng <= 180
  ) {
    return { lat: numLat, lng: numLng };
  }

  return null;
}

type Props = {
  pins: Pin[];
  center?: [number, number];
  flyTo?: { lat: number; lng: number } | null;
  searchMarker?: SearchMarker | null;
  onSelectPin?: (pin: Pin) => void;
  selectedPin?: Pin | null; // 現在選択中のピン（戻るボタン用）
  showDetailPanel?: boolean; // 詳細パネル開閉状態
  roadSuggestions?: RoadSuggestion[]; // 駐車の候補道路
  stopSuggestions?: RoadSuggestion[]; // 駐停車の候補道路
  hoveredRoadKey?: string | null; // 一覧でホバー中の道路(park-123 / stop-456 の形式)
  incidents?: Incident[]; // 速報事案
  breakingAlerts?: BreakingAlert[]; // 未確認速報ピン
  userLocation?: { lat: number; lng: number } | null; // ログイン時に取得した現在地(GPS)。出動中/一時表示中のみ渡される想定(表示ON/OFFの制御は呼び出し側で行う)
  lastKnownLocation?: { lat: number; lng: number } | null; // 直近に取得済みの現在地(表示ON/OFF状態に関わらず常に渡す)。「現在地を表示」ボタン押下時、再取得を待たずに即座にflyToするためのキャッシュとして使う
  crewMembers?: CrewMember[]; // 報道クルー/スタッフの位置情報(ダミーデータ)
  showPins?: boolean; // 現場ピンを地図上に表示するか(現場一覧メニュー開閉と連動。省略時は常時表示)
  dispatchListOpen?: boolean; // 現場一覧メニューの開閉状態(地図幅が変わるためinvalidateSizeのトリガーに使う)
  onLocated?: (loc: { lat: number; lng: number }) => void; // 現在地表示ボタン押下時のコールバック
  myProfile?: { name: string; category: string; phone?: string } | null; // 自分の現在地マーカーのポップアップに表示するログインユーザー情報
  myStatus?: CrewStatus; // 自分の現在のステータス(ユーザーステータスパネルと連動)
  selfLocationHistory?: PathPoint[]; // 実機watchPositionから蓄積された自分の移動経路(呼び出し側で距離フィルタリング・永続化済み、当日分のみ)
  selfUid?: string | null; // 自分自身のuid。「経路を見る」機能でlocation_historiesから過去日の履歴を取得する際に使う(isOnline:false等でcrewMembersに自分が含まれない場合の保険)
};

// 自分の移動経路を表す特別なID。crewMembersのidと衝突しない専用の値として扱う。
const SELF_ROUTE_ID = "__self__";

// CSS for Leaflet controls positioning
const mapStyles = `
  .leaflet-control-zoom {
    margin-right: 10px;
    margin-bottom: 10px;
    border-radius: 6px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
  }
  .leaflet-control-zoom a {
    width: 36px;
    height: 36px;
    line-height: 36px;
    font-size: 18px;
  }
  @media (max-width: 767px) {
    .leaflet-control-zoom {
      margin-right: 8px;
      margin-bottom: 80px;
    }
    .leaflet-control-zoom a {
      width: 32px;
      height: 32px;
      line-height: 32px;
      font-size: 16px;
    }
  }
`;

// 地図の初期化とコンテナサイズの再計算を行うコンポーネント
// SSR/初期描画時のLeafletレンダリング遅延を防ぐ。
// ログイン直後などはコンテナ(親要素)のレイアウト確定・アニメーション・
// 仮想キーボードの開閉が完了する前にLeafletがサイズを計測してしまい、
// 実際のコンテナ幅とズレたまま(=拡大・はみ出しに見える)描画されることが
// あるため、マウント直後に加えて100〜300ms後にも再計測を行う。
// あわせて、画面リサイズ時・タブ/アプリのフォアグラウンド復帰時にも
// invalidateSize()を実行し、ズレを解消し続ける。
function MapInitializer() {
  const map = useMap();
  useEffect(() => {
    // マウント直後に invalidateSize() を実行し、タイル描画を即座に開始
    // これによりタッチ操作待たずに地図が表示される
    map.invalidateSize();

    // 親要素のレイアウト確定を待ってから再計測する(複数回試行することで、
    // アニメーション時間の違いや端末差を吸収する)
    const timeoutIds = [100, 200, 300].map((delay) =>
      setTimeout(() => {
        if (!isMapReady(map)) return;
        map.invalidateSize();
      }, delay)
    );

    function handleWindowResize() {
      if (!isMapReady(map)) return;
      map.invalidateSize();
    }

    function handleVisibilityChange() {
      // タブ切り替え・アプリのバックグラウンド/フォアグラウンド復帰時。
      // 非表示中はコンテナのサイズが0で計測されている可能性があるため、
      // 復帰直後に再計測する。
      if (document.visibilityState !== "visible") return;
      if (!isMapReady(map)) return;
      map.invalidateSize();
    }

    window.addEventListener("resize", handleWindowResize);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      timeoutIds.forEach(clearTimeout);
      window.removeEventListener("resize", handleWindowResize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [map]);
  return null;
}

// 詳細パネル開閉時に地図をリサイズして再センタリング
function PanelResizeHandler({ showDetailPanel, selectedPin, dispatchListOpen }: { showDetailPanel: boolean; selectedPin: any | null; dispatchListOpen?: boolean }) {
  const map = useMap();
  useEffect(() => {
    // 詳細パネル開閉時に map.invalidateSize() を実行
    map.invalidateSize();

    // アニメーション完了を待ってから再度 invalidateSize() と再センタリング
    const timeoutId = setTimeout(() => {
      // タイマー発火時点でmapが既にアンマウント/remove済みでないことを確認
      // (_leaflet_pos エラー対策: コンポーネントが画面遷移等で消えた後に
      // このコールバックが呼ばれるケースがあるため)
      if (!isMapReady(map)) return;

      map.invalidateSize();

      // 選択中のピンが存在する場合は再センタリング
      if (selectedPin && selectedPin.lat && selectedPin.lng) {
        if (!isValidCoordinate(selectedPin.lat, selectedPin.lng)) return;

        const latlng = L.latLng(selectedPin.lat, selectedPin.lng);
        try {
          map.setView(insetCenter(map, latlng, map.getZoom()), map.getZoom(), { animate: true });
        } catch (error) {
          console.error("PanelResizeHandler: setView エラー", error);
        }
      }
    }, 200);

    return () => clearTimeout(timeoutId);
  }, [showDetailPanel, selectedPin, dispatchListOpen, map]);
  return null;
}

// 検索結果などで特定の場所にフォーカスした時に地図を移動させるための内部コンポーネント
function FlyToLocation({ target }: { target: any | null | undefined }) {
  const map = useMap();
  useEffect(() => {
    if (!target) return;

    // 座標を堅牢に抽出
    const coords = extractLatLng(target);

    // 有効な座標が取得できない場合は、絶対に flyTo を呼び出さずに return
    if (!coords) {
      return;
    }

    // 最終確認: 座標が本当に有効であることをもう一度チェック
    if (!isValidCoordinate(coords.lat, coords.lng)) {
      return;
    }

    // レンダリング完了後に確実に中心移動するため、わずかな遅延を設定
    // クロージャで coords を保存して、変更の影響を受けないようにする
    const savedLat = coords.lat;
    const savedLng = coords.lng;

    const timeoutId = setTimeout(() => {
      // タイマー発火時点でmapが既にアンマウント/remove済みでないことを確認
      // (_leaflet_pos エラー対策)
      if (!isMapReady(map)) return;

      // 最後のセーフティチェック: 座標が本当に有効であることを確認
      if (!isValidCoordinate(savedLat, savedLng)) {
        return;
      }

      // Leaflet に L.latLng オブジェクトとして明示的に渡す
      const latlng = L.latLng(savedLat, savedLng);

      // setView を使用して地図を移動（flyTo のバージョン依存問題を回避）
      try {
        map.setView(insetCenter(map, latlng, 16), 16, { animate: true, duration: 1.2 });
      } catch (error) {
        console.error("FlyToLocation: 地図移動エラー", { error, savedLat, savedLng });
      }
    }, 100);

    return () => clearTimeout(timeoutId);
  }, [target, map]);
  return null;
}

// ピン選択時に地図の中心を自動設定するコンポーネント
function FlyToSelectedPin({ selectedPin }: { selectedPin: any | null | undefined }) {
  const map = useMap();
  useEffect(() => {
    if (!selectedPin) return;

    // 座標を堅牢に抽出
    const coords = extractLatLng(selectedPin);

    // 有効な座標が取得できない場合は、絶対に flyTo を呼び出さずに return
    if (!coords) {
      return;
    }

    // 最終確認: 座標が本当に有効であることをもう一度チェック
    if (!isValidCoordinate(coords.lat, coords.lng)) {
      return;
    }

    // レンダリング完了後に確実に中心移動するため、わずかな遅延を設定
    // クロージャで coords を保存して、変更の影響を受けないようにする
    const savedLat = coords.lat;
    const savedLng = coords.lng;

    const timeoutId = setTimeout(() => {
      // タイマー発火時点でmapが既にアンマウント/remove済みでないことを確認
      // (_leaflet_pos エラー対策)
      if (!isMapReady(map)) return;

      // 最後のセーフティチェック: 座標が本当に有効であることを確認
      if (!isValidCoordinate(savedLat, savedLng)) {
        return;
      }

      // Leaflet に L.latLng オブジェクトとして明示的に渡す
      const latlng = L.latLng(savedLat, savedLng);

      // setView を使用して地図を移動（flyTo のバージョン依存問題を回避）
      try {
        map.setView(insetCenter(map, latlng, 16), 16, { animate: true, duration: 1.2 });
      } catch (error) {
        console.error("FlyToSelectedPin: 地図移動エラー", { error, savedLat, savedLng });
      }
    }, 100);

    return () => clearTimeout(timeoutId);
  }, [selectedPin, map]);
  return null;
}

// クルーの移動経路(path)全体が収まるよう地図の表示範囲を自動調整するコンポーネント。
// 「経路を見る」がクリックされた際に一度だけfitBoundsする。
function RouteFitBounds({ path }: { path: [number, number][] | null | undefined }) {
  const map = useMap();
  useEffect(() => {
    if (!path || path.length === 0) return;

    const validPoints = path.filter(([lat, lng]) => isValidCoordinate(lat, lng));
    if (validPoints.length === 0) return;

    const timeoutId = setTimeout(() => {
      if (!isMapReady(map)) return;
      try {
        const bounds = L.latLngBounds(validPoints.map(([lat, lng]) => L.latLng(lat, lng)));
        map.fitBounds(bounds, { ...insetPadding(map, 60), maxZoom: 16, animate: true });
      } catch (error) {
        console.error("RouteFitBounds: 地図移動エラー", error);
      }
    }, 100);

    return () => clearTimeout(timeoutId);
  }, [path, map]);
  return null;
}

// 現在地表示ボタン - 押下時にGPSで現在地を取得し、地図の中心をスムーズに移動させる。
// 高精度測位が失敗(タイムアウト/測位不能)した場合は、自動的に標準精度(Wi-Fi/IP測位)で
// 再試行する二段階フォールバックを行う。権限拒否や両方失敗時も例外を投げず、
// console.warnに留めつつ画面上に分かりやすい通知を表示する。
// 既に直近の現在地(lastKnownLocation)が分かっている場合は、GPS再取得を待たずに
// 即座にそこへflyToしてから、裏側で最新の位置情報取得を継続する(体感速度向上)。
function LocateControl({
  onLocated,
  lastKnownLocation,
}: {
  onLocated?: (loc: { lat: number; lng: number }) => void;
  lastKnownLocation?: { lat: number; lng: number } | null;
}) {
  const map = useMap();
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // getCurrentPositionはwatchPositionと違いclearWatchで途中キャンセルできない
  // 一回きりの非同期コールバックのため、コンポーネントが既にアンマウントされた後に
  // 結果が返ってきてmap.setView等を呼んでしまう(_leaflet_posエラーの原因になる)
  // ケースをこのrefで防ぐ。
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!errorMessage) return;
    const timer = setTimeout(() => setErrorMessage(null), 5000);
    return () => clearTimeout(timer);
  }, [errorMessage]);

  function describeError(error: GeolocationPositionError): string {
    if (error.code === error.PERMISSION_DENIED) {
      return "現在地の取得が許可されていません。位置情報の利用を許可してください";
    }
    return "現在地を取得できませんでした。電波状況の良い場所で再度お試しください";
  }

  function handleSuccess(pos: GeolocationPosition) {
    // コンポーネントが既にアンマウントされている、またはmapインスタンスが
    // 既にremove()されている場合はflyTo等を呼び出さない(_leaflet_pos対策)
    if (!mountedRef.current || !isMapReady(map)) return;

    const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    console.log("[GPS Debug]", pos);
    // 位置情報の取得自体には成功しているので、直前の(あるいはキャッシュflyTo後に
    // 表示されたままの)エラー表示は確実にクリアする。地図移動処理(flyTo)側の
    // 例外は下のtry/catchで完全に切り離し、位置情報取得エラーとは混同しない。
    setErrorMessage(null);
    try {
      map.flyTo(insetCenter(map, L.latLng(loc.lat, loc.lng), 15), 15, { animate: true, duration: 1.2 });
    } catch (error) {
      // flyTo自体の失敗(_leaflet_pos等の描画系エラー)はGPS取得エラーではないため、
      // ユーザー向けの「現在地取得エラー」表示は出さずコンソール警告のみに留める。
      console.warn("[GPS] 現在地へのflyToに失敗しました(位置情報取得自体は成功):", error);
    }
    onLocated?.(loc);
    setLoading(false);
  }

  // 標準精度(Wi-Fi/IP測位)での再試行。高精度測位のタイムアウト・測位不能時のフォールバック。
  // flewToCache: この操作の冒頭で既にlastKnownLocationへのflyToに成功しているかどうか。
  // 成功している場合、地図上はユーザーから見て既に「現在地に移動済み」なので、裏側の
  // 最新測位がここで失敗してもエラーバナーは出さず、コンソール警告のみに留める
  // (「地図は動いたのにエラーが出る」という誤解を防ぐため)。
  function tryStandardAccuracy(flewToCache: boolean) {
    navigator.geolocation.getCurrentPosition(
      handleSuccess,
      (error) => {
        if (!mountedRef.current) return;
        console.warn("[GPS Error] 現在地の取得に失敗しました(標準精度):", error);
        setLoading(false);
        if (!flewToCache) {
          setErrorMessage(describeError(error));
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 30000 }
    );
  }

  function handleClick() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setErrorMessage("この端末では位置情報を利用できません");
      return;
    }
    setLoading(true);
    setErrorMessage(null);

    // 直近の現在地が既に分かっていれば、GPSの再取得を待たずに即座にそこへ
    // flyToして体感速度を上げる(裏側では以下の通り最新の位置情報取得を継続し、
    // 取得でき次第もう一度flyToして精度を追従させる)。
    let flewToCache = false;
    if (lastKnownLocation && isMapReady(map)) {
      try {
        map.flyTo(insetCenter(map, L.latLng(lastKnownLocation.lat, lastKnownLocation.lng), 15), 15, { animate: true, duration: 1.2 });
        flewToCache = true;
      } catch (error) {
        console.warn("[GPS] 既知の現在地へのflyToに失敗しました:", error);
      }
    }

    console.log("[GPS Debug] 位置情報の取得を開始します(高精度, timeout 10000ms)");

    navigator.geolocation.getCurrentPosition(
      handleSuccess,
      (error) => {
        if (!mountedRef.current) return;
        console.warn("[GPS Error] 現在地の取得に失敗しました(高精度):", error);
        // 権限拒否の場合は再試行しても無駄なので、その場でユーザーに通知する
        if (error.code === error.PERMISSION_DENIED) {
          setLoading(false);
          setErrorMessage(describeError(error));
          return;
        }
        // タイムアウト・測位不能の場合は標準精度(Wi-Fi/IP測位)で再試行する
        tryStandardAccuracy(flewToCache);
      },
      // enableHighAccuracy: 可能な限りGPSの高精度測位を使う。
      // timeout: 屋外での初回測位(コールドスタート)は5秒では不足しがちなため10秒に緩和。
      // maximumAge: 30秒以内に取得済みの位置情報があればキャッシュを許容し、
      //   タイムアウトの誤発火(=誤ったエラー表示)を抑える。
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={loading}
        aria-label="現在地を表示"
        title="現在地を表示"
        className="absolute left-2 bottom-24 sm:left-4 sm:bottom-8 z-[2000] sb-icon-btn !w-[var(--sb-icon-size)] !h-[var(--sb-icon-size)] shadow-float disabled:opacity-60 pointer-events-auto"
      >
        {loading ? (
          <span className="block w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="12" cy="12" r="3" fill="#2563eb" />
            <circle cx="12" cy="12" r="8" stroke="#2563eb" strokeWidth="2" />
            <line x1="12" y1="1" x2="12" y2="4" stroke="#2563eb" strokeWidth="2" />
            <line x1="12" y1="20" x2="12" y2="23" stroke="#2563eb" strokeWidth="2" />
            <line x1="1" y1="12" x2="4" y2="12" stroke="#2563eb" strokeWidth="2" />
            <line x1="20" y1="12" x2="23" y2="12" stroke="#2563eb" strokeWidth="2" />
          </svg>
        )}
      </button>

      {errorMessage && (
        <div
          role="alert"
          className="absolute left-2 right-2 bottom-[9.5rem] sm:left-4 sm:right-auto sm:bottom-[5.5rem] sm:max-w-xs z-[2000] sb-card-alert text-sm font-bold shadow-float px-3 py-2 pointer-events-auto"
        >
          {errorMessage}
        </div>
      )}
    </>
  );
}

// 半径プリセットボタン(1km/5km/10km/30km)。地図の中心座標から指定半径の
// 正方形バウンディングボックス(円が内接するサイズ)を計算し、そこへスムーズに
// ズーム移動する。緯度1度あたり約111kmとして簡易換算しているため、
// 高緯度ほど厳密な精度は落ちるが、プリセットズームの用途としては十分。
const RADIUS_PRESETS_KM = [1, 5, 10, 30] as const;
const KM_PER_DEGREE_LAT = 111;

function computeRadiusBounds(lat: number, lng: number, radiusKm: number): L.LatLngBounds {
  const latDelta = radiusKm / KM_PER_DEGREE_LAT;
  const lngDenominator = KM_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180);
  const lngDelta = radiusKm / (Math.abs(lngDenominator) > 1e-6 ? lngDenominator : 1);
  return L.latLngBounds(
    [lat - latDelta, lng - Math.abs(lngDelta)],
    [lat + latDelta, lng + Math.abs(lngDelta)]
  );
}

// プリセットボタンによるflyToBoundsのアニメーション時間(秒)。
// 手動ズーム判定の許容ウィンドウ算出にも使う。
const RADIUS_FLY_DURATION_SEC = 1;

function RadiusPresetControl() {
  const map = useMap();
  const [activeRadiusKm, setActiveRadiusKm] = useState<number | null>(null);
  // プリセットボタン押下によるプログラム的なズーム移動(flyToBounds)は、
  // アニメーション中に'zoomstart'が複数回発火することがあるため、
  // 一回限りのフラグで「無視すべき1回」を消費する方式だと、2回目以降の
  // zoomstartを誤って「手動ズーム」と判定してしまう。そのため、押下時刻を
  // 記録しておき、アニメーション想定時間内に発生したzoomstartは
  // すべてプログラム起因とみなして無視する時間窓方式にする。
  const programmaticZoomUntilRef = useRef(0);

  useMapEvents({
    zoomstart() {
      if (Date.now() < programmaticZoomUntilRef.current) {
        return;
      }
      // ホイール/ピンチ/ダブルクリック/ズームボタン等、ユーザーによる
      // 手動ズーム操作とみなし、プリセットのアクティブ表示を解除する
      setActiveRadiusKm(null);
    },
  });

  function handleSelect(radiusKm: number) {
    if (!isMapReady(map)) return;
    // 左メニューがあるときは、見えている領域の中心を基準にする
    const size = map.getSize();
    const center = map.containerPointToLatLng([(size.x + leftInset(map)) / 2, size.y / 2]);
    const bounds = computeRadiusBounds(center.lat, center.lng, radiusKm);
    // アニメーション時間+余裕(500ms)の間に発生するzoomstartは
    // すべて今回のflyToBoundsに起因するものとして無視する
    programmaticZoomUntilRef.current = Date.now() + RADIUS_FLY_DURATION_SEC * 1000 + 500;
    map.flyToBounds(bounds, { ...insetPadding(map), animate: true, duration: RADIUS_FLY_DURATION_SEC });
    setActiveRadiusKm(radiusKm);
  }

  return (
    <div ref={blockWheelZoom} className="absolute bottom-[calc(var(--sb-map-bottom,0px)+28px)] right-3 z-[1000] flex items-center gap-1 sb-panel !rounded-full p-1 pointer-events-auto">
      {RADIUS_PRESETS_KM.map((km) => (
        <button
          key={km}
          type="button"
          onClick={() => handleSelect(km)}
          aria-pressed={activeRadiusKm === km}
          title={`地図の中心から半径${km}kmが収まるズームへ移動`}
          className={`min-h-[var(--sb-map-ctl)] min-w-[var(--sb-map-ctl)] px-2 sm:px-3 rounded-full text-sm font-bold whitespace-nowrap ${
            activeRadiusKm === km ? "bg-accent text-white" : "text-ink hover:bg-wash"
          }`}
        >
          {km}km
        </button>
      ))}
    </div>
  );
}

// Inject Leaflet control styles
function MapStyleInjector() {
  useEffect(() => {
    const styleTag = document.createElement("style");
    styleTag.textContent = mapStyles;
    document.head.appendChild(styleTag);
    return () => {
      document.head.removeChild(styleTag);
    };
  }, []);
  return null;
}

export default function Map({
  pins,
  // 初期表示位置は東京駅周辺。半径30km圏内(一都三県メイン)がバランスよく
  // 収まるよう、初期ズームレベルはMapContainer側で11に設定している。
  center = [35.6812, 139.7671],
  flyTo,
  searchMarker,
  onSelectPin,
  selectedPin,
  showDetailPanel = false,
  roadSuggestions = [],
  stopSuggestions = [],
  hoveredRoadKey = null,
  incidents = [],
  breakingAlerts = [],
  userLocation = null,
  lastKnownLocation = null,
  crewMembers = [],
  onLocated,
  showPins = true,
  dispatchListOpen,
  myProfile = null,
  myStatus = "待機中",
  selfLocationHistory = [],
  selfUid = null,
}: Props) {
  // ハザードマップ/雨雲レーダー/警報注意報のON/OFFボタンはUI整理方針により削除したため、
  // 常時OFF固定。レイヤー本体のコード(Pane構成・z-index調整含む)はそのまま維持している。
  const showHazardMap = false;
  const showRainRadar = false;
  const showWeatherWarnings = false;

  // 「経路を見る」で選択中のクルーID。nullの間は経路非表示。SELF_ROUTE_IDの場合は
  // 自分自身の移動経路を表示する。
  const [activeRouteCrewId, setActiveRouteCrewId] = useState<string | null>(null);
  const activeRouteCrew = crewMembers.find((c) => c.id === activeRouteCrewId) ?? null;
  const activeRouteCrewUid = activeRouteCrew?.id ?? null;

  // selfLocationHistoryは呼び出し側(app/page.tsx)から渡される「当日分・実機
  // watchPositionで蓄積中」のローカル経路。location_historiesへの同期が
  // 間に合っていない直近の動きを見せるためのフォールバックとして使う。
  const selfPath = selfLocationHistory.filter((p) => isValidCoordinate(p.lat, p.lng));

  // 「経路を見る」の日付・期間選択(今日/昨日/日付指定)。ルートを開き直すたびに
  // 「今日」にリセットする。
  const [routeDateMode, setRouteDateMode] = useState<"today" | "yesterday" | "custom">("today");
  const [routeCustomDate, setRouteCustomDate] = useState<string>(todayDateKey());
  useEffect(() => {
    if (activeRouteCrewId) {
      setRouteDateMode("today");
      setRouteCustomDate(todayDateKey());
    }
  }, [activeRouteCrewId]);
  const selectedRouteDateKey =
    routeDateMode === "today" ? todayDateKey() : routeDateMode === "yesterday" ? yesterdayDateKey() : routeCustomDate;

  // Firestore(location_histories)から選択日の移動履歴を取得する。
  // ドキュメントID(`${uid}_${date}`)で1件取得するだけなので、複数日の経路が
  // 混ざって1本の線になることはない(日付を跨いだ範囲取得はgetLocationHistoryRange
  // を使う別関数として用意してあるが、本UIでは1日単位のみ扱う)。
  const [historicalPath, setHistoricalPath] = useState<PathPoint[]>([]);
  const [historicalLoading, setHistoricalLoading] = useState(false);
  useEffect(() => {
    if (!activeRouteCrewId) {
      setHistoricalPath([]);
      setHistoricalLoading(false);
      return;
    }
    const targetUid = activeRouteCrewId === SELF_ROUTE_ID ? selfUid : activeRouteCrewUid;
    if (!targetUid) {
      setHistoricalPath([]);
      return;
    }
    let cancelled = false;
    setHistoricalLoading(true);
    getDailyLocationHistory(targetUid, selectedRouteDateKey)
      .then((points) => {
        if (!cancelled) setHistoricalPath(points);
      })
      .finally(() => {
        if (!cancelled) setHistoricalLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeRouteCrewId, selectedRouteDateKey, selfUid, activeRouteCrewUid]);

  // Firestore側にまだ同期されていない直近の自分の動きを見せるため、
  // 「自分・今日」を見ている間はFirestore取得結果が空でもローカルのselfPathに
  // フォールバックする。
  const isViewingSelfToday =
    activeRouteCrewId === SELF_ROUTE_ID && selectedRouteDateKey === todayDateKey();
  const effectiveRoutePath =
    historicalPath.length > 0 ? historicalPath : isViewingSelfToday ? selfPath : [];

  // 取得した経路を「通常」「道路補間(proでは無効)」「データ欠損(破線)」の3種類の
  // 描画ピースに変換する(lib/routeInterpolation.ts参照)。経路の問い合わせを
  // 伴う場合があるため非同期。selfLocationHistory(参照)を依存に使うことで、
  // 同じ内容のまま再レンダリングされただけの場合には再実行されないようにする。
  const [routePieces, setRoutePieces] = useState<RoutePiece[]>([]);
  const [routePiecesLoading, setRoutePiecesLoading] = useState(false);
  useEffect(() => {
    if (effectiveRoutePath.length < 2) {
      // 既に空配列の場合はsetStateを呼ばない(無限レンダリングループ防止)。
      // routePiecesはbuildRoutePieces()で毎回新しい配列参照が作られるため、
      // 空→空のsetStateであっても参照が変わり再レンダリングを誘発してしまう。
      setRoutePieces((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    let cancelled = false;
    setRoutePiecesLoading(true);
    buildRoutePieces(effectiveRoutePath)
      .then((pieces) => {
        if (!cancelled) setRoutePieces(pieces);
      })
      .finally(() => {
        if (!cancelled) setRoutePiecesLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historicalPath, isViewingSelfToday, selfLocationHistory]);

  const routeFitBoundsPath: [number, number][] = routePieces.flatMap((piece) => piece.positions);
  const isRouteLoading = historicalLoading || routePiecesLoading;

  // 雨雲レーダーのタイムライン(過去〜最新〜未来予測)。選択中フレームのインデックスは
  // 初回ロード時に「最新の実測フレーム」で初期化し、以後はユーザーのスライダー操作/
  // 再生を優先する(タイムライン再取得のたびに選択位置が飛ばないようクランプのみ行う)。
  const { host: rainRadarHost, frames: rainRadarFrames, nowIndex: rainRadarNowIndex } = useRainRadarFrames(APP_MODE !== "pro" || showRainRadar);
  const [radarFrameIndex, setRadarFrameIndex] = useState<number | null>(null);
  useEffect(() => {
    if (rainRadarFrames.length === 0) return;
    setRadarFrameIndex((prev) => {
      if (prev === null) return rainRadarNowIndex;
      return Math.min(prev, rainRadarFrames.length - 1);
    });
  }, [rainRadarFrames.length, rainRadarNowIndex]);

  return (
    <>
      <MapStyleInjector />

      <MapContainer
        center={center}
        // 東京中心・半径30km圏内(一都三県メイン)がバランスよく収まるズームレベル
        zoom={11}
        scrollWheelZoom={true}
        dragging={true}
        touchZoom={true}
        doubleClickZoom={true}
        zoomControl={false}
        // 長押しの contextmenu シミュレーションは端末によって不安定なため使わない
        tapHold={false}
        className="h-full w-full pointer-events-auto"
        style={{
          touchAction: "manipulation",
          WebkitTouchCallout: "none",
          // スマホ標準の長押しメニュー(テキスト選択のハイライト・コピー/共有バブル等)が
          // 割り込むと、上のtapHoldが検知する前にタッチシーケンスが横取りされてしまう
          // ため、地図コンテナ上でのテキスト選択自体を無効化しておく。
          WebkitUserSelect: "none",
          userSelect: "none",
          maxWidth: "100vw",
          boxSizing: "border-box",
          overflow: "hidden",
        }}
      >
      <ZoomControl position="topright" />
      <MapWheelGuard />
      {/* 地図初期化コンポーネント - invalidateSize() を実行してタイル描画を即座に開始 */}
      <MapInitializer />
      {/* FlyTo コンポーネント - 検索結果などで地図を移動 */}
      <FlyToLocation target={flyTo} />
      {/* 選択ピン自動センタリング - ピン選択時に地図の中心を設定 */}
      <FlyToSelectedPin selectedPin={selectedPin} />
      {/* 詳細パネル開閉時のリサイズ処理 */}
      <PanelResizeHandler showDetailPanel={showDetailPanel} selectedPin={selectedPin} dispatchListOpen={dispatchListOpen} />
      {/* クルー移動経路表示時、経路全体が収まるよう地図の表示範囲を自動調整 */}
      <RouteFitBounds path={routeFitBoundsPath.length > 0 ? routeFitBoundsPath : null} />
      {/* 現在地表示ボタン:
          位置情報共有UIを画面から非表示にする方針のため、ボタン自体はレンダリングしない。
          内部ロジック(LocateControl、onLocated、watchPosition等)は削除せず保持しており、
          SHOW_LOCATE_CONTROL を true に戻せば再表示できる。 */}
      {SHOW_LOCATE_CONTROL && (
        <LocateControl onLocated={onLocated} lastKnownLocation={lastKnownLocation} />
      )}
      {/* 半径プリセットボタン(1km/5km/10km/30km) - 直感的なズーム操作用 */}
      <RadiusPresetControl />
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        keepBuffer={2}
        updateWhenIdle={true}
        updateInterval={200}
      />

      {/* 気象レイヤー群。重なり順を要件通り
          「ベース地図 < 警報・注意報ポリゴン < ハザードマップ < 雨雲レーダー < ピンマーカー」
          にするため、それぞれ専用のPane(zIndex)に配置する。
          (ピンはLeaflet標準のmarkerPane[zIndex:600]のまま最前面に残る。
          ただし警報の具体名テキストラベルのみ、視認性優先でさらに上位の
          専用Pane[warningLabelPane]に別途配置する。下記参照) */}
      <Pane name="warningsPane" style={{ zIndex: 350, pointerEvents: "none" }}>
        {showWeatherWarnings && <WarningPolygonLayer />}
      </Pane>

      {/* ハザードマップ(国土地理院 洪水浸水想定区域)。keepBufferを絞り、
          updateWhenIdle/updateInterval込みで表示中の範囲周辺のみ描画することで、
          現場ピンが多い場合でもタイル読み込み負荷を抑える */}
      <Pane name="hazardPane" style={{ zIndex: 450, pointerEvents: "none" }}>
        {showHazardMap && <HazardMapTileLayer />}
      </Pane>

      {/* 雨雲レーダー(RainViewer) - タイムスライダーで選択中のフレームを表示 */}
      <Pane name="rainRadarPane" style={{ zIndex: 550, pointerEvents: "none" }}>
        {showRainRadar && rainRadarHost && radarFrameIndex !== null && rainRadarFrames[radarFrameIndex] && (
          <>
            <RainRadarTileLayer host={rainRadarHost} frame={rainRadarFrames[radarFrameIndex]} />
            <RainRadarPreloader host={rainRadarHost} frames={rainRadarFrames} selectedIndex={radarFrameIndex} />
          </>
        )}
      </Pane>

      {/* 警報・注意報の具体名テキストラベル - ハザードマップ/雨雲レーダーのタイルに
          隠れないよう、標準markerPane(z:600)よりさらに上位の専用Paneに配置する
          (ポリゴン塗り自体はwarningsPaneのまま。ラベルのみ視認性を優先して最前面へ)。
          要約表示クリック時のポップアップ操作を受け付けるため pointerEvents は auto */}
      <Pane name="warningLabelPane" style={{ zIndex: 620, pointerEvents: "auto" }}>
        {showWeatherWarnings && <WarningLabelLayer />}
      </Pane>


      {/* 現場ピン。広域では統合し、選択中のピンは常に個別に表示する */}
      {showPins && (
        <SitePinLayer
          pins={pins.filter((pin) => isValidCoordinate(pin.lat, pin.lng))}
          selectedId={selectedPin?.id ?? null}
          icon={sitePinIcon}
          selectedIcon={selectedSitePinIcon}
          onSelect={onSelectPin}
        />
      )}

      {/* 自分自身の現在地ピン:
          - このタブでGPS追跡ON(またはtempLocationVisible)中は、ローカルのuserLocation
            (watchPositionで取得した最新座標)をそのまま使う。
          - それ以外(このタブではGPS追跡していない/オフにした)の場合でも、
            user_locationsに同期済みの自分のドキュメントがあれば(=別デバイス/
            別タブでGPS追跡中、または直前まで追跡していた場合)、そちらの座標で
            フォールバック表示する。これにより「同期は成功しているのに自分の
            ピンだけ地図に出ない」という問題を防ぐ。
          位置情報UIを地図上から完全に取り除く方針のため、SHOW_SELF_LOCATION_MARKERが
          falseの間はこのマーカー自体を描画しない(算出ロジックは保持)。 */}
      {SHOW_SELF_LOCATION_MARKER && (() => {
        const liveSelf =
          userLocation && isValidCoordinate(userLocation.lat, userLocation.lng) ? userLocation : null;
        const syncedSelf = crewMembers.find((c) => c.isSelf) ?? null;
        const selfPosition =
          liveSelf ??
          (syncedSelf && isValidCoordinate(syncedSelf.position[0], syncedSelf.position[1])
            ? { lat: syncedSelf.position[0], lng: syncedSelf.position[1] }
            : null);
        if (!selfPosition) return null;

        const selfName = liveSelf ? myProfile?.name ?? "未設定" : syncedSelf?.name ?? "未設定";
        const selfCategory = liveSelf ? myProfile?.category : syncedSelf?.role;
        const selfPhone = liveSelf ? myProfile?.phone : syncedSelf?.phone;
        return (
          <Marker
            position={[selfPosition.lat, selfPosition.lng]}
            icon={userLocationIcon}
          >
            <Popup>
              <div className="space-y-2 w-52">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-ink">
                    (自分) {selfName}
                    {selfCategory ? ` / ${selfCategory}` : ""}
                  </p>
                </div>
                {/* 電話番号リンク: crewポップアップと同様、Leafletのデフォルトの
                    リンク色(青)がTailwindクラスより詳細度で勝ってしまうため、
                    style属性で明示的に黒文字(#1a1a1a)を指定して確実に上書きする。 */}
                {selfPhone ? (
                  <a
                    href={`tel:${selfPhone}`}
                    style={{ color: "#1a1a1a" }}
                    className="sb-btn w-full"
                  >
                    <Icon name="call" /> {selfPhone}
                  </a>
                ) : (
                  <p className="text-center text-sm text-ink-sub bg-wash border border-rule rounded px-2 py-1.5">
                    連絡先未登録
                  </p>
                )}
                {selfPath.length > 1 ? (
                  activeRouteCrewId === SELF_ROUTE_ID ? (
                    <p className="text-center text-sm text-orange-700 bg-orange-50 border border-orange-200 rounded px-2 py-1.5 font-medium">
                      <Icon name="location_on" /> 経路表示中(右上のバーから閉じられます)
                    </p>
                  ) : (
                    <button
                      onClick={() => setActiveRouteCrewId(SELF_ROUTE_ID)}
                      className="sb-btn w-full"
                    >
                      <Icon name="location_on" /> 自分の移動経路を見る
                    </button>
                  )
                ) : (
                  <p className="text-center text-sm text-ink-sub">
                    移動経路を記録中です
                  </p>
                )}
              </div>
            </Popup>
          </Marker>
        );
      })()}

      {/* 報道クルー/スタッフの位置ピン。ステータスに応じて色分けし、
          クリック時にPopupで詳細(氏名・職種・ステータス・車両・連絡先等)を表示する。
          自分自身(isSelf)は上の専用ブロックで別アイコン(青い現在地ドット)として
          表示済みのため、ここでは除外して重複表示を防ぐ。 */}
      {crewMembers
        .filter((crew) => !crew.isSelf && isValidCoordinate(crew.position[0], crew.position[1]))
        .map((crew) => {
          return (
            <Marker
              key={crew.id}
              position={[crew.position[0], crew.position[1]]}
              icon={getCrewIcon(crew.status)}
            >
              <Popup>
                <div className="space-y-2 w-52">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-ink">{crew.name}</p>
                  </div>
                  <p className="text-sm text-ink-sub">{crew.role}</p>
                  <div className="text-sm text-ink-sub space-y-0.5">
                    <p><Icon name="local_shipping" /> {crew.vehicle}</p>
                    <p><Icon name="schedule" /> 最終更新: {crew.updatedAt}</p>
                  </div>
                  {/* 電話番号リンク: Leafletのデフォルトスタイル(.leaflet-container a{color:#0078A8})が
                      Tailwindのtext-*クラスより詳細度で勝ってしまい、指定した文字色が
                      無視され視認できなくなる問題があったため、style属性で明示的に
                      黒文字(#1a1a1a)を指定して確実に上書きする。背景も薄い色に変更し
                      黒文字とのコントラストを確保している。 */}
                  <a
                    href={`tel:${crew.phone}`}
                    style={{ color: "#1a1a1a" }}
                    className="sb-btn w-full"
                  >
                    <Icon name="call" /> {crew.phone}
                  </a>
                  {crew.locationHistory && crew.locationHistory.path.length > 0 && (
                    activeRouteCrewId === crew.id ? (
                      // 非表示操作は地図右上のインフォメーションバーに集約しているため、
                      // ここには重複するボタンを置かず、状態を示すラベルのみ表示する。
                      <p className="text-center text-sm text-orange-700 bg-orange-50 border border-orange-200 rounded px-2 py-1.5 font-medium">
                        <Icon name="location_on" /> 経路表示中(右上のバーから閉じられます)
                      </p>
                    ) : (
                      <button
                        onClick={() => setActiveRouteCrewId(crew.id)}
                        className="sb-btn w-full"
                      >
                        <Icon name="location_on" /> 経路を見る
                      </button>
                    )
                  )}
                </div>
              </Popup>
            </Marker>
          );
        })}

      {/* クルー移動経路(選択中のクルーのみ)。自分の経路(実機GPS)は青、
          他クルーの経路はオレンジで区別する。lib/routeInterpolation.tsで
          3種類に分類済み:
            - normal: 実測点をそのまま結んだ通常の実線
            - interpolated: 30秒〜15分・200m以上のGPS欠損をOSRMで道路形状に
              沿って補間した経路(薄い実線)
            - gap: 15分以上(またはOSRM補間失敗)の長時間欠損区間。実際の経路とは
              限らないため無理に繋げず、破線でデータ未取得区間だと分かるようにする */}
      {routePieces
        .filter((piece) => piece.positions.length > 1)
        .map((piece, idx) => {
          const isSelfRoute = activeRouteCrewId === SELF_ROUTE_ID;
          const pathOptions =
            piece.style === "gap"
              ? { color: "#1c1b19", weight: 5, opacity: 0.85, dashArray: "2 12" }
              : piece.style === "interpolated"
                ? isSelfRoute
                  ? { color: "#1d4e89", weight: 6, opacity: 0.65 }
                  : { color: "#c2410c", weight: 6, opacity: 0.65, dashArray: "6 10" }
                : isSelfRoute
                  ? { color: "#1d4e89", weight: 7, opacity: 1 }
                  : { color: "#c2410c", weight: 7, opacity: 1, dashArray: "14 10" };
          return (
            <Polyline
              key={`route-piece-${activeRouteCrewId}-${idx}`}
              positions={piece.positions}
              pathOptions={pathOptions}
            />
          );
        })}

      {searchMarker && isValidCoordinate(searchMarker.lat, searchMarker.lng) && (
        <Marker
          position={[searchMarker.lat, searchMarker.lng]}
          icon={searchIcon}
        >
          <Popup>
            <div className="space-y-1">
              <p className="font-bold">{searchMarker.label}</p>
              <p className="text-sm text-ink-sub">まだ現場として未登録です</p>
              <a
                href={`/dispatch/new?lat=${searchMarker.lat}&lng=${searchMarker.lng}&locationName=${encodeURIComponent(
                  searchMarker.address
                )}`}
                className="sb-btn mt-1 w-full"
              >
                ここで出動記録を作成する
              </a>
            </div>
          </Popup>
        </Marker>
      )}

      {incidents
        .filter((incident) => isValidCoordinate(incident.latitude, incident.longitude))
        .map((incident) => (
          <Marker
            key={`incident-${incident.id}`}
            position={[incident.latitude, incident.longitude]}
            icon={incidentIcon}
          >
          <Popup>
            <div className="space-y-2 w-56">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-sm font-bold text-alert-text">
                    {incident.urgency === "high"
                      ? "緊急度高"
                      : incident.urgency === "medium"
                        ? "緊急度中"
                        : "緊急度低"}
                  </span>
                  <h4 className="font-bold text-ink">{incident.title}</h4>
                </div>
                <p className="text-sm text-ink-sub">{incident.description}</p>
                <p className="text-sm text-ink-sub mt-1">
                  <Icon name="location_on" /> {incident.locationName}
                </p>
              </div>
              <div className="flex gap-2">
                <a
                  href={`/dispatch/new?incidentId=${incident.id}`}
                  style={{ color: "#ffffff" }}
                  className="sb-btn-primary flex-1 !min-h-[var(--sb-ctl-h)] !text-[length:var(--sb-text-ui)]"
                >
                  <Icon name="videocam" /> 出動作成
                </a>
              </div>
            </div>
          </Popup>
        </Marker>
      ))}

      {breakingAlerts
        .filter((alert) => isValidCoordinate(alert.lat, alert.lng))
        .map((alert) => (
          <Marker
            key={`alert-${alert.id}`}
            position={[alert.lat, alert.lng]}
            icon={breakingAlertIcon}
          >
          <Popup>
            <div className="space-y-2 w-64">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-sm font-bold text-alert-text">▲ 速報</span>
                  <h4 className="font-bold text-ink">{alert.title}</h4>
                </div>
                <p className="text-sm text-ink-sub">{alert.description}</p>
                <p className="text-sm text-ink-sub mt-2">
                  <Icon name="location_on" /> {alert.locationName}
                </p>
                <p className="text-sm text-ink-sub mt-1">
                  情報源: {alert.source === "bluesky" ? "Bluesky" : "RSS"}
                </p>
                <div className="flex gap-2 mt-1 flex-wrap">
                  {alert.keywords.slice(0, 3).map((keyword, idx) => (
                    <span key={idx} className="text-sm bg-yellow-100 text-yellow-800 px-2 py-0.5 rounded">
                      {keyword}
                    </span>
                  ))}
                </div>
                <p className="text-sm text-ink-sub mt-2">
                  信頼度: {alert.confidenceScore}% | 報告数: {alert.count}
                </p>
              </div>
              <div className="flex gap-2">
                <a
                  href={`/dispatch/new?lat=${alert.lat}&lng=${alert.lng}&locationName=${encodeURIComponent(
                    alert.locationName
                  )}`}
                  style={{ color: "#ffffff" }}
                  className="sb-btn-primary flex-1 !min-h-[var(--sb-ctl-h)] !text-[length:var(--sb-text-ui)]"
                >
                  <Icon name="videocam" /> 出動作成
                </a>
              </div>
            </div>
          </Popup>
        </Marker>
      ))}

      {roadSuggestions.map((road) => {
        const key = `park-${road.id}`;
        const isHovered = hoveredRoadKey === key;
        return (
          <Polyline
            key={key}
            positions={road.coordinates}
            pathOptions={
              isHovered
                ? { color: "#f59e0b", weight: 9, opacity: 0.95 }
                : { color: "#2563eb", weight: 6, opacity: 0.7 }
            }
          >
            <Popup>
              <div className="space-y-1">
                <p className="font-bold">{road.name}(駐車の候補)</p>
                <p className="text-sm text-ink-sub">
                  車線数(OSMデータ): {road.lanes || "不明"}
                </p>
                <p className="text-sm text-ink-sub">
                  駐車できるとは限りません。現地で必ず確認してください。
                </p>
              </div>
            </Popup>
          </Polyline>
        );
      })}

      {stopSuggestions.map((road) => {
        const key = `stop-${road.id}`;
        const isHovered = hoveredRoadKey === key;
        return (
          <Polyline
            key={key}
            positions={road.coordinates}
            pathOptions={
              isHovered
                ? { color: "#f59e0b", weight: 8, opacity: 0.95 }
                : { color: "#16a34a", weight: 5, opacity: 0.7, dashArray: "6 6" }
            }
          >
            <Popup>
              <div className="space-y-1">
                <p className="font-bold">{road.name}(駐停車の候補)</p>
                <p className="text-sm text-ink-sub">
                  短時間の停車向けの候補です。現地で必ず確認してください。
                </p>
              </div>
            </Popup>
          </Polyline>
        );
      })}
      </MapContainer>

    </>
  );
}
