# Handover Documentation — PT Gunze Indonesia Material Tracking System

## Overview

Sistem pelacakan material berbasis QR code untuk 5 divisi produksi PT Gunze Indonesia.
Dikembangkan sebagai **working prototype** yang siap untuk ditindaklanjuti oleh tim IT.

**Tech Stack:** Next.js 14, Prisma ORM, PostgreSQL (Neon), Tailwind CSS, iron-session

---

## Yang Sudah Selesai

### Authentication & Security
- [x] Login / logout admin dengan bcrypt password hashing
- [x] Session management via iron-session (httpOnly cookie, 24h expiry)
- [x] Middleware proteksi route `/admin/*`
- [x] `SESSION_SECRET` wajib ada di environment (throw error jika kosong)

### Core Features
- [x] Registrasi material baru + generate QR code (format: `GUNZE-YYYY-NNNNN`)
- [x] Halaman scan per divisi untuk operator (USB HID barcode scanner)
- [x] Riwayat tracking per material dan per divisi
- [x] Katalog produk dengan upload gambar
- [x] Dashboard admin

### Database
- [x] Prisma schema dengan 4 model: `Material`, `TrackingHistory`, `Product`, `AdminUser`
- [x] Migration sudah berjalan, seed data tersedia
- [x] Format barcode sudah di-hardcode `GUNZE-YYYY-NNNNN`

---

## Yang Perlu Dilengkapi oleh Tim IT

### Wajib Sebelum Go-Live

#### 1. Ganti Password Admin Default
```
Username : admin
Password : admin123
```
Password ini **WAJIB diganti** sebelum sistem di-expose ke production. Gunakan:
```sql
UPDATE "AdminUser"
SET password_hash = '<bcrypt_hash_baru>'
WHERE username = 'admin';
```

#### 2. Tambahkan Auth di API Tracking
Endpoint `/api/tracking` dan `/api/scan/recent` saat ini **tidak terproteksi**. Operator scan di factory floor sebaiknya:
- Mendapat session cookie khusus operator (bukan admin)
- Atau dibatasi berdasarkan IP address internal factory

#### 3. Cloud Storage untuk Upload
API `/api/upload` saat ini menyimpan file ke `public/uploads/` (local disk). Ini **tidak work di Vercel** karena filesystem bersifat ephemeral. Implementasikan salah satu:
- **Vercel Blob** — https://vercel.com/docs/storage/vercel-blob
- **Cloudinary** — https://cloudinary.com
- **AWS S3** — dengan presigned URL

TODO comment sudah ada di `src/app/api/upload/route.ts:6-10`.

### Scan Page Authentication (WAJIB sebelum go-live)
Halaman `/scan` sekarang dilindungi dengan PIN per divisi. Setiap divisi punya PIN 4-6 digit yang dibaca dari environment variable:

| Divisi | Env Variable |
|---|---|
| TWISTING | `PIN_TWISTING` |
| DYEING | `PIN_DYEING` |
| WINDING | `PIN_WINDING` |
| INSPEKSI | `PIN_INSPEKSI` |
| GUDANG | `PIN_GUDANG` |

Untuk menambahkan PIN baru:
1. Set environment variable di Vercel Dashboard → Settings → Environment Variables
2. Jangan gunakan PIN default (1111, 2222, dll) di production

#### Validasi Urutan Divisi
Tidak ada enforcement bahwa material harus melewati divisi secara berurutan:
```
TWISTING → DYEING → WINDING → INSPEKSI → GUDANG
```
IT bisa tambahkan validasi di `/api/tracking` POST berdasarkan `status_terakhir` dan `divisi_terakhir` material.

---

### Opsional (Enhancement)

| Fitur | Catatan |
|---|---|
| Fitur undo/correction scan | Jika operator salah scan, tidak ada cara revert |
| Enforce `SELESAI` hanya untuk divisi `GUDANG` | Saat ini status bisa dipilih bebas di UI |
| Notifikasi / alert real-time | Operator supervisor butuh notifikasi saat material bermasalah |
| Export laporan tracking | Download data tracking ke Excel/CSV |
| User management |multi-admin dengan role berbeda (admin vs operator) |

---

## Catatan Teknis

### Environment Variables yang Dibutuhkan

| Variable | Wajib | Catatan |
|---|---|---|
| `DATABASE_URL` | ✅ | PostgreSQL connection string (Neon/Supabase) |
| `SESSION_SECRET` | ✅ | Minimal 32 karakter. Generate: `openssl rand -base64 32` |
| `PIN_TWISTING` | ✅ | PIN 4-6 digit untuk divisi TWISTING |
| `PIN_DYEING` | ✅ | PIN 4-6 digit untuk divisi DYEING |
| `PIN_WINDING` | ✅ | PIN 4-6 digit untuk divisi WINDING |
| `PIN_INSPEKSI` | ✅ | PIN 4-6 digit untuk divisi INSPEKSI |
| `PIN_GUDANG` | ✅ | PIN 4-6 digit untuk divisi GUDANG |

### 5 Divisi Produksi
```
TWISTING → DYEING → WINDING → INSPEKSI → GUDANG
```

### Struktur Database (Prisma Schema)
- **Material** — master data material (barcode, nama, jenis, status_terakhir)
- **TrackingHistory** — riwayat pergerakan (material_id, divisi, status, catatan, timestamp)
- **Product** — katalog produk
- **AdminUser** — akun admin

### Deploy ke Vercel
1. Push ke GitHub repo
2. Connect repo ke Vercel
3. Tambahkan environment variable: `DATABASE_URL`, `SESSION_SECRET`
4. Jalankan `npx prisma migrate deploy` ke database production
5. Jalankan `npm run db:seed` sekali untuk akun admin default

---

## Kontak Developer

Jika ada pertanyaan teknis tentang struktur codebase atau keputusan desain yang dibuat:

> Rancang dan kembangkan prototype ini — handover ke Tim IT PT Gunze Indonesia
> Dokumentasi ini dibuat sebagai lampiran交接 (handshake) antara developer prototype dengan tim IT yang akan men-deploy dan maintenance sistem ini ke production.
