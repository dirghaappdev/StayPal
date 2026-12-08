"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  MessageSquare,
  QrCode,
  Settings2,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatINR } from "@/lib/format";
import {
  buildPaymentRequestMessage,
  buildShareablePayUrl,
  buildSmsUrl,
  buildUpiUri,
  buildWhatsAppUrl,
  loadCachedUpiSettings,
  saveCachedUpiSettings,
} from "@/lib/upi";

export interface SharePaymentTarget {
  paymentId?: number;
  tenantId: number;
  tenantName: string;
  tenantPhone: string;
  roomLabel?: string | null;
  billingMonth?: string;
  paymentType?: string;
  amount: number;
}

export function SharePaymentModal({
  target,
  onClose,
}: {
  target: SharePaymentTarget | null;
  onClose: () => void;
}) {
  const [upiId, setUpiId] = useState("");
  const [payeeName, setPayeeName] = useState("PGNest");
  const [editingUpi, setEditingUpi] = useState(false);
  const [savingUpi, setSavingUpi] = useState(false);

  const [amountInput, setAmountInput] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copiedField, setCopiedField] = useState<"link" | "msg" | "upi" | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setAmountInput(String(target.amount));
    const parts = [
      target.paymentType ? target.paymentType.toUpperCase() : "PG Rent",
      target.billingMonth || "",
      target.roomLabel || "",
    ].filter(Boolean);
    setNoteInput(parts.join(" - "));
    setCopiedField(null);

    const cached = loadCachedUpiSettings();
    setUpiId(cached.upi_id);
    setPayeeName(cached.payee_name || "PGNest");
    setEditingUpi(!cached.upi_id);

    api
      .getSettings()
      .then((res) => {
        setUpiId(res.upi_id);
        setPayeeName(res.payee_name || "PGNest");
        saveCachedUpiSettings(res);
        setEditingUpi(!res.upi_id);
      })
      .catch(() => {
        // Keep cached settings if offline
      });
  }, [target]);

  const numericAmount = Math.max(0, Number(amountInput) || 0);

  const upiUri = useMemo(() => {
    if (!upiId.trim()) return "";
    return buildUpiUri({
      upiId,
      payeeName,
      amount: numericAmount,
      note: noteInput,
    });
  }, [upiId, payeeName, numericAmount, noteInput]);

  const payPageUrl = useMemo(() => {
    if (!target) return "";
    return buildShareablePayUrl({
      paymentId: target.paymentId,
      upiId,
      payeeName,
      amount: numericAmount,
      tenantName: target.tenantName,
      roomLabel: target.roomLabel,
      billingMonth: target.billingMonth,
      paymentType: target.paymentType,
      note: noteInput,
    });
  }, [target, upiId, payeeName, numericAmount, noteInput]);

  const requestMessage = useMemo(() => {
    if (!target) return "";
    return buildPaymentRequestMessage({
      tenantName: target.tenantName,
      roomLabel: target.roomLabel,
      billingMonth: target.billingMonth,
      paymentType: target.paymentType,
      amount: numericAmount,
      upiId,
      payeeName,
      payPageUrl,
      upiUri,
    });
  }, [target, numericAmount, upiId, payeeName, payPageUrl, upiUri]);

  useEffect(() => {
    if (!upiUri) {
      setQrDataUrl("");
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(upiUri, { width: 220, margin: 1 })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [upiUri]);

  if (!target) return null;

  const handleSaveUpi = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingUpi(true);
      setSettingsError(null);
      const saved = await api.updateSettings({
        upi_id: upiId.trim(),
        payee_name: payeeName.trim() || "PGNest",
      });
      saveCachedUpiSettings(saved);
      setUpiId(saved.upi_id);
      setPayeeName(saved.payee_name);
      setEditingUpi(false);
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : "Failed to save UPI settings.");
    } finally {
      setSavingUpi(false);
    }
  };

  const handleCopy = async (value: string, field: "link" | "msg" | "upi") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const isLocalhost =
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-slate-200 sm:hidden" />
        <div className="flex items-center justify-between pb-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Request UPI Payment</h2>
            <p className="text-xs text-slate-500">
              {target.tenantName} • {target.roomLabel || target.tenantPhone}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Owner UPI Settings */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">Receiving UPI Details</span>
              <button
                type="button"
                onClick={() => setEditingUpi(!editingUpi)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
              >
                <Settings2 className="h-3.5 w-3.5" />
                {editingUpi ? "Hide" : upiId ? "Edit UPI ID" : "Set UPI ID"}
              </button>
            </div>

            {!editingUpi && upiId ? (
              <div className="mt-1.5 flex items-center justify-between text-xs">
                <div>
                  <p className="font-mono font-bold text-slate-900">{upiId}</p>
                  <p className="text-[11px] text-slate-500">{payeeName}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(upiId, "upi")}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200"
                >
                  {copiedField === "upi" ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  {copiedField === "upi" ? "Copied" : "Copy"}
                </button>
              </div>
            ) : (
              <form onSubmit={handleSaveUpi} className="mt-2.5 space-y-2.5">
                {settingsError && (
                  <p className="text-xs font-medium text-rose-700">{settingsError}</p>
                )}
                <input
                  required
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="Your UPI ID (e.g. name@okicici or 9876543210@ybl)"
                  className="input-field bg-white font-mono text-xs"
                />
                <input
                  required
                  value={payeeName}
                  onChange={(e) => setPayeeName(e.target.value)}
                  placeholder="PG / Payee Name (e.g. PGNest Residency)"
                  className="input-field bg-white text-xs"
                />
                <button type="submit" disabled={savingUpi} className="btn-primary w-full py-2 text-xs">
                  {savingUpi ? "Saving..." : "Save Receiving UPI ID"}
                </button>
              </form>
            )}
          </div>

          {/* Editable Amount & Note */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Amount (₹)</label>
              <input
                type="number"
                min={1}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="input-field font-mono text-sm font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">UPI Note</label>
              <input
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                className="input-field text-xs"
              />
            </div>
          </div>

          {/* Live QR Preview */}
          {upiId ? (
            <div className="flex items-center gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="UPI Payment QR Code"
                  className="h-24 w-24 shrink-0 rounded-xl bg-white p-1.5 shadow-sm"
                />
              ) : (
                <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-white text-slate-400">
                  <QrCode className="h-8 w-8" />
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-bold text-slate-900">
                  Scan or Pay {formatINR(numericAmount)}
                </p>
                <p className="text-[11px] text-slate-600">
                  Works with GPay, PhonePe, Paytm, BHIM & all UPI apps.
                </p>
                <a
                  href={payPageUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline"
                >
                  Open Tenant Pay Page <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          ) : (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Enter and save your UPI ID above to generate a live UPI payment link and QR code.
            </p>
          )}

          {isLocalhost && (
            <p className="rounded-xl bg-slate-100 px-3 py-2 text-[11px] text-slate-600">
              Note: You are running on <code>localhost</code>. The direct <code>upi://pay</code>{" "}
              link &amp; UPI ID in the message will work on the resident&apos;s phone; deploy or open
              via your LAN IP if you also want the web link reachable externally.
            </p>
          )}

          {/* Share Actions: WhatsApp, SMS, Copy */}
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={buildWhatsAppUrl(target.tenantPhone, requestMessage)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-95"
            >
              <MessageCircle className="h-4 w-4" />
              WhatsApp
            </a>
            <a
              href={buildSmsUrl(target.tenantPhone, requestMessage)}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 active:scale-95"
            >
              <MessageSquare className="h-4 w-4" />
              SMS
            </a>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => handleCopy(payPageUrl, "link")}
              className="btn-secondary py-2 text-xs"
            >
              {copiedField === "link" ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedField === "link" ? "Link Copied" : "Copy Pay Link"}
            </button>
            <button
              type="button"
              onClick={() => handleCopy(requestMessage, "msg")}
              className="btn-secondary py-2 text-xs"
            >
              {copiedField === "msg" ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedField === "msg" ? "Message Copied" : "Copy Message"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
