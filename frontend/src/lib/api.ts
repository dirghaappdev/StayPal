import type {
  DashboardSummary,
  DocType,
  FlatType,
  PaymentMethod,
  PaymentStatus,
  PaymentType,
  PgConfigFlatInput,
  PgConfigSummary,
  PgSettings,
  RentPayment,
  Room,
  SharingType,
  Tenant,
  TenantDocument,
} from "@/types";

const STORAGE_KEY = "pgnest_api_url";

export function getDefaultApiUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
}

export function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && saved.trim()) {
      return saved.trim().replace(/\/+$/, "");
    }
  }
  return getDefaultApiUrl().replace(/\/+$/, "");
}

export function setApiBaseUrl(url: string): void {
  if (typeof window === "undefined") return;
  const cleaned = url.trim().replace(/\/+$/, "");
  if (!cleaned) {
    window.localStorage.removeItem(STORAGE_KEY);
  } else {
    window.localStorage.setItem(STORAGE_KEY, cleaned);
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const baseUrl = getApiBaseUrl();
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
    cache: "no-store",
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.detail === "string") {
        message = data.detail;
      } else if (Array.isArray(data?.detail)) {
        message = data.detail.map((d: { msg?: string }) => d.msg).join(", ");
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Health, Dashboard & Demo
  checkHealth: () =>
    request<{ status: string; service: string; database: string }>("/api/health"),
  getDashboard: () => request<DashboardSummary>("/api/dashboard/summary"),
  seedDemoData: () =>
    request<{ message: string; rooms_created: number; tenants_created: number }>(
      "/api/demo/seed",
      { method: "POST" }
    ),

  // Rooms & Beds
  listRooms: () => request<Room[]>("/api/rooms"),
  createRoom: (payload: {
    room_number: string;
    floor: string;
    flat_type?: FlatType;
    flat_type_label?: string;
    sharing_type: SharingType;
    total_beds?: number;
    monthly_rent: number;
    security_deposit: number;
    amenities: string[];
    notes?: string;
    beds?: { bed_label: string; monthly_rent: number }[];
  }) =>
    request<Room>("/api/rooms", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateRoom: (
    roomId: number,
    payload: Partial<{
      room_number: string;
      floor: string;
      flat_type: FlatType;
      flat_type_label: string | null;
      sharing_type: SharingType;
      monthly_rent: number;
      security_deposit: number;
      amenities: string[];
      notes: string;
    }>
  ) =>
    request<Room>(`/api/rooms/${roomId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteRoom: (roomId: number) =>
    request<void>(`/api/rooms/${roomId}`, { method: "DELETE" }),
  updateBed: (
    bedId: number,
    payload: {
      bed_label?: string;
      monthly_rent?: number;
      status?: "available" | "maintenance";
    }
  ) =>
    request(`/api/rooms/beds/${bedId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  // PG Configuration
  getPgConfig: () => request<PgConfigSummary>("/api/pg-config"),
  applyPgConfig: (payload: {
    flats: PgConfigFlatInput[];
    deleted_flat_ids: number[];
  }) =>
    request<PgConfigSummary>("/api/pg-config", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  // Tenants
  listTenants: (params?: {
    status?: string;
    room_id?: number;
    kyc_verified?: boolean;
    search?: string;
  }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set("status", params.status);
    if (params?.room_id !== undefined) query.set("room_id", String(params.room_id));
    if (params?.kyc_verified !== undefined)
      query.set("kyc_verified", String(params.kyc_verified));
    if (params?.search) query.set("search", params.search);
    const qs = query.toString();
    return request<Tenant[]>(`/api/tenants${qs ? `?${qs}` : ""}`);
  },
  getTenant: (tenantId: number) => request<Tenant>(`/api/tenants/${tenantId}`),
  registerTenant: (payload: {
    full_name: string;
    phone: string;
    email?: string;
    gender: "male" | "female" | "other";
    date_of_birth?: string;
    occupation?: string;
    company_or_college?: string;
    emergency_contact_name?: string;
    emergency_contact_phone?: string;
    permanent_address?: string;
    room_id: number;
    bed_id: number;
    move_in_date: string;
    monthly_rent?: number;
    security_deposit?: number;
    deposit_paid: boolean;
    collect_initial_rent: boolean;
    payment_method?: PaymentMethod;
    notes?: string;
  }) =>
    request<Tenant>("/api/tenants", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateTenant: (
    tenantId: number,
    payload: Partial<{
      full_name: string;
      phone: string;
      email: string;
      occupation: string;
      company_or_college: string;
      emergency_contact_name: string;
      emergency_contact_phone: string;
      permanent_address: string;
      monthly_rent: number;
      security_deposit: number;
      deposit_paid: boolean;
      status: "active" | "notice_period";
      kyc_verified: boolean;
      notes: string;
    }>
  ) =>
    request<Tenant>(`/api/tenants/${tenantId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  transferTenant: (
    tenantId: number,
    payload: {
      new_room_id: number;
      new_bed_id: number;
      update_rent_to_room_default: boolean;
    }
  ) =>
    request<Tenant>(`/api/tenants/${tenantId}/transfer`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  checkoutTenant: (
    tenantId: number,
    payload: { move_out_date?: string; notes?: string }
  ) =>
    request<Tenant>(`/api/tenants/${tenantId}/checkout`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Documents / KYC
  listDocuments: (tenantId: number) =>
    request<TenantDocument[]>(`/api/tenants/${tenantId}/documents`),
  uploadDocument: async (
    tenantId: number,
    payload: { doc_type: DocType; doc_number?: string; file: File }
  ): Promise<TenantDocument> => {
    const form = new FormData();
    form.append("doc_type", payload.doc_type);
    if (payload.doc_number) form.append("doc_number", payload.doc_number);
    form.append("file", payload.file);

    const res = await fetch(`${getApiBaseUrl()}/api/tenants/${tenantId}/documents`, {
      method: "POST",
      body: form,
    });
    if (!res.ok) {
      let msg = "Upload failed";
      try {
        const err = await res.json();
        if (err?.detail) msg = err.detail;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return res.json() as Promise<TenantDocument>;
  },
  deleteDocument: (docId: number) =>
    request<void>(`/api/documents/${docId}`, { method: "DELETE" }),
  setKycStatus: (tenantId: number, kyc_verified: boolean) =>
    request<{ tenant_id: number; kyc_verified: boolean }>(
      `/api/tenants/${tenantId}/kyc-verify`,
      {
        method: "PATCH",
        body: JSON.stringify({ kyc_verified }),
      }
    ),
  documentFileUrl: (docId: number) => `${getApiBaseUrl()}/api/documents/${docId}/file`,

  // Payments
  listPayments: (params?: {
    billing_month?: string;
    status?: string;
    payment_type?: string;
    tenant_id?: number;
  }) => {
    const query = new URLSearchParams();
    if (params?.billing_month) query.set("billing_month", params.billing_month);
    if (params?.status) query.set("status", params.status);
    if (params?.payment_type) query.set("payment_type", params.payment_type);
    if (params?.tenant_id !== undefined)
      query.set("tenant_id", String(params.tenant_id));
    const qs = query.toString();
    return request<RentPayment[]>(`/api/payments${qs ? `?${qs}` : ""}`);
  },
  createPayment: (payload: {
    tenant_id: number;
    billing_month: string;
    payment_type: PaymentType;
    amount_due: number;
    amount_paid: number;
    due_date?: string;
    payment_date?: string;
    payment_method?: PaymentMethod;
    reference_number?: string;
    notes?: string;
  }) =>
    request<RentPayment>("/api/payments", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  generateMonthlyRent: (payload: { billing_month: string; due_day?: number }) =>
    request<{ billing_month: string; created_count: number; skipped_count: number }>(
      "/api/payments/generate-monthly",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  getPayment: (paymentId: number) => request<RentPayment>(`/api/payments/${paymentId}`),
  updatePayment: (
    paymentId: number,
    payload: {
      amount_paid?: number;
      payment_date?: string;
      payment_method?: PaymentMethod;
      status?: PaymentStatus;
      reference_number?: string;
      notes?: string;
    }
  ) =>
    request<RentPayment>(`/api/payments/${paymentId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  // Settings
  getSettings: () => request<PgSettings>("/api/settings"),
  updateSettings: (payload: PgSettings) =>
    request<PgSettings>("/api/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
};
