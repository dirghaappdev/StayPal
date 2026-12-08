"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BedDouble, Plus, SlidersHorizontal, Trash2, Wrench, X } from "lucide-react";
import { api } from "@/lib/api";
import { FLAT_TYPE_LABELS, formatINR, getFlatTypeDisplay, SHARING_LABELS } from "@/lib/format";
import type { FlatType, Room, SharingType } from "@/types";

const SHARING_DEFAULTS: Record<SharingType, number> = {
  single: 1,
  double: 2,
  triple: 3,
  quad: 4,
  five: 5,
  custom: 6,
};

const COMMON_AMENITIES = [
  "WiFi",
  "AC",
  "Attached Bath",
  "Geyser",
  "Wardrobe",
  "Study Desk",
  "Balcony",
  "RO Water",
];

export default function RoomsPage() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [selectedFloor, setSelectedFloor] = useState<string>("all");
  const [roomNumber, setRoomNumber] = useState("");
  const [floor, setFloor] = useState("1st Floor");
  const [flatType, setFlatType] = useState<FlatType>("2bhk");
  const [flatTypeLabel, setFlatTypeLabel] = useState("");
  const [sharingType, setSharingType] = useState<SharingType>("five");
  const [totalBeds, setTotalBeds] = useState(5);
  const [monthlyRent, setMonthlyRent] = useState("6200");
  const [securityDeposit, setSecurityDeposit] = useState("12000");
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>(["WiFi", "Wardrobe"]);
  const [notes, setNotes] = useState("");

  const loadRooms = useCallback(async () => {
    try {
      setError(null);
      const data = await api.listRooms();
      setRooms(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load rooms.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  const handleSharingChange = (type: SharingType) => {
    setSharingType(type);
    setTotalBeds(SHARING_DEFAULTS[type]);
  };

  const toggleAmenity = (item: string) => {
    setSelectedAmenities((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      setError(null);
      await api.createRoom({
        room_number: roomNumber,
        floor,
        flat_type: flatType,
        flat_type_label: flatType === "other" && flatTypeLabel.trim() ? flatTypeLabel.trim() : undefined,
        sharing_type: sharingType,
        total_beds: totalBeds,
        monthly_rent: Number(monthlyRent),
        security_deposit: Number(securityDeposit || 0),
        amenities: selectedAmenities,
        notes: notes || undefined,
      });
      setShowModal(false);
      setRoomNumber("");
      setFlatTypeLabel("");
      setNotes("");
      await loadRooms();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create room.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleBedMaintenance = async (
    bedId: number,
    currentStatus: "available" | "occupied" | "maintenance"
  ) => {
    if (currentStatus === "occupied") return;
    try {
      setError(null);
      await api.updateBed(bedId, {
        status: currentStatus === "maintenance" ? "available" : "maintenance",
      });
      await loadRooms();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update bed status.");
    }
  };

  const handleDeleteRoom = async (roomId: number, roomNum: string) => {
    if (!confirm(`Delete Room ${roomNum}? This cannot be undone.`)) return;
    try {
      setError(null);
      await api.deleteRoom(roomId);
      await loadRooms();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete room.");
    }
  };

  const floors = Array.from(new Set(rooms.map((r) => r.floor)));
  const visibleRooms =
    selectedFloor === "all" ? rooms : rooms.filter((r) => r.floor === selectedFloor);

  const totalBedsCount = rooms.reduce((acc, r) => acc + r.total_beds, 0);
  const occupiedBedsCount = rooms.reduce((acc, r) => acc + r.occupied_beds, 0);
  const availableBedsCount = rooms.reduce((acc, r) => acc + r.available_beds, 0);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Rooms & Beds
          </h1>
          <p className="text-xs text-slate-500">Tap any free bed to register a resident</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/configure" className="btn-secondary text-xs sm:text-sm">
            <SlidersHorizontal className="h-4 w-4 text-teal-700" />
            Configure PG
          </Link>
          <button type="button" onClick={() => setShowModal(true)} className="btn-primary">
            <Plus className="h-4 w-4" />
            Add Room
          </button>
        </div>
      </div>

      {/* Summary Pills */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="app-card px-3.5 py-3 text-center">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Rooms</p>
          <p className="mt-0.5 font-mono text-xl font-bold text-slate-900">{rooms.length}</p>
        </div>
        <div className="app-card px-3.5 py-3 text-center">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Occupied</p>
          <p className="mt-0.5 font-mono text-xl font-bold text-indigo-700">
            {occupiedBedsCount}/{totalBedsCount}
          </p>
        </div>
        <div className="app-card px-3.5 py-3 text-center">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Free Beds</p>
          <p className="mt-0.5 font-mono text-xl font-bold text-emerald-700">
            {availableBedsCount}
          </p>
        </div>
      </div>

      {floors.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedFloor("all")}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              selectedFloor === "all"
                ? "bg-teal-700 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-600"
            }`}
          >
            All Floors ({rooms.length})
          </button>
          {floors.map((fl) => {
            const count = rooms.filter((r) => r.floor === fl).length;
            const free = rooms
              .filter((r) => r.floor === fl)
              .reduce((acc, r) => acc + r.available_beds, 0);
            return (
              <button
                key={fl}
                type="button"
                onClick={() => setSelectedFloor(fl)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  selectedFloor === fl
                    ? "bg-teal-700 text-white shadow-sm"
                    : "border border-slate-200 bg-white text-slate-600"
                }`}
              >
                {fl} ({count} rooms • {free} free)
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-48 animate-pulse rounded-2xl bg-slate-200" />
          ))}
        </div>
      ) : rooms.length === 0 ? (
        <div className="app-card border-dashed border-slate-300 p-10 text-center">
          <BedDouble className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-3 text-base font-bold text-slate-900">No rooms yet</h2>
          <p className="mt-1 text-xs text-slate-500">
            Create your first PG room to auto-generate beds.
          </p>
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="btn-primary mt-4"
          >
            <Plus className="h-4 w-4" />
            Add First Room
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {visibleRooms.map((room) => {
            const bedRents = room.beds.map((b) => b.monthly_rent);
            const minBedRent = bedRents.length > 0 ? Math.min(...bedRents) : room.monthly_rent;
            const maxBedRent = bedRents.length > 0 ? Math.max(...bedRents) : room.monthly_rent;
            const rentLabel =
              minBedRent === maxBedRent
                ? `${formatINR(minBedRent)}/mo`
                : `${formatINR(minBedRent)}–${formatINR(maxBedRent)}/mo`;

            return (
              <div key={room.id} className="app-card p-4 sm:p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-slate-900">
                        Flat {room.room_number}
                      </h2>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                        {room.floor}
                      </span>
                      <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                        {getFlatTypeDisplay(room.flat_type, room.flat_type_label)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {SHARING_LABELS[room.sharing_type] || `${room.total_beds}-Bed`} •{" "}
                      <span className="font-mono font-semibold text-slate-700">{rentLabel}</span>{" "}
                      • Dep {formatINR(room.security_deposit)}
                    </p>
                  </div>
                <button
                  type="button"
                  onClick={() => handleDeleteRoom(room.id, room.room_number)}
                  className="rounded-xl p-2 text-slate-400 transition active:scale-95 hover:bg-rose-50 hover:text-rose-600"
                  title="Delete room"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {room.amenities.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {room.amenities.map((amenity) => (
                    <span
                      key={amenity}
                      className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600"
                    >
                      {amenity}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-4 space-y-2">
                {room.beds.map((bed) => (
                  <div
                    key={bed.id}
                    className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 ${
                      bed.status === "available"
                        ? "border-emerald-200 bg-emerald-50/70"
                        : bed.status === "occupied"
                        ? "border-indigo-200 bg-indigo-50/60"
                        : "border-amber-200 bg-amber-50/60"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-bold text-slate-900">{bed.bed_label}</p>
                        <span className="rounded-md bg-white/90 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700 ring-1 ring-slate-200/80">
                          {formatINR(bed.monthly_rent)}/mo
                        </span>
                      </div>
                      {bed.status === "occupied" && bed.occupant ? (
                        <Link
                          href={`/tenants/detail?id=${bed.occupant.id}`}
                          className="block truncate text-xs font-semibold text-indigo-700 hover:underline"
                        >
                          {bed.occupant.full_name}
                        </Link>
                      ) : (
                        <p className="text-[11px] capitalize text-slate-500">{bed.status}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {bed.status === "available" && (
                        <Link
                          href={`/tenants/register?roomId=${room.id}&bedId=${bed.id}`}
                          className="rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white shadow-sm active:scale-95"
                        >
                          Assign
                        </Link>
                      )}
                      {bed.status === "occupied" && bed.occupant && (
                        <Link
                          href={`/tenants/detail?id=${bed.occupant.id}`}
                          className="rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200 active:scale-95"
                        >
                          Profile
                        </Link>
                      )}
                      {bed.status !== "occupied" && (
                        <button
                          type="button"
                          onClick={() => handleToggleBedMaintenance(bed.id, bed.status)}
                          className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 active:scale-95 hover:text-amber-700"
                          title={
                            bed.status === "maintenance"
                              ? "Mark bed available"
                              : "Mark bed under maintenance"
                          }
                        >
                          <Wrench className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            );
          })}
        </div>
      )}

      {/* Add Room Bottom Sheet */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
          onClick={() => setShowModal(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-lg font-bold text-slate-900">Add PG Room</h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateRoom} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Room Number *
                  </label>
                  <input
                    required
                    value={roomNumber}
                    onChange={(e) => setRoomNumber(e.target.value)}
                    placeholder="e.g. 103"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Floor *
                  </label>
                  <input
                    required
                    value={floor}
                    onChange={(e) => setFloor(e.target.value)}
                    placeholder="e.g. 1st Floor"
                    className="input-field"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Flat Category *
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {(["studio", "1bhk", "2bhk", "other"] as FlatType[]).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFlatType(cat)}
                      className={`rounded-xl border py-2 text-xs font-bold transition active:scale-95 ${
                        flatType === cat
                          ? "border-teal-700 bg-teal-700 text-white"
                          : "border-slate-200 bg-slate-50 text-slate-700"
                      }`}
                    >
                      {FLAT_TYPE_LABELS[cat]}
                    </button>
                  ))}
                </div>
                {flatType === "other" && (
                  <input
                    value={flatTypeLabel}
                    onChange={(e) => setFlatTypeLabel(e.target.value)}
                    placeholder="Specify flat category (e.g. 3BHK, Duplex)"
                    className="input-field mt-2 text-xs"
                  />
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Sharing Type *
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {(["single", "double", "triple", "quad", "five"] as SharingType[]).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => handleSharingChange(type)}
                      className={`rounded-xl border py-2.5 text-xs font-bold capitalize transition active:scale-95 ${
                        sharingType === type
                          ? "border-teal-700 bg-teal-700 text-white"
                          : "border-slate-200 bg-slate-50 text-slate-700"
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Beds *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    required
                    value={totalBeds}
                    onChange={(e) => setTotalBeds(Number(e.target.value))}
                    className="input-field font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Rent (₹) *
                  </label>
                  <input
                    type="number"
                    min={500}
                    required
                    value={monthlyRent}
                    onChange={(e) => setMonthlyRent(e.target.value)}
                    className="input-field font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Deposit (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={securityDeposit}
                    onChange={(e) => setSecurityDeposit(e.target.value)}
                    className="input-field font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Amenities
                </label>
                <div className="flex flex-wrap gap-2">
                  {COMMON_AMENITIES.map((amenity) => {
                    const selected = selectedAmenities.includes(amenity);
                    return (
                      <button
                        key={amenity}
                        type="button"
                        onClick={() => toggleAmenity(amenity)}
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                          selected
                            ? "bg-teal-700 text-white"
                            : "border border-slate-200 bg-slate-50 text-slate-600"
                        }`}
                      >
                        {amenity}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Notes</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional room notes"
                  className="input-field"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn-primary flex-1">
                  {submitting ? "Creating..." : "Create Room"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
