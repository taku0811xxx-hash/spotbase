"use client";

// 現場ピンの描画(pro の地図)。広域では件数入りの丸に統合し、拡大すると個別のピンに分かれる。
// 選択中のピンは統合せず、常に個別に表示する。
// 現場名・住所はテキストとして描画する(HTML として解釈させない)。
import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet.markercluster";
import "leaflet.markercluster/dist/MarkerCluster.css";
import { Marker, Popup, useMap } from "react-leaflet";
import type { Pin } from "@/lib/pins";
import { insetPadding } from "@/lib/mapInset";

const CLUSTER_UNTIL_ZOOM = 16; // このズーム以上では統合しない(同じ座標の重なりを除く)
const CLUSTER_RADIUS_PX = 50;

function clusterIcon(count: number): L.DivIcon {
  const tier = count >= 50 ? "l" : count >= 10 ? "m" : "s";
  // 寸法は app/globals.css のトークン(PC とタッチで違う)
  const size = parseFloat(getComputedStyle(document.body).getPropertyValue(`--sb-cluster-${tier}`)) || 40;
  const icon = L.divIcon({
    className: "sb-cluster",
    html: `<span aria-hidden="true">${count >= 100 ? "99+" : count}</span>`,
    iconSize: [size, size],
  });
  const createIcon = icon.createIcon.bind(icon);
  icon.createIcon = (old?: HTMLElement) => {
    const el = createIcon(old);
    el.setAttribute("aria-label", `現場${count}件。拡大して表示`);
    return el;
  };
  return icon;
}

function popupContent(pin: Pin): HTMLElement {
  const root = document.createElement("div");
  root.className = "space-y-1";
  const name = root.appendChild(document.createElement("p"));
  name.className = "font-bold";
  name.textContent = pin.name;
  const address = root.appendChild(document.createElement("p"));
  address.className = "text-sm text-ink-sub";
  address.textContent = pin.address;
  return root;
}

type Props = {
  pins: Pin[]; // 座標が有効なものだけを渡す
  selectedId: string | null;
  icon: L.DivIcon;
  selectedIcon: L.DivIcon;
  onSelect?: (pin: Pin) => void;
};

export default function SitePinLayer({ pins, selectedId, icon, selectedIcon, onSelect }: Props) {
  const map = useMap();
  const groupRef = useRef<L.MarkerClusterGroup | null>(null);
  const markersRef = useRef(new globalThis.Map<string, { marker: L.Marker; signature: string }>());
  const latestRef = useRef({ pins, onSelect });
  const clickedIdRef = useRef<string | null>(null); // 地図上で押されたピン(吹き出しを開き直す)
  const selectedRef = useRef<L.Marker>(null);

  useEffect(() => {
    latestRef.current = { pins, onSelect };
  });

  useEffect(() => {
    const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const group = L.markerClusterGroup({
      maxClusterRadius: (zoom: number) => (zoom >= CLUSTER_UNTIL_ZOOM ? 1 : CLUSTER_RADIUS_PX),
      showCoverageOnHover: false,
      zoomToBoundsOnClick: false,
      spiderfyOnMaxZoom: false,
      animate,
      spiderLegPolylineOptions: { weight: 1.5, color: "#1c1b19", opacity: 0.7, className: "leaflet-cluster-spider-leg" },
      iconCreateFunction: (c) => clusterIcon(c.getChildCount()),
    });
    // クリック・Enter・Space: 拡大して分ける。分けられない場合は扇状に展開する。
    const open = (e: L.LeafletEvent) => {
      const cluster = (e as L.LeafletEvent & { layer: L.MarkerCluster }).layer;
      const bounds = cluster.getBounds();
      const samePlace = bounds.getSouthWest().distanceTo(bounds.getNorthEast()) < 2;
      if (samePlace || map.getZoom() >= CLUSTER_UNTIL_ZOOM) cluster.spiderfy();
      else map.fitBounds(bounds, { ...insetPadding(map, 60), maxZoom: CLUSTER_UNTIL_ZOOM, animate });
    };
    group.on("clusterclick", open);
    // Leaflet は丸の上の Enter をクリックにしないので、ここで扱う
    group.on("clusterkeydown", (e) => {
      const { originalEvent } = e as L.LeafletEvent & { originalEvent: KeyboardEvent };
      if (originalEvent.key !== "Enter" && originalEvent.key !== " ") return;
      originalEvent.preventDefault();
      open(e);
    });
    map.addLayer(group);
    groupRef.current = group;
    const markers = markersRef.current;
    return () => {
      map.removeLayer(group);
      markers.clear();
      groupRef.current = null;
    };
  }, [map]);

  // 変わった分だけ入れ替える(再描画のたびに作り直すと、展開や吹き出しが閉じるため)
  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const markers = markersRef.current;
    const wanted = new globalThis.Map(pins.filter((p) => p.id !== selectedId).map((p) => [p.id, p]));
    const signatureOf = (p: Pin) => JSON.stringify([p.lat, p.lng, p.name, p.address]);
    const remove: L.Marker[] = [];
    markers.forEach(({ marker, signature }, id) => {
      const pin = wanted.get(id);
      if (!pin || signatureOf(pin) !== signature) {
        remove.push(marker);
        markers.delete(id);
      }
    });
    const add: L.Marker[] = [];
    wanted.forEach((pin, id) => {
      if (markers.has(id)) return;
      const marker = L.marker([pin.lat, pin.lng], { icon, title: pin.name }).bindPopup(popupContent(pin));
      marker.on("click", () => {
        const current = latestRef.current.pins.find((p) => p.id === id);
        if (!current) return;
        clickedIdRef.current = id;
        latestRef.current.onSelect?.(current);
      });
      markers.set(id, { marker, signature: signatureOf(pin) });
      add.push(marker);
    });
    if (remove.length) group.removeLayers(remove);
    if (add.length) group.addLayers(add);
  }, [pins, selectedId, icon]);

  useEffect(() => {
    if (selectedId && clickedIdRef.current === selectedId) selectedRef.current?.openPopup();
    clickedIdRef.current = null;
  }, [selectedId]);

  const selected = pins.find((p) => p.id === selectedId);
  if (!selected) return null;
  return (
    <Marker
      key={selected.id}
      ref={selectedRef}
      position={[selected.lat, selected.lng]}
      icon={selectedIcon}
      title={selected.name}
      zIndexOffset={1000}
      eventHandlers={{ click: () => onSelect?.(selected) }}
    >
      <Popup>
        <div className="space-y-1">
          <p className="font-bold">{selected.name}</p>
          <p className="text-sm text-ink-sub">{selected.address}</p>
        </div>
      </Popup>
    </Marker>
  );
}
