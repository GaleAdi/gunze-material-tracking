# Scan Page Redesign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Merombak halaman `/scan` menjadi light theme konsisten dengan seluruh aplikasi, alur lebih bersih, modal konfirmasi sebelum simpan.

**Architecture:** Rewrite komponen React di `src/app/scan/page.tsx` dengan light theme (navy + golden), hapus dark theme CSS, collapse/expand pattern untuk catatan dan riwayat scan, modal konfirmasi sebelum submit.

**Tech Stack:** Next.js 14, React, Tailwind CSS, TypeScript

---

## Global Constraints

- Background: `#f4f5f7`, Surface: `#ffffff`
- Primary: `#1a3a5c`, Accent: `#e8a020`
- Gunakan class `btn-accent` dari `globals.css` untuk tombol utama
- Audio beep trigger saat modal "KONFIRMASI" diklik (bukan saat scan input)
- Max 5 item di riwayat scan
- Hapus seluruh custom `:root[data-scan]` CSS variable

---

## File Structure

| File | Action |
|---|---|
| `src/app/globals.css` | Modify — hapus `:root[data-scan]` block |
| `src/app/scan/page.tsx` | Rewrite — komponen scan baru |

---

## Task 1: Hapus Dark Theme CSS dari globals.css

**Files:**
- Modify: `src/app/globals.css:6-31`

**Interfaces:**
- Consumes: file `globals.css` existing content
- Produces: globals.css tanpa `:root[data-scan]` block

---

- [ ] **Step 1: Baca globals.css untuk konfirmasi baris `:root[data-scan]`**

Buka `src/app/globals.css`, catat baris mulai dan akhir dari block `:root[data-scan]` (baris 16–31).

---

- [ ] **Step 2: Hapus block `:root[data-scan]`**

Hapus seluruh block berikut dari `globals.css`:

```css
/* Scan page — dark industrial */
:root[data-scan] {
  --scan-bg: #131c2e;
  --scan-surface: #1a2540;
  --scan-surface-alt: #243150;
  --scan-border: #2e3f68;
  --scan-text: #dce5f0;
  --scan-text-muted: #8da4c8;
  --scan-text-dim: #5b73a8;
  --scan-navy: #1a3a5c;
  --scan-accent: #f59e0b;
  --scan-accent-glow: #fbbf24;
  --scan-success: #22c55e;
  --scan-error: #ef4444;
  --scan-blue: #3b82f6;
}
```

Hapus juga comment `/* Industrial dark tokens (used by /scan) */` di baris 5.

---

- [ ] **Step 3: Verifikasi globals.css valid**

Buka `globals.css` — pastikan hanya `:root` standard yang tersisa, tidak ada `:root[data-scan]`.

---

- [ ] **Step 4: Commit**

```bash
git add src/app/globals.css
git commit -m "refactor(scan): remove dark theme CSS variables — consistent with app theme"
```

---

## Task 2: Rewrite Komponen ScanPage

**Files:**
- Rewrite: `src/app/scan/page.tsx` — seluruh isi file

**Interfaces:**
- Consumes: API `/api/tracking` (POST) dan `/api/scan/recent` (GET), audio beep class yang sudah ada
- Produces: komponen React `ScanPage` dengan state: `divisi`, `barcode`, `status`, `catatan`, `recent`, `success`, `error`, `warning`, `canUndo`, `logExpanded`, `catatanExpanded`, `showModal`

---

### 2a. Setup & Types

- [ ] **Step 1: Tulis import dan interfaces**

```tsx
"use client";

import { useState, useRef, useEffect, FormEvent, useCallback } from "react";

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
```

---

### 2b. Audio Engine (keep existing, no change)

- [ ] **Step 2: Salin class AudioBeep yang sudah ada**

Ambil seluruh class `AudioBeep` dan instance `audio` dari kode lama (baris 28–71). Tidak ada perubahan.

---

### 2c. Helper functions

- [ ] **Step 3: Tulis helper formatJam dan formatTanggal**

```tsx
function formatJam(dateStr: string): string {
  return new Date(dateStr).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatTanggal(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}
```

---

### 2d. Status & Divisi config

- [ ] **Step 4: Tulis konfigurasi DIVISI_OPTIONS dan STATUS_OPTIONS**

DIVISI_OPTIONS array (5 item): TWISTING, DYEING, WINDING, INSPEKSI, GUDANG — dengan `value`, `label`, color class Tailwind. Tidak ada icon SVG, tidak ada custom color. Cukup label text + Tailwind color class.

STATUS_OPTIONS array:
- `{ value: "MASUK", label: "Masuk" }`
- `{ value: "KELUAR", label: "Keluar" }`
- `{ value: "SELESAI", label: "Selesai" }`
- `{ value: "REJECT", label: "Reject" }`
- `{ value: "RETURN", label: "Return" }`
- `{ value: "HOLD", label: "Hold" }`

---

### 2e. Modal Konfirmasi component

- [ ] **Step 5: Buat sub-component ConfirmModal**

```tsx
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
```

---

### 2f. Main component state & fetch

- [ ] **Step 6: Tulis useState declarations**

```tsx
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
  const [logExpanded, setLogExpanded] = useState(false);
  const [catatanExpanded, setCatatanExpanded] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const barcodeRef = useRef<HTMLInputElement>(null);
```

---

- [ ] **Step 7: Tulis useEffect — auto-focus, fetch recent, GUDANG auto-status**

```tsx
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
```

---

- [ ] **Step 8: Tulis handler handleConfirm dan handleSubmit**

`handleSubmit` — trigger modal (bukan submit langsung):

```tsx
function handleSubmit(e: FormEvent) {
  e.preventDefault();
  const trimmed = barcode.trim();
  if (!trimmed) return;
  setShowModal(true);
}
```

`handleConfirm` — submit ke API, dipanggil dari modal:

```tsx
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
```

`handleUndo` — tetap sama dengan kode lama (tidak diubah alurnya):

```tsx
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
```

---

- [ ] **Step 9: Tulis JSX return — Header**

```tsx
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
        </div>
        {/* Counter badge */}
        <div className="bg-[#e8a020] text-white text-xs font-bold px-2.5 py-1 rounded-full">
          {String(recent.length).padStart(3, "0")}
        </div>
      </div>
    </header>

    {/* Page body */}
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
```

---

- [ ] **Step 10: Tulis JSX — Divisi Tabs**

```tsx
{/* Divisi Tabs */}
<div className="flex gap-2 overflow-x-auto pb-1">
  {DIVISI_OPTIONS.map((opt) => (
    <button
      key={opt.value}
      onClick={() => setDivisi(opt.value)}
      className={`px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap flex-shrink-0 transition-colors
        ${divisi === opt.value
          ? "bg-[#1a3a5c] text-white"
          : "bg-white text-[#1a3a5c] border border-[#e2e5ea] hover:bg-gray-50"
        }`}
    >
      {opt.label}
    </button>
  ))}
</div>
```

---

- [ ] **Step 11: Tulis JSX — Form Card**

```tsx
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
      {catatan === "" && (
        <button
          onClick={() => setCatatanExpanded(false)}
          className="text-xs text-gray-400 hover:text-gray-600 mt-1 transition-colors"
        >
          Tutup
        </button>
      )}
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
```

---

- [ ] **Step 12: Tulis JSX — Feedback banners (success, warning, error, undo)**

```tsx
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
    ↩ Undo Scan Terakhir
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
```

---

- [ ] **Step 13: Tulis JSX — Riwayat Scan (collapsed)**

```tsx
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
```

---

- [ ] **Step 14: Tulis JSX — Modal + closing tags**

```tsx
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
)

{/* Close page body */}
    </div>
  </div>
);
```

---

- [ ] **Step 15: Verify component is complete**

Pastikan:
- `export default function ScanPage` menutup dengan `}` yang tepat
- Semua JSX tags tertutup (`<></>`, `<div>`, `<button>`, dll.)
- Tidak ada reference ke CSS class dark theme (`#131c2e`, `#1a2540`, `#f59e0b` untuk styling — golden `#e8a020` tetap boleh)

---

- [ ] **Step 16: Commit**

```bash
git add src/app/scan/page.tsx
git commit -m "feat(scan): redesign scan page — light theme, modal confirm, collapsible sections"
```

---

## Task 3: Local Verification

**Files:**
- Modify: `src/app/scan/page.tsx`

---

- [ ] **Step 1: Jalankan dev server**

```bash
npm run dev
```

Buka `http://localhost:3000/scan` di browser.

---

- [ ] **Step 2: Verifikasi visual — light theme**

- Background halaman: `#f4f5f7` (abu-abu terang) ✅
- Header: navy `#1a3a5c` solid, text putih ✅
- Tombol konfirmasi: golden `#e8a020` ✅
- Tidak ada background gelap `#131c2e` atau `#1a2540` ✅
- Tidak ada scan-line animation amber ✅
- Tidak ada LED indicator ✅

---

- [ ] **Step 3: Verifikasi alur — modal konfirmasi**

1. Pilih divisi (Twisting)
2. Ketik barcode test: `GUNZE-2026-00001`
3. Pilih status: MASUK
4. Klik "KONFIRMASI" → modal muncul dengan ringkasan data ✅
5. Klik "Batal" → modal hilang, input tetap ✅
6. Klik "KONFIRMASI" lagi → modal muncul → klik "Konfirmasi" → data tersimpan, input bersih ✅

---

- [ ] **Step 4: Verifikasi collapsible — catatan**

1. Default: "Tambah Catatan" link terlihat ✅
2. Klik "Tambah Catatan" → textarea muncul ✅
3. Kosongkan textarea → "Tutup" link muncul ✅
4. Klik "Tutup" → textarea hilang ✅

---

- [ ] **Step 5: Verifikasi collapsible — riwayat scan**

1. Default: "Riwayat Scan ▼ (0)" collapsed ✅
2. Klik expand → list riwayat muncul ✅
3. Maks 5 item terlihat ✅

---

- [ ] **Step 6: Verifikasi audio beep**

Scan material valid → beep sukses berbunyi ✅
(Jika tidak bunyi, cek console browser untuk error; kemungkinan browser autoplay policy)

---

- [ ] **Step 7: Test semua 5 divisi**

Klik tab divisi satu per satu → header counter update, form status berubah sesuai aturan GUDANG ✅

---

- [ ] **Step 8: Commit final**

```bash
git add .
git commit -m "feat(scan): verify light theme redesign, modal confirm, collapsible sections"
```
