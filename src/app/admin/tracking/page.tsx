"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";

interface Stats {
  overview: {
    total_materials: number;
    status_counts: Record<string, number>;
    divisi_counts: Record<string, number>;
    recent_scans: Array<{
      id: string; divisi: string; status: string; timestamp: string;
      material: { barcode: string; nama_material: string };
    }>;
  };
  bottleneck: Array<{
    id: string; barcode: string; nama_material: string; divisi_terakhir: string;
    status_terakhir: string; last_update: string; stuck_days: number;
  }>;
  trend: Array<Record<string, string | number>>;
  avg_time_per_divisi: Array<{ divisi: string; avg_hours: number }>;
}

const DIVISI_LABELS: Record<string, string> = {
  TWISTING: "Twisting", DYEING: "Dyeing", WINDING: "Winding",
  INSPEKSI: "Inspeksi", GUDANG: "Gudang",
};

const STATUS_COLORS: Record<string, string> = {
  MASUK: "bg-blue-100 text-blue-700", KELUAR: "bg-amber-100 text-amber-700",
  SELESAI: "bg-emerald-100 text-emerald-700", REJECT: "bg-red-100 text-red-700",
  RETURN: "bg-orange-100 text-orange-700", HOLD: "bg-yellow-100 text-yellow-700",
};

export default function TrackingDashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportFrom, setExportFrom] = useState("");
  const [exportTo, setExportTo] = useState("");
  const [trendDays, setTrendDays] = useState(7);

  const fetchStats = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/tracking/stats?days=${trendDays}`);
      const json = await res.json();
      if (res.ok) setStats(json);
      else setError(json.error ?? "Gagal memuat data.");
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }, [trendDays]);

  useEffect(() => { fetchStats(); }, [fetchStats]);

  function handleExport() {
    const params = new URLSearchParams();
    if (exportFrom) params.set("from", exportFrom);
    if (exportTo) params.set("to", exportTo);
    window.location.href = `/api/tracking/export?${params.toString()}`;
  }

  return (
    <div className="min-h-screen bg-[#f4f5f7]">
      {/* Top bar */}
      <div className="bg-[#1a3a5c] px-4 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="text-white/50 hover:text-white text-sm">← Dashboard</Link>
            <div className="w-px h-4 bg-white/20" />
            <p className="text-white font-bold text-sm">Tracking Dashboard</p>
          </div>
          <button onClick={fetchStats} className="text-white/70 hover:text-white text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-white/10 transition-colors">
            Refresh
          </button>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-8">
        {loading && !stats ? (
          <div className="flex justify-center py-20">
            <div className="w-10 h-10 border-4 border-[#1a3a5c]/20 border-t-[#1a3a5c] rounded-full animate-spin" />
          </div>
        ) : error ? (
          <div className="card p-8 text-center text-red-600">{error}</div>
        ) : stats ? (
          <div className="space-y-8">
            {/* ── Overview ── */}
            <section>
              <h2 className="text-lg font-bold text-[#1a3a5c] mb-4">Overview</h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="card p-4 text-center">
                  <p className="text-3xl font-black text-[#1a3a5c]">{stats.overview.total_materials}</p>
                  <p className="text-xs text-gray-500 mt-1 uppercase tracking-wide">Total Material</p>
                </div>
                {Object.entries(stats.overview.status_counts).map(([status, count]) => (
                  <div key={status} className="card p-4">
                    <p className="text-2xl font-black text-[#1a3a5c]">{count}</p>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded mt-1 inline-block ${STATUS_COLORS[status] ?? "bg-gray-100 text-gray-700"}`}>
                      {status}
                    </span>
                  </div>
                ))}
              </div>
              {/* Per Divisi */}
              <div className="grid grid-cols-5 gap-2 mt-4">
                {["TWISTING","DYEING","WINDING","INSPEKSI","GUDANG"].map((d) => (
                  <div key={d} className="card p-3 text-center">
                    <p className="text-xl font-black text-[#1a3a5c]">{stats.overview.divisi_counts[d] ?? 0}</p>
                    <p className="text-[10px] text-gray-500 uppercase tracking-wide">{DIVISI_LABELS[d]}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* ── Bottleneck ── */}
            <section>
              <h2 className="text-lg font-bold text-[#1a3a5c] mb-4 flex items-center gap-2">
                <svg viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="2" className="w-5 h-5">
                  <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
                Bottleneck ({stats.bottleneck.length})
              </h2>
              {stats.bottleneck.length === 0 ? (
                <div className="card p-6 text-center text-gray-400 text-sm">Tidak ada material yang stuck.</div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {stats.bottleneck.map((m) => (
                    <div key={m.id} className="card p-4 border-l-4 border-yellow-400">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="font-bold text-sm text-gray-800">{m.nama_material}</p>
                          <p className="text-xs font-mono text-gray-500">{m.barcode}</p>
                        </div>
                        <span className="text-xs font-bold text-yellow-600 bg-yellow-100 px-2 py-0.5 rounded">
                          {m.stuck_days} hari
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-2">
                        Terakhir di <strong>{DIVISI_LABELS[m.divisi_terakhir] ?? m.divisi_terakhir}</strong> · {m.status_terakhir}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* ── Trend ── */}
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-[#1a3a5c]">Trend Scan</h2>
                <div className="flex gap-2">
                  {[7, 14, 30].map((d) => (
                    <button key={d} onClick={() => setTrendDays(d)}
                      className={`text-xs font-bold px-3 py-1 rounded ${trendDays === d ? "bg-[#1a3a5c] text-white" : "bg-gray-200 text-gray-600"}`}>
                      {d} hari
                    </button>
                  ))}
                </div>
              </div>
              {/* Simple text-based trend table */}
              <div className="card p-4 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-gray-500 border-b">
                      <th className="text-left pb-2">Tanggal</th>
                      <th className="text-right pb-2">Total</th>
                      {["TWISTING","DYEING","WINDING","INSPEKSI","GUDANG"].map((d) => (
                        <th key={d} className="text-right pb-2 hidden md:table-cell">{DIVISI_LABELS[d]}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {stats.trend.slice(-14).reverse().map((row) => (
                      <tr key={row.date} className="border-b border-gray-100">
                        <td className="py-2 font-medium">{String(row.date)}</td>
                        <td className="py-2 text-right font-bold">{Number(row.total)}</td>
                        {["TWISTING","DYEING","WINDING","INSPEKSI","GUDANG"].map((d) => (
                          <td key={d} className="py-2 text-right text-gray-500 hidden md:table-cell">{Number(row[d] ?? 0)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* ── Avg Time Per Divisi ── */}
            <section>
              <h2 className="text-lg font-bold text-[#1a3a5c] mb-4">Rata-rata Waktu Per Divisi</h2>
              <div className="card p-4 space-y-3">
                {stats.avg_time_per_divisi.map(({ divisi, avg_hours }) => {
                  const maxHours = Math.max(...stats.avg_time_per_divisi.map((d) => d.avg_hours), 1);
                  const pct = maxHours > 0 ? (avg_hours / maxHours) * 100 : 0;
                  return (
                    <div key={divisi}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-semibold text-gray-700">{DIVISI_LABELS[divisi]}</span>
                        <span className="text-gray-500">{avg_hours}h</span>
                      </div>
                      <div className="h-3 bg-gray-100 rounded-full overflow-hidden">
                        <div className="h-full bg-[#1a3a5c] rounded-full transition-all duration-700"
                          style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* ── Export CSV ── */}
            <section>
              <h2 className="text-lg font-bold text-[#1a3a5c] mb-4">Export Data</h2>
              <div className="card p-4 flex flex-wrap gap-3 items-end">
                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1">Dari Tanggal</label>
                  <input type="date" value={exportFrom} onChange={(e) => setExportFrom(e.target.value)}
                    className="border rounded px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1">Sampai Tanggal</label>
                  <input type="date" value={exportTo} onChange={(e) => setExportTo(e.target.value)}
                    className="border rounded px-3 py-2 text-sm" />
                </div>
                <button onClick={handleExport}
                  className="btn-primary py-2 px-4 text-sm flex items-center gap-2">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
                  </svg>
                  Download CSV
                </button>
              </div>
            </section>

            {/* ── Recent Scans ── */}
            <section>
              <h2 className="text-lg font-bold text-[#1a3a5c] mb-4">Scan Terbaru</h2>
              <div className="card overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 border-b">
                    <tr>
                      <th className="text-left p-3 font-semibold text-gray-500">Barcode</th>
                      <th className="text-left p-3 font-semibold text-gray-500">Material</th>
                      <th className="text-left p-3 font-semibold text-gray-500">Divisi</th>
                      <th className="text-left p-3 font-semibold text-gray-500">Status</th>
                      <th className="text-right p-3 font-semibold text-gray-500">Waktu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.overview.recent_scans.map((scan) => (
                      <tr key={scan.id} className="border-b border-gray-100 hover:bg-gray-50">
                        <td className="p-3 font-mono font-bold">{scan.material.barcode}</td>
                        <td className="p-3">{scan.material.nama_material}</td>
                        <td className="p-3">{DIVISI_LABELS[scan.divisi] ?? scan.divisi}</td>
                        <td className="p-3">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${STATUS_COLORS[scan.status] ?? "bg-gray-100"}`}>
                            {scan.status}
                          </span>
                        </td>
                        <td className="p-3 text-right text-gray-500">
                          {new Date(scan.timestamp).toLocaleString("id-ID")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        ) : null}
      </div>
    </div>
  );
}
