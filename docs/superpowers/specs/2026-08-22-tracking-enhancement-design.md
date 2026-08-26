# Tracking System Enhancement — Design Spec
**Tanggal:** 2026-08-22
**Status:** Approved for Implementation

---

## Ringkasan

Menambahkan fitur tracking system untuk memenuhi gap kritis yang ditemukan saat handover:
1. Validasi urutan divisi (warning mode)
2. Undo/koreksi scan (operator + admin)
3. Dashboard tracking manager (full analytics)
4. Export CSV dengan filter
5. Status REJECT / RETURN / HOLD + resolve workflow
6. Auto-complete SELESAI di GUDANG

---

## 1. Validasi Urutan Divisi (Warning Mode)

### Aturan Urutan
```
TWISTING → DYEING → WINDING → INSPEKSI → GUDANG
```

### Logic API — `POST /api/tracking`
```
 Cek material.divisi_terakhir (jika null → boleh scan di TWISTING saja)
 Cek divisi yang dipilih:
   - Jika sesuai urutan dari divisi_terakhir → proceed normal
   - Jika tidak sesuai urutan → proceed tapi set is_warning: true
   - Jika REJECT/RETURN/HOLD → selalu boleh (bypass urutan)
```

### Response API
```json
{
  "success": true,
  "is_warning": true,
  "warning_message": "Material terakhir di DYEING. Divisi berikutnya seharusnya WINDING, bukan INSPEKSI.",
  "data": { ... }
}
```

### UI — Halaman Scan
- Warning banner warna kuning tampil di atas success/error banner
- Isi warning_message dari API
- Scan tetap tercatat (tidak ditolak)

### UI — Halaman Lacak Material
- Entry dengan `is_warning: true` ditandai dengan icon triangle kuning
- Tooltip menampilkan warning_message saat hover

---

## 2. Undo / Koreksi Scan

### Endpoint — `POST /api/tracking/undo`
**Request:**
```json
{ "tracking_entry_id": "uuid" }
```

### Aturan Izin
| Kondisi | Siapa Boleh |
|---|---|
| Scan < 5 menit, terminal sama, operator sendiri | Operator |
| Scan > 5 menit, atau terminal berbeda, atau operator lain | Admin/Supervisor |

### Logic
```
1. Cek apakah entry exists dan belum di-undo
2. Cek izin (operator vs admin berdasarkan rules di atas)
3. Ambil entry sebelumnya (tracking history terbaru sebelum entry ini)
4. Transaction:
   a. Update entry ini: status → "UNDONE", is_undone: true, undone_by, undone_at
   b. Jika ada entry sebelumnya → update material: status_terakhir, divisi_terakhir ke entry sebelumnya
   c. Jika tidak ada entry sebelumnya → set status_terakhir & divisi_terakhir ke null
```

### UI — Halaman Scan
- Tombol "Undo Scan Terakhir" tampil di success banner, hanya jika:
  - Scan terakhir < 5 menit yang lalu
  - Operator di terminal yang sama
- Admin bisa undo dari halaman lacak material (tombol di setiap entry)

### UI — Halaman Lacak Material
- Entry dengan `is_undone: true` tampil dengan:
  - Badge "UNDONE" warna abu-abu
  - Text strikethrough
  - Tooltip: "Di-undo oleh [user] pada [timestamp]"
- Tombol undo hanya muncul untuk admin (bukan operator biasa)

---

## 3. Status REJECT / RETURN / HOLD

### Nilai Enum Baru
```typescript
const VALID_STATUS = ["MASUK", "KELUAR", "SELESAI", "REJECT", "RETURN", "HOLD"] as const;
```

### Perbedaan dari MASUK/KELUAR/SELESAI
| Aspek | MASUK/KELUAR/SELESAI | REJECT/RETURN/HOLD |
|---|---|---|
| Validasi urutan | Ya | Tidak (bisa di divisi manapun) |
| Bottleneck alert | Ya (jika > 3 hari) | Ya (selalu tampil di alert) |
| Bisa lanjut scan | Ya | Tidak (sampai di-resolve) |

### UI — Halaman Scan
- REJECT, RETURN, HOLD muncul di dropdown status (setelah SELESAI)
- Badge warna sesuai:
  - REJECT → merah
  - RETURN → orange
  - HOLD → kuning
- Kolom catatan wajib diisi untuk REJECT/RETURN (minimum 5 karakter)

### UI — Halaman Lacak Material
- Material dengan status REJECT/RETURN/HOLD di-divisi manapun:
  - Header summary card berubah warna (merah/orange/kuning)
  - Badge besar "⚠ [STATUS]" di header

---

## 4. Resolve Workflow

### Endpoint — `POST /api/tracking/resolve`
**Request:**
```json
{
  "material_id": "uuid",
  "mode": "NORMAL" | "MANUAL",
  "target_divisi": "DYEING"  // hanya jika mode MANUAL
}
```

### Logic
```
1. Cek material.status_terakhir ∈ [REJECT, RETURN, HOLD]
2. Jika mode NORMAL:
   - Cari divisi berikutnya dari DIVISI_ORDER berdasarkan current divisi
   - Jika sudah GUDANG → tetap GUDANG
3. Jika mode MANUAL:
   - Gunakan target_divisi dari request
4. Transaction:
   a. Create tracking entry: status → "RESOLVED", resolved_from, resolved_by, resolved_at
   b. Update material: status_terakhir → "MASUK", divisi_terakhir → target_divisi
```

### UI — Halaman Resolve (`/admin/resolve`)
- List semua material dengan status REJECT/RETURN/HOLD
- Filter: divisi, status, tanggal
- Per material: barcode, nama, divisi saat ini, lama ter-block, alasan (dari catatan)
- Aksi: tombol "Resolve" → modal dengan:
  - Radio: "Ikuti urutan normal" (default, pre-select divisi berikutnya)
  - Radio: "Pilih manual" + dropdown divisi
  - Tombol: "Batal" / "Resolve"

### Izin
Admin dan supervisor (akun admin yang sama) boleh resolve.

---

## 5. Dashboard Tracking Manager

### Halaman — `/admin/dashboard/tracking`

### Overview Section
- **Total Material** — jumlah keseluruhan di database
- **Per Divisi** — cards atau stacked bar chart (TWISTING: X, DYEING: Y, dst)
- **Per Status** — cards atau donut chart (MASUK/KELUAR/SELESAI/REJECT/RETURN/HOLD)
- **Material Terbaru** — list 20 scan terakhir dengan timestamp

### Bottleneck Section
- Material dengan `status_terakhir ∉ [REJECT, RETURN, HOLD]` yang **stuck > 3 hari** di satu divisi
- Stuck = divisi_terakhir tidak berubah selama > 3 hari
- Tampilkan: barcode, nama, divisi, lama stuck, catatan terakhir
- Badge warning kuning

### Trend Chart
- Line chart tracking volume per hari (7 hari terakhir)
- Filter per divisi (tab atau dropdown)
- Sumbu X: tanggal, Sumbu Y: jumlah scan

### Avg Time Per Divisi
- Horizontal bar chart
- Setiap bar = rata-rata dwell time (jam) di divisi tersebut
- Dihitung dari rata-rata `(timestamp_keluar - timestamp_masuk)` per divisi

---

## 6. Export CSV

### Endpoint — `GET /api/tracking/export`
**Query params:**
```
?from=YYYY-MM-DD        // opsional, default 30 hari lalu
&to=YYYY-MM-DD          // opsional, default hari ini
&divisi=TWISTING        // opsional, semua jika kosong
&status=MASUK           // opsional, semua jika kosong
```

### Response
- `Content-Type: text/csv`
- `Content-Disposition: attachment; filename="tracking-export-YYYY-MM-DD.csv"`

### Headers CSV
```
barcode, nama_material, divisi, status, catatan, timestamp, is_warning, is_undone, undone_at, resolved_from
```

### UI
- Tombol "Export CSV" di halaman `/admin/dashboard/tracking`
- Inline form: tanggal dari–sampai, dropdown divisi, dropdown status
- Langsung download file .csv

---

## 7. Auto-Complete di GUDANG

### Logic — Halaman Scan
```typescript
// Jika divisi === "GUDANG":
// - Dropdown status: hanya SELESAI (MASUK dan KELUAR disabled)
// - Tombol submit: "SIMPAN — SELESAI"
// - Badge: "Material siap distribusi"
```

### API
- Status harus SELESAI jika divisi GUDANG (validasi di backend)

---

## Schema Perubahan

### TrackingHistory — field baru
```prisma
model TrackingHistory {
  // ... existing fields ...

  is_warning    Boolean  @default(false)
  warning_message String?
  is_undone     Boolean  @default(false)
  undone_by     String?
  undone_at     DateTime?
}
```

### Material — field baru
```prisma
model Material {
  // ... existing fields ...

  // tambahkan computed fields jika perlu untuk bottleneck query
  // (divisi_terakhir dan status_terakhir sudah ada)
}
```

---

## File yang Berubah

| File | Perubahan |
|---|---|
| `prisma/schema.prisma` | Tambah field is_warning, warning_message, is_undone, undone_by, undone_at |
| `src/app/api/tracking/route.ts` | Warning logic, GUDANG auto-SELESAI, reject/return/hold validation |
| `src/app/api/tracking/undo/route.ts` | Endpoint baru untuk undo |
| `src/app/api/tracking/resolve/route.ts` | Endpoint baru untuk resolve |
| `src/app/api/tracking/export/route.ts` | Endpoint baru untuk export CSV |
| `src/app/scan/page.tsx` | Warning banner, undo button, GUDANG auto-complete, REJECT/RETURN/HOLD |
| `src/app/lacak-material/page.tsx` | Warning icon, UNDONE badge, blocked material styling |
| `src/app/admin/dashboard/page.tsx` | Tambah link ke tracking dashboard |
| `src/app/admin/tracking/page.tsx` | Halaman baru: dashboard tracking manager |
| `src/app/admin/resolve/page.tsx` | Halaman baru: list & resolve blocked material |

---

## Priority Implementasi

1. **Phase 1 — Critical**
   - Schema migration (field baru TrackingHistory)
   - Validasi urutan divisi + warning
   - Auto-complete SELESAI di GUDANG
   - REJECT/RETURN/HOLD status

2. **Phase 2 — High**
   - Undo scan (operator + admin)
   - Resolve workflow + halaman resolve

3. **Phase 3 — Medium**
   - Dashboard tracking manager (overview + bottleneck + chart)
   - Export CSV

4. **Phase 4 — Low**
   - Trend chart + avg time per divisi

---

## Spec Self-Review

- [x] Semua placeholder/TBD sudah terisi
- [x] Tidak ada kontradiksi antar section
- [x] Scope fokus untuk satu implementation plan
- [x] Setiap requirement tidak ambigu
