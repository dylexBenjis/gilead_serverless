// Addresses the admin has posted shifts at, so the Post Shift form can offer them again.
// Saved automatically whenever a shift is posted or its address is edited; the admin can
// remove one from the list (that doesn't touch any shift).
import mongoose from "mongoose";
import type { LatLng } from "./_geo";

export const SavedAddressModel = () =>
  mongoose.models.SavedAddress ||
  mongoose.model(
    "SavedAddress",
    new mongoose.Schema(
      {
        key: { type: String, required: true, unique: true }, // same address typed slightly differently → same key
        location: { type: String, required: true },
        postCode: { type: String, required: true },
        client: String, // client last booked at this address
        lat: Number, // so a repeat shift doesn't need looking up again
        lng: Number,
        useCount: { type: Number, default: 0 },
        lastUsedAt: Date,
      },
      { collection: "saved_addresses" },
    ),
  );

export const addressKey = (location: string, postCode: string) =>
  `${location.trim().toLowerCase().replace(/[\s,.]+/g, " ").trim()}|${postCode.replace(/\s+/g, "").toUpperCase()}`;

export async function savedCoords(location: string | undefined, postCode: string | undefined): Promise<LatLng | null> {
  if (!location?.trim() || !postCode?.trim()) return null;
  const doc: any = await SavedAddressModel().findOne({ key: addressKey(location, postCode) }).lean();
  return doc?.lat != null && doc?.lng != null ? { lat: doc.lat, lng: doc.lng } : null;
}

export async function rememberAddress(a: {
  location?: string
  postCode?: string
  client?: string
  lat?: number
  lng?: number
}) {
  if (!a.location?.trim() || !a.postCode?.trim()) return;
  try {
    await SavedAddressModel().updateOne(
      { key: addressKey(a.location, a.postCode) },
      {
        $set: {
          location: a.location.trim(),
          postCode: a.postCode.trim().toUpperCase(),
          lastUsedAt: new Date(),
          ...(a.client?.trim() ? { client: a.client.trim() } : {}),
          ...(a.lat != null && a.lng != null ? { lat: a.lat, lng: a.lng } : {}),
        },
        $inc: { useCount: 1 },
      },
      { upsert: true },
    );
  } catch (e) {
    console.error("Couldn't save address:", e); // never fail the shift over this
  }
}
