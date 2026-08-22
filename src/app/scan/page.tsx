"use client";

import { useState, useRef, useEffect, FormEvent, useCallback } from "react";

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

/* ─── Divisi config — SVG icon + industrial color ─────────── */
const DIVISI_OPTIONS = [
  {
    value: "TWISTING",
    label: "Twisting",
    color: "bg-blue-600",
    colorHover: "hover:bg-blue-500",
    border: "border-blue-500/40",
    text: "text-blue-400",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-3.5 h-3.5">
        <circle cx="12" cy="12" r="3" />
        <path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83" />
      </svg>
    ),
  },
  {
    value: "DYEING",
    label: "Dyeing",
    color: "bg-violet-600",
    colorHover: "hover:bg-violet-500",
    border: "border-violet-500/40",
    text: "text-violet-400",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-3.5 h-3.5">
        <path d="M12 2v6M12 22v-6M4.93 4.93l4.24 4.24M14.83 14.83l4.24 4.24M2 12h6M22 12h-6M4.93 19.07l4.24-4.24M14.83 9.17l4.24-4.24" />
        <circle cx="12" cy="12" r="4" />
      </svg>
    ),
  },
  {
    value: "WINDING",
    label: "Winding",
    color: "bg-cyan-600",
    colorHover: "hover:bg-cyan-500",
    border: "border-cyan-500/40",
    text: "text-cyan-400",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-3.5 h-3.5">
        <ellipse cx="12" cy="12" rx="9" ry="5" />
        <ellipse cx="12" cy="12" rx="9" ry="5" strokeDasharray="3 2" />
        <path d="M3 12c0 2.76 4.03 5 9 5s9-2.24 9-5" strokeDasharray="3 2" />
      </svg>
    ),
  },
  {
    value: "INSPEKSI",
    label: "Inspeksi",
    color: "bg-amber-600",
    colorHover: "hover:bg-amber-500",
    border: "border-amber-500/40",
    text: "text-amber-400",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-3.5 h-3.5">
        <circle cx="11" cy="11" r="7" />
        <path d="M16.5 16.5L21 21" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    value: "GUDANG",
    label: "Gudang",
    color: "bg-emerald-600",
    colorHover: "hover:bg-emerald-500",
    border: "border-emerald-500/40",
    text: "text-emerald-400",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-3.5 h-3.5">
        <path d="M3 9l9-6 9 6v11H3V9z" />
        <path d="M9 22V12h6v10" />
      </svg>
    ),
  },
] as const;

const STATUS_OPTIONS = [
  { value: "MASUK", label: "Masuk", bg: "bg-gunze-steel-700", text: "text-cyan-400", border: "border-cyan-600/50" },
  { value: "KELUAR", label: "Keluar", bg: "bg-gunze-steel-700", text: "text-amber-400", border: "border-amber-600/50" },
  { value: "SELESAI", label: "Selesai", bg: "bg-gunze-steel-700", text: "text-emerald-400", border: "border-emerald-600/50" },
  { value: "REJECT", label: "Reject", bg: "bg-red-900/60", text: "text-red-400", border: "border-red-600/50" },
  { value: "RETURN", label: "Return", bg: "bg-orange-900/60", text: "text-orange-400", border: "border-orange-600/50" },
  { value: "HOLD", label: "Hold", bg: "bg-yellow-900/60", text: "text-yellow-400", border: "border-yellow-600/50" },
] as const;

/* ─── Helpers ───────────────────────────────────────────── */
function formatJam(dateStr: string): string {
  return new Date(dateStr).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatTanggal(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

/* ─── Sub-components ─────────────────────────────────────── */
function StatusLED({ type }: { type: "success" | "error" | "processing" }) {
  const colors = {
    success: "bg-emerald-500",
    error: "bg-red-500",
    processing: "bg-amber-400",
  };
  return (
    <span className="relative inline-flex items-center">
      <span className={`absolute inline-flex h-full w-full rounded-full ${colors[type]} animate-ready-pulse`} />
      <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${colors[type]}`} />
    </span>
  );
}

function BarcodeInput({
  value,
  onChange,
  disabled,
  inputRef,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
  inputRef: React.RefObject<HTMLInputElement>;
}) {
  return (
    <div className="relative group">
      {/* Industrial scan-line — safety amber */}
      {!disabled && (
        <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-[#f59e0b] to-transparent opacity-80 animate-scan-line z-10 pointer-events-none" />
      )}

      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Pindai barcode di sini..."
        disabled={disabled}
        className="w-full pl-4 pr-12 py-4 border-2 border-[#2e3f68] rounded bg-[#0d1421] text-[#dce5f0]
          font-mono text-base tracking-[0.15em]
          placeholder:font-sans placeholder:text-[#5b73a8] placeholder:tracking-normal
          disabled:bg-[#131c2e] disabled:cursor-not-allowed
          focus:outline-none focus:border-[#f59e0b] focus:ring-1 focus:ring-[#f59e0b]/30
          group-hover:border-[#3d5289]
          transition-all duration-200"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        style={{ fontFamily: "'IBM Plex Mono', 'JetBrains Mono', monospace" }}
      />

      {/* Scan icon watermark */}
      <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none opacity-20">
        <svg viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="1.5" className="w-7 h-7">
          <path d="M2 4h3M2 8h2M2 12h2M2 16h2M2 20h3" strokeLinecap="round" />
          <path d="M9 4h3M9 8h3M9 12h3M9 16h3M9 20h3" strokeLinecap="round" />
          <path d="M16 4h6M16 8h6M16 12h6M16 16h6M16 20h6" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
}

/* ─── Main Component ─────────────────────────────────────── */
export default function ScanPage() {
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
  const [flash, setFlash] = useState<"success" | "error" | null>(null);
  const barcodeRef = useRef<HTMLInputElement>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    barcodeRef.current?.focus();
  }, []);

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

  useEffect(() => {
    if (divisi === "GUDANG") {
      setStatus("SELESAI");
    }
  }, [divisi]);

  useEffect(() => {
    if (!success) return;
    const timer = setTimeout(() => setSuccess(null), 3500);
    return () => clearTimeout(timer);
  }, [success]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = barcode.trim();
    if (!trimmed) return;

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch("/api/tracking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ barcode: trimmed, divisi, status, catatan }),
      });
      const json = await res.json();

      if (!res.ok) {
        setError(json.error ?? "Terjadi kesalahan.");
        setWarning(null);
        setCanUndo(null);
        triggerFlash("error");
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
        if (json.is_warning) {
          setWarning(json.warning_message ?? "Divisi tidak berurutan.");
        } else {
          setWarning(null);
        }
        // Store undo-able entry (valid for 5 minutes)
        setCanUndo({ id: json.data.id, timestamp: new Date().toISOString() });
        fetchRecent(divisi);
        barcodeRef.current?.focus();
        triggerFlash("success");
        audio.success();
      }
    } catch {
      setError("Tidak dapat terhubung ke server.");
      triggerFlash("error");
      audio.networkError();
    } finally {
      setLoading(false);
    }
  }

  function triggerFlash(type: "success" | "error") {
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    setFlash(type);
    flashTimerRef.current = setTimeout(() => setFlash(null), 700);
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

  const selectedDivisi = DIVISI_OPTIONS.find((d) => d.value === divisi);
  const selectedStatus = STATUS_OPTIONS.find((s) => s.value === status);

  return (
    <div className="min-h-screen bg-[#131c2e] text-[#dce5f0]" style={{ fontFamily: "'IBM Plex Sans', system-ui, sans-serif" }}>
      {/* ── Industrial grid background texture ── */}
      <div
        className="fixed inset-0 pointer-events-none opacity-[0.03]"
        style={{
          backgroundImage:
            "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      />

      {/* ── Full-screen Flash overlay ── */}
      {flash && (
        <div
          className={`fixed inset-0 z-[9999] pointer-events-none transition-opacity duration-200 ${
            flash === "success" ? "bg-emerald-500/10" : "bg-red-500/10"
          }`}
        />
      )}

      {/* ══ HEADER ══════════════════════════════════════════ */}
      <header className="relative bg-[#0d1421] border-b border-[#2e3f68]">
        {/* Subtle sheen bar */}
        <div
          className="absolute inset-x-0 top-0 h-px opacity-40"
          style={{
            background: "linear-gradient(90deg, transparent, #f59e0b 50%, transparent)",
            backgroundSize: "200% 100%",
          }}
        />

        <div className="relative max-w-2xl mx-auto px-4 py-4">
          <div className="flex items-stretch gap-3">
            {/* Logo plate — industrial embossed look */}
            <div className="flex flex-col items-center justify-center w-12 shrink-0 rounded border border-[#2e3f68] bg-[#1a2540] shadow-inner">
              <svg viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="1.5" className="w-6 h-6">
                <path d="M2 4h3M2 8h2M2 12h2M2 16h2M2 20h3" strokeLinecap="round" />
                <path d="M9 4h3M9 8h3M9 12h3M9 16h3M9 20h3" strokeLinecap="round" />
                <path d="M16 4h6M16 8h6M16 12h6M16 16h6M16 20h6" strokeLinecap="round" />
              </svg>
            </div>

            {/* Title block */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-[#dce5f0] font-black text-base tracking-tight leading-none uppercase" style={{ fontFamily: "'IBM Plex Sans', system-ui, sans-serif" }}>
                  Scan Material
                </h1>
                {/* Status LED */}
                <StatusLED
                  type={loading ? "processing" : "success"}
                />
              </div>
              <p className="text-[#5b73a8] text-xs mt-1 font-medium tracking-wide">
                {loading
                  ? "MENYIMPAN..."
                  : `DIVISI ${selectedDivisi?.label?.toUpperCase() ?? divisi} — SIAP`}
              </p>
            </div>

            {/* Scan counter — digital display style */}
            <div className="flex flex-col items-center justify-center px-3 rounded border border-[#2e3f68] bg-[#0d1421]">
              <span
                className="text-[#f59e0b] font-black text-xl leading-none tracking-widest"
                style={{ fontFamily: "'IBM Plex Mono', 'JetBrains Mono', monospace" }}
              >
                {String(recent.length).padStart(3, "0")}
              </span>
              <span className="text-[#5b73a8] text-[9px] uppercase tracking-[0.2em] mt-0.5">SCAN</span>
            </div>
          </div>

          {/* Divisi selector — industrial tab strip */}
          <div className="flex gap-1.5 mt-3 overflow-x-auto pb-0.5 -mx-1 px-1">
            {DIVISI_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setDivisi(opt.value)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded text-xs font-bold uppercase tracking-wider whitespace-nowrap
                  transition-all duration-150 border flex-shrink-0
                  ${divisi === opt.value
                    ? `${opt.color} text-white border-transparent shadow-lg`
                    : `bg-[#1a2540] text-[#8da4c8] border-[#2e3f68] ${opt.colorHover} hover:text-white hover:border-[#3d5289]`
                  }`}
              >
                <span className={divisi === opt.value ? "opacity-90" : opt.text}>{opt.icon}</span>
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* ══ MAIN CONTENT ═════════════════════════════════════ */}
      <div className="relative max-w-2xl mx-auto px-4 py-6 flex flex-col gap-5">

        {/* ── Scan Form Card ── */}
        <form
          onSubmit={handleSubmit}
          className="bg-[#1a2540] rounded border border-[#2e3f68] shadow-xl overflow-hidden"
        >
          {/* Top accent strip — divisi color */}
          <div className={`h-1 ${selectedDivisi?.color ?? "bg-[#1a3a5c]"} transition-colors duration-300`} />

          <div className="p-5 space-y-4">
            {/* Status + Divisi row */}
            <div className="grid grid-cols-2 gap-3">
              {/* Status select */}
              <div>
                <label className="block text-[10px] font-bold text-[#5b73a8] uppercase tracking-[0.2em] mb-2">
                  Status
                </label>
                <div className="relative">
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    disabled={divisi === "GUDANG" || loading}
                    className={`w-full appearance-none px-3 py-2.5 border-2 rounded bg-[#0d1421]
                      text-sm font-semibold text-[#dce5f0]
                      focus:outline-none focus:ring-1 transition-all pr-8
                      ${divisi === "GUDANG"
                        ? "border-emerald-600/50 cursor-not-allowed text-emerald-400"
                        : "border-[#2e3f68] focus:border-[#f59e0b] focus:ring-[#f59e0b]/20 cursor-pointer"
                      }`}
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value} className="bg-[#0d1421]">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {divisi === "GUDANG" && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-emerald-400">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </div>
                  )}
                  {divisi !== "GUDANG" && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-[#5b73a8]">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                        <path d="M6 9l6 6 6-6" />
                      </svg>
                    </div>
                  )}
                </div>
              </div>

              {/* Divisi display — read-only industrial label */}
              <div>
                <label className="block text-[10px] font-bold text-[#5b73a8] uppercase tracking-[0.2em] mb-2">
                  Divisi
                </label>
                <div
                  className={`flex items-center gap-2 px-3 py-2.5 border-2 border-[#2e3f68] rounded bg-[#0d1421] text-sm font-bold uppercase tracking-wider ${selectedDivisi?.text ?? "text-[#8da4c8]"}`}
                >
                  <span>{selectedDivisi?.icon}</span>
                  <span className="flex-1">{selectedDivisi?.label}</span>
                </div>
              </div>
            </div>

            {/* Barcode Input */}
            <div>
              <label className="block text-[10px] font-bold text-[#5b73a8] uppercase tracking-[0.2em] mb-2">
                Barcode <span className="text-red-400">*</span>
              </label>
              <BarcodeInput
                value={barcode}
                onChange={setBarcode}
                disabled={loading}
                inputRef={barcodeRef}
              />
            </div>

            {/* Catatan */}
            <div>
              <label className="block text-[10px] font-bold text-[#5b73a8] uppercase tracking-[0.2em] mb-2">
                Catatan <span className="font-normal text-[#3d5289] normal-case tracking-normal">(opsional)</span>
              </label>
              <textarea
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
                placeholder="Contoh: Warna sesuai standar, ada defect minor..."
                disabled={loading}
                rows={2}
                className="w-full px-3 py-2.5 border-2 border-[#2e3f68] rounded bg-[#0d1421]
                  text-sm text-[#dce5f0] placeholder:text-[#3d5289]
                  focus:outline-none focus:border-[#f59e0b] focus:ring-1 focus:ring-[#f59e0b]/20
                  disabled:bg-[#0d1421] disabled:cursor-not-allowed resize-none transition-all duration-150"
              />
            </div>

            {/* Submit button — industrial amber */}
            <button
              type="submit"
              disabled={loading || !barcode.trim()}
              className={`w-full py-3.5 rounded border-2 font-black text-sm uppercase tracking-[0.15em]
                transition-all duration-150 flex items-center justify-center gap-2.5
                ${loading || !barcode.trim()
                  ? "bg-[#1a2540] border-[#2e3f68] text-[#3d5289] cursor-not-allowed"
                  : "bg-[#f59e0b] border-[#f59e0b] text-[#0d1421] hover:bg-[#fbbf24] hover:border-[#fbbf24] active:scale-[0.98] shadow-lg shadow-amber-900/30"
                }`}
            >
              {loading ? (
                <>
                  <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 0h12a8 8 0 010 16H4z" />
                  </svg>
                  MENYIMPAN...
                </>
              ) : (
                <>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-4 h-4">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  {divisi === "GUDANG" ? "SELESAIKAN — GUDANG" : `SIMPAN — ${selectedStatus?.label?.toUpperCase()}`}
                </>
              )}
            </button>
          </div>

          {/* ── Success Banner ── */}
          {success && (
            <div className="mx-5 mb-5 bg-[#14532d] border-2 border-emerald-600/50 rounded p-4 flex items-center gap-4 animate-fade-in-up">
              <div className="w-12 h-12 bg-emerald-600 rounded flex items-center justify-center shrink-0 shadow-lg shadow-emerald-900/40 animate-bounce-in">
                <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" className="w-6 h-6">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-black text-emerald-400 text-base leading-none uppercase tracking-wider">Berhasil</p>
                <p className="text-[#dce5f0] text-sm font-semibold mt-1 truncate">
                  {success.nama_material}
                </p>
                <p className="text-[#8da4c8] text-xs mt-0.5">
                  <span className="font-mono font-bold text-emerald-400 tracking-widest" style={{ fontFamily: "'IBM Plex Mono', monospace" }}>
                    {success.barcode}
                  </span>
                  {" · "}{selectedDivisi?.label} / {selectedStatus?.label}
                </p>
              </div>
              <div className="w-2.5 h-2.5 bg-emerald-500 rounded-full animate-pulse" />
            </div>
          )}

          {/* ── Warning Banner ── */}
          {warning && (
            <div className="mx-5 mb-3 bg-yellow-900/30 border-2 border-yellow-600/50 rounded p-3 flex items-center gap-3 animate-fade-in">
              <svg viewBox="0 0 24 24" fill="none" stroke="#fbbf24" strokeWidth="2" className="w-5 h-5 shrink-0">
                <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
              <p className="flex-1 text-yellow-400 text-xs font-semibold">{warning}</p>
            </div>
          )}

          {/* ── Undo Button ── */}
          {canUndo && (
            <button
              onClick={handleUndo}
              className="mx-5 mb-5 w-full py-2 rounded border-2 border-yellow-600/50 bg-yellow-900/20 text-yellow-400 text-xs font-bold uppercase tracking-wider
                hover:bg-yellow-900/40 transition-all flex items-center justify-center gap-2"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <path d="M3 10h10a5 5 0 015 5v2M3 10l4-4M3 10l4 4" />
              </svg>
              UNDO SCAN TERAKHIR
            </button>
          )}

          {/* ── Error Banner ── */}
          {error && (
            <div className="mx-5 mb-5 bg-[#7f1d1d] border-2 border-red-600/50 rounded p-4 flex items-center gap-4 animate-fade-in">
              <div className="w-12 h-12 bg-red-600 rounded flex items-center justify-center shrink-0 shadow-lg shadow-red-900/40">
                <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" className="w-6 h-6">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </div>
              <div className="flex-1">
                <p className="font-black text-red-400 text-base leading-none uppercase tracking-wider">Scan Gagal</p>
                <p className="text-[#dce5f0] text-sm font-medium mt-1">{error}</p>
              </div>
            </div>
          )}
        </form>

        {/* ── Recent Scans — data log panel ── */}
        <div className="bg-[#1a2540] rounded border border-[#2e3f68] shadow-xl overflow-hidden">
          {/* Top strip */}
          <div className={`h-1 ${selectedDivisi?.color ?? "bg-[#1a3a5c]"} transition-colors duration-300`} />

          {/* Panel header */}
          <div className="px-5 py-3.5 flex items-center justify-between border-b border-[#2e3f68]">
            <div className="flex items-center gap-2.5">
              {/* Clock icon */}
              <div className="w-7 h-7 bg-[#243150] rounded flex items-center justify-center border border-[#2e3f68]">
                <svg viewBox="0 0 24 24" fill="none" stroke="#8da4c8" strokeWidth="1.5" className="w-3.5 h-3.5">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 3" strokeLinecap="round" />
                </svg>
              </div>
              <div>
                <p className="font-bold text-[#dce5f0] text-xs uppercase tracking-wider">Log Scan Terakhir</p>
                <p className={`text-[10px] font-semibold tracking-wide ${selectedDivisi?.text ?? "text-[#5b73a8]"}`}>
                  {selectedDivisi?.label}
                </p>
              </div>
            </div>

            {/* Refresh button */}
            <button
              onClick={() => fetchRecent(divisi)}
              className="flex items-center gap-1.5 text-[#5b73a8] hover:text-[#f59e0b]
                text-xs font-semibold uppercase tracking-wider
                px-3 py-1.5 rounded border border-[#2e3f68] hover:border-[#f59e0b]/40
                bg-[#0d1421] hover:bg-[#f59e0b]/5 transition-all duration-150"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5">
                <path d="M23 4v6h-6M1 20v-6h6" />
                <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
              </svg>
              Refresh
            </button>
          </div>

          {/* Column headers */}
          <div className="px-5 py-2 bg-[#0d1421] border-b border-[#2e3f68] hidden sm:flex items-center gap-3">
            <span className="text-[9px] font-bold text-[#3d5289] uppercase tracking-[0.2em]">Status</span>
            <span className="flex-1 text-[9px] font-bold text-[#3d5289] uppercase tracking-[0.2em]">Barcode / Material</span>
            <span className="text-[9px] font-bold text-[#3d5289] uppercase tracking-[0.2em] text-right">Waktu</span>
          </div>

          {/* Scan rows */}
          <div className="divide-y divide-[#2e3f68]/50">
            {recent.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <div className="w-14 h-14 bg-[#0d1421] rounded border border-[#2e3f68] flex items-center justify-center mx-auto mb-3">
                  <svg viewBox="0 0 24 24" fill="none" stroke="#3d5289" strokeWidth="1.5" className="w-7 h-7">
                    <path d="M2 4h3M2 8h2M2 12h2M2 16h2M2 20h3" strokeLinecap="round" />
                    <path d="M9 4h3M9 8h3M9 12h3M9 16h3M9 20h3" strokeLinecap="round" />
                    <path d="M16 4h6M16 8h6M16 12h6M16 16h6M16 20h6" strokeLinecap="round" />
                  </svg>
                </div>
                <p className="font-bold text-[#3d5289] text-sm uppercase tracking-wider">Belum Ada Data</p>
                <p className="text-[#2e3f68] text-xs mt-1.5 tracking-wide">Scan barcode untuk memulai pencatatan</p>
              </div>
            ) : (
              recent.map((scan, index) => {
                const statusOpt = STATUS_OPTIONS.find((s) => s.value === scan.status);
                const divOpt = DIVISI_OPTIONS.find((d) => d.value === scan.divisi);
                return (
                  <div
                    key={scan.id}
                    className="px-5 py-3 flex items-center gap-3 hover:bg-[#243150]/40 transition-colors animate-slide-in-right"
                    style={{ animationDelay: `${index * 40}ms` }}
                  >
                    {/* Status indicator bar */}
                    <div className={`w-1 h-8 rounded-full shrink-0 ${divOpt?.color ?? "bg-[#2e3f68]"} opacity-70`} />

                    {/* Status label */}
                    <div className={`shrink-0`}>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase tracking-wider ${statusOpt?.bg} ${statusOpt?.text} ${statusOpt?.border}`}>
                        {statusOpt?.label}
                      </span>
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className="font-mono font-bold text-[#dce5f0] text-sm tracking-[0.1em]"
                          style={{ fontFamily: "'IBM Plex Mono', 'JetBrains Mono', monospace" }}
                        >
                          {scan.material.barcode}
                        </span>
                      </div>
                      <p className="text-xs text-[#5b73a8] mt-0.5 truncate">
                        {scan.material.nama_material}
                        {scan.catatan && (
                          <span className="text-[#3d5289] italic ml-1">— {scan.catatan}</span>
                        )}
                      </p>
                    </div>

                    {/* Timestamp — monospace */}
                    <div className="text-right shrink-0">
                      <p
                        className="text-xs font-bold text-[#8da4c8] tracking-wider"
                        style={{ fontFamily: "'IBM Plex Mono', monospace" }}
                      >
                        {formatJam(scan.timestamp)}
                      </p>
                      <p className="text-[10px] text-[#3d5289]">{formatTanggal(scan.timestamp)}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Footer hint */}
        <p className="text-center text-[10px] text-[#2e3f68] pb-2 uppercase tracking-widest">
          Tekan ENTER atau klik SIMPAN — beep konfirmasi akan berbunyi
        </p>
      </div>
    </div>
  );
}
