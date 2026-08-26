# Spec: Scan Page Redesign — Gunze Material Tracking

**Date:** 2026-08-26
**Author:** GaleAdi + Claude
**Status:** Approved

---

## 1. Overview & Goal

Meredesain halaman `/scan` agar:
1. **Konsisten secara visual** dengan seluruh aplikasi (light theme, navy + golden accent)
2. **Alur lebih jelas** — operator tahu persis apa yang sedang terjadi
3. **Konfirmasi sebelum simpan** — operator tidak takut salah scan
4. **Fokus pada scan** — UI bersih, tidak ada elemen yang mengganggu

---

## 2. Theme & Colors

Menggunakan token yang sudah ada di `globals.css` — tidak ada custom dark theme lagi:

```
Background   : #f4f5f7
Surface/Card : #ffffff
Primary      : #1a3a5c
Accent       : #e8a020
Text         : #1f2937
Text muted   : #6b7280
Border       : #e2e5ea
Success      : #16a34a
Error        : #dc2626
```

Hapus seluruh custom CSS variable untuk scan page (`--scan-*`) dari `globals.css`.

---

## 3. Layout

### Page Structure
```
┌──────────────────────────────────────┐
│  HEADER (navy solid #1a3a5c)         │  ← konsisten dengan nav landing
│  [Logo] Scan Material   [badge 000] │  ← counter badge kecil, golden
├──────────────────────────────────────┤
│  DIVISI TABS (horizontal)            │  ← Twisting / Dyeing / Winding /
│  [Twisting] [Dyeing] [Winding] ...  │    Inspeksi / Gudang
├──────────────────────────────────────┤
│  FORM CARD (white, shadow, centered) │
│  Max-width: 600px                    │
│  ┌────────────────────────────────┐  │
│  │  Status dropdown                │  │  ← MASUK / KELUAR
│  │  Barcode input (besar, fokus)  │  │  ← auto-focus on load
│  │  [+] Tambah Catatan (collapse)  │  │  ← default hidden
│  │  [    KONFIRMASI →    ]         │  │  ← golden accent, disabled if empty
│  └────────────────────────────────┘  │
├──────────────────────────────────────┤
│  [▼ Lihat Riwayat Scan (n)]          │  ← default collapsed
└──────────────────────────────────────┘
```

---

## 4. Components

### 4.1 Header
- Background: solid `#1a3a5c`
- Text: putih
- Left: logo SVG barcode + judul "Scan Material" (bold)
- Right: scan counter badge — `bg-[#e8a020]` golden, angka putih, kecil (px-2.5 py-1), border-radius rounded-full
- Tidak ada LED indicator, tidak ada scan-line animation

### 4.2 Divisi Tabs
- Container: horizontal scrollable, gap-2
- Tab aktif: `bg-[#1a3a5c] text-white px-4 py-2 rounded-lg text-sm font-semibold`
- Tab non-aktif: `bg-white text-[#1a3a5c] border border-[#e2e5ea] px-4 py-2 rounded-lg text-sm font-semibold hover:bg-gray-50`
- Tidak ada animasi, tidak ada border accent per divisi
- Tidak ada icon SVG per divisi di tab (opsional: bisa pakai icon kecil kalau space cukup)

### 4.3 Form Card
- Background: white
- Border-radius: `rounded-xl`
- Shadow: `shadow-md`
- Padding: `p-6`
- Max-width: `600px`, centered dengan `mx-auto`
- Tidak ada top accent strip

### 4.4 Status Dropdown
- Label: "Status Scan"
- Pilihan utama (visible):
  - **MASUK** (default saat divisi non-GUDANG)
  - **KELUAR**
- **SELESAI** auto-set saat divisi = GUDANG (dropdown disabled/locked)
- Hapus dari pilihan utama: REJECT, RETURN, HOLD
- Jika operator butuh REJECT/RETURN/HOLD: tambahkan link kecil "Pilihan lain ▼" di bawah dropdown yang expand collapsible section bertingkat

### 4.5 Barcode Input
- Tinggi: `h-14` (~56px)
- Full width
- Placeholder: **"Pindai barcode di sini, atau ketik manual"**
- Font: monospace, tracking-wide
- Border: `border border-[#e2e5ea]`, focus `border-[#1a3a5c] ring-2 ring-[#1a3a5c]/20`
- `autoFocus` on page load
- Auto-clear setelah scan sukses
- Tidak ada animasi scan-line, tidak ada SVG watermark

### 4.6 Catatan (Collapsible)
- Default state: collapsed — hanya ada link/button kecil `text-[#1a3a5c] text-sm font-medium`
- Text link: "[+] Tambah Catatan"
- Expanded state: textarea 3 baris (`rows={3}`), placeholder: "Contoh: Warna sesuai standar, ada defect minor..."
- Jika textarea dikosongkan, collapse otomatis saat sukses

### 4.7 Tombol Konfirmasi
- Style: `btn-accent` class — `bg-[#e8a020] text-white px-6 py-3 rounded-lg font-semibold`
- Text: **"KONFIRMASI"** dengan panah `→` atau ikon check
- Disabled state: jika barcode input kosong → `opacity-50 cursor-not-allowed`
- **Tidak langsung submit** — trigger modal konfirmasi

### 4.8 Modal Konfirmasi
- Overlay: `bg-black/40 backdrop-blur-sm`
- Modal card: white, rounded-xl, shadow-xl, max-width `400px`, centered
- Header: "Konfirmasi Scan" (bold, navy)
- Body — ringkasan data scan:
  ```
  Barcode  : GUNZE-2026-00001
  Divisi   : TWISTING
  Status   : MASUK
  Catatan  : (tampilkan jika ada, "-"" jika kosong)
  ```
- Footer:
  - "BATAL" — `border border-[#e2e5ea] text-[#1a3a5c] px-4 py-2 rounded-lg hover:bg-gray-50`
  - "KONFIRMASI" — `bg-[#e8a020] text-white px-4 py-2 rounded-lg font-semibold hover:bg-[#d4920e]`
- Tombol "KONFIRMASI" di modal → actual submit ke API + beep audio

### 4.9 Scan Log / Riwayat
- Default state: collapsed — button `text-[#1a3a5c] text-sm font-medium`
- Text: "▼ Lihat Riwayat Scan ({n})"
- Expanded: list maksimal **5 item terbaru** (bukan semua)
- Setiap row:
  - `bg-gray-50 rounded-lg p-3 flex items-center justify-between gap-3`
  - Left: barcode (monospace bold) + nama material (muted)
  - Right: status badge + waktu (muted)
- Tidak ada animasi slide-in
- Tombol refresh: opsional, kecil di header section

---

## 5. Audio Feedback

- Audio beep sudah ada di kode (class `AudioBeep`)
- Trigger dipindahkan: berbunyi SAAT tombol "KONFIRMASI" di modal diklik (submit berhasil)
- `success()` → beep 880Hz + 1100Hz
- `error()` → beep 330Hz + 260Hz (jika API error)
- `networkError()` → beep 200Hz (jika fetch gagal)

---

## 6. State Management

Komponen `ScanPage` (client component):
- `divisi`: string — state lokal
- `barcode`: string — state lokal
- `status`: string — state lokal, default "MASUK", auto "SELESAI" saat GUDANG
- `catatan`: string — state lokal, default ""
- `recent`: RecentScan[] — dari `/api/scan/recent?divisi=X`
- `success`: SuccessPayload | null — feedback after submit
- `error`: string | null
- `warning`: string | null
- `canUndo`: { id, timestamp } | null
- `logExpanded`: boolean — visibility state riwayat scan
- `catatanExpanded`: boolean — visibility state textarea catatan
- `showModal`: boolean — visibility state modal konfirmasi

---

## 7. API Contract (Existing — No Change)

### POST `/api/tracking`
Request:
```json
{ "barcode": "GUNZE-2026-00001", "divisi": "TWISTING", "status": "MASUK", "catatan": "..." }
```
Response:
```json
{ "data": { "id": "...", "barcode": "..." }, "material": { "nama_material": "..." }, "is_warning": false }
```

### GET `/api/scan/recent?divisi=TWISTING`
Response:
```json
{ "data": [{ "id": "...", "divisi": "...", "status": "...", "timestamp": "...", "material": { "barcode": "...", "nama_material": "..." }}]}
```

---

## 8. Scope

### Termasuk
- Redesain UI `/scan` — tema, layout, komponen
- Modal konfirmasi sebelum submit
- Catatan collapsible
- Scan log collapsible + max 5 item
- Audio beep trigger pada submit konfirmasi

### Tidak Termasuk
- Perubahan API endpoint
- Perubahan di halaman lain
- Auth / proteksi endpoint
- Fitur baru di luar scan page

---

## 9. File yang Diedit

- `src/app/scan/page.tsx` — rewrite penuh
- `src/app/globals.css` — hapus custom `:root[data-scan]` variable block
