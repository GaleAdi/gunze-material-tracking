# Scan PIN Authentication — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mengamankan halaman `/scan` dan API-nya dengan PIN per divisi — operator harus login PIN sebelum bisa scan.

**Architecture:** reuse `iron-session` yang sudah ada dengan cookie name terpisah `scan_session`, PIN dibaca dari `process.env`, session berlaku 8 jam. API proteksi dilakukan di dalam setiap route handler.

**Tech Stack:** Next.js 14, iron-session (sudah terinstall), TypeScript

---

## Global Constraints

- Session cookie name: `scan_session` (pisah dari `gunze_session` admin)
- Session secret: reuse `process.env.SESSION_SECRET`
- Session max age: `60 * 60 * 8` (8 jam)
- PIN env var format: `PIN_TWISTING`, `PIN_DYEING`, `PIN_WINDING`, `PIN_INSPEKSI`, `PIN_GUDANG`
- Divisi valid: `["TWISTING", "DYEING", "WINDING", "INSPEKSI", "GUDANG"]`
- API return 401 Unauthorized jika session tidak valid

---

## File Structure

| File | Action |
|---|---|
| `src/lib/session.ts` | Modify — tambah `scan` session type |
| `src/lib/scan-session.ts` | Create — scan session options + helper |
| `src/app/scan/login/page.tsx` | Create — halaman login PIN |
| `src/app/scan/page.tsx` | Modify — tambah logout + session check |
| `src/app/api/scan/login/route.ts` | Create |
| `src/app/api/scan/me/route.ts` | Create |
| `src/app/api/scan/logout/route.ts` | Create |
| `src/app/api/tracking/route.ts` | Modify — tambah session check |
| `src/app/api/scan/recent/route.ts` | Modify — tambah session check |
| `.env.example` | Modify — dokumentasi PIN env vars |

---

## Task 1: Session Infrastructure

**Files:**
- Modify: `src/lib/session.ts` — extend iron-session module declaration
- Create: `src/lib/scan-session.ts`

**Interfaces:**
- Produces: `scanSessionOptions` export, `ScanSessionData` interface

---

- [ ] **Step 1: Extend iron-session module declaration di session.ts**

Buka `src/lib/session.ts`, tambahkan ke `declare module "iron-session"`:

```typescript
export interface ScanSessionData {
  isLoggedIn: boolean;
  divisi: string;
}

declare module "iron-session" {
  interface IronSessionData {
    admin: SessionData;
    scan: ScanSessionData;
  }
}
```

---

- [ ] **Step 2: Buat `src/lib/scan-session.ts`**

```typescript
import { SessionOptions } from "iron-session";
import { ScanSessionData } from "./session";

export const scanSessionOptions: SessionOptions = {
  password: process.env.SESSION_SECRET!,
  cookieName: "scan_session",
  cookieOptions: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 8, // 8 hours
  },
};

export const VALID_DIVISI = ["TWISTING", "DYEING", "WINDING", "INSPEKSI", "GUDANG"] as const;

export function getPinEnv(divisi: string): string | undefined {
  return process.env[`PIN_${divisi}`];
}
```

---

- [ ] **Step 3: Commit**

```bash
git add src/lib/session.ts src/lib/scan-session.ts
git commit -m "feat(auth): add scan session infrastructure with iron-session

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>"
```

---

## Task 2: Login Page (`/scan/login`)

**Files:**
- Create: `src/app/scan/login/page.tsx`
- Create: `src/app/api/scan/login/route.ts`

**Interfaces:**
- Consumes: `scanSessionOptions`, `getPinEnv`, `VALID_DIVISI` dari `src/lib/scan-session.ts`

---

- [ ] **Step 1: Buat API route `POST /api/scan/login`**

Buat folder `src/app/api/scan/login/` dan file `route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { scanSessionOptions, getPinEnv, VALID_DIVISI } from "@/lib/scan-session";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { divisi, pin } = body;

    if (!divisi || !pin) {
      return NextResponse.json(
        { error: "Divisi dan PIN wajib diisi." },
        { status: 400 }
      );
    }

    if (!VALID_DIVISI.includes(divisi)) {
      return NextResponse.json(
        { error: "Divisi tidak valid." },
        { status: 400 }
      );
    }

    const correctPin = getPinEnv(divisi);
    if (!correctPin) {
      return NextResponse.json(
        { error: "Konfigurasi PIN untuk divisi ini belum tersedia." },
        { status: 500 }
      );
    }

    if (pin !== correctPin) {
      return NextResponse.json(
        { error: "PIN tidak valid untuk divisi ini." },
        { status: 401 }
      );
    }

    // Set session
    const response = NextResponse.json(
      { success: true, divisi },
      { status: 200 }
    );
    const session = await getIronSession(request, response, scanSessionOptions);
    session.scan = { isLoggedIn: true, divisi };
    await session.save();

    return response;
  } catch (error) {
    console.error("[POST /api/scan/login]", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan pada server." },
      { status: 500 }
    );
  }
}
```

---

- [ ] **Step 2: Buat halaman login PIN**

Buat folder `src/app/scan/login/` dan file `page.tsx`:

```typescript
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
```

---

- [ ] **Step 3: Commit**

```bash
git add src/app/scan/login/page.tsx src/app/api/scan/login/route.ts
git commit -m "feat(auth): add scan PIN login page and API endpoint

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>"
```

---

## Task 3: Me & Logout API

**Files:**
- Create: `src/app/api/scan/me/route.ts`
- Create: `src/app/api/scan/logout/route.ts`

**Interfaces:**
- Consumes: `scanSessionOptions` dari `src/lib/scan-session.ts`
- Produces: me route returns `{ isLoggedIn, divisi }`, logout returns `{ success }`

---

- [ ] **Step 1: Buat `GET /api/scan/me`**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { scanSessionOptions } from "@/lib/scan-session";

export async function GET(request: NextRequest) {
  try {
    const response = NextResponse.next({ request });
    const session = await getIronSession(request, response, scanSessionOptions);

    if (!session.scan?.isLoggedIn) {
      return NextResponse.json({ isLoggedIn: false }, { status: 401 });
    }

    return NextResponse.json({
      isLoggedIn: true,
      divisi: session.scan.divisi,
    });
  } catch (error) {
    console.error("[GET /api/scan/me]", error);
    return NextResponse.json({ isLoggedIn: false }, { status: 401 });
  }
}
```

---

- [ ] **Step 2: Buat `POST /api/scan/logout`**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { scanSessionOptions } from "@/lib/scan-session";

export async function POST(request: NextRequest) {
  try {
    const response = NextResponse.json({ success: true });
    const session = await getIronSession(request, response, scanSessionOptions);
    session.destroy();
    return response;
  } catch (error) {
    console.error("[POST /api/scan/logout]", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan." },
      { status: 500 }
    );
  }
}
```

---

- [ ] **Step 3: Commit**

```bash
git add src/app/api/scan/me/route.ts src/app/api/scan/logout/route.ts
git commit -m "feat(auth): add /api/scan/me and /api/scan/logout endpoints

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>"
```

---

## Task 4: Proteksi API Tracking

**Files:**
- Modify: `src/app/api/tracking/route.ts` — tambah session check
- Modify: `src/app/api/scan/recent/route.ts` — tambah session check

**Interfaces:**
- Consumes: `scanSessionOptions` dari `src/lib/scan-session.ts`
- No produces — files yang sudah ada, hanya tambah middleware check

---

- [ ] **Step 1: Tambahkan session check di `POST /api/tracking`**

Buka `src/app/api/tracking/route.ts`, tambah import di atas:

```typescript
import { getIronSession } from "iron-session";
import { scanSessionOptions } from "@/lib/scan-session";
```

Di baris pertama dalam function `POST`, sebelum semua validation:

```typescript
// Verify scan session
const session = await getIronSession(request, response ?? new Response(), scanSessionOptions);
if (!session.scan?.isLoggedIn) {
  return NextResponse.json(
    { error: "Unauthorized. Silakan login terlebih dahulu." },
    { status: 401 }
  );
}
```

Catatan: `response ?? new Response()` — karena route ini tidak selalu punya response object di awal. Gunakan ini sebagai workaround untuk iron-session call.

---

- [ ] **Step 2: Tambahkan session check di `GET /api/scan/recent`**

Buka `src/app/api/scan/recent/route.ts`, tambah import:

```typescript
import { getIronSession } from "iron-session";
import { scanSessionOptions } from "@/lib/scan-session";
```

Di awal function GET, sebelum semua logic:

```typescript
const response = NextResponse.next({ request });
const session = await getIronSession(request, response, scanSessionOptions);
if (!session.scan?.isLoggedIn) {
  return NextResponse.json(
    { error: "Unauthorized. Silakan login terlebih dahulu." },
    { status: 401 }
  );
}
```

Hapus baris `const response = NextResponse.next({ request });` yang sudah ada — gunakan yang baru dari session check.

---

- [ ] **Step 3: Commit**

```bash
git add src/app/api/tracking/route.ts src/app/api/scan/recent/route.ts
git commit -m "feat(auth): protect /api/tracking and /api/scan/recent with PIN session

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>"
```

---

## Task 5: Scan Page dengan Session & Logout

**Files:**
- Modify: `src/app/scan/page.tsx` — tambah logout button + redirect jika belum login

**Interfaces:**
- Consumes: `/api/scan/me` (GET) dan `/api/scan/logout` (POST)

---

- [ ] **Step 1: Tambah logout handler di ScanPage**

Di dalam komponen `ScanPage`, tambahkan state dan handler logout:

Tambah useState (di baris ~174):
```typescript
const [loggedIn, setLoggedIn] = useState(false);
```

Tambah useEffect untuk check session (di bawah useEffect auto-focus):
```typescript
useEffect(() => {
  fetch("/api/scan/me")
    .then((res) => {
      if (res.ok) setLoggedIn(true);
      else router.replace("/scan/login");
    })
    .catch(() => router.replace("/scan/login"));
}, [router]);
```

Tambah handler logout (di atas return):
```typescript
async function handleLogout() {
  try {
    await fetch("/api/scan/logout", { method: "POST" });
  } catch {}
  router.replace("/scan/login");
}
```

---

- [ ] **Step 2: Tambahkan logout button di header**

Di dalam header (di dalam `<header className="bg-[#1a3a5c]">`), sebelum penutup `</header>`, tambahkan:

```tsx
<button
  onClick={handleLogout}
  className="text-white/60 hover:text-white text-xs font-medium px-3 py-1.5 rounded border border-white/20 hover:border-white/40 transition-colors"
>
  Logout
</button>
```

---

- [ ] **Step 3: Commit**

```bash
git add src/app/scan/page.tsx
git commit -m "feat(auth): add logout button and session check to scan page

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>"
```

---

## Task 6: Dokumentasi & .env.example

**Files:**
- Modify: `.env.example` — dokumentasi PIN env vars
- Modify: `HANDOVER.md` — catat PIN authentication

**Interfaces:**
- No consumes/produces — dokumentasi saja

---

- [ ] **Step 1: Tambahkan PIN vars ke `.env.example`**

Tambahkan di bagian bawah `.env.example`:

```
# ── Scan PIN Authentication ──────────────────────────────
# PIN per divisi — 4-6 digit
# WAJIB ganti sebelum go-live! Jangan gunakan PIN default ini.
PIN_TWISTING=1111
PIN_DYEING=2222
PIN_WINDING=3333
PIN_INSPEKSI=4444
PIN_GUDANG=5555
```

---

- [ ] **Step 2: Update `HANDOVER.md`**

Cari bagian "Opsional (Enhancement)" atau tabel fitur, tambahkan:

```markdown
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
```

---

- [ ] **Step 3: Commit**

```bash
git add .env.example HANDOVER.md
git commit -m "docs: add PIN auth documentation to .env.example and HANDOVER.md

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>"
```

---

## Task 7: Verification

**Files:**
- No file changes — manual test only

---

- [ ] **Step 1: Setup environment variables untuk test**

Di terminal, set env vars (Windows CMD):
```bash
set PIN_TWISTING=1111
set PIN_DYEING=2222
set PIN_WINDING=3333
set PIN_INSPEKSI=4444
set PIN_GUDANG=5555
set SESSION_SECRET=contoh-session-secret-minimal-32-karakter-xyz
```

Atau buat file `.env.local` sementara:
```
PIN_TWISTING=1111
PIN_DYEING=2222
PIN_WINDING=3333
PIN_INSPEKSI=4444
PIN_GUDANG=5555
SESSION_SECRET=contoh-session-secret-minimal-32-karakter-xyz
```

---

- [ ] **Step 2: Jalankan dev server**

```bash
npm run dev
```

---

- [ ] **Step 3: Test — tanpa login, langsung buka /scan**

1. Buka `http://localhost:3000/scan`
2. Harusnya redirect ke `/scan/login` ✅

---

- [ ] **Step 4: Test — login PIN salah**

1. Di `/scan/login`, pilih divisi TWISTING
2. Ketik PIN `9999`
3. Klik MASUK → error "PIN tidak valid" ✅

---

- [ ] **Step 5: Test — login PIN benar**

1. Ketik PIN `1111` untuk TWISTING
2. Klik MASUK → redirect ke `/scan` ✅
3. Lihat tombol Logout di header ✅

---

- [ ] **Step 6: Test — scan data tanpa login**

1. Logout terlebih dahulu
2. Buka `/scan` → redirect ke login
3. Buka `http://localhost:3000/api/tracking` langsung via curl/postman:
   ```bash
   curl -X POST http://localhost:3000/api/tracking \
     -H "Content-Type: application/json" \
     -d "{\"barcode\":\"GUNZE-2026-00001\",\"divisi\":\"TWISTING\",\"status\":\"MASUK\"}"
   ```
   Harusnya return 401 Unauthorized ✅

---

- [ ] **Step 7: Test — scan data dengan login session**

1. Login di browser, dapat cookie `scan_session`
2. Copy cookie value
3. Jalankan curl dengan cookie:
   ```bash
   curl -X POST http://localhost:3000/api/tracking \
     -H "Content-Type: application/json" \
     -d "{\"barcode\":\"GUNZE-2026-00001\",\"divisi\":\"TWISTING\",\"status\":\"MASUK\"}" \
     -b "scan_session=<cookie-value>"
   ```
   Harusnya return 201 (data tersimpan) ✅

---

- [ ] **Step 8: Hapus .env.local jika dibuat, commit final**

```bash
# Jika membuat .env.local untuk test, hapus:
del .env.local

git add .
git commit -m "feat(auth): verify PIN auth — all tests passed

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>"
```
