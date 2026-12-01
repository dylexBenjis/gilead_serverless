// Postcode → addresses, for the Post Shift form (admin only).
//   GET /api/address_lookup?postcode=L4 6UD
// Checks the postcode with postcodes.io (free) and returns its area (e.g. "Anfield, Liverpool").
// With IDEAL_POSTCODES_API_KEY set, also returns every address at the postcode (Royal Mail data,
// paid per lookup at ideal-postcodes.co.uk). The key stays on the server.
import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "../_auth";

const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
const KEY = process.env.IDEAL_POSTCODES_API_KEY;

type AddressOption = { label: string; line: string; town: string };

type Area = { postcode: string; lat: number; lng: number; area: string };

async function lookupArea(postcode: string): Promise<Area | null | undefined> {
  try {
    const res = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(postcode)}`, {
      signal: AbortSignal.timeout(6000),
    });
    if (res.status === 404) return null;
    if (!res.ok) return undefined;
    const { result: r } = await res.json();
    const place = [r.admin_ward, r.admin_district ?? r.parish].filter(Boolean);
    return {
      postcode: r.postcode,
      lat: r.latitude,
      lng: r.longitude,
      area: [...new Set(place)].join(", "),
    };
  } catch {
    return undefined;
  }
}

async function lookupAddresses(postcode: string): Promise<AddressOption[] | undefined> {
  if (!KEY) return undefined;
  try {
    const url = `https://api.ideal-postcodes.co.uk/v1/postcodes/${encodeURIComponent(postcode.replace(/\s+/g, ""))}?api_key=${encodeURIComponent(KEY)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (res.status === 404) return [];
    if (!res.ok) {
      console.error("Address lookup failed:", res.status, await res.text().catch(() => ""));
      return undefined;
    }
    const { result } = await res.json();
    return (result ?? []).map((a: any) => {
      const line = [a.line_1, a.line_2, a.line_3].filter(Boolean).join(", ");
      const town = a.post_town ?? "";
      return { line, town, label: [line, town].filter(Boolean).join(", ") };
    });
  } catch (e) {
    console.error("Address lookup failed:", e);
    return undefined;
  }
}

export async function GET(request: NextRequest) {
  const denied = await requireAdminSession(request, "GET, OPTIONS");
  if (denied) return denied;

  const raw = (new URL(request.url).searchParams.get("postcode") ?? "").trim();
  if (!UK_POSTCODE.test(raw)) {
    return NextResponse.json({ error: "Enter a full UK postcode, like L4 6UD." }, { status: 400 });
  }

  const area = await lookupArea(raw);
  if (area === null) return NextResponse.json({ error: "We couldn't find that postcode. Check it and try again." }, { status: 404 });
  if (area === undefined) {
    return NextResponse.json({ error: "Couldn't check the postcode just now. Type the address instead." }, { status: 503 });
  }

  const addresses = await lookupAddresses(area.postcode);
  return NextResponse.json({
    ...area,
    addresses: addresses ?? [],
    // "off" = no key set; "failed" = provider error; "ok" = list returned (may be empty)
    addressList: !KEY ? "off" : addresses === undefined ? "failed" : "ok",
  });
}
