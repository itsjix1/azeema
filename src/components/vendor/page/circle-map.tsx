"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { LngLatBounds, type Map as MapLibreMap } from "maplibre-gl";
import { useTranslations } from "next-intl";
import { circleAround } from "@/lib/geo";
import { createBaseMap } from "../base-map";

const radiusKm = 1.5;
const color = "#7a2e1f";

type CircleMapProps = { center: { lat: number; lng: number }; onFail: () => void };

/** A map with a circle, deliberately without a pin. Only load it in the browser. */
export default function CircleMap({ center, onFail }: CircleMapProps) {
  const t = useTranslations("VendorPage");
  const tMap = useTranslations("Listing.map");
  const container = useRef<HTMLDivElement>(null);
  const fail = useEffectEvent(() => onFail());

  const createMap = useEffectEvent((element: HTMLDivElement) => {
    const outline = circleAround(center, radiusKm);
    const bounds = new LngLatBounds();
    for (const point of outline) bounds.extend(point);

    const map = createBaseMap({
      container: element,
      bounds,
      fitBoundsOptions: { padding: 24 },
      locale: {
        "Map.Title": t("mapTitle"),
        "NavigationControl.ZoomIn": tMap("zoomIn"),
        "NavigationControl.ZoomOut": tMap("zoomOut"),
      },
      onFail: () => fail(),
    });
    map.on("style.load", () => {
      map.addSource("area", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: { type: "Polygon", coordinates: [outline] },
        },
      });
      map.addLayer({
        id: "area-fill",
        type: "fill",
        source: "area",
        paint: { "fill-color": color, "fill-opacity": 0.2 },
      });
      map.addLayer({
        id: "area-outline",
        type: "line",
        source: "area",
        paint: { "line-color": color, "line-width": 2 },
      });
    });
    return map;
  });

  useEffect(() => {
    let map: MapLibreMap;
    try {
      map = createMap(container.current!);
    } catch {
      fail(); // no WebGL
      return;
    }
    return () => map.remove();
  }, []);

  return <div ref={container} dir="ltr" className="size-full" />;
}
