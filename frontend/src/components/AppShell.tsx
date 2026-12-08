"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BedDouble,
  Building2,
  Home,
  IndianRupee,
  Server,
  SlidersHorizontal,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, getApiBaseUrl, getDefaultApiUrl, setApiBaseUrl } from "@/lib/api";

const TAB_ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/rooms", label: "Rooms", icon: BedDouble },
  { href: "/tenants/register", label: "Register", icon: UserPlus, primary: true },
  { href: "/tenants", label: "Tenants", icon: Users },
  { href: "/payments", label: "Rent", icon: IndianRupee },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);
  const [showApiModal, setShowApiModal] = useState(false);
  const [apiUrlInput, setApiUrlInput] = useState("");

  const checkBackend = useCallback(async () => {
    try {
      await api.checkHealth();
      setBackendOnline(true);
    } catch {
      setBackendOnline(false);
    }
  }, []);

  useEffect(() => {
    setApiUrlInput(getApiBaseUrl());
    checkBackend();
  }, [checkBackend]);

  const handleSaveApiUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiBaseUrl(apiUrlInput);
    setShowApiModal(false);
    setBackendOnline(null);
    await checkBackend();
    window.location.reload();
  };

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    if (href === "/tenants") {
      return (
        pathname === "/tenants" ||
        pathname === "/tenants/" ||
        pathname.startsWith("/tenants/detail")
      );
    }
    return pathname.startsWith(href);
  };

  const isPayPage = pathname === "/pay" || pathname.startsWith("/pay/");
  if (isPayPage) {
    return <div className="min-h-screen bg-slate-100/90">{children}</div>;
  }

  return (
    <div className="min-h-screen bg-slate-100/90 pb-24">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-3 active:opacity-80">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-600 to-teal-800 text-white shadow-sm">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-base font-bold tracking-tight text-slate-900">
                PGNest
              </span>
              <span className="block text-[11px] font-medium text-slate-500">
                PG Owner App
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              href="/configure"
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                pathname.startsWith("/configure")
                  ? "border-teal-700 bg-teal-700 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
              title="Configure PG floors, flats & bed pricing"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Configure PG</span>
            </Link>
            <button
              type="button"
              onClick={() => {
                setApiUrlInput(getApiBaseUrl());
                setShowApiModal(true);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                backendOnline === true
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : backendOnline === false
                  ? "border-rose-200 bg-rose-50 text-rose-800"
                  : "border-slate-200 bg-slate-50 text-slate-600"
              }`}
              title="Configure FastAPI Server"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  backendOnline === true
                    ? "bg-emerald-500"
                    : backendOnline === false
                    ? "bg-rose-500"
                    : "bg-slate-400"
                }`}
              />
              <span className="hidden sm:inline">
                {backendOnline === true
                  ? "Connected"
                  : backendOnline === false
                  ? "Offline"
                  : "Connecting"}
              </span>
              <span className="sm:hidden">
                {backendOnline === true ? "Live" : backendOnline === false ? "Offline" : "..."}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* App Content Canvas */}
      <main className="mx-auto max-w-4xl px-4 pt-5 sm:px-6">{children}</main>

      {/* Persistent Mobile / Tablet Bottom Tab Bar */}
      <nav
        aria-label="App navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 pb-safe backdrop-blur-lg"
      >
        <div className="mx-auto flex max-w-xl items-center justify-around px-2 py-1.5">
          {TAB_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);

            if (item.primary) {
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl px-3.5 py-1.5 transition active:scale-95 ${
                    active
                      ? "bg-teal-800 text-white shadow-md shadow-teal-900/20"
                      : "bg-teal-700 text-white shadow-sm hover:bg-teal-800"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span className="text-[10px] font-bold tracking-wide">{item.label}</span>
                </Link>
              );
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-w-[60px] flex-col items-center justify-center gap-1 rounded-2xl px-2.5 py-1.5 transition active:scale-95 ${
                  active ? "text-teal-700" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <div
                  className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
                    active ? "bg-teal-50" : "bg-transparent"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <span className={`text-[11px] ${active ? "font-bold" : "font-medium"}`}>
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* API Endpoint Sheet Modal */}
      {showApiModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
          onClick={() => setShowApiModal(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center justify-between pb-3">
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-teal-700" />
                <h2 className="text-base font-bold text-slate-900">Backend Server URL</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowApiModal(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveApiUrl} className="space-y-4">
              <p className="text-xs leading-relaxed text-slate-500">
                Connect to your local or cloud FastAPI backend (e.g. Render, Railway, or{" "}
                <code>http://127.0.0.1:8010</code>).
              </p>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  API Base URL
                </label>
                <input
                  required
                  type="url"
                  value={apiUrlInput}
                  onChange={(e) => setApiUrlInput(e.target.value)}
                  placeholder="http://127.0.0.1:8010"
                  className="input-field font-mono text-xs"
                />
              </div>
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setApiUrlInput(getDefaultApiUrl())}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Reset Default
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowApiModal(false)}
                    className="btn-secondary"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary">
                    Save & Connect
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
