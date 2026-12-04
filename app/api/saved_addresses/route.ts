// Saved shift addresses for the Post Shift form (admin only).
//   GET                          → list, most recently used first
//   DELETE ?id=<saved address>   → remove one from the list (shifts are not changed)
import { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connect_to_mongodb } from "../mongodb";
import { corsJson, corsPreflight } from "../_cors";
import { requireAdminSession } from "../_auth";
import { ShiftModel } from "../_shift";
import { SavedAddressModel, addressKey } from "../_addresses";

const METHODS = "GET, DELETE, OPTIONS";
// marks that the one-off backfill has run, so removing every address doesn't bring them back
const BACKFILLED = "__backfilled__";

export async function OPTIONS(request: NextRequest) {
  return corsPreflight(request, METHODS);
}

// First time only: fill the list from shifts posted before addresses were saved.
async function backfillFromShifts() {
  const shifts: any[] = await ShiftModel()
    .find({ shiftLocation: { $nin: [null, ""] }, shiftPostCode: { $nin: [null, ""] } })
    .select("shiftLocation shiftPostCode client shiftLat shiftLng createdAt shiftDate")
    .lean();
  const byKey = new Map<string, any>();
  for (const s of shifts) {
    const key = addressKey(s.shiftLocation, s.shiftPostCode);
    const when = new Date(s.createdAt ?? s.shiftDate ?? 0);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, {
        key,
        location: String(s.shiftLocation).trim(),
        postCode: String(s.shiftPostCode).trim().toUpperCase(),
        client: s.client,
        lat: s.shiftLat,
        lng: s.shiftLng,
        useCount: 1,
        lastUsedAt: when,
      });
    } else {
      prev.useCount++;
      if (when > prev.lastUsedAt) Object.assign(prev, { lastUsedAt: when, client: s.client ?? prev.client });
      if (prev.lat == null && s.shiftLat != null) Object.assign(prev, { lat: s.shiftLat, lng: s.shiftLng });
    }
  }
  if (byKey.size) await SavedAddressModel().insertMany([...byKey.values()], { ordered: false }).catch(() => {});
  await SavedAddressModel().updateOne({ key: BACKFILLED }, { $set: { location: "-", postCode: "-" } }, { upsert: true });
}

export async function GET(request: NextRequest) {
  const denied = await requireAdminSession(request, METHODS);
  if (denied) return denied;
  try {
    await connect_to_mongodb();
    const Model = SavedAddressModel();
    if (!(await Model.exists({ key: BACKFILLED }))) await backfillFromShifts();
    const docs: any[] = await Model.find({ key: { $ne: BACKFILLED } }).sort({ lastUsedAt: -1 }).limit(500).lean();
    return corsJson(
      request,
      {
        addresses: docs.map((d) => ({
          id: String(d._id),
          location: d.location,
          postCode: d.postCode,
          client: d.client ?? "",
          useCount: d.useCount ?? 0,
          lastUsedAt: d.lastUsedAt,
        })),
      },
      200,
      METHODS,
    );
  } catch (error: any) {
    console.error("Error loading saved addresses:", error);
    return corsJson(request, { error: "Couldn't load saved addresses" }, 500, METHODS);
  }
}

export async function DELETE(request: NextRequest) {
  const denied = await requireAdminSession(request, METHODS);
  if (denied) return denied;
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !mongoose.isValidObjectId(id)) return corsJson(request, { error: "Address not found" }, 404, METHODS);
  try {
    await connect_to_mongodb();
    await SavedAddressModel().deleteOne({ _id: id });
    return corsJson(request, { message: "Removed from saved addresses" }, 200, METHODS);
  } catch (error: any) {
    console.error("Error removing saved address:", error);
    return corsJson(request, { error: "Couldn't remove that address" }, 500, METHODS);
  }
}
