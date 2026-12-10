import { Map as MapLibreMap, NavigationControl, setWorkerUrl, type MapOptions } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

const styleUrl = "https://tiles.openfreemap.org/styles/liberty";

// The bundler moves MapLibre, which then cannot find its worker by itself.
setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

type BaseMapOptions = Omit<MapOptions, "style"> & {
  /** Called when the map cannot be loaded. */
  onFail: () => void;
};

/** A map that always faces north. Throws if the browser has no WebGL. */
export function createBaseMap({ onFail, ...options }: BaseMapOptions) {
  const map = new MapLibreMap({
    style: styleUrl,
    attributionControl: { compact: false },
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    ...options,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }));

  let hasStyle = false;
  map.on("style.load", () => {
    hasStyle = true;
  });
  map.on("error", () => {
    // Once the style is there, an error is only a missing tile.
    if (!hasStyle) onFail();
  });
  return map;
}
