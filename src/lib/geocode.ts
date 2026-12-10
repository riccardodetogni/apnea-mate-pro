/** Nominatim helpers shared by the spot creator and the location picker. */
const NOMINATIM = "https://nominatim.openstreetmap.org";

/** First three comma-separated segments of a Nominatim display_name. */
export const shortAddress = (displayName: string): string =>
  displayName.split(", ").slice(0, 3).join(", ");

export async function reverseGeocodeShort(lat: number, lng: number): Promise<string | null> {
  try {
    const res = await fetch(`${NOMINATIM}/reverse?format=json&lat=${lat}&lon=${lng}&accept-language=it`);
    const data = await res.json();
    return data?.display_name ? shortAddress(data.display_name) : null;
  } catch (error) {
    console.error("Reverse geocoding failed:", error);
    return null;
  }
}
