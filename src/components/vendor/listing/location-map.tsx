"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import {
  getRTLTextPluginStatus,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  prewarm,
  setRTLTextPlugin,
  setWorkerUrl,
  type LngLat,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useTranslations } from "next-intl";
import type { Coordinates } from "@/lib/vendor/validation";

const styleUrl = "https://tiles.openfreemap.org/styles/liberty";
const iraq = { lat: 33.2, lng: 43.7 };
const cityZoom = 11;
const pinZoom = 14;

// The bundler moves MapLibre, which then cannot find its worker by itself.
setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
// Keeps the workers when a map is removed. Otherwise the plugin below fails
// if that happens while it is being set up.
prewarm();
if (getRTLTextPluginStatus() === "unavailable") {
  // Lazy: loaded when the first Arabic label is drawn.
  setRTLTextPlugin("/mapbox-gl-rtl-text/0.3.0.js", true);
}

type LocationMapProps = {
  pin: Coordinates | null;
  city: Coordinates | null;
  onPick: (location: Coordinates) => void;
  onFail: () => void;
};

/** A map to place a pin on. Only load it in the browser. */
export default function LocationMap({ pin, city, onPick, onFail }: LocationMapProps) {
  const t = useTranslations("Listing.map");
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap>(null);
  const lastPick = useRef<Coordinates>(null);

  const pick = useEffectEvent((point: LngLat) => {
    const { lat, lng } = point.wrap();
    const location = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    lastPick.current = location;
    onPick(location);
  });
  const fail = useEffectEvent(() => onFail());

  const createMap = useEffectEvent((element: HTMLDivElement) => {
    const center = pin ?? city ?? iraq;
    return new MapLibreMap({
      container: element,
      style: styleUrl,
      center: [center.lng, center.lat],
      zoom: pin ? pinZoom : city ? cityZoom : 5,
      attributionControl: { compact: false },
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      locale: {
        "Map.Title": t("title"),
        "Marker.Title": t("pin"),
        "NavigationControl.ZoomIn": t("zoomIn"),
        "NavigationControl.ZoomOut": t("zoomOut"),
      },
    });
  });

  useEffect(() => {
    let map: MapLibreMap;
    try {
      map = createMap(container.current!);
    } catch {
      fail(); // no WebGL
      return;
    }
    let hasStyle = false;
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.addControl(new NavigationControl({ showCompass: false }));
    map.on("style.load", () => {
      hasStyle = true;
    });
    map.on("error", () => {
      // Once the style is there, an error is only a missing tile.
      if (!hasStyle) fail();
    });
    map.on("click", (event) => pick(event.lngLat));
    // From the keyboard: arrows move the map, Enter places the pin.
    map.getCanvas().addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      pick(map.getCenter());
    });
    mapRef.current = map;
    return () => {
      mapRef.current = null;
      map.remove();
    };
  }, []);

  const pinLat = pin?.lat;
  const pinLng = pin?.lng;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || pinLat === undefined || pinLng === undefined) return;
    const marker = new Marker({ color: "#7a2e1f", draggable: true })
      .setLngLat([pinLng, pinLat])
      .addTo(map);
    marker.on("dragend", () => pick(marker.getLngLat()));
    // A pin placed on the map itself is already in view.
    if (lastPick.current?.lat !== pinLat || lastPick.current.lng !== pinLng) {
      map.jumpTo({ center: [pinLng, pinLat], zoom: pinZoom });
    }
    return () => {
      marker.remove();
    };
  }, [pinLat, pinLng]);

  const cityLat = city?.lat;
  const cityLng = city?.lng;
  const hasPin = pin !== null;
  useEffect(() => {
    if (hasPin || cityLat === undefined || cityLng === undefined) return;
    mapRef.current?.jumpTo({ center: [cityLng, cityLat], zoom: cityZoom });
  }, [hasPin, cityLat, cityLng]);

  return <div ref={container} dir="ltr" className="size-full" />;
}
