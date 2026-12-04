// Postcode / ZIP → coordinates and distance helpers. Free services, no keys:
//   UK postcodes → postcodes.io
//   US ZIP codes → zippopotam.us (ZIP → city/state), US Census geocoder (street address → exact point)

export type LatLng = { lat: number; lng: number };
export type Country = "GB" | "US";
export type Place = LatLng & { postcode: string; area: string; country: Country };

const POSTCODES_API = "https://api.postcodes.io/postcodes";
const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
const US_ZIP = /^\d{5}(?:-?\d{4})?$/;

// How close (metres) a worker must be to the shift site to clock in. GPS accuracy is
// allowed for, up to MAX_ACCURACY_ALLOWANCE_M, so a fuzzy indoor fix isn't unfairly rejected.
export const CLOCKIN_RADIUS_M = Number(process.env.CLOCKIN_RADIUS_M) || 200;
const MAX_ACCURACY_ALLOWANCE_M = 100;

const normalizePostcode = (pc: string) => pc.replace(/\s+/g, "").toUpperCase();

export function postcodeCountry(pc: string): Country | null {
  const v = (pc ?? "").trim();
  if (US_ZIP.test(v)) return "US";
  if (UK_POSTCODE.test(v)) return "GB";
  return null;
}

// Looks up one postcode or ZIP code.
//   Place      → found
//   null       → not a real postcode / ZIP (or not a format we know)
//   undefined  → lookup failed (network etc.); caller should not treat the postcode as invalid
export async function lookupPostcode(postcode: string): Promise<Place | null | undefined> {
  const country = postcodeCountry(postcode);
  if (!country) return null;
  try {
    if (country === "US") {
      const zip = postcode.trim().slice(0, 5);
      const res = await fetch(`https://api.zippopotam.us/us/${zip}`, { signal: AbortSignal.timeout(6000) });
      if (res.status === 404) return null;
      if (!res.ok) return undefined;
      const p = (await res.json())?.places?.[0];
      if (!p) return null;
      const digits = postcode.replace(/\D/g, "");
      return {
        country,
        postcode: digits.length === 9 ? `${zip}-${digits.slice(5)}` : zip,
        lat: Number(p.latitude),
        lng: Number(p.longitude),
        area: [p["place name"], p["state abbreviation"]].filter(Boolean).join(", "),
      };
    }
    const res = await fetch(`${POSTCODES_API}/${encodeURIComponent(normalizePostcode(postcode))}`, {
      signal: AbortSignal.timeout(6000),
    });
    if (res.status === 404) return null;
    if (!res.ok) return undefined;
    const { result: r } = await res.json();
    if (r?.latitude == null) return null;
    return {
      country,
      postcode: r.postcode,
      lat: r.latitude,
      lng: r.longitude,
      area: [...new Set([r.admin_ward, r.admin_district ?? r.parish].filter(Boolean))].join(", "),
    };
  } catch {
    return undefined;
  }
}

export async function geocodePostcode(postcode: string): Promise<LatLng | null | undefined> {
  const p = await lookupPostcode(postcode);
  return p ? { lat: p.lat, lng: p.lng } : p;
}

// "1100 CONGRESS AVE, AUSTIN, TX, 78701" → "1100 Congress Ave, Austin, TX 78701"
function tidyUsAddress(matched: string) {
  const title = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase());
  const parts = matched.split(",").map((x) => x.trim());
  if (parts.length < 4) return title(matched);
  const [zip, state, city, ...street] = parts.reverse();
  return `${title(street.reverse().join(", "))}, ${title(city)}, ${state} ${zip}`;
}

// US street address (+ ZIP) → matching addresses with exact coordinates (US Census geocoder).
//   []         → no match
//   undefined  → the service couldn't be reached
export async function geocodeUsAddress(street: string, zip: string): Promise<(LatLng & { label: string })[] | undefined> {
  const address = `${street.trim()}, ${zip.trim()}`;
  try {
    const url = `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=${encodeURIComponent(address)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return undefined;
    const matches = (await res.json())?.result?.addressMatches ?? [];
    return matches.map((m: any) => ({ label: tidyUsAddress(m.matchedAddress), lat: m.coordinates.y, lng: m.coordinates.x }));
  } catch {
    return undefined;
  }
}

// Where a shift is, for distance sorting and the clock-in check.
//   UK: the postcode (accurate to a street or two).
//   US: the street address, because a ZIP code can cover several miles.
//   null → address / postcode not found; undefined → lookup service down, try again later
export async function geocodeShift(location: string | undefined, postcode: string): Promise<LatLng | null | undefined> {
  if (postcodeCountry(postcode) !== "US") return geocodePostcode(postcode);
  if (!location?.trim()) return null;
  const matches = await geocodeUsAddress(location, postcode);
  if (!matches) return undefined;
  return matches[0] ? { lat: matches[0].lat, lng: matches[0].lng } : null;
}

// Bulk lookup of UK postcodes (postcodes.io allows 100 per request). Unknown or failed postcodes are left out.
export async function geocodePostcodes(postcodes: string[]): Promise<Map<string, LatLng>> {
  const out = new Map<string, LatLng>();
  const unique = [...new Set(postcodes.filter((p) => postcodeCountry(p) === "GB").map(normalizePostcode))];
  for (let i = 0; i < unique.length; i += 100) {
    try {
      const res = await fetch(POSTCODES_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postcodes: unique.slice(i, i + 100) }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;
      const { result } = await res.json();
      for (const r of result ?? []) {
        if (r?.result?.latitude != null) out.set(normalizePostcode(r.query), { lat: r.result.latitude, lng: r.result.longitude });
      }
    } catch {
      // leave these out; they'll be retried on a later request
    }
  }
  return out;
}

export const postcodeKey = normalizePostcode;

// Great-circle distance in metres.
export function distanceMeters(a: LatLng, b: LatLng) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Reads { lat, lng, accuracy } from a request body, or null if missing / malformed.
export function parseLocation(body: any): (LatLng & { accuracy: number }) | null {
  const loc = body?.location;
  if (!loc) return null;
  const lat = Number(loc.lat), lng = Number(loc.lng), accuracy = Number(loc.accuracy ?? 0);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng, accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : 0 };
}

// True when the worker counts as "at the site", allowing for reported GPS accuracy.
export function withinSite(distanceM: number, accuracyM: number) {
  return distanceM - Math.min(accuracyM, MAX_ACCURACY_ALLOWANCE_M) <= CLOCKIN_RADIUS_M;
}

export function describeDistance(m: number) {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1609.344).toFixed(1)} miles`;
}
