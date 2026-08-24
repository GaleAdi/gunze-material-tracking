"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

interface BlockedMaterial {
  id: string;
  barcode: string;
  nama_material: string;
  jenis: string;
  status_terakhir: string;
  divisi_terakhir: string;
  tanggal_masuk: string;
  trackingHistory: Array<{
    id: string; divisi: string; status: string; catatan: string | null; timestamp: string;
  }>;
}

const DIVISI_ORDER = ["TWISTING", "DYEING", "WINDING", "INSPEKSI", "GUDANG"];
const DIVISI_LABELS: Record<string, string> = {
  TWISTING: "Twisting", DYEING: "Dyeing", WINDING: "Winding", INSPEKSI: "Inspeksi", GUDANG: "Gudang",
};
const STATUS_LABELS: Record<string, string> = {
  REJECT: "Reject", RETURN: "Return", HOLD: "Hold",
};
const STATUS_COLORS: Record<string, string> = {
  REJECT: "bg-red-100 text-red-700 border-red-200",
  RETURN: "bg-orange-100 text-orange-700 border-orange-200",
  HOLD: "bg-yellow-100 text-yellow-700 border-yellow-200",
};

export default function ResolvePage() {
  const [materials, setMaterials] = useState<BlockedMaterial[]>([]);
  const [loading, setLoading] = useState(true);
  const [resolving, setResolving] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [manualTarget, setManualTarget] = useState<string>("");
  const [showManual, setShowManual] = useState<string | null>(null); // material id with manual dropdown open

  async function fetchBlocked() {
    setLoading(true);
    try {
      // Fetch all materials, filter client-side
      const res = await fetch("/api/tracking/stats?days=365");
      const json = await res.json();
      if (!res.ok) return;

      // Get blocked materials from full data
      const allRes = await fetch("/api/material");
      const allJson = await allRes.json();
      if (!allRes.ok) return;

      const blocked = (allJson.data ?? []).filter((m: Record<string, string>) =>
        ["REJECT", "RETURN", "HOLD"].includes(m.status_terakhir ?? "")
      );
      // Fetch full detail for each
      const detailed = await Promise.all(
        blocked.map(async (m: { id: string }) => {
          const r = await fetch(`/api/tracking/${encodeURIComponent(m.barcode ?? "")}`);
          const j = await r.json();
          return j.data ?? m;
        })
      );
      setMaterials(detailed);
    } catch { /* silent */ } finally { setLoading(false); }
  }

  useEffect(() => { fetchBlocked(); }, []);

  async function handleResolve(materialId: string, _barcode: string, mode: "NORMAL" | "MANUAL", targetDivisi?: string) {
    if (mode === "MANUAL" && !targetDivisi) return;
    if (mode === "NORMAL" && !confirm("Resolve material ini secara NORMAL (ikut alur divisi berikutnya)?")) return;
    setResolving(materialId);
    setShowManual(null);
    setManualTarget("");
    try {
      const res = await fetch("/api/tracking/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "MANUAL"
            ? { material_id: materialId, mode: "MANUAL", target_divisi: targetDivisi }
            : { material_id: materialId, mode: "NORMAL" }
        ),
      });
      if (res.ok) {
        setMaterials((prev) => prev.filter((m) => m.id !== materialId));
      } else {
        const json = await res.json();
        alert(json.error ?? "Gagal resolve.");
      }
    } catch {
      alert("Tidak dapat terhubung ke server.");
    } finally {
      setResolving(null);
    }
  }

  const filtered = filterStatus === "ALL"
    ? materials
    : materials.filter((m) => m.status_terakhir === filterStatus);

  return (
    <div className="min-h-screen bg-[#f4f5f7]">
      {/* Top bar */}
      <div className="bg-[#1a3a5c] px-4 py-4">
        <div className="max-w-4xl mx-auto flex items-center gap-3">
          <Link href="/admin/dashboard" className="text-white/50 hover:text-white text-sm">← Dashboard</Link>
          <div className="w-px h-4 bg-white/20" />
          <p className="text-white font-bold text-sm">Resolve Material Ter-Block</p>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Filter */}
        <div className="flex gap-2 mb-6">
          {["ALL", "REJECT", "RETURN", "HOLD"].map((s) => (
            <button key={s} onClick={() => setFilterStatus(s)}
              className={`text-xs font-bold px-4 py-2 rounded-full transition-colors ${filterStatus === s ? "bg-[#1a3a5c] text-white" : "bg-white border border-gray-200 text-gray-600 hover:border-[#1a3a5c]/30"}`}>
              {s === "ALL" ? "Semua" : STATUS_LABELS[s]}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex justify-center py-20">
            <div className="w-10 h-10 border-4 border-[#1a3a5c]/20 border-t-[#1a3a5c] rounded-full animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="card p-12 text-center">
            <p className="text-gray-400 font-semibold">Tidak ada material ter-block.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((m) => (
              <div key={m.id} className={`card overflow-hidden border-2 ${STATUS_COLORS[m.status_terakhir]?.split(" ")[0] ?? "border-gray-200"}`}>
                {/* Header */}
                <div className="px-6 py-4 bg-white">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`text-xs font-bold px-2 py-0.5 rounded border ${STATUS_COLORS[m.status_terakhir] ?? ""}`}>
                          {STATUS_LABELS[m.status_terakhir] ?? m.status_terakhir}
                        </span>
                        <span className="text-xs text-gray-400">
                          di {DIVISI_LABELS[m.divisi_terakhir] ?? m.divisi_terakhir}
                        </span>
                      </div>
                      <p className="font-bold text-gray-800">{m.nama_material}</p>
                      <p className="text-xs font-mono text-gray-500">{m.barcode}</p>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      {/* Normal resolve button */}
                      <button
                        onClick={() => handleResolve(m.id, m.barcode, "NORMAL")}
                        disabled={resolving === m.id}
                        className="btn-primary py-2 px-4 text-sm flex items-center gap-2 disabled:opacity-50"
                        title="Resolve mengikuti alur divisi normal berikutnya"
                      >
                        {resolving === m.id ? (
                          <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        )}
                        Resolve Normal
                      </button>

                      {/* Manual resolve toggle */}
                      {showManual === m.id ? (
                        <div className="flex items-center gap-1">
                          <select
                            value={manualTarget}
                            onChange={(e) => setManualTarget(e.target.value)}
                            className="border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1a3a5c]/40"
                          >
                            <option value="">Pilih divisi…</option>
                            {DIVISI_ORDER.map((d) => (
                              <option key={d} value={d}>{DIVISI_LABELS[d] ?? d}</option>
                            ))}
                          </select>
                          <button
                            onClick={() => handleResolve(m.id, m.barcode, "MANUAL", manualTarget)}
                            disabled={!manualTarget || resolving === m.id}
                            className="bg-[#0a5c8a] hover:bg-[#084a72] text-white text-xs font-bold px-3 py-1.5 rounded disabled:opacity-40 transition-colors"
                            title="Resolve langsung ke divisi yang dipilih"
                          >
                            Go
                          </button>
                          <button
                            onClick={() => { setShowManual(null); setManualTarget(""); }}
                            className="text-gray-400 hover:text-gray-600 px-1 text-xs"
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setShowManual(m.id)}
                          disabled={resolving === m.id}
                          className="bg-[#0a5c8a] hover:bg-[#084a72] text-white text-xs font-bold py-1.5 px-3 rounded flex items-center gap-1 disabled:opacity-50 transition-colors"
                          title="Resolve langsung ke divisi tertentu (bypass alur normal)"
                        >
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5">
                            <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
                          </svg>
                          Resolve Manual
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Last entry */}
                {m.trackingHistory.length > 0 && (
                  <div className="px-6 py-3 bg-gray-50 border-t">
                    <p className="text-xs text-gray-500">
                      <strong>Alasan:</strong> {m.trackingHistory[m.trackingHistory.length - 1].catatan ?? "(tidak ada catatan)"}
                    </p>
                    <p className="text-xs text-gray-400 mt-1">
                      {new Date(m.trackingHistory[m.trackingHistory.length - 1].timestamp).toLocaleString("id-ID")}
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
