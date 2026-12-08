"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, CalendarPlus, IndianRupee, Plus, Send, X } from "lucide-react";
import { api } from "@/lib/api";
import { formatDate, formatINR, getCurrentMonth } from "@/lib/format";
import type { PaymentMethod, PaymentType, RentPayment, Room, Tenant } from "@/types";
import { PaymentStatusBadge } from "@/components/StatusBadge";
import { SharePaymentModal, type SharePaymentTarget } from "@/components/SharePaymentModal";

const STATUS_CHIPS = [
  { id: "all", label: "All" },
  { id: "pending", label: "Pending" },
  { id: "partial", label: "Partial" },
  { id: "overdue", label: "Overdue" },
  { id: "paid", label: "Paid" },
];

export default function PaymentsPage() {
  const [payments, setPayments] = useState<RentPayment[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [billingMonth, setBillingMonth] = useState(getCurrentMonth());
  const [showAllMonths, setShowAllMonths] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedFloor, setSelectedFloor] = useState<string>("all");

  const [selectedPayment, setSelectedPayment] = useState<RentPayment | null>(null);
  const [amountPaid, setAmountPaid] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("upi");
  const [refNumber, setRefNumber] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");

  const [showAddCharge, setShowAddCharge] = useState(false);
  const [chargeTenantId, setChargeTenantId] = useState<number>(0);
  const [chargeType, setChargeType] = useState<PaymentType>("rent");
  const [chargeAmount, setChargeAmount] = useState("");
  const [chargeMonth, setChargeMonth] = useState(getCurrentMonth());
  const [chargeNotes, setChargeNotes] = useState("");
  const [shareTarget, setShareTarget] = useState<SharePaymentTarget | null>(null);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [payData, tenantData, roomData] = await Promise.all([
        api.listPayments({
          billing_month: showAllMonths ? undefined : billingMonth,
          status: statusFilter === "all" ? undefined : statusFilter,
        }),
        api.listTenants(),
        api.listRooms(),
      ]);
      setPayments(payData);
      setTenants(tenantData);
      setRooms(roomData);
      if (tenantData.length > 0 && chargeTenantId === 0) {
        setChargeTenantId(tenantData[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load payments.");
    } finally {
      setLoading(false);
    }
  }, [billingMonth, showAllMonths, statusFilter, chargeTenantId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleGenerateMonthly = async () => {
    try {
      setError(null);
      setNotice(null);
      const res = await api.generateMonthlyRent({ billing_month: billingMonth, due_day: 5 });
      setNotice(
        `Generated ${res.created_count} bills for ${res.billing_month} (${res.skipped_count} already existed).`
      );
      setShowAllMonths(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate monthly rent.");
    }
  };

  const openRecordModal = (p: RentPayment) => {
    setSelectedPayment(p);
    setAmountPaid(String(p.amount_due));
    setPaymentMethod(p.payment_method || "upi");
    setRefNumber(p.reference_number || "");
    setPaymentNotes(p.notes || "");
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPayment) return;
    try {
      setError(null);
      await api.updatePayment(selectedPayment.id, {
        amount_paid: Number(amountPaid),
        payment_method: paymentMethod,
        reference_number: refNumber || undefined,
        notes: paymentNotes || undefined,
      });
      setSelectedPayment(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save payment.");
    }
  };

  const handleAddCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chargeTenantId) return;
    try {
      setError(null);
      await api.createPayment({
        tenant_id: chargeTenantId,
        billing_month: chargeMonth,
        payment_type: chargeType,
        amount_due: Number(chargeAmount),
        amount_paid: 0,
        notes: chargeNotes || undefined,
      });
      setShowAddCharge(false);
      setChargeAmount("");
      setChargeNotes("");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create charge.");
    }
  };

  const floorByRoomNumber = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rooms) {
      map.set(r.room_number, r.floor);
    }
    return map;
  }, [rooms]);

  const resolveFloor = useCallback(
    (p: RentPayment): string => {
      if (p.floor) return p.floor;
      if (p.room_number && floorByRoomNumber.has(p.room_number)) {
        return floorByRoomNumber.get(p.room_number)!;
      }
      if (p.room_label) {
        const match = p.room_label.match(/Room\s+([^\s•]+)/i);
        if (match && floorByRoomNumber.has(match[1])) {
          return floorByRoomNumber.get(match[1])!;
        }
      }
      return "Unassigned";
    },
    [floorByRoomNumber]
  );

  const floorAnalysis = useMemo(() => {
    const orderedFloors = Array.from(new Set(rooms.map((r) => r.floor)));
    const statsMap = new Map<
      string,
      {
        floor: string;
        roomCount: number;
        totalDue: number;
        totalCollected: number;
        totalPending: number;
        entries: RentPayment[];
      }
    >();

    for (const fl of orderedFloors) {
      statsMap.set(fl, {
        floor: fl,
        roomCount: rooms.filter((r) => r.floor === fl).length,
        totalDue: 0,
        totalCollected: 0,
        totalPending: 0,
        entries: [],
      });
    }

    for (const p of payments) {
      const fl = resolveFloor(p);
      const existing = statsMap.get(fl) || {
        floor: fl,
        roomCount: 0,
        totalDue: 0,
        totalCollected: 0,
        totalPending: 0,
        entries: [],
      };
      existing.totalDue += p.amount_due;
      existing.totalCollected += p.amount_paid;
      existing.totalPending += Math.max(0, p.amount_due - p.amount_paid);
      existing.entries.push(p);
      statsMap.set(fl, existing);
    }

    for (const entry of statsMap.values()) {
      entry.entries.sort((a, b) =>
        (a.room_label || a.tenant_name).localeCompare(b.room_label || b.tenant_name)
      );
    }

    return Array.from(statsMap.values());
  }, [payments, rooms, resolveFloor]);

  const visibleFloorGroups = useMemo(() => {
    const groups =
      selectedFloor === "all"
        ? floorAnalysis.filter((g) => g.entries.length > 0)
        : floorAnalysis.filter((g) => g.floor === selectedFloor);
    return groups;
  }, [floorAnalysis, selectedFloor]);

  const filteredPayments = useMemo(
    () =>
      selectedFloor === "all"
        ? payments
        : payments.filter((p) => resolveFloor(p) === selectedFloor),
    [payments, selectedFloor, resolveFloor]
  );

  const totalDue = filteredPayments.reduce((sum, p) => sum + p.amount_due, 0);
  const totalCollected = filteredPayments.reduce((sum, p) => sum + p.amount_paid, 0);
  const totalPending = Math.max(0, totalDue - totalCollected);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2.5">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Rent & Ledger
          </h1>
          <p className="text-xs text-slate-500">Collect monthly rent & security deposits</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddCharge(true)}
            disabled={tenants.length === 0}
            className="btn-secondary px-3 py-2 text-xs"
          >
            <Plus className="h-4 w-4" />
            Charge
          </button>
          <button
            type="button"
            onClick={handleGenerateMonthly}
            className="btn-primary px-3.5 py-2 text-xs"
          >
            <CalendarPlus className="h-4 w-4" />
            Bill {billingMonth}
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="app-card px-3.5 py-3">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Billed</p>
          <p className="mt-0.5 font-mono text-base font-bold text-slate-900 sm:text-lg">
            {formatINR(totalDue)}
          </p>
        </div>
        <div className="app-card px-3.5 py-3">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Collected</p>
          <p className="mt-0.5 font-mono text-base font-bold text-emerald-700 sm:text-lg">
            {formatINR(totalCollected)}
          </p>
        </div>
        <div className="app-card px-3.5 py-3">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Due</p>
          <p className="mt-0.5 font-mono text-base font-bold text-rose-700 sm:text-lg">
            {formatINR(totalPending)}
          </p>
        </div>
      </div>

      {/* Floor-Wise Rent Analysis */}
      {floorAnalysis.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
              <Building2 className="h-3.5 w-3.5 text-teal-700" />
              Floor-Wise Rent Analysis
            </h2>
            {selectedFloor !== "all" && (
              <button
                type="button"
                onClick={() => setSelectedFloor("all")}
                className="text-xs font-semibold text-teal-700 hover:underline"
              >
                Show All Floors
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {floorAnalysis.map((fl) => {
              const active = selectedFloor === fl.floor;
              const pct =
                fl.totalDue > 0 ? Math.min(100, Math.round((fl.totalCollected / fl.totalDue) * 100)) : 0;
              return (
                <button
                  key={fl.floor}
                  type="button"
                  onClick={() => setSelectedFloor(active ? "all" : fl.floor)}
                  className={`app-card p-3 text-left transition active:scale-[0.98] ${
                    active ? "border-teal-700 ring-2 ring-teal-700/20" : "hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-slate-900">{fl.floor}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      {fl.entries.length} bills
                    </span>
                  </div>
                  <div className="mt-2 space-y-0.5 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Collected</span>
                      <span className="font-mono font-bold text-emerald-700">
                        {formatINR(fl.totalCollected)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Due</span>
                      <span className="font-mono font-bold text-rose-700">
                        {formatINR(fl.totalPending)}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="mt-1 text-right font-mono text-[10px] font-semibold text-slate-500">
                    {pct}% of {formatINR(fl.totalDue)}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Month & Status Chips */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <input
            type="month"
            disabled={showAllMonths}
            value={billingMonth}
            onChange={(e) => setBillingMonth(e.target.value)}
            className="input-field w-auto bg-white shadow-sm"
          />
          <button
            type="button"
            onClick={() => setShowAllMonths(!showAllMonths)}
            className={`rounded-full px-3.5 py-2 text-xs font-semibold transition ${
              showAllMonths
                ? "bg-slate-900 text-white"
                : "border border-slate-200 bg-white text-slate-600"
            }`}
          >
            {showAllMonths ? "Showing All Months" : "All Months"}
          </button>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
          {STATUS_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setStatusFilter(chip.id)}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition active:scale-95 ${
                statusFilter === chip.id
                  ? "bg-teal-700 text-white shadow-sm"
                  : "border border-slate-200 bg-white text-slate-600"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-medium text-teal-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200" />
          ))}
        </div>
      ) : filteredPayments.length === 0 ? (
        <div className="app-card border-dashed border-slate-300 p-10 text-center">
          <IndianRupee className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-3 text-base font-bold text-slate-900">
            {selectedFloor === "all"
              ? "No entries found"
              : `No entries on ${selectedFloor}`}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Tap &ldquo;Bill {billingMonth}&rdquo; to generate rent bills for all active residents.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {visibleFloorGroups.map((group) => (
            <section key={group.floor} className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-100 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">{group.floor}</span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                    {group.entries.length} entries
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="text-slate-500">
                    Collected:{" "}
                    <strong className="font-mono text-emerald-700">
                      {formatINR(group.totalCollected)}
                    </strong>
                  </span>
                  <span className="text-slate-500">
                    Due:{" "}
                    <strong className="font-mono text-rose-700">
                      {formatINR(group.totalPending)}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {group.entries.map((p) => {
                  const balance = Math.max(0, p.amount_due - p.amount_paid);
                  return (
                    <div key={p.id} className="app-card flex flex-col justify-between gap-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {p.room_label || group.floor}
                          </p>
                          <Link
                            href={`/tenants/detail?id=${p.tenant_id}`}
                            className="block truncate text-xs font-medium text-teal-700 hover:underline"
                          >
                            {p.tenant_name}
                          </Link>
                        </div>
                        <PaymentStatusBadge status={p.status} />
                      </div>

                      <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                        <div>
                          <span className="font-mono font-bold text-slate-700">
                            {p.billing_month}
                          </span>
                          <span className="ml-1.5 uppercase text-slate-500">
                            • {p.payment_type}
                          </span>
                          {p.payment_date && (
                            <p className="text-[11px] text-slate-400">
                              Paid {formatDate(p.payment_date)}{" "}
                              {p.payment_method ? `(${p.payment_method.toUpperCase()})` : ""}
                            </p>
                          )}
                        </div>
                        <div className="text-right">
                          <p className="font-mono text-sm font-bold text-slate-900">
                            {formatINR(p.status === "paid" ? p.amount_paid : balance)}
                          </p>
                          {p.status !== "paid" && p.amount_paid > 0 && (
                            <p className="text-[10px] text-emerald-700">
                              Paid {formatINR(p.amount_paid)}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => openRecordModal(p)}
                          className={
                            p.status === "paid"
                              ? "btn-secondary flex-1 py-2 text-xs"
                              : "btn-primary flex-1 py-2 text-xs"
                          }
                        >
                          {p.status === "paid" ? "Edit Payment" : "Collect Payment"}
                        </button>
                        {p.status !== "paid" && (
                          <button
                            type="button"
                            onClick={() =>
                              setShareTarget({
                                paymentId: p.id,
                                tenantId: p.tenant_id,
                                tenantName: p.tenant_name,
                                tenantPhone: p.tenant_phone,
                                roomLabel: p.room_label,
                                billingMonth: p.billing_month,
                                paymentType: p.payment_type,
                                amount: balance,
                              })
                            }
                            className="btn-secondary shrink-0 px-3 py-2 text-xs text-teal-800"
                            title="Send UPI link via WhatsApp or SMS"
                          >
                            <Send className="h-3.5 w-3.5 text-teal-700" />
                            UPI Link
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Record Payment Bottom Sheet */}
      {selectedPayment && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
          onClick={() => setSelectedPayment(null)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-lg font-bold text-slate-900">Record Payment</h2>
              <button
                type="button"
                onClick={() => setSelectedPayment(null)}
                className="rounded-full p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSavePayment} className="space-y-4">
              <div className="rounded-2xl bg-slate-50 p-3 text-xs text-slate-700">
                <p className="font-bold text-slate-900">{selectedPayment.tenant_name}</p>
                <p className="mt-0.5">
                  {selectedPayment.billing_month} • {selectedPayment.payment_type.toUpperCase()} •
                  Due {formatINR(selectedPayment.amount_due)}
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Amount Paid (₹) *
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  className="input-field font-mono"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Payment Method
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {(
                    [
                      ["upi", "UPI"],
                      ["bank_transfer", "Bank"],
                      ["cash", "Cash"],
                      ["card", "Card"],
                    ] as [PaymentMethod, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setPaymentMethod(val)}
                      className={`rounded-xl border py-2 text-xs font-bold transition ${
                        paymentMethod === val
                          ? "border-teal-700 bg-teal-700 text-white"
                          : "border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Reference #
                </label>
                <input
                  value={refNumber}
                  onChange={(e) => setRefNumber(e.target.value)}
                  placeholder="Optional transaction ID"
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Notes</label>
                <input
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  className="input-field"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedPayment(null)}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary flex-1">
                  Save Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Charge Bottom Sheet */}
      {showAddCharge && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
          onClick={() => setShowAddCharge(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-lg font-bold text-slate-900">Add Charge</h2>
              <button
                type="button"
                onClick={() => setShowAddCharge(false)}
                className="rounded-full p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAddCharge} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Resident *
                </label>
                <select
                  value={chargeTenantId}
                  onChange={(e) => setChargeTenantId(Number(e.target.value))}
                  className="input-field"
                >
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name} ({t.room_snapshot || t.phone})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Month *
                  </label>
                  <input
                    type="month"
                    required
                    value={chargeMonth}
                    onChange={(e) => setChargeMonth(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Type *
                  </label>
                  <select
                    value={chargeType}
                    onChange={(e) => setChargeType(e.target.value as PaymentType)}
                    className="input-field"
                  >
                    <option value="rent">Rent</option>
                    <option value="deposit">Deposit</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Amount Due (₹) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={chargeAmount}
                  onChange={(e) => setChargeAmount(e.target.value)}
                  className="input-field font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Notes</label>
                <input
                  value={chargeNotes}
                  onChange={(e) => setChargeNotes(e.target.value)}
                  placeholder="e.g. Electricity bill"
                  className="input-field"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddCharge(false)}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary flex-1">
                  Create Charge
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <SharePaymentModal target={shareTarget} onClose={() => setShareTarget(null)} />
    </div>
  );
}
