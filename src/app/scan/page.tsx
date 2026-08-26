"use client";

import { useState, useRef, useEffect, FormEvent, useCallback } from "react";
import { useRouter } from "next/navigation";

/* ─── Types ──────────────────────────────────────────────── */
interface RecentScan {
  id: string;
  divisi: string;
  status: string;
  catatan: string | null;
  timestamp: string;
  material: {
    barcode: string;
    nama_material: string;
    jenis: string;
  };
}

interface SuccessPayload {
  id: string;
  barcode: string;
  nama_material: string;
  divisi: string;
  status: string;
}

/* ─── Audio Engine ───────────────────────────────────────── */
class AudioBeep {
  private ctx: AudioContext | null = null;

  private getCtx(): AudioContext {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    }
    return this.ctx;
  }

  success() {
    this.beep(880, 0.1, "sine");
    setTimeout(() => this.beep(1100, 0.1, "sine"), 100);
  }

  error() {
    this.beep(330, 0.15, "square");
    setTimeout(() => this.beep(260, 0.2, "square"), 180);
  }

  networkError() {
    this.beep(200, 0.08, "sine");
  }

  private beep(frequency: number, duration: number, type: OscillatorType = "sine") {
    try {
      const ctx = this.getCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = type;
      osc.frequency.setValueAtTime(frequency, ctx.currentTime);
      gain.gain.setValueAtTime(0.22, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + duration);
    } catch {
      // Audio not supported
    }
  }
}

const audio = new AudioBeep();

/* ─── Divisi config ──────────────────────────────────────── */
const DIVISI_OPTIONS = [
  { value: "TWISTING", label: "Twisting" },
  { value: "DYEING",   label: "Dyeing"   },
  { value: "WINDING",   label: "Winding"  },
  { value: "INSPEKSI",  label: "Inspeksi" },
  { value: "GUDANG",    label: "Gudang"   },
] as const;

const STATUS_OPTIONS = [
  { value: "MASUK",  label: "Masuk"   },
  { value: "KELUAR", label: "Keluar"  },
  { value: "SELESAI", label: "Selesai" },
  { value: "REJECT", label: "Reject"  },
  { value: "RETURN", label: "Return"  },
  { value: "HOLD",   label: "Hold"    },
] as const;

/* ─── Helpers ───────────────────────────────────────────── */
function formatJam(dateStr: string): string {
  return new Date(dateStr).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/* ─── Confirm Modal ──────────────────────────────────────── */
function ConfirmModal({
  barcode,
  divisi,
  status,
  catatan,
  onConfirm,
  onCancel,
  loading,
}: {
  barcode: string;
  divisi: string;
  status: string;
  catatan: string;
  onConfirm: () => void;
  onCancel: () => void;
  loading: boolean;
}) {
  const divisiLabel = DIVISI_OPTIONS.find(d => d.value === divisi)?.label ?? divisi;
  const statusLabel = STATUS_OPTIONS.find(s => s.value === status)?.label ?? status;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Overlay */}
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onCancel} />

      {/* Modal card */}
      <div className="relative bg-white rounded-xl shadow-xl max-w-sm w-full p-6">
        <h2 className="text-lg font-bold text-[#1a3a5c] mb-4">Konfirmasi Scan</h2>

        <div className="space-y-2 text-sm mb-6">
          <div className="flex justify-between">
            <span className="text-gray-500">Barcode</span>
            <span className="font-mono font-bold text-[#1f2937]">{barcode}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-500">Divisi</span>
            <span className="font-semibold text-[#1f2937]">{divisiLabel}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-500">Status</span>
            <span className="font-semibold text-[#1f2937]">{statusLabel}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-500">Catatan</span>
            <span className="text-[#1f2937]">{catatan || "—"}</span>
          </div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={onCancel}
            className="flex-1 border border-[#e2e5ea] text-[#1a3a5c] px-4 py-2.5 rounded-lg font-semibold hover:bg-gray-50 transition-colors"
          >
            Batal
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className="flex-1 bg-[#e8a020] text-white px-4 py-2.5 rounded-lg font-semibold hover:bg-[#d4920e] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "Menyimpan..." : "Konfirmasi"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Main Component ─────────────────────────────────────── */
export default function ScanPage() {
  const router = useRouter();
  const [loggedInDivisi, setLoggedInDivisi] = useState<string>("");
  const [divisi, setDivisi] = useState<string>("TWISTING");
  const [barcode, setBarcode] = useState("");
  const [status, setStatus] = useState<string>("MASUK");
  const [catatan, setCatatan] = useState("");
  const [recent, setRecent] = useState<RecentScan[]>([]);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState<SuccessPayload | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [canUndo, setCanUndo] = useState<{ id: string; timestamp: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logExpanded, setLogExpanded] = useState(false);
  const [catatanExpanded, setCatatanExpanded] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const barcodeRef = useRef<HTMLInputElement>(null);

  // Session check — redirect to login if not authenticated, set divisi from session
  useEffect(() => {
    fetch("/api/scan/me")
      .then((res) => {
        if (res.ok) return res.json();
        router.replace("/scan/login");
        return null;
      })
      .then((data) => {
        if (data) {
          setLoggedInDivisi(data.divisi);
          setDivisi(data.divisi);
        }
      })
      .catch(() => router.replace("/scan/login"));
  }, [router]);

  // Auto-focus barcode on mount
  useEffect(() => {
    barcodeRef.current?.focus();
  }, []);

  // Fetch recent scans when divisi changes
  const fetchRecent = useCallback(async (div: string) => {
    try {
      const res = await fetch(`/api/scan/recent?divisi=${div}`);
      if (!res.ok) return;
      const json = await res.json();
      setRecent(json.data ?? []);
    } catch {
      // silently fail
    }
  }, []);

  useEffect(() => {
    fetchRecent(divisi);
  }, [divisi, fetchRecent]);

  // Auto-set SELESAI for GUDANG
  useEffect(() => {
    if (divisi === "GUDANG") setStatus("SELESAI");
  }, [divisi]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!barcode.trim()) return;
    setShowModal(true);
  }

  async function handleConfirm() {
    setLoading(true);
    setError(null);
    setSuccess(null);
    setShowModal(false);

    try {
      const res = await fetch("/api/tracking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ barcode: barcode.trim(), divisi, status, catatan }),
      });
      const json = await res.json();

      if (!res.ok) {
        setError(json.error ?? "Terjadi kesalahan.");
        setWarning(null);
        setCanUndo(null);
        audio.error();
      } else {
        setSuccess({
          id: json.data.id,
          barcode: json.data.barcode,
          nama_material: json.material.nama_material,
          divisi,
          status,
        });
        setBarcode("");
        setCatatan("");
        setCatatanExpanded(false);
        if (json.is_warning) {
          setWarning(json.warning_message ?? "Divisi tidak berurutan.");
        } else {
          setWarning(null);
        }
        setCanUndo({ id: json.data.id, timestamp: new Date().toISOString() });
        fetchRecent(divisi);
        barcodeRef.current?.focus();
        audio.success();
      }
    } catch {
      setError("Tidak dapat terhubung ke server.");
      audio.networkError();
    } finally {
      setLoading(false);
    }
  }

  async function handleUndo() {
    if (!canUndo) return;
    try {
      const res = await fetch("/api/tracking/undo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tracking_entry_id: canUndo.id }),
      });
      const json = await res.json();
      if (res.ok) {
        setCanUndo(null);
        setWarning(null);
        setSuccess(null);
        audio.success();
        fetchRecent(divisi);
      } else {
        setError(json.error ?? "Undo gagal.");
        audio.error();
      }
    } catch {
      setError("Tidak dapat terhubung ke server.");
      audio.error();
    }
  }

  async function handleLogout() {
    try {
      await fetch("/api/scan/logout", { method: "POST" });
    } catch {}
    router.replace("/scan/login");
  }

  return (
    <div className="min-h-screen bg-[#f4f5f7]">
      {/* Header */}
      <header className="bg-[#1a3a5c]">
        <div className="max-w-2xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {/* Logo SVG barcode */}
            <div className="w-8 h-8 bg-white/10 rounded flex items-center justify-center">
              <svg viewBox="0 0 24 24" fill="none" stroke="#e8a020" strokeWidth="2" className="w-5 h-5">
                <path d="M2 4h3M2 8h2M2 12h2M2 16h2M2 20h3" strokeLinecap="round" />
                <path d="M9 4h3M9 8h3M9 12h3M9 16h3M9 20h3" strokeLinecap="round" />
                <path d="M16 4h6M16 8h6M16 12h6M16 16h6M16 20h6" strokeLinecap="round" />
              </svg>
            </div>
            <h1 className="text-white font-bold text-base">Scan Material</h1>
            {loggedInDivisi && (
              <span className="bg-white/10 text-white/80 text-xs font-bold px-2.5 py-1 rounded-full border border-white/20">
                {DIVISI_OPTIONS.find(d => d.value === loggedInDivisi)?.label ?? loggedInDivisi}
              </span>
            )}
          </div>
          {/* Counter badge */}
          <div className="bg-[#e8a020] text-white text-xs font-bold px-2.5 py-1 rounded-full">
            {String(recent.length).padStart(3, "0")}
          </div>
          {/* Logout button */}
          <button
            onClick={handleLogout}
            className="text-white/60 hover:text-white text-xs font-medium px-3 py-1.5 rounded border border-white/20 hover:border-white/40 transition-colors"
          >
            Logout
          </button>
        </div>
      </header>

      {/* Page body */}
      <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">

        {/* Divisi — locked to session divisi */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Divisi:</span>
          <span className="bg-[#1a3a5c] text-white text-xs font-bold px-3 py-1.5 rounded-full">
            {DIVISI_OPTIONS.find(d => d.value === divisi)?.label ?? divisi}
          </span>
          <span className="text-xs text-gray-400">— terkunci sesuai PIN login</span>
        </div>

        {/* Form Card */}
        <div className="bg-white rounded-xl shadow-md p-6 space-y-4">
          {/* Status + Divisi row */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wide">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                disabled={divisi === "GUDANG"}
                className={`w-full border-2 border-[#e2e5ea] rounded-lg px-3 py-2.5 text-sm font-semibold bg-white focus:outline-none focus:border-[#1a3a5c] focus:ring-2 focus:ring-[#1a3a5c]/20 transition-colors
                  ${divisi === "GUDANG" ? "text-[#1a3a5c] font-bold cursor-not-allowed" : "text-[#1f2937]"}`}
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wide">
                Divisi
              </label>
              <div className="w-full border-2 border-[#e2e5ea] rounded-lg px-3 py-2.5 text-sm font-bold text-[#1a3a5c]">
                {DIVISI_OPTIONS.find(d => d.value === divisi)?.label ?? divisi}
              </div>
            </div>
          </div>

          {/* Barcode Input */}
          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wide">
              Barcode <span className="text-red-400">*</span>
            </label>
            <input
              ref={barcodeRef}
              type="text"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="Pindai barcode di sini, atau ketik manual"
              disabled={loading}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="w-full h-14 border-2 border-[#e2e5ea] rounded-lg px-4 text-base font-mono tracking-wide text-[#1f2937]
                placeholder:text-gray-400 placeholder:font-sans placeholder:tracking-normal
                focus:outline-none focus:border-[#1a3a5c] focus:ring-2 focus:ring-[#1a3a5c]/20
                disabled:bg-gray-50 disabled:cursor-not-allowed transition-colors"
              style={{ fontFamily: "'IBM Plex Mono', 'JetBrains Mono', monospace" }}
            />
          </div>

          {/* Catatan collapsible */}
          {!catatanExpanded ? (
            <button
              onClick={() => setCatatanExpanded(true)}
              className="text-sm font-medium text-[#1a3a5c] hover:text-[#234e7a] transition-colors"
            >
              + Tambah Catatan
            </button>
          ) : (
            <div>
              <textarea
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
                placeholder="Contoh: Warna sesuai standar, ada defect minor..."
                rows={3}
                className="w-full border-2 border-[#e2e5ea] rounded-lg px-3 py-2.5 text-sm text-[#1f2937] placeholder:text-gray-400
                  focus:outline-none focus:border-[#1a3a5c] focus:ring-2 focus:ring-[#1a3a5c]/20 resize-none transition-colors"
              />
              <button
                onClick={() => setCatatanExpanded(false)}
                className="text-xs text-gray-400 hover:text-gray-600 mt-1 transition-colors"
              >
                Tutup
              </button>
            </div>
          )}

          {/* Submit button */}
          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading || !barcode.trim()}
            className="w-full bg-[#e8a020] text-white py-3.5 rounded-lg font-semibold text-sm
              hover:bg-[#d4920e] active:scale-[0.99] transition-all
              disabled:opacity-50 disabled:cursor-not-allowed"
          >
            KONFIRMASI
          </button>
        </div>

        {/* Success Banner */}
        {success && (
          <div className="bg-green-50 border-2 border-green-200 rounded-xl p-4 flex items-start gap-3">
            <div className="w-8 h-8 bg-green-500 rounded-full flex items-center justify-center shrink-0">
              <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" className="w-4 h-4">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <div>
              <p className="font-bold text-green-700 text-sm">Berhasil</p>
              <p className="text-[#1f2937] text-sm font-medium">{success.nama_material}</p>
              <p className="text-gray-500 text-xs mt-0.5 font-mono">{success.barcode}</p>
            </div>
          </div>
        )}

        {/* Warning Banner */}
        {warning && (
          <div className="bg-yellow-50 border-2 border-yellow-200 rounded-xl p-4 flex items-center gap-3">
            <svg viewBox="0 0 24 24" fill="none" stroke="#ca8a04" strokeWidth="2" className="w-5 h-5 shrink-0">
              <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <p className="text-yellow-700 text-sm font-medium flex-1">{warning}</p>
          </div>
        )}

        {/* Undo Button */}
        {canUndo && (
          <button
            onClick={handleUndo}
            className="w-full border-2 border-[#e8a020] text-[#d4920e] py-2 rounded-lg text-sm font-semibold hover:bg-yellow-50 transition-colors"
          >
            Undo Scan Terakhir
          </button>
        )}

        {/* Error Banner */}
        {error && (
          <div className="bg-red-50 border-2 border-red-200 rounded-xl p-4 flex items-start gap-3">
            <div className="w-8 h-8 bg-red-500 rounded-full flex items-center justify-center shrink-0">
              <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" className="w-4 h-4">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </div>
            <div>
              <p className="font-bold text-red-700 text-sm">Scan Gagal</p>
              <p className="text-[#1f2937] text-sm">{error}</p>
            </div>
          </div>
        )}

        {/* Riwayat Scan */}
        <div className="bg-white rounded-xl shadow-md overflow-hidden">
          <button
            onClick={() => setLogExpanded(!logExpanded)}
            className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-gray-50 transition-colors"
          >
            <span className="text-sm font-semibold text-[#1a3a5c]">
              Riwayat Scan {logExpanded ? "▲" : "▼"} ({recent.length})
            </span>
          </button>

          {logExpanded && (
            <div className="border-t border-[#e2e5ea] divide-y divide-[#e2e5ea]/60">
              {recent.length === 0 ? (
                <div className="px-4 py-8 text-center text-gray-400 text-sm">
                  Belum ada data scan
                </div>
              ) : (
                recent.slice(0, 5).map((scan) => {
                  const statusOpt = STATUS_OPTIONS.find(s => s.value === scan.status);
                  return (
                    <div key={scan.id} className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-gray-50">
                      <div className="min-w-0">
                        <p className="font-mono font-bold text-[#1f2937] text-sm">{scan.material.barcode}</p>
                        <p className="text-gray-500 text-xs truncate">{scan.material.nama_material}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`inline-block text-xs font-bold px-2 py-0.5 rounded
                          ${scan.status === "MASUK" ? "bg-blue-100 text-blue-700" : ""}
                          ${scan.status === "KELUAR" ? "bg-amber-100 text-amber-700" : ""}
                          ${scan.status === "SELESAI" ? "bg-green-100 text-green-700" : ""}
                          ${["REJECT","RETURN","HOLD"].includes(scan.status) ? "bg-red-100 text-red-700" : ""}`}>
                          {statusOpt?.label ?? scan.status}
                        </span>
                        <p className="text-gray-400 text-[10px] mt-0.5">{formatJam(scan.timestamp)}</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Confirm Modal */}
        {showModal && (
          <ConfirmModal
            barcode={barcode.trim()}
            divisi={divisi}
            status={status}
            catatan={catatan}
            onConfirm={handleConfirm}
            onCancel={() => setShowModal(false)}
            loading={loading}
          />
        )}

      {/* Close page body */}
      </div>
    </div>
  );
}
