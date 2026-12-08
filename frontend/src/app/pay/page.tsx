"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Building2, Check, CheckCircle2, Copy, QrCode, Smartphone } from "lucide-react";
import { api } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { buildUpiUri } from "@/lib/upi";
import type { RentPayment } from "@/types";

function PayPageContent() {
  const searchParams = useSearchParams();

  const paymentIdParam = Number(searchParams.get("id") || 0);
  const paramUpiId = searchParams.get("pa") || "";
  const paramPayee = searchParams.get("pn") || "PGNest";
  const paramAmount = Number(searchParams.get("am") || 0);
  const paramName = searchParams.get("name") || "";
  const paramRoom = searchParams.get("room") || "";
  const paramMonth = searchParams.get("month") || "";
  const paramType = searchParams.get("type") || "rent";
  const paramNote = searchParams.get("tn") || "";

  const [livePayment, setLivePayment] = useState<RentPayment | null>(null);
  const [liveUpiId, setLiveUpiId] = useState(paramUpiId);
  const [livePayee, setLivePayee] = useState(paramPayee);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (paymentIdParam > 0) {
      api
        .getPayment(paymentIdParam)
        .then((res) => setLivePayment(res))
        .catch(() => {
          // Fallback to query params if backend is unreachable from tenant device
        });
    }
    if (!paramUpiId) {
      api
        .getSettings()
        .then((res) => {
          if (res.upi_id) setLiveUpiId(res.upi_id);
          if (res.payee_name) setLivePayee(res.payee_name);
        })
        .catch(() => {
          // Fallback to query params
        });
    }
  }, [paymentIdParam, paramUpiId]);

  const tenantName = livePayment?.tenant_name || paramName || "Resident";
  const roomLabel = livePayment?.room_label || paramRoom;
  const billingMonth = livePayment?.billing_month || paramMonth;
  const paymentType = livePayment?.payment_type || paramType;
  const amountDue = livePayment
    ? Math.max(0, livePayment.amount_due - livePayment.amount_paid)
    : paramAmount;
  const isPaid = livePayment?.status === "paid";

  const note =
    paramNote ||
    [paymentType.toUpperCase(), billingMonth, roomLabel].filter(Boolean).join(" - ");

  const upiUri = useMemo(() => {
    if (!liveUpiId.trim() || amountDue <= 0) return "";
    return buildUpiUri({
      upiId: liveUpiId,
      payeeName: livePayee,
      amount: amountDue,
      note,
    });
  }, [liveUpiId, livePayee, amountDue, note]);

  useEffect(() => {
    if (!upiUri) {
      setQrDataUrl("");
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(upiUri, { width: 260, margin: 1 })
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

  const handleCopyUpi = async () => {
    if (!liveUpiId) return;
    try {
      await navigator.clipboard.writeText(liveUpiId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-8">
      <div className="app-card overflow-hidden shadow-lg">
        <div className="bg-gradient-to-br from-teal-700 via-teal-800 to-slate-900 p-6 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold">{livePayee}</p>
              <p className="text-[11px] text-teal-100">UPI Rent Payment</p>
            </div>
          </div>

          <div className="mt-5">
            <p className="text-xs text-teal-100">Amount Payable</p>
            <p className="mt-0.5 font-mono text-3xl font-bold">
              {isPaid ? "Paid" : formatINR(amountDue)}
            </p>
          </div>
        </div>

        <div className="space-y-4 p-5">
          <div className="space-y-1.5 rounded-2xl bg-slate-50 p-3.5 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Resident</span>
              <span className="font-bold text-slate-900">{tenantName}</span>
            </div>
            {roomLabel && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Room &amp; Bed</span>
                <span className="font-semibold text-slate-800">{roomLabel}</span>
              </div>
            )}
            {billingMonth && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">For</span>
                <span className="font-mono font-semibold text-slate-800">
                  {billingMonth} ({paymentType.toUpperCase()})
                </span>
              </div>
            )}
          </div>

          {isPaid ? (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
              <CheckCircle2 className="h-9 w-9 text-emerald-600" />
              <p className="text-sm font-bold text-emerald-900">This bill is already paid</p>
              <p className="text-xs text-emerald-700">Thank you for your payment.</p>
            </div>
          ) : liveUpiId && amountDue > 0 ? (
            <>
              <a
                href={upiUri}
                className="btn-primary w-full py-3.5 text-base shadow-md"
              >
                <Smartphone className="h-5 w-5" />
                Pay {formatINR(amountDue)} via UPI App
              </a>

              <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-4 text-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Scan to pay via UPI"
                    className="h-44 w-44 rounded-xl"
                  />
                ) : (
                  <div className="flex h-44 w-44 items-center justify-center rounded-xl bg-slate-50 text-slate-400">
                    <QrCode className="h-10 w-10" />
                  </div>
                )}
                <p className="mt-2 text-[11px] font-medium text-slate-500">
                  Scan with GPay, PhonePe, Paytm, or BHIM
                </p>
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                <div>
                  <p className="text-[10px] font-semibold uppercase text-slate-400">UPI ID</p>
                  <p className="font-mono font-bold text-slate-900">{liveUpiId}</p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 active:scale-95"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center text-xs text-amber-800">
              UPI ID or payable amount is missing in this link. Please ask your PG manager to
              resend the payment link.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function PayPage() {
  return (
    <Suspense fallback={<div className="mx-auto mt-20 h-72 max-w-md animate-pulse rounded-3xl bg-slate-200" />}>
      <PayPageContent />
    </Suspense>
  );
}
