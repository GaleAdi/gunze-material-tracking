# Spec: PIN-per-Divisi Authentication untuk Halaman Scan

**Date:** 2026-08-26
**Author:** GaleAdi + Claude
**Status:** Approved

---

## 1. Overview & Goal

Mengamankan halaman `/scan` agar hanya operator dengan PIN valid yang bisa mengakses. Mencegah orang luar / pihak tidak bertanggung jawab membuka halaman scan dan submit barcode palsu yang mengacaukan data tracking.

**Konteks:** Setiap PC divisi fixed di lokasi produksi (PC Twisting di area Twisting, dst). Operator login PIN per divisi di awal shift.

---

## 2. Arsitektur Authentication

### PIN-per-Divisi

| Divisi | Environment Variable | Contoh PIN |
|---|---|---|
| TWISTING | `PIN_TWISTING` | `1111` |
| DYEING | `PIN_DYEING` | `2222` |
| WINDING | `PIN_WINDING` | `3333` |
| INSPEKSI | `PIN_INSPEKSI` | `4444` |
| GUDANG | `PIN_GUDANG` | `5555` |

PIN dibaca dari `process.env` saat runtime — tidak di-hardcode.

### Session

Menggunakan `iron-session` yang sudah ada di project (sama dengan admin session):
- Cookie name: `scan_session`
- Masa berlaku: **8 jam** (satu shift kerja)
- Data session: `{ isLoggedIn: true, divisi: "TWISTING", pin: "1111" }`

### Route Flow

```
/scan
  → redirect → /scan/login (jika belum ada session)
  → /scan (form scan aktif, jika session valid)

/scan/login
  → POST (PIN benar) → redirect → /scan
  → POST (PIN salah) → error "PIN tidak valid"

/scan?logout=true
  → hapus session → redirect → /scan/login
```

---

## 3. Halaman Login PIN (`/scan/login`)

### UI

```
┌──────────────────────────────────┐
│  [Logo] Scan Material            │  ← header navy yang sama
├──────────────────────────────────┤
│                                  │
│  ┌──────────────────────────┐   │
│  │  Pilih Divisi            │   │  ← dropdown
│  │  [TWISTING        ▼]    │   │
│  └──────────────────────────┘   │
│                                  │
│  ┌──────────────────────────┐   │
│  │  Masukkan PIN           │   │  ← input password, 4-6 digit
│  │  [••••]                 │   │
│  └──────────────────────────┘   │
│                                  │
│  [    MASUK →    ]              │  ← tombol golden
│                                  │
│  [error message jika salah]     │
│                                  │
└──────────────────────────────────┘
```

### Component: ScanLoginPage

- Dropdown pilih divisi (5 opsi)
- Input PIN: `type="password"`, `maxLength={6}`, `inputMode="numeric"`, auto-focus
- Tombol "MASUK": disabled jika PIN atau divisi kosong
- Error message jika PIN salah

### API: POST `/api/scan/login`

Request:
```json
{ "divisi": "TWISTING", "pin": "1111" }
```

Response sukses:
```json
{ "success": true, "divisi": "TWISTING" }
```

Response gagal:
```json
{ "error": "PIN tidak valid untuk divisi ini." }
```

### Validasi di Server

1. Cek `process.env[`PIN_${divisi}`]` ada
2. Bandingkan `pin === process.env[`PIN_${divisi}`]`
3. Jika cocok → buat session, redirect ke `/scan`
4. Jika tidak → return 401

---

## 4. Proteksi Halaman Scan (`/scan`)

### ScanPage — Tambah Session Check

Komponen `ScanPage` (yang sudah ada) tidak berubah secara visual. Yang berubah:

- `useEffect` di `ScanPage` → fetch `/api/scan/me` untuk verifikasi session masih aktif
- Jika `/api/scan/me` return 401 → redirect ke `/scan/login`
- Tidak perlu fetch ulang setiap load — cukup sekali saat mount

### Logout Button

Tambahkan tombol logout kecil di header scan page:
- Text: "Logout" atau ikon exit
- Klik → `POST /api/scan/logout` → hapus session → redirect `/scan/login`

---

## 5. Proteksi API

### Middleware Update

Tambahkan route `/scan/` (beserta `/scan/api/...` jika ada) ke middleware.

```typescript
// src/middleware.ts — tambahkan
if (pathname.startsWith("/scan")) {
  // biarkan semua route /scan/* lewat
  // proteksi ada di API level
}
```

Proteksi aktual ada di setiap API route.

### POST `/api/tracking`

Tambah di awal function:

```typescript
// Cek session PIN
const session = await getIronSession<{ scan: ScanSessionData }>(
  request, response, scanSessionOptions
);
if (!session.scan?.isLoggedIn) {
  return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
}
```

Jika divisi di session tidak cocok dengan divisi request → return 400 "Divisi tidak sesuai dengan sesi login."

### GET `/api/scan/recent`

Tambah session check yang sama.

### Session Options Baru

```typescript
// src/lib/scan-session.ts (file baru)
export const scanSessionOptions: IronSessionOptions = {
  password: process.env.SESSION_SECRET!, // reuse same secret
  cookieName: "scan_session",
  cookieOptions: {
    secure: process.env.NODE_ENV === "production",
    httpOnly: true,
    maxAge: 60 * 60 * 8, // 8 hours
  },
};

export interface ScanSessionData {
  isLoggedIn: boolean;
  divisi: string;
}
```

---

## 6. Endpoint API Baru

### POST `/api/scan/login`

Cek PIN, set session, return 200 atau 401.

### GET `/api/scan/me`

Return session info untuk verifikasi client-side:

```json
{ "isLoggedIn": true, "divisi": "TWISTING" }
```

### POST `/api/scan/logout`

Hapus session, return 200.

---

## 7. Environment Variables

Tambahkan ke `.env.example`:

```
# PIN per divisi — 4-6 digit per divisi
# WAJIB ganti sebelum go-live!
PIN_TWISTING=1111
PIN_DYEING=2222
PIN_WINDING=3333
PIN_INSPEKSI=4444
PIN_GUDANG=5555
```

Catatan: PIN ini harus di-rotate secara berkala dan tidak boleh di-commit ke repo.

---

## 8. Scope

### Termasuk
- Halaman `/scan/login` dengan PIN authentication
- Session management untuk operator scan
- Proteksi API `/api/tracking` dan `/api/scan/recent`
- Logout functionality
- Dokumentasi PIN di `.env.example`

### Tidak Termasuk
- Halaman admin — sudah aman dengan auth terpisah
- Multi-operator per divisi
- Audit log per operator (bisa ditambahkan nanti)
- Rate limiting (bisa ditambahkan nanti)

---

## 9. File yang Diedit/Dibuat

| File | Aksi |
|---|---|
| `src/app/scan/login/page.tsx` | **Buat baru** |
| `src/app/scan/page.tsx` | **Modifikasi** — tambah session check + logout button |
| `src/lib/scan-session.ts` | **Buat baru** — session options + type |
| `src/app/api/scan/login/route.ts` | **Buat baru** |
| `src/app/api/scan/me/route.ts` | **Buat baru** |
| `src/app/api/scan/logout/route.ts` | **Buat baru** |
| `src/app/api/tracking/route.ts` | **Modifikasi** — tambah session check |
| `src/app/api/scan/recent/route.ts` | **Modifikasi** — tambah session check |
| `.env.example` | **Modifikasi** — dokumentasi PIN env vars |
| `HANDOVER.md` | **Modifikasi** — catat PIN authentication |
