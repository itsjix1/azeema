import { formatPlaceCookie, placeCookie, type Place } from "./query";

/** Remembers the choice for a year. In the browser only. */
export function savePlace(place: Place) {
  const maxAge = 365 * 24 * 60 * 60;
  document.cookie = `${placeCookie}=${formatPlaceCookie(place)}; path=/; max-age=${maxAge}; samesite=lax`;
}
