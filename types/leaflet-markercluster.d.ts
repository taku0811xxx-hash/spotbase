// leaflet.markercluster の型(このアプリで使う範囲だけ)
import "leaflet";

declare module "leaflet" {
  interface MarkerCluster extends Marker {
    getChildCount(): number;
    getBounds(): LatLngBounds;
    spiderfy(): void;
  }
  interface MarkerClusterGroup extends FeatureGroup {
    addLayers(layers: Layer[]): this;
    removeLayers(layers: Layer[]): this;
  }
  function markerClusterGroup(options?: {
    maxClusterRadius?: number | ((zoom: number) => number);
    showCoverageOnHover?: boolean;
    zoomToBoundsOnClick?: boolean;
    spiderfyOnMaxZoom?: boolean;
    animate?: boolean;
    spiderLegPolylineOptions?: PolylineOptions;
    iconCreateFunction?: (cluster: MarkerCluster) => DivIcon;
  }): MarkerClusterGroup;
}
declare module "leaflet.markercluster";
