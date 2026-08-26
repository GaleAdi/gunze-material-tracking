"use client";

import { useState, FormEvent, useEffect } from "react";
import { useRouter } from "next/navigation";

const DIVISI_OPTIONS = [
  { value: "TWISTING", label: "Twisting" },
  { value: "DYEING", label: "Dyeing" },
  { value: "WINDING", label: "Winding" },
  { value: "INSPEKSI", label: "Inspeksi" },
  { value: "GUDANG", label: "Gudang" },
];

export default function ScanLoginPage() {
  const router = useRouter();
  const [divisi, setDivisi] = useState("TWISTING");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Redirect if already logged in
  useEffect(() => {
    fetch("/api/scan/me")
      .then((res) => {
        if (res.ok) router.replace("/scan");
      })
      .catch(() => {});
  }, [router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!pin.trim()) return;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/scan/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ divisi, pin }),
      });

      if (res.ok) {
        router.push("/scan");
      } else {
        const json = await res.json();
        setError(json.error ?? "Login gagal.");
      }
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f4f5f7] flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-md p-8 w-full max-w-sm">
        {/* Header */}
        <div className="flex items-center gap-3 mb-8">
          <div className="w-10 h-10 bg-[#1a3a5c] rounded-lg flex items-center justify-center">
            <svg viewBox="0 0 24 24" fill="none" stroke="#e8a020" strokeWidth="2" className="w-6 h-6">
              <path d="M2 4h3M2 8h2M2 12h2M2 16h2M2 20h3" strokeLinecap="round" />
              <path d="M9 4h3M9 8h3M9 12h3M9 16h3M9 20h3" strokeLinecap="round" />
              <path d="M16 4h6M16 8h6M16 12h6M16 16h6M16 20h6" strokeLinecap="round" />
            </svg>
          </div>
          <div>
            <h1 className="text-[#1a3a5c] font-bold text-lg">Scan Material</h1>
            <p className="text-gray-500 text-xs">Masuk dengan PIN divisi</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Divisi */}
          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wide">
              Divisi
            </label>
            <select
              value={divisi}
              onChange={(e) => setDivisi(e.target.value)}
              className="w-full border-2 border-[#e2e5ea] rounded-lg px-3 py-2.5 text-sm font-semibold bg-white text-[#1f2937]
                focus:outline-none focus:border-[#1a3a5c] focus:ring-2 focus:ring-[#1a3a5c]/20 transition-colors"
            >
              {DIVISI_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          {/* PIN */}
          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wide">
              PIN
            </label>
            <input
              type="password"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Masukkan PIN"
              maxLength={6}
              inputMode="numeric"
              autoFocus
              className="w-full border-2 border-[#e2e5ea] rounded-lg px-4 py-2.5 text-center text-lg font-mono tracking-[0.3em] text-[#1f2937]
                placeholder:text-gray-300 placeholder:tracking-normal placeholder:text-base
                focus:outline-none focus:border-[#1a3a5c] focus:ring-2 focus:ring-[#1a3a5c]/20 transition-colors"
            />
          </div>

          {/* Error */}
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-red-700 text-sm">
              {error}
            </div>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={loading || !pin.trim()}
            className="w-full bg-[#e8a020] text-white py-3.5 rounded-lg font-semibold text-sm
              hover:bg-[#d4920e] active:scale-[0.99] transition-all
              disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "Memproses..." : "MASUK"}
          </button>
        </form>

        <p className="text-center text-gray-400 text-xs mt-6">
          Hubungi admin jika lupa PIN
        </p>
      </div>
    </div>
  );
}
