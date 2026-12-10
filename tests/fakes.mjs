// What the tests use in place of Supabase sessions and of the map's server.

/** A point as the database API writes it. */
export function ewkb({ lat, lng }) {
  const buffer = Buffer.alloc(25);
  buffer.writeUInt8(1, 0);
  buffer.writeUInt32LE(0x20000001, 1);
  buffer.writeUInt32LE(4326, 5);
  buffer.writeDoubleLE(lng, 9);
  buffer.writeDoubleLE(lat, 17);
  return buffer.toString("hex").toUpperCase();
}

const base64url = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** The name and value of the cookie of a signed-in user. */
export function sessionCookie(userId) {
  const expires = Math.floor(Date.now() / 1000) + 36_000;
  const claims = { sub: userId, exp: expires, role: "authenticated", aud: "authenticated" };
  const session = {
    access_token: `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url(claims)}.c2ln`,
    refresh_token: "test-refresh-token",
    token_type: "bearer",
    expires_in: 36_000,
    expires_at: expires,
    user: { id: userId },
  };
  return { name: "sb-localhost-auth-token", value: `base64-${base64url(session)}` };
}

/** The user who sent a request to the imitation of Supabase, or null. */
export function userOf({ headers }) {
  const payload = headers.authorization?.split(".")[1];
  return payload ? JSON.parse(Buffer.from(payload, "base64url").toString()).sub : null;
}

export const mapStyleUrl = "https://tiles.openfreemap.org/styles/liberty";

/** A map with one label in Arabic, and an attribution. */
export const mapStyle = ({ lat, lng }) => ({
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    places: {
      type: "geojson",
      attribution: "© OpenStreetMap",
      data: {
        type: "Feature",
        properties: { name: "البصرة" },
        geometry: { type: "Point", coordinates: [lng, lat] },
      },
    },
  },
  layers: [
    { id: "background", type: "background", paint: { "background-color": "#eeeeee" } },
    { id: "places", type: "symbol", source: "places", layout: { "text-field": ["get", "name"] } },
  ],
});
