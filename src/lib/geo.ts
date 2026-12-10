/** The coordinates of a PostGIS point in the form the API returns it: hexadecimal EWKB. */
export function parsePoint(hex: string): { lat: number; lng: number } {
  const bytes = Uint8Array.from(hex.match(/../g) ?? [], (byte) => parseInt(byte, 16));
  const view = new DataView(bytes.buffer);
  const isLittleEndian = view.getUint8(0) === 1;
  const hasSrid = (view.getUint32(1, isLittleEndian) & 0x20000000) !== 0;
  const start = hasSrid ? 9 : 5;
  return {
    lng: view.getFloat64(start, isLittleEndian),
    lat: view.getFloat64(start + 8, isLittleEndian),
  };
}

/** A polygon that looks like a circle, as GeoJSON has it: the last corner is the first one again. */
export function circleAround(
  { lat, lng }: { lat: number; lng: number },
  radiusKm: number,
  corners = 64,
): [lng: number, lat: number][] {
  const latRadius = radiusKm / 111.32; // kilometers in a degree
  const lngRadius = latRadius / Math.cos((lat * Math.PI) / 180);
  return Array.from({ length: corners + 1 }, (_, index) => {
    const angle = ((index % corners) / corners) * 2 * Math.PI;
    return [lng + lngRadius * Math.cos(angle), lat + latRadius * Math.sin(angle)];
  });
}

/** A point in the form PostGIS reads. */
export function formatPoint({ lat, lng }: { lat: number; lng: number }) {
  return `SRID=4326;POINT(${lng} ${lat})`;
}
