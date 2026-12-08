import type { PgSettings } from "@/types";
import { formatINR } from "@/lib/format";

const SETTINGS_CACHE_KEY = "pgnest_upi_settings";

export function loadCachedUpiSettings(): PgSettings {
  if (typeof window === "undefined") {
    return { upi_id: "", payee_name: "PGNest" };
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PgSettings>;
      return {
        upi_id: parsed.upi_id || "",
        payee_name: parsed.payee_name || "PGNest",
      };
    }
  } catch {
    // ignore storage errors
  }
  return { upi_id: "", payee_name: "PGNest" };
}

export function saveCachedUpiSettings(settings: PgSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export function buildUpiUri(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note?: string;
}): string {
  const query = new URLSearchParams();
  query.set("pa", params.upiId.trim());
  query.set("pn", params.payeeName.trim() || "PGNest");
  if (params.amount > 0) {
    query.set("am", params.amount.toFixed(2).replace(/\.00$/, ""));
  }
  query.set("cu", "INR");
  if (params.note && params.note.trim()) {
    query.set("tn", params.note.trim());
  }
  return `upi://pay?${query.toString()}`;
}

export function buildShareablePayUrl(params: {
  paymentId?: number;
  upiId: string;
  payeeName: string;
  amount: number;
  tenantName: string;
  roomLabel?: string | null;
  billingMonth?: string;
  paymentType?: string;
  note?: string;
}): string {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";

  const query = new URLSearchParams();
  if (params.paymentId) query.set("id", String(params.paymentId));
  if (params.upiId.trim()) query.set("pa", params.upiId.trim());
  if (params.payeeName.trim()) query.set("pn", params.payeeName.trim());
  if (params.amount > 0) query.set("am", String(params.amount));
  if (params.tenantName) query.set("name", params.tenantName);
  if (params.roomLabel) query.set("room", params.roomLabel);
  if (params.billingMonth) query.set("month", params.billingMonth);
  if (params.paymentType) query.set("type", params.paymentType);
  if (params.note) query.set("tn", params.note);

  return `${origin}${basePath}/pay/?${query.toString()}`;
}

export function normalizePhoneForWhatsApp(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function normalizePhoneForSms(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, "");
  return cleaned;
}

export function buildPaymentRequestMessage(params: {
  tenantName: string;
  roomLabel?: string | null;
  billingMonth?: string;
  paymentType?: string;
  amount: number;
  upiId: string;
  payeeName: string;
  payPageUrl: string;
  upiUri: string;
}): string {
  const lines = [
    `Hi ${params.tenantName},`,
    `Payment request from ${params.payeeName || "PGNest"}:`,
    params.roomLabel ? `Room: ${params.roomLabel}` : null,
    params.billingMonth
      ? `For: ${params.billingMonth}${params.paymentType ? ` (${params.paymentType.toUpperCase()})` : ""}`
      : null,
    `Amount Due: ${formatINR(params.amount)}`,
    params.upiId ? `UPI ID: ${params.upiId}` : null,
    "",
    params.upiId ? `Pay via UPI App:\n${params.upiUri}` : null,
    `Payment Link:\n${params.payPageUrl}`,
  ].filter((line): line is string => line !== null);

  return lines.join("\n");
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = normalizePhoneForWhatsApp(phone);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function buildSmsUrl(phone: string, message: string): string {
  const normalized = normalizePhoneForSms(phone);
  return `sms:${normalized}?body=${encodeURIComponent(message)}`;
}
