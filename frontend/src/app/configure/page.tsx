"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BedDouble,
  Building2,
  CheckCircle2,
  Layers,
  Lock,
  Minus,
  Plus,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api";
import { FLAT_TYPE_LABELS, formatINR } from "@/lib/format";
import type { BedStatus, BedTenantSummary, FlatType, Room } from "@/types";

interface DraftBed {
  clientId: string;
  id: number | null;
  bed_label: string;
  monthly_rent: number;
  status: BedStatus;
  occupant: BedTenantSummary | null;
}

interface DraftFlat {
  clientId: string;
  id: number | null;
  room_number: string;
  floor: string;
  flat_type: FlatType;
  flat_type_label: string;
  security_deposit: number;
  amenities: string[];
  notes: string;
  beds: DraftBed[];
}

const PRESET_FLOORS = [
  "Ground Floor",
  "1st Floor",
  "2nd Floor",
  "3rd Floor",
  "4th Floor",
  "5th Floor",
  "6th Floor",
  "7th Floor",
  "8th Floor",
];

const FLAT_CATEGORY_PRESETS: Record<
  FlatType,
  { beds: number; rent: number; deposit: number; labels: string[] }
> = {
  studio: {
    beds: 2,
    rent: 7500,
    deposit: 15000,
    labels: ["Studio Bed 1", "Studio Bed 2"],
  },
  "1bhk": {
    beds: 3,
    rent: 6800,
    deposit: 13000,
    labels: ["Hall Bed 1", "Bedroom Bed 1", "Bedroom Bed 2"],
  },
  "2bhk": {
    beds: 5,
    rent: 6200,
    deposit: 12000,
    labels: ["Hall Bed 1", "Hall Bed 2", "Bedroom 1 Bed", "Bedroom 2 Bed", "Balcony Bed"],
  },
  other: {
    beds: 2,
    rent: 6000,
    deposit: 12000,
    labels: ["Bed 1", "Bed 2"],
  },
};

function makeClientId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function floorSortWeight(floor: string): number {
  const lower = floor.toLowerCase();
  if (lower.includes("ground")) return 0;
  const match = lower.match(/^(\d+)/);
  if (match) return Number(match[1]);
  return 999;
}

function sortFloors(floors: string[]): string[] {
  return [...floors].sort((a, b) => {
    const wa = floorSortWeight(a);
    const wb = floorSortWeight(b);
    if (wa !== wb) return wa - wb;
    return a.localeCompare(b);
  });
}

function defaultBedLabel(flatType: FlatType, index: number): string {
  const labels = FLAT_CATEGORY_PRESETS[flatType].labels;
  if (index < labels.length) return labels[index];
  return `Bed ${index + 1}`;
}

function floorPrefix(floor: string): string {
  const lower = floor.toLowerCase();
  if (lower.includes("ground")) return "G";
  const match = floor.match(/^(\d+)/);
  if (match) return match[1];
  const letters = floor.replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase();
  return letters || "F";
}

function nextFlatNumber(floor: string, existingNumbers: Set<string>): string {
  const prefix = floorPrefix(floor);
  let seq = 1;
  while (true) {
    const candidate = `${prefix}${String(seq).padStart(2, "0")}`;
    if (!existingNumbers.has(candidate)) {
      return candidate;
    }
    seq += 1;
  }
}

function roomToDraftFlat(room: Room): DraftFlat {
  return {
    clientId: `room-${room.id}`,
    id: room.id,
    room_number: room.room_number,
    floor: room.floor,
    flat_type: room.flat_type || "other",
    flat_type_label: room.flat_type_label || "",
    security_deposit: room.security_deposit,
    amenities: room.amenities || [],
    notes: room.notes || "",
    beds: room.beds.map((b) => ({
      clientId: `bed-${b.id}`,
      id: b.id,
      bed_label: b.bed_label,
      monthly_rent: b.monthly_rent,
      status: b.status,
      occupant: b.occupant,
    })),
  };
}

export default function ConfigurePgPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [selectedFloors, setSelectedFloors] = useState<string[]>(["1st Floor", "2nd Floor"]);
  const [customFloorInput, setCustomFloorInput] = useState("");
  const [activeFloorTab, setActiveFloorTab] = useState<string>("all");

  const [flats, setFlats] = useState<DraftFlat[]>([]);
  const [deletedFlatIds, setDeletedFlatIds] = useState<number[]>([]);
  const [dirty, setDirty] = useState(false);

  // Quick Layout Generator Controls
  const [targetTotalFlats, setTargetTotalFlats] = useState<number>(4);
  const [generatorCategory, setGeneratorCategory] = useState<FlatType>("2bhk");
  const [generatorCustomLabel, setGeneratorCustomLabel] = useState("");
  const [generatorBedsPerFlat, setGeneratorBedsPerFlat] = useState<number>(5);
  const [generatorBedCost, setGeneratorBedCost] = useState<number>(6200);
  const [generatorDeposit, setGeneratorDeposit] = useState<number>(12000);
  const [bulkRentInputs, setBulkRentInputs] = useState<Record<string, string>>({});

  const loadConfig = useCallback(async () => {
    try {
      setError(null);
      const data = await api.getPgConfig();
      const loadedFlats = data.flats.map(roomToDraftFlat);
      setFlats(loadedFlats);
      setDeletedFlatIds([]);
      setDirty(false);

      const existingFloors = sortFloors(Array.from(new Set(loadedFlats.map((f) => f.floor))));
      if (existingFloors.length > 0) {
        setSelectedFloors(existingFloors);
        setTargetTotalFlats(loadedFlats.length);
      } else {
        setSelectedFloors(["1st Floor", "2nd Floor"]);
        setTargetTotalFlats(4);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load PG configuration.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const toggleFloor = (floorName: string) => {
    const hasFlatsOnFloor = flats.some((f) => f.floor === floorName);
    if (selectedFloors.includes(floorName)) {
      if (hasFlatsOnFloor) {
        setError(
          `Remove flats on "${floorName}" first before unselecting that floor.`
        );
        return;
      }
      if (selectedFloors.length <= 1) {
        setError("At least one floor must be selected.");
        return;
      }
      setSelectedFloors((prev) => prev.filter((f) => f !== floorName));
      if (activeFloorTab === floorName) setActiveFloorTab("all");
    } else {
      setError(null);
      setSelectedFloors((prev) => sortFloors([...prev, floorName]));
    }
  };

  const handleAddCustomFloor = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customFloorInput.trim();
    if (!trimmed) return;
    if (!selectedFloors.includes(trimmed)) {
      setSelectedFloors((prev) => sortFloors([...prev, trimmed]));
    }
    setCustomFloorInput("");
  };

  const handleGeneratorCategoryChange = (cat: FlatType) => {
    setGeneratorCategory(cat);
    const preset = FLAT_CATEGORY_PRESETS[cat];
    setGeneratorBedsPerFlat(preset.beds);
    setGeneratorBedCost(preset.rent);
    setGeneratorDeposit(preset.deposit);
  };

  const createDraftFlat = (
    floor: string,
    existingNumbers: Set<string>,
    opts?: {
      flat_type?: FlatType;
      flat_type_label?: string;
      bedsCount?: number;
      bedCost?: number;
      deposit?: number;
    }
  ): DraftFlat => {
    const flatType = opts?.flat_type ?? generatorCategory;
    const bedsCount = Math.max(1, Math.min(20, opts?.bedsCount ?? generatorBedsPerFlat));
    const bedCost = Math.max(1, opts?.bedCost ?? generatorBedCost);
    const deposit = Math.max(0, opts?.deposit ?? generatorDeposit);
    const roomNum = nextFlatNumber(floor, existingNumbers);
    existingNumbers.add(roomNum);

    const beds: DraftBed[] = Array.from({ length: bedsCount }, (_, idx) => ({
      clientId: makeClientId(),
      id: null,
      bed_label: defaultBedLabel(flatType, idx),
      monthly_rent: bedCost,
      status: "available",
      occupant: null,
    }));

    return {
      clientId: makeClientId(),
      id: null,
      room_number: roomNum,
      floor,
      flat_type: flatType,
      flat_type_label:
        flatType === "other" ? (opts?.flat_type_label ?? generatorCustomLabel) : "",
      security_deposit: deposit,
      amenities: ["WiFi", "Wardrobe"],
      notes: "",
      beds,
    };
  };

  const handleGenerateLayout = () => {
    setError(null);
    setSuccessMsg(null);
    if (selectedFloors.length === 0) {
      setError("Please select at least one floor first.");
      return;
    }
    const desiredTotal = Math.max(1, Math.min(100, Number(targetTotalFlats) || 1));

    let workingFlats = [...flats];
    const newlyDeletedIds = [...deletedFlatIds];

    // If current count > desiredTotal, trim unoccupied flats from the end
    if (workingFlats.length > desiredTotal) {
      const kept: DraftFlat[] = [];
      let toRemove = workingFlats.length - desiredTotal;
      for (let i = workingFlats.length - 1; i >= 0; i -= 1) {
        const flat = workingFlats[i];
        const hasOccupant = flat.beds.some((b) => b.status === "occupied");
        if (toRemove > 0 && !hasOccupant) {
          if (flat.id !== null) newlyDeletedIds.push(flat.id);
          toRemove -= 1;
        } else {
          kept.unshift(flat);
        }
      }
      workingFlats = kept;
      if (toRemove > 0) {
        setError(
          `Kept occupied flats; ${workingFlats.length} flats remain because occupied flats cannot be auto-removed.`
        );
      }
    }

    // Add missing flats distributed evenly across selectedFloors
    if (workingFlats.length < desiredTotal) {
      const existingNumbers = new Set(workingFlats.map((f) => f.room_number.trim()));
      const floorCounts = new Map<string, number>();
      for (const fl of selectedFloors) {
        floorCounts.set(fl, workingFlats.filter((f) => f.floor === fl).length);
      }

      const toAdd = desiredTotal - workingFlats.length;
      for (let i = 0; i < toAdd; i += 1) {
        // Pick floor with fewest flats so distribution stays balanced
        let targetFloor = selectedFloors[0];
        let minCount = Infinity;
        for (const fl of selectedFloors) {
          const count = floorCounts.get(fl) ?? 0;
          if (count < minCount) {
            minCount = count;
            targetFloor = fl;
          }
        }
        const newFlat = createDraftFlat(targetFloor, existingNumbers);
        workingFlats.push(newFlat);
        floorCounts.set(targetFloor, (floorCounts.get(targetFloor) ?? 0) + 1);
      }
    }

    setFlats(workingFlats);
    setDeletedFlatIds(newlyDeletedIds);
    setDirty(true);
  };

  const handleAddSingleFlat = (floor: string) => {
    setError(null);
    setSuccessMsg(null);
    const existingNumbers = new Set(flats.map((f) => f.room_number.trim()));
    const created = createDraftFlat(floor, existingNumbers);
    setFlats((prev) => [...prev, created]);
    setTargetTotalFlats((prev) => Math.max(prev, flats.length + 1));
    setDirty(true);
  };

  const handleRemoveFlat = (clientId: string) => {
    const target = flats.find((f) => f.clientId === clientId);
    if (!target) return;
    if (target.beds.some((b) => b.status === "occupied")) {
      setError(`Cannot remove Flat ${target.room_number} while it has occupied beds.`);
      return;
    }
    setError(null);
    if (target.id !== null) {
      setDeletedFlatIds((prev) => [...prev, target.id as number]);
    }
    setFlats((prev) => prev.filter((f) => f.clientId !== clientId));
    setDirty(true);
  };

  const updateFlat = (clientId: string, updater: (flat: DraftFlat) => DraftFlat) => {
    setError(null);
    setSuccessMsg(null);
    setFlats((prev) => prev.map((f) => (f.clientId === clientId ? updater(f) : f)));
    setDirty(true);
  };

  const handleChangeFlatBedCount = (clientId: string, nextCount: number) => {
    const clamped = Math.max(1, Math.min(20, nextCount));
    const flat = flats.find((f) => f.clientId === clientId);
    if (!flat) return;

    if (clamped === flat.beds.length) return;
    if (clamped > flat.beds.length) {
      const lastRent =
        flat.beds[flat.beds.length - 1]?.monthly_rent ??
        FLAT_CATEGORY_PRESETS[flat.flat_type].rent;
      const added: DraftBed[] = [];
      for (let idx = flat.beds.length; idx < clamped; idx += 1) {
        added.push({
          clientId: makeClientId(),
          id: null,
          bed_label: defaultBedLabel(flat.flat_type, idx),
          monthly_rent: lastRent,
          status: "available",
          occupant: null,
        });
      }
      updateFlat(clientId, (f) => ({ ...f, beds: [...f.beds, ...added] }));
    } else {
      // Remove from end, skipping occupied beds
      const nextBeds = [...flat.beds];
      let toDrop = flat.beds.length - clamped;
      for (let i = nextBeds.length - 1; i >= 0 && toDrop > 0; i -= 1) {
        if (nextBeds[i].status !== "occupied") {
          nextBeds.splice(i, 1);
          toDrop -= 1;
        }
      }
      if (toDrop > 0) {
        setError(
          `Cannot reduce beds below occupied count in Flat ${flat.room_number}.`
        );
        return;
      }
      updateFlat(clientId, (f) => ({ ...f, beds: nextBeds }));
    }
  };

  const handleRemoveSingleBed = (flatClientId: string, bedClientId: string) => {
    const flat = flats.find((f) => f.clientId === flatClientId);
    if (!flat) return;
    if (flat.beds.length <= 1) {
      setError(`Flat ${flat.room_number} must have at least 1 bed.`);
      return;
    }
    const bed = flat.beds.find((b) => b.clientId === bedClientId);
    if (bed?.status === "occupied") {
      setError(`Bed "${bed.bed_label}" is occupied and cannot be removed.`);
      return;
    }
    updateFlat(flatClientId, (f) => ({
      ...f,
      beds: f.beds.filter((b) => b.clientId !== bedClientId),
    }));
  };

  const handleApplyUniformRentToFlat = (flatClientId: string) => {
    const raw = bulkRentInputs[flatClientId];
    const amount = Number(raw);
    if (!amount || amount <= 0) {
      setError("Enter a valid monthly cost above ₹0 to apply to all beds.");
      return;
    }
    updateFlat(flatClientId, (f) => ({
      ...f,
      beds: f.beds.map((b) => ({ ...b, monthly_rent: amount })),
    }));
  };

  const handleSaveConfiguration = async () => {
    setError(null);
    setSuccessMsg(null);

    if (flats.length === 0) {
      setError("Add at least one flat before saving configuration.");
      return;
    }

    const seenNumbers = new Set<string>();
    for (const flat of flats) {
      const num = flat.room_number.trim();
      if (!num) {
        setError("Every flat must have a flat number.");
        return;
      }
      if (seenNumbers.has(num)) {
        setError(`Duplicate flat number "${num}". Each flat number must be unique.`);
        return;
      }
      seenNumbers.add(num);

      if (flat.beds.length === 0) {
        setError(`Flat ${num} must have at least 1 bed.`);
        return;
      }
      for (const bed of flat.beds) {
        if (!bed.bed_label.trim()) {
          setError(`Every bed in Flat ${num} needs a label.`);
          return;
        }
        if (!bed.monthly_rent || bed.monthly_rent <= 0) {
          setError(`Set a valid monthly cost (> ₹0) for "${bed.bed_label}" in Flat ${num}.`);
          return;
        }
      }
    }

    try {
      setSaving(true);
      const saved = await api.applyPgConfig({
        flats: flats.map((f) => ({
          id: f.id,
          room_number: f.room_number.trim(),
          floor: f.floor.trim(),
          flat_type: f.flat_type,
          flat_type_label:
            f.flat_type === "other" && f.flat_type_label.trim()
              ? f.flat_type_label.trim()
              : null,
          security_deposit: Number(f.security_deposit || 0),
          amenities: f.amenities,
          notes: f.notes.trim() || null,
          beds: f.beds.map((b) => ({
            id: b.id,
            bed_label: b.bed_label.trim(),
            monthly_rent: Number(b.monthly_rent),
          })),
        })),
        deleted_flat_ids: deletedFlatIds,
      });

      const refreshed = saved.flats.map(roomToDraftFlat);
      setFlats(refreshed);
      setDeletedFlatIds([]);
      setDirty(false);
      setSelectedFloors(
        sortFloors(
          Array.from(new Set([...selectedFloors, ...refreshed.map((r) => r.floor)]))
        )
      );
      setSuccessMsg(
        `Saved ${saved.total_flats} flats and ${saved.total_beds} beds across ${saved.total_floors} floors.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save PG configuration.");
    } finally {
      setSaving(false);
    }
  };

  const allAvailableFloors = useMemo(() => {
    return sortFloors(Array.from(new Set([...PRESET_FLOORS, ...selectedFloors])));
  }, [selectedFloors]);

  const totalBedsCount = useMemo(
    () => flats.reduce((sum, f) => sum + f.beds.length, 0),
    [flats]
  );

  const potentialMonthlyRevenue = useMemo(
    () =>
      flats.reduce(
        (sum, f) => sum + f.beds.reduce((bSum, b) => bSum + Number(b.monthly_rent || 0), 0),
        0
      ),
    [flats]
  );

  const visibleFloors = useMemo(() => {
    const base = sortFloors(
      Array.from(new Set([...selectedFloors, ...flats.map((f) => f.floor)]))
    );
    if (activeFloorTab === "all") return base;
    return base.filter((fl) => fl === activeFloorTab);
  }, [selectedFloors, flats, activeFloorTab]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-32 animate-pulse rounded-2xl bg-slate-200" />
        <div className="h-64 animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-teal-700" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Configure PG Structure
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Select floors, total flats, flat categories (Studio, 1BHK, 2BHK, Other), beds per
            flat, and per-bed monthly cost.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/rooms" className="btn-secondary text-xs">
            View Rooms
          </Link>
          <button
            type="button"
            onClick={handleSaveConfiguration}
            disabled={saving}
            className="btn-primary text-xs sm:text-sm"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : dirty ? "Save Changes" : "Save Configuration"}
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="app-card px-3.5 py-3">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Floors</p>
          <p className="mt-0.5 font-mono text-xl font-bold text-slate-900">
            {selectedFloors.length}
          </p>
        </div>
        <div className="app-card px-3.5 py-3">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Total Flats</p>
          <p className="mt-0.5 font-mono text-xl font-bold text-teal-700">{flats.length}</p>
        </div>
        <div className="app-card px-3.5 py-3">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Total Beds</p>
          <p className="mt-0.5 font-mono text-xl font-bold text-indigo-700">{totalBedsCount}</p>
        </div>
        <div className="app-card px-3.5 py-3">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Monthly Capacity</p>
          <p className="mt-0.5 font-mono text-lg font-bold text-emerald-700">
            {formatINR(potentialMonthlyRevenue)}
          </p>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Step 1: Select Floors */}
      <section className="app-card p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-teal-700" />
            <h2 className="text-sm font-bold text-slate-900">1. Select Building Floors</h2>
          </div>
          <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
            {selectedFloors.length} selected
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {allAvailableFloors.map((floorName) => {
            const selected = selectedFloors.includes(floorName);
            const flatCount = flats.filter((f) => f.floor === floorName).length;
            return (
              <button
                key={floorName}
                type="button"
                onClick={() => toggleFloor(floorName)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition active:scale-95 ${
                  selected
                    ? "border-teal-700 bg-teal-700 text-white shadow-sm"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300"
                }`}
              >
                <span>{floorName}</span>
                {flatCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      selected ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {flatCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleAddCustomFloor} className="mt-3 flex gap-2 sm:max-w-sm">
          <input
            value={customFloorInput}
            onChange={(e) => setCustomFloorInput(e.target.value)}
            placeholder="Add custom floor (e.g. Terrace, Mezzanine)"
            className="input-field min-h-[38px] py-1.5 text-xs"
          />
          <button type="submit" className="btn-secondary min-h-[38px] shrink-0 px-3 text-xs">
            <Plus className="h-3.5 w-3.5" />
            Add Floor
          </button>
        </form>
      </section>

      {/* Step 2: Quick Layout Generator (Total Flats & Default Category/Beds) */}
      <section className="app-card p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-teal-700" />
          <h2 className="text-sm font-bold text-slate-900">
            2. Quick Floor &amp; Flat Layout Builder
          </h2>
        </div>
        <p className="mt-0.5 text-xs text-slate-500">
          Set total flats across your selected floors and default template, then customize any
          flat or individual bed cost below.
        </p>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Total No. of Flats
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={targetTotalFlats}
              onChange={(e) => setTargetTotalFlats(Number(e.target.value))}
              className="input-field font-mono"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Default Flat Category
            </label>
            <select
              value={generatorCategory}
              onChange={(e) => handleGeneratorCategoryChange(e.target.value as FlatType)}
              className="input-field"
            >
              <option value="studio">Studio</option>
              <option value="1bhk">1BHK</option>
              <option value="2bhk">2BHK</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Beds per Flat
            </label>
            <input
              type="number"
              min={1}
              max={20}
              value={generatorBedsPerFlat}
              onChange={(e) => setGeneratorBedsPerFlat(Number(e.target.value))}
              className="input-field font-mono"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Default Cost / Bed (₹)
            </label>
            <input
              type="number"
              min={100}
              value={generatorBedCost}
              onChange={(e) => setGeneratorBedCost(Number(e.target.value))}
              className="input-field font-mono"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Flat Deposit (₹)
            </label>
            <input
              type="number"
              min={0}
              value={generatorDeposit}
              onChange={(e) => setGeneratorDeposit(Number(e.target.value))}
              className="input-field font-mono"
            />
          </div>
        </div>

        {generatorCategory === "other" && (
          <div className="mt-3 sm:max-w-xs">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Custom Category Name (for Other)
            </label>
            <input
              value={generatorCustomLabel}
              onChange={(e) => setGeneratorCustomLabel(e.target.value)}
              placeholder="e.g. 3BHK, Penthouse, Dorm"
              className="input-field text-xs"
            />
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-[11px] text-slate-500">
            Distributes flats across {selectedFloors.length} selected floor
            {selectedFloors.length === 1 ? "" : "s"} without deleting occupied flats.
          </p>
          <button
            type="button"
            onClick={handleGenerateLayout}
            className="btn-secondary border-teal-200 bg-teal-50/60 text-xs font-bold text-teal-800 hover:bg-teal-100"
          >
            <Building2 className="h-4 w-4" />
            Generate / Sync {targetTotalFlats} Flats
          </button>
        </div>
      </section>

      {/* Step 3: Per-Floor Flat Categorization & Per-Bed Pricing */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">
            3. Flat Categories, Beds &amp; Per-Bed Cost
          </h2>

          <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveFloorTab("all")}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold transition ${
                activeFloorTab === "all"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-600"
              }`}
            >
              All Floors ({flats.length})
            </button>
            {selectedFloors.map((fl) => {
              const count = flats.filter((f) => f.floor === fl).length;
              return (
                <button
                  key={fl}
                  type="button"
                  onClick={() => setActiveFloorTab(fl)}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold transition ${
                    activeFloorTab === fl
                      ? "bg-slate-900 text-white"
                      : "border border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  {fl} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {visibleFloors.map((floorName) => {
          const floorFlats = flats.filter((f) => f.floor === floorName);
          const floorBeds = floorFlats.reduce((s, f) => s + f.beds.length, 0);

          return (
            <div key={floorName} className="space-y-3">
              <div className="flex items-center justify-between rounded-2xl bg-slate-200/70 px-4 py-2.5">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{floorName}</h3>
                  <p className="text-[11px] text-slate-600">
                    {floorFlats.length} flat{floorFlats.length === 1 ? "" : "s"} • {floorBeds}{" "}
                    bed{floorBeds === 1 ? "" : "s"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleAddSingleFlat(floorName)}
                  className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-teal-700 shadow-sm ring-1 ring-slate-200 transition active:scale-95 hover:bg-teal-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Flat
                </button>
              </div>

              {floorFlats.length === 0 ? (
                <div className="app-card border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                  No flats on {floorName} yet. Click{" "}
                  <button
                    type="button"
                    onClick={() => handleAddSingleFlat(floorName)}
                    className="font-bold text-teal-700 underline"
                  >
                    Add Flat
                  </button>{" "}
                  or use the Layout Builder above.
                </div>
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  {floorFlats.map((flat) => {
                    const hasOccupied = flat.beds.some((b) => b.status === "occupied");
                    const flatTotalRent = flat.beds.reduce(
                      (sum, b) => sum + Number(b.monthly_rent || 0),
                      0
                    );

                    return (
                      <div key={flat.clientId} className="app-card p-4">
                        {/* Flat Header Row */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="grid flex-1 grid-cols-2 gap-2">
                            <div>
                              <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                                Flat / Room No.
                              </label>
                              <input
                                value={flat.room_number}
                                onChange={(e) =>
                                  updateFlat(flat.clientId, (f) => ({
                                    ...f,
                                    room_number: e.target.value,
                                  }))
                                }
                                placeholder="e.g. 101"
                                className="input-field min-h-[38px] py-1.5 font-bold"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                                Deposit (₹)
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={flat.security_deposit}
                                onChange={(e) =>
                                  updateFlat(flat.clientId, (f) => ({
                                    ...f,
                                    security_deposit: Number(e.target.value || 0),
                                  }))
                                }
                                className="input-field min-h-[38px] py-1.5 font-mono"
                              />
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={hasOccupied}
                            onClick={() => handleRemoveFlat(flat.clientId)}
                            title={
                              hasOccupied
                                ? "Cannot delete flat with occupied beds"
                                : "Remove flat"
                            }
                            className="mt-5 rounded-xl p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {hasOccupied ? (
                              <Lock className="h-4 w-4 text-indigo-500" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </button>
                        </div>

                        {/* Flat Category Pills */}
                        <div className="mt-3">
                          <label className="mb-1.5 block text-[11px] font-semibold text-slate-500">
                            Flat Category
                          </label>
                          <div className="grid grid-cols-4 gap-1.5">
                            {(["studio", "1bhk", "2bhk", "other"] as FlatType[]).map((cat) => (
                              <button
                                key={cat}
                                type="button"
                                onClick={() =>
                                  updateFlat(flat.clientId, (f) => ({
                                    ...f,
                                    flat_type: cat,
                                  }))
                                }
                                className={`rounded-xl border py-1.5 text-xs font-bold transition active:scale-95 ${
                                  flat.flat_type === cat
                                    ? "border-teal-700 bg-teal-700 text-white"
                                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                                }`}
                              >
                                {FLAT_TYPE_LABELS[cat]}
                              </button>
                            ))}
                          </div>
                          {flat.flat_type === "other" && (
                            <input
                              value={flat.flat_type_label}
                              onChange={(e) =>
                                updateFlat(flat.clientId, (f) => ({
                                  ...f,
                                  flat_type_label: e.target.value,
                                }))
                              }
                              placeholder="Custom category (e.g. 3BHK, Duplex, Dorm)"
                              className="input-field mt-2 min-h-[36px] py-1 text-xs"
                            />
                          )}
                        </div>

                        {/* Beds Count & Quick Set All */}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                          <div className="flex items-center gap-2">
                            <BedDouble className="h-4 w-4 text-teal-700" />
                            <span className="text-xs font-bold text-slate-800">Beds:</span>
                            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white">
                              <button
                                type="button"
                                onClick={() =>
                                  handleChangeFlatBedCount(flat.clientId, flat.beds.length - 1)
                                }
                                className="px-2 py-1 text-slate-600 hover:bg-slate-100"
                                aria-label="Decrease beds"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="min-w-[28px] text-center font-mono text-xs font-bold text-slate-900">
                                {flat.beds.length}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleChangeFlatBedCount(flat.clientId, flat.beds.length + 1)
                                }
                                className="px-2 py-1 text-slate-600 hover:bg-slate-100"
                                aria-label="Increase beds"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={100}
                              placeholder="Set all ₹"
                              value={bulkRentInputs[flat.clientId] ?? ""}
                              onChange={(e) =>
                                setBulkRentInputs((prev) => ({
                                  ...prev,
                                  [flat.clientId]: e.target.value,
                                }))
                              }
                              className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleApplyUniformRentToFlat(flat.clientId)}
                              className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-900"
                            >
                              Apply All
                            </button>
                          </div>
                        </div>

                        {/* Individual Bed Rows with Per-Bed Cost */}
                        <div className="mt-3 space-y-2">
                          {flat.beds.map((bed) => {
                            const occupied = bed.status === "occupied";
                            return (
                              <div
                                key={bed.clientId}
                                className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 ${
                                  occupied
                                    ? "border-indigo-200 bg-indigo-50/50"
                                    : "border-slate-200 bg-white"
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <input
                                    value={bed.bed_label}
                                    onChange={(e) =>
                                      updateFlat(flat.clientId, (f) => ({
                                        ...f,
                                        beds: f.beds.map((b) =>
                                          b.clientId === bed.clientId
                                            ? { ...b, bed_label: e.target.value }
                                            : b
                                        ),
                                      }))
                                    }
                                    placeholder="Bed label"
                                    className="w-full rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-xs font-semibold text-slate-900 focus:border-teal-500 focus:bg-white focus:outline-none"
                                  />
                                  {occupied && bed.occupant && (
                                    <p className="px-1.5 text-[10px] font-semibold text-indigo-700">
                                      Occupied by {bed.occupant.full_name}
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center gap-1">
                                  <span className="text-xs font-semibold text-slate-400">₹</span>
                                  <input
                                    type="number"
                                    min={1}
                                    value={bed.monthly_rent}
                                    onChange={(e) =>
                                      updateFlat(flat.clientId, (f) => ({
                                        ...f,
                                        beds: f.beds.map((b) =>
                                          b.clientId === bed.clientId
                                            ? {
                                                ...b,
                                                monthly_rent: Number(e.target.value || 0),
                                              }
                                            : b
                                        ),
                                      }))
                                    }
                                    aria-label={`Monthly cost for ${bed.bed_label}`}
                                    className="w-24 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-right font-mono text-xs font-bold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                                  />
                                  <span className="text-[10px] text-slate-400">/mo</span>
                                </div>

                                <button
                                  type="button"
                                  disabled={occupied || flat.beds.length <= 1}
                                  onClick={() =>
                                    handleRemoveSingleBed(flat.clientId, bed.clientId)
                                  }
                                  title={
                                    occupied
                                      ? "Occupied bed cannot be removed"
                                      : flat.beds.length <= 1
                                      ? "Flat requires at least 1 bed"
                                      : "Remove bed"
                                  }
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-35"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>

                        <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                          <span>
                            {flat.beds.length} bed{flat.beds.length === 1 ? "" : "s"} configured
                          </span>
                          <span className="font-mono font-bold text-slate-700">
                            Flat Total: {formatINR(flatTotalRent)}/mo
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Bottom Save Action */}
      <div className="app-card flex flex-wrap items-center justify-between gap-3 border-teal-200 bg-teal-50/50 p-4">
        <div className="text-xs">
          <p className="font-bold text-slate-900">
            Ready to apply PG structure ({flats.length} flats, {totalBedsCount} beds)
          </p>
          <p className="text-slate-600">
            Bed pricing updates immediately reflect in Rooms and Tenant Registration.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSaveConfiguration}
          disabled={saving}
          className="btn-primary"
        >
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : "Save PG Configuration"}
        </button>
      </div>
    </div>
  );
}
