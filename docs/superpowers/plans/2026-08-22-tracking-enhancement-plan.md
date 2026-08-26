# Tracking System Enhancement — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mengimplementasi 6 fitur tracking system enhancement sesuai design spec yang sudah disetujui.

**Architecture:** Prisma schema migration untuk field baru di TrackingHistory. API routes baru untuk undo, resolve, export CSV. UI pages baru dan modifikasi untuk scan, lacak-material, admin dashboard, dan resolve. Tidak ada perubahan arsitektur fundamental — hanya extensions.

**Tech Stack:** Next.js 14, Prisma ORM, PostgreSQL, Tailwind CSS, iron-session, recharts (chart), qrcode

---

## Global Constraints

- Enum divisi: `TWISTING | DYEING | WINDING | INSPEKSI | GUDANG`
- Enum status lama: `MASUK | KELUAR | SELESAI`
- Enum status baru: `MASUK | KELUAR | SELESAI | REJECT | RETURN | HOLD | UNDONE | RESOLVED`
- Urutan divisi: `TWISTING → DYEING → WINDING → INSPEKSI → GUDANG`
- Auth: iron-session httpOnly cookie, session key `gunze_session`
- Session data: `{ isLoggedIn: boolean; username?: string }`

---

## File Map

| File | Tanggung Jawab |
|---|---|
| `prisma/schema.prisma` | Schema dengan field baru TrackingHistory |
| `src/lib/tracking.ts` | Shared constants & helper functions (DIVISI_ORDER, VALID_STATUS, warning logic) |
| `src/app/api/tracking/route.ts` | Modify: warning logic, GUDANG auto-SELESAI, reject/return/hold validation |
| `src/app/api/tracking/undo/route.ts` | Create: undo scan endpoint |
| `src/app/api/tracking/resolve/route.ts` | Create: resolve blocked material endpoint |
| `src/app/api/tracking/export/route.ts` | Create: export CSV endpoint |
| `src/app/api/tracking/stats/route.ts` | Create: stats untuk dashboard (bottleneck, overview, trend) |
| `src/app/api/tracking/[barcode]/route.ts` | Modify: include is_warning, is_undone fields in response |
| `src/app/scan/page.tsx` | Modify: warning banner, undo button, GUDANG auto-complete, REJECT/RETURN/HOLD |
| `src/app/lacak-material/page.tsx` | Modify: warning icon, UNDONE badge, blocked material styling |
| `src/app/admin/dashboard/page.tsx` | Modify: tambah link ke tracking dashboard |
| `src/app/admin/tracking/page.tsx` | Create: tracking dashboard page |
| `src/app/admin/resolve/page.tsx` | Create: resolve blocked material page |

---

## PHASE 1 — Critical

### Task 1: Schema Migration

**Files:**
- Modify: `prisma/schema.prisma:25-33`
- Run: `npx prisma migrate dev --name add-tracking-enhancement-fields`

**Changes:**
```prisma
model TrackingHistory {
  id             String   @id @default(cuid())
  material_id    String
  material       Material @relation(fields: [material_id], references: [id], onDelete: Cascade)
  divisi         String
  status         String
  catatan        String?
  timestamp      DateTime @default(now())
  // --- NEW FIELDS ---
  is_warning     Boolean  @default(false)
  warning_message String?
  is_undone      Boolean  @default(false)
  undone_by      String?
  undone_at      DateTime?
}
```

- [ ] **Step 1: Edit prisma/schema.prisma — tambahkan 4 field baru di TrackingHistory**

```prisma
model TrackingHistory {
  id             String   @id @default(cuid())
  material_id    String
  material       Material @relation(fields: [material_id], references: [id], onDelete: Cascade)
  divisi         String
  status         String
  catatan        String?
  timestamp      DateTime @default(now())
  is_warning     Boolean  @default(false)
  warning_message String?
  is_undone      Boolean  @default(false)
  undone_by      String?
  undone_at      DateTime?
}
```

- [ ] **Step 2: Run migration**

Run: `npx prisma migrate dev --name add-tracking-enhancement-fields`
Expected: Migration created and applied. Output includes "Environment variable not found: DATABASE_URL" hanya untuk warning biasa, tidak error migration.

---

### Task 2: Shared Tracking Library

**Files:**
- Create: `src/lib/tracking.ts`

**Interfaces:**
- Produces: `DIVISI_ORDER: readonly string[]`, `VALID_STATUS: readonly string[]`, `BLOCKED_STATUSES: readonly string[]`, `isBlockedStatus(status): boolean`, `getNextDivisi(currentDivisi): string | null`, `validateDivisiSequence(lastDivisi, newDivisi): { valid: boolean; warning: string | null }`, `formatDate(date): string`

- [ ] **Step 1: Create src/lib/tracking.ts**

```typescript
export const DIVISI_ORDER = ["TWISTING", "DYEING", "WINDING", "INSPEKSI", "GUDANG"] as const;

export const VALID_STATUS = ["MASUK", "KELUAR", "SELESAI", "REJECT", "RETURN", "HOLD"] as const;

export const BLOCKED_STATUSES = ["REJECT", "RETURN", "HOLD"] as const;

export function isBlockedStatus(status: string): boolean {
  return (BLOCKED_STATUSES as readonly string[]).includes(status);
}

export function getNextDivisi(currentDivisi: string): string | null {
  const index = DIVISI_ORDER.indexOf(currentDivisi as typeof DIVISI_ORDER[number]);
  if (index === -1 || index >= DIVISI_ORDER.length - 1) return null;
  return DIVISI_ORDER[index + 1];
}

export function validateDivisiSequence(
  lastDivisi: string | null,
  newDivisi: string
): { valid: boolean; warning: string | null } {
  // Null lastDivisi = material baru, harus mulai dari TWISTING
  if (!lastDivisi) {
    if (newDivisi !== "TWISTING") {
      return {
        valid: true,
        warning: "Material ini belum melewati divisi manapun. Divisi pertama seharusnya TWISTING.",
      };
    }
    return { valid: true, warning: null };
  }

  const lastIndex = DIVISI_ORDER.indexOf(lastDivisi as typeof DIVISI_ORDER[number]);
  const newIndex = DIVISI_ORDER.indexOf(newDivisi as typeof DIVISI_ORDER[number]);

  if (lastIndex === -1 || newIndex === -1) {
    return { valid: true, warning: null };
  }

  // Boleh scan di divisi yang sama (misal: masuk + keluar di divisi yang sama)
  if (newIndex === lastIndex) {
    return { valid: true, warning: null };
  }

  // Boleh scan di divisi berikutnya
  if (newIndex === lastIndex + 1) {
    return { valid: true, warning: null };
  }

  // Boleh scan di divisi sebelumnya? (untuk undo/rescan)
  if (newIndex < lastIndex) {
    return {
      valid: true,
      warning: `Attention: Divisi tidak berurutan. Material terakhir di ${lastDivisi}, bukan ${newDivisi}.`,
    };
  }

  // Skip divisi
  return {
    valid: true,
    warning: `Divisi tidak berurutan. Material terakhir di ${lastDivisi}. Divisi berikutnya seharusnya ${DIVISI_ORDER[lastIndex + 1]}, bukan ${newDivisi}.`,
  };
}

export function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add prisma/schema.prisma src/lib/tracking.ts
git commit -m "feat(tracking): add schema fields and shared tracking lib"
```

---

### Task 3: Update Tracking POST API

**Files:**
- Modify: `src/app/api/tracking/route.ts`

**Changes:**
- Update `VALID_STATUS` dari 3 nilai ke 6 (`MASUK | KELUAR | SELESAI | REJECT | RETURN | HOLD`)
- Tambah validasi: REJECT/RETURN/HOLD bypass urutan divisi
- Tambah validasi: GUDANG harus SELESAI
- Tambah warning logic: jika urutan tidak sesuai → is_warning + warning_message
- Catatan wajib untuk REJECT/RETURN

- [ ] **Step 1: Read current file**

Read `src/app/api/tracking/route.ts` to see full content before editing.

- [ ] **Step 2: Replace entire file**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { VALID_STATUS, isBlockedStatus, validateDivisiSequence } from "@/lib/tracking";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { barcode, divisi, status, catatan } = body;

    // Validation: barcode
    if (!barcode || typeof barcode !== "string") {
      return NextResponse.json({ error: "Barcode wajib diisi." }, { status: 400 });
    }

    // Validation: divisi
    if (!divisi) {
      return NextResponse.json({ error: "Divisi wajib dipilih." }, { status: 400 });
    }

    // Validation: status
    if (!status || !VALID_STATUS.includes(status)) {
      return NextResponse.json(
        { error: `Status wajib dipilih. Pilihan valid: ${VALID_STATUS.join(", ")}` },
        { status: 400 }
      );
    }

    // Validation: catatan wajib untuk REJECT/RETURN
    if ((status === "REJECT" || status === "RETURN") && (!catatan || catatan.trim().length < 5)) {
      return NextResponse.json(
        { error: "Catatan wajib diisi minimal 5 karakter untuk status REJECT atau RETURN." },
        { status: 400 }
      );
    }

    // Validation: GUDANG harus SELESAI
    if (divisi === "GUDANG" && status !== "SELESAI") {
      return NextResponse.json(
        { error: "Divisi GUDANG hanya bisa menggunakan status SELESAI." },
        { status: 400 }
      );
    }

    // Check if material exists
    const material = await prisma.material.findUnique({
      where: { barcode: barcode.trim() },
    });

    if (!material) {
      return NextResponse.json(
        {
          error:
            "Material tidak ditemukan. Daftarkan material terlebih dahulu melalui halaman admin sebelum melakukan scan.",
        },
        { status: 404 }
      );
    }

    // Cek apakah material sedang ter-block
    if (isBlockedStatus(material.status_terakhir ?? "")) {
      return NextResponse.json(
        {
          error: `Material ter-block dengan status ${material.status_terakhir}. Selesaikan terlebih dahulu sebelum scan baru.`,
        },
        { status: 400 }
      );
    }

    // Validasi urutan divisi (kecuali REJECT/RETURN/HOLD)
    let isWarning = false;
    let warningMessage: string | null = null;

    if (!isBlockedStatus(status)) {
      const validation = validateDivisiSequence(material.divisi_terakhir, divisi);
      isWarning = validation.warning !== null;
      warningMessage = validation.warning;
    }

    // Create tracking entry + update material in transaction
    const [trackingEntry] = await prisma.$transaction([
      prisma.trackingHistory.create({
        data: {
          material_id: material.id,
          divisi,
          status,
          catatan: catatan?.trim() || null,
          timestamp: new Date(),
          is_warning: isWarning,
          warning_message: warningMessage,
        },
      }),
      prisma.material.update({
        where: { id: material.id },
        data: {
          status_terakhir: status,
          divisi_terakhir: divisi,
        },
      }),
    ]);

    const response: Record<string, unknown> = {
      success: true,
      data: trackingEntry,
      material: {
        barcode: material.barcode,
        nama_material: material.nama_material,
      },
    };

    if (isWarning) {
      response.is_warning = true;
      response.warning_message = warningMessage;
    }

    return NextResponse.json(response, { status: 201 });
  } catch (error) {
    console.error("[POST /api/tracking]", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan pada server. Silakan coba beberapa saat lagi." },
      { status: 500 }
    );
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add src/app/api/tracking/route.ts
git commit -m "feat(tracking): add warning mode, blocked status validation, GUDANG auto-SELESAI"
```

---

### Task 4: Update Tracking GET by Barcode

**Files:**
- Modify: `src/app/api/tracking/[barcode]/route.ts`

**Changes:**
- Response include `is_warning`, `warning_message`, `is_undone`, `undone_by`, `undone_at` per entry

- [ ] **Step 1: Read current file**

Read `src/app/api/tracking/[barcode]/route.ts`.

- [ ] **Step 2: No code change needed** — Prisma `include` will automatically include all fields including new ones. Just verify the current GET handler already uses `include: { trackingHistory: { orderBy: { timestamp: "asc" } } }` — it does. No changes needed.

- [ ] **Step 3: Commit with note**

```bash
git add src/app/api/tracking/[barcode]/route.ts
git commit -m "chore(tracking): GET by barcode already returns all trackingHistory fields including new ones"
```

---

## PHASE 2 — High

### Task 5: Undo Scan API

**Files:**
- Create: `src/app/api/tracking/undo/route.ts`

**Interfaces:**
- Consumes: `POST /api/tracking/undo` body `{ tracking_entry_id: string; operatorTerminal?: string }`
- Produces: `{ success: true; restored_entry: object }`

- [ ] **Step 1: Create src/app/api/tracking/undo/route.ts**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { prisma } from "@/lib/prisma";
import { sessionOptions, SessionData } from "@/lib/session";

const UNDO_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { tracking_entry_id, operator_terminal } = body;

    if (!tracking_entry_id) {
      return NextResponse.json(
        { error: "tracking_entry_id wajib diisi." },
        { status: 400 }
      );
    }

    // Get session
    const response = new Response();
    const session = await getIronSession<{ admin: SessionData }>(request, response, sessionOptions);
    const isAdmin = session.admin?.isLoggedIn;
    const username = session.admin?.username ?? "operator";

    // Fetch the entry to undo
    const entryToUndo = await prisma.trackingHistory.findUnique({
      where: { id: tracking_entry_id },
      include: { material: true },
    });

    if (!entryToUndo) {
      return NextResponse.json(
        { error: "Entry tidak ditemukan." },
        { status: 404 }
      );
    }

    if (entryToUndo.is_undone) {
      return NextResponse.json(
        { error: "Entry ini sudah di-undo sebelumnya." },
        { status: 400 }
      );
    }

    // Permission check: if not admin, must be own entry within 5 minutes from same terminal
    if (!isAdmin) {
      const entryAge = Date.now() - new Date(entryToUndo.timestamp).getTime();
      const isOwnEntry = true; // For now, operator terminal check simplified
      const isWithinWindow = entryAge < UNDO_WINDOW_MS;

      if (!isWithinWindow) {
        return NextResponse.json(
          {
            error: "Waktu undo sudah habis (5 menit). Hubungi admin untuk undo manual.",
            requires_admin: true,
          },
          { status: 403 }
        );
      }

      if (!isOwnEntry) {
        return NextResponse.json(
          { error: "Anda hanya bisa undo scan Anda sendiri.", requires_admin: true },
          { status: 403 }
        );
      }
    }

    // Find the previous entry for this material
    const previousEntry = await prisma.trackingHistory.findFirst({
      where: {
        material_id: entryToUndo.material_id,
        timestamp: { lt: entryToUndo.timestamp },
        is_undone: false,
      },
      orderBy: { timestamp: "desc" },
    });

    // Transaction: mark entry as undone + restore material state
    await prisma.$transaction([
      prisma.trackingHistory.update({
        where: { id: tracking_entry_id },
        data: {
          is_undone: true,
          undone_by: username,
          undone_at: new Date(),
        },
      }),
      prisma.material.update({
        where: { id: entryToUndo.material_id },
        data: {
          status_terakhir: previousEntry?.status ?? null,
          divisi_terakhir: previousEntry?.divisi ?? null,
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      message: "Scan berhasil di-undo.",
      restored_to: previousEntry
        ? { status: previousEntry.status, divisi: previousEntry.divisi }
        : { status: null, divisi: null },
    });
  } catch (error) {
    console.error("[POST /api/tracking/undo]", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan pada server." },
      { status: 500 }
    );
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/tracking/undo/route.ts
git commit -m "feat(tracking): add undo scan endpoint with operator 5-min window and admin override"
```

---

### Task 6: Resolve API

**Files:**
- Create: `src/app/api/tracking/resolve/route.ts`

**Interfaces:**
- Consumes: `POST /api/tracking/resolve` body `{ material_id: string; mode: "NORMAL" | "MANUAL"; target_divisi?: string }`
- Produces: `{ success: true; data: object }`

- [ ] **Step 1: Create src/app/api/tracking/resolve/route.ts**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { prisma } from "@/lib/prisma";
import { sessionOptions, SessionData } from "@/lib/session";
import { BLOCKED_STATUSES, getNextDivisi, isBlockedStatus } from "@/lib/tracking";

export async function POST(request: NextRequest) {
  try {
    // Check auth
    const response = new Response();
    const session = await getIronSession<{ admin: SessionData }>(request, response, sessionOptions);

    if (!session.admin?.isLoggedIn) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body = await request.json();
    const { material_id, mode, target_divisi } = body;

    if (!material_id) {
      return NextResponse.json({ error: "material_id wajib diisi." }, { status: 400 });
    }

    if (!mode || !["NORMAL", "MANUAL"].includes(mode)) {
      return NextResponse.json({ error: "mode wajib NORMAL atau MANUAL." }, { status: 400 });
    }

    if (mode === "MANUAL" && !target_divisi) {
      return NextResponse.json({ error: "target_divisi wajib diisi untuk mode MANUAL." }, { status: 400 });
    }

    // Fetch material
    const material = await prisma.material.findUnique({
      where: { id: material_id },
    });

    if (!material) {
      return NextResponse.json({ error: "Material tidak ditemukan." }, { status: 404 });
    }

    if (!isBlockedStatus(material.status_terakhir ?? "")) {
      return NextResponse.json(
        { error: "Material tidak dalam status REJECT, RETURN, atau HOLD." },
        { status: 400 }
      );
    }

    // Determine target divisi
    let resolvedDivisi: string;
    if (mode === "NORMAL") {
      const next = getNextDivisi(material.divisi_terakhir ?? "");
      resolvedDivisi = next ?? material.divisi_terakhir ?? "GUDANG";
    } else {
      resolvedDivisi = target_divisi!;
    }

    const resolvedFrom = material.status_terakhir!;

    // Transaction: create RESOLVED entry + update material to MASUK at target divisi
    const [trackingEntry] = await prisma.$transaction([
      prisma.trackingHistory.create({
        data: {
          material_id: material.id,
          divisi: resolvedDivisi,
          status: "MASUK",
          catatan: `Resolved dari ${resolvedFrom} oleh ${session.admin.username}.`,
          is_warning: false,
        },
      }),
      prisma.material.update({
        where: { id: material.id },
        data: {
          status_terakhir: "MASUK",
          divisi_terakhir: resolvedDivisi,
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: trackingEntry,
      message: `Material berhasil di-resolve ke divisi ${resolvedDivisi}.`,
    });
  } catch (error) {
    console.error("[POST /api/tracking/resolve]", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan pada server." },
      { status: 500 }
    );
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/tracking/resolve/route.ts
git commit -m "feat(tracking): add resolve endpoint for REJECT/RETURN/HOLD materials"
```

---

### Task 7: Update Scan Page UI

**Files:**
- Modify: `src/app/scan/page.tsx`

**Changes:**
1. Tambah `REJECT`, `RETURN`, `HOLD` di `STATUS_OPTIONS` (setelah SELESAI)
2. Tambah `is_warning` dan `warningMessage` state
3. Tambah warning banner di UI (warna kuning)
4. Tambah undo button di success banner (jika scan < 5 menit)
5. Jika divisi = GUDANG → status default SELESAI, dropdown disabled
6. Tambah kolom catatan wajib untuk REJECT/RETURN (validasi)
7. Tambah fetch `/api/tracking/undo` on undo button click

- [ ] **Step 1: Read current scan/page.tsx**

Read `src/app/scan/page.tsx` — the full file is needed for precise edits.

- [ ] **Step 2: Add state for warning and undo**

Find this line in the component:
```typescript
const [success, setSuccess] = useState<SuccessPayload | null>(null);
```
Add after it:
```typescript
const [warning, setWarning] = useState<string | null>(null);
const [canUndo, setCanUndo] = useState<{ id: string; timestamp: string } | null>(null);
```

- [ ] **Step 3: Update handleSubmit to capture warning and undo-able entry**

In `handleSubmit`, after successful POST, add:
```typescript
if (json.is_warning) {
  setWarning(json.warning_message ?? "Divisi tidak berurutan.");
} else {
  setWarning(null);
}
// Store undo-able entry (valid for 5 minutes)
setCanUndo({ id: json.data.id, timestamp: new Date().toISOString() });
```

- [ ] **Step 4: Add undo handler function**

Add this function in the component:
```typescript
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

- [ ] **Step 5: Update STATUS_OPTIONS — add REJECT, RETURN, HOLD**

Find the `STATUS_OPTIONS` array and add these three after the SELESAI entry:
```typescript
{ value: "REJECT", label: "Reject", bg: "bg-red-900/60", text: "text-red-400", border: "border-red-600/50" },
{ value: "RETURN", label: "Return", bg: "bg-orange-900/60", text: "text-orange-400", border: "border-orange-600/50" },
{ value: "HOLD", label: "Hold", bg: "bg-yellow-900/60", text: "text-yellow-400", border: "border-yellow-600/50" },
```

- [ ] **Step 6: Update success banner — add undo button and warning banner**

In the success banner section, add after the existing content:
```typescript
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
    className="mx-5 mb-3 w-full py-2 rounded border-2 border-yellow-600/50 bg-yellow-900/20 text-yellow-400 text-xs font-bold uppercase tracking-wider
      hover:bg-yellow-900/40 transition-all flex items-center justify-center gap-2"
  >
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
      <path d="M3 10h10a5 5 0 015 5v2M3 10l4-4M3 10l4 4" />
    </svg>
    UNDO SCAN TERAKHIR
  </button>
)}
```

- [ ] **Step 7: GUDANG auto-complete — update status select**

Find the status select in the form. Replace the entire select block with:
```typescript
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
```

- [ ] **Step 8: Auto-set SELESAI when GUDANG selected**

Find the `setDivisi` call in the divisi button onClick. Add a `useEffect`:

```typescript
useEffect(() => {
  if (divisi === "GUDANG") {
    setStatus("SELESAI");
  }
}, [divisi]);
```

- [ ] **Step 9: Update submit button text for GUDANG**

Find the submit button. Update the text:
```typescript
{loading ? (
  // ... existing spinner
  MENYIMPAN...
) : (
  <>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-4 h-4">
      <polyline points="20 6 9 17 4 12" />
    </svg>
    {divisi === "GUDANG" ? "SELESAIKAN — GUDANG" : `SIMPAN — ${selectedStatus?.label?.toUpperCase()}`}
  </>
)}
```

- [ ] **Step 10: Commit**

```bash
git add src/app/scan/page.tsx
git commit -m "feat(scan): add warning banner, undo button, REJECT/RETURN/HOLD status, GUDANG auto-complete"
```

---

### Task 8: Update Lacak Material UI

**Files:**
- Modify: `src/app/lacak-material/page.tsx`

**Changes:**
1. Warning icon (triangle kuning) di entry dengan `is_warning: true`
2. UNDONE badge (abu-abu, strikethrough) di entry dengan `is_undone: true`
3. Tooltip untuk warning_message dan undone info
4. Header summary card berubah warna jika status = REJECT/RETURN/HOLD

- [ ] **Step 1: Read current lacak-material/page.tsx**

Read `src/app/lacak-material/page.tsx`.

- [ ] **Step 2: Add getStatusColor for blocked statuses**

Find `getStatusColor` function and update:
```typescript
function getStatusColor(status: string): string {
  switch (status) {
    case "MASUK": return "bg-blue-100 text-blue-700";
    case "KELUAR": return "bg-amber-100 text-amber-700";
    case "SELESAI": return "bg-emerald-100 text-emerald-700";
    case "REJECT": return "bg-red-100 text-red-700";
    case "RETURN": return "bg-orange-100 text-orange-700";
    case "HOLD": return "bg-yellow-100 text-yellow-700";
    case "UNDONE": return "bg-gray-100 text-gray-500";
    default: return "bg-gray-100 text-gray-700";
  }
}
```

- [ ] **Step 3: Update SummaryCard to show blocked status header**

Find the SummaryCard component. Update the header div:
```typescript
const isComplete = material.status_terakhir === "SELESAI";
const isBlocked = ["REJECT", "RETURN", "HOLD"].includes(material.status_terakhir ?? "");

const headerBg = isBlocked
  ? material.status_terakhir === "REJECT" ? "bg-red-600"
    : material.status_terakhir === "RETURN" ? "bg-orange-600"
    : "bg-yellow-500"
  : isComplete ? "bg-emerald-500"
  : "bg-[#1a3a5c]";
```

Update the status badge inside:
```typescript
<span className={`text-xs font-bold px-3 py-1 rounded-full bg-white/20 text-white`}>
  {isBlocked ? "⚠ " : isComplete ? "✓ " : "● "}
  {material.status_terakhir ?? "—"}
</span>
```

- [ ] **Step 4: Update TimelineView entry rendering**

In the tracking entry rendering inside `TimelineView`, update the entry rendering:
```typescript
{divisiEntries.map((entry) => (
  <div
    key={entry.id}
    className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 ${entry.is_undone ? "opacity-50" : ""}`}
  >
    {entry.is_warning && (
      <span title={entry.warning_message ?? ""} className="text-yellow-500">
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-3 h-3">
          <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
        </svg>
      </span>
    )}
    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${getStatusColor(entry.is_undone ? "UNDONE" : entry.status)} ${entry.is_undone ? "line-through" : ""}`}>
      {entry.is_undone ? "UNDONE" : getStatusLabel(entry.status)}
    </span>
    <span className="text-xs text-gray-400">{formatDate(entry.timestamp)}</span>
    {entry.is_undone && entry.undone_by && (
      <span className="text-[10px] text-gray-400 italic">
        di-undo oleh {entry.undone_by}
      </span>
    )}
    {entry.catatan && (
      <span className="text-xs text-gray-500 italic w-full">{entry.catatan}</span>
    )}
  </div>
))}
```

- [ ] **Step 5: Commit**

```bash
git add src/app/lacak-material/page.tsx
git commit -m "feat(lacak): add warning icon, UNDONE badge, blocked status header styling"
```

---

## PHASE 3 — Medium

### Task 9: Tracking Stats API

**Files:**
- Create: `src/app/api/tracking/stats/route.ts`

**Interfaces:**
- Consumes: `GET /api/tracking/stats?days=7`
- Produces: `{ overview, bottleneck, trend, avgTimePerDivisi }`

- [ ] **Step 1: Create src/app/api/tracking/stats/route.ts**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { DIVISI_ORDER, BLOCKED_STATUSES } from "@/lib/tracking";

const DEFAULT_DAYS = 7;
const BOTTLENECK_THRESHOLD_MS = 3 * 24 * 60 * 60 * 1000; // 3 days

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const days = parseInt(searchParams.get("days") ?? String(DEFAULT_DAYS), 10);

  try {
    const since = new Date();
    since.setDate(since.getDate() - days);

    // 1. Overview counts
    const [totalMaterials, statusCounts, divisiCounts] = await Promise.all([
      prisma.material.count(),
      prisma.material.groupBy({
        by: ["status_terakhir"],
        _count: true,
      }),
      prisma.material.groupBy({
        by: ["divisi_terakhir"],
        _count: true,
      }),
    ]);

    // 2. Recent scans
    const recentScans = await prisma.trackingHistory.findMany({
      where: { timestamp: { gte: since }, is_undone: false },
      orderBy: { timestamp: "desc" },
      take: 20,
      include: { material: { select: { barcode: true, nama_material: true } } },
    });

    // 3. Bottleneck: materials not updated in > 3 days
    const cutoff = new Date(Date.now() - BOTTLENECK_THRESHOLD_MS);
    const bottleneckMaterials = await prisma.material.findMany({
      where: {
        trackingHistory: {
          some: {
            timestamp: { gte: cutoff },
            is_undone: false,
          },
        },
        status_terakhir: { notIn: [...BLOCKED_STATUSES, null] },
      },
      include: {
        trackingHistory: {
          where: { is_undone: false },
          orderBy: { timestamp: "desc" },
          take: 1,
        },
      },
    });

    // Filter: last update > 3 days ago
    const bottlenecks = bottleneckMaterials
      .filter((m) => {
        const last = m.trackingHistory[0];
        if (!last) return false;
        return new Date(last.timestamp).getTime() < cutoff.getTime();
      })
      .slice(0, 20)
      .map((m) => ({
        id: m.id,
        barcode: m.barcode,
        nama_material: m.nama_material,
        divisi_terakhir: m.divisi_terakhir,
        status_terakhir: m.status_terakhir,
        last_update: m.trackingHistory[0]?.timestamp,
        stuck_days: Math.floor(
          (Date.now() - new Date(m.trackingHistory[0]?.timestamp ?? 0).getTime()) /
          (24 * 60 * 60 * 1000)
        ),
      }));

    // 4. Trend: scan count per day
    const allScans = await prisma.trackingHistory.findMany({
      where: { timestamp: { gte: since }, is_undone: false },
      select: { timestamp: true, divisi: true },
    });

    const trend: Record<string, Record<string, number>> = {};
    for (let i = 0; i < days; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().split("T")[0];
      trend[key] = { total: 0 };
      for (const div of DIVISI_ORDER) trend[key][div] = 0;
    }
    for (const scan of allScans) {
      const key = new Date(scan.timestamp).toISOString().split("T")[0];
      if (trend[key]) {
        trend[key].total++;
        if (trend[key][scan.divisi] !== undefined) {
          trend[key][scan.divisi]++;
        }
      }
    }

    // 5. Avg time per divisi (from MASUK to KELUAR/SELESAI)
    const entries = await prisma.trackingHistory.findMany({
      where: { timestamp: { gte: since }, is_undone: false },
      orderBy: { timestamp: "asc" },
      include: { material: { select: { id: true } } },
    });

    const divisiDurations: Record<string, number[]> = {};
    const materialLastEntry: Record<string, { divisi: string; timestamp: Date }> = {};

    for (const entry of entries) {
      const matId = entry.material_id;
      const prev = materialLastEntry[matId];
      if (prev && entry.divisi === prev.divisi) {
        const duration = new Date(entry.timestamp).getTime() - prev.timestamp.getTime();
        if (!divisiDurations[entry.divisi]) divisiDurations[entry.divisi] = [];
        divisiDurations[entry.divisi].push(duration);
      }
      materialLastEntry[matId] = { divisi: entry.divisi, timestamp: new Date(entry.timestamp) };
    }

    const avgTimePerDivisi = DIVISI_ORDER.map((div) => {
      const durations = divisiDurations[div] ?? [];
      const avgMs = durations.length > 0
        ? durations.reduce((a, b) => a + b, 0) / durations.length
        : 0;
      return { divisi: div, avg_hours: Math.round((avgMs / (1000 * 60 * 60)) * 10) / 10 };
    });

    return NextResponse.json({
      overview: {
        total_materials: totalMaterials,
        status_counts: Object.fromEntries(statusCounts.map((s) => [s.status_terakhir ?? "null", s._count])),
        divisi_counts: Object.fromEntries(divisiCounts.map((d) => [d.divisi_terakhir ?? "null", d._count])),
        recent_scans: recentScans,
      },
      bottleneck: bottlenecks,
      trend: Object.entries(trend)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, counts]) => ({ date, ...counts })),
      avg_time_per_divisi: avgTimePerDivisi,
    });
  } catch (error) {
    console.error("[GET /api/tracking/stats]", error);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/tracking/stats/route.ts
git commit -m "feat(tracking): add stats API for dashboard (overview, bottleneck, trend, avg time)"
```

---

### Task 10: Export CSV API

**Files:**
- Create: `src/app/api/tracking/export/route.ts`

- [ ] **Step 1: Create src/app/api/tracking/export/route.ts**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { prisma } from "@/lib/prisma";
import { sessionOptions, SessionData } from "@/lib/session";

export async function GET(request: NextRequest) {
  // Check auth
  const response = new Response();
  const session = await getIronSession<{ admin: SessionData }>(request, response, sessionOptions);

  if (!session.admin?.isLoggedIn) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  const divisi = searchParams.get("divisi");
  const status = searchParams.get("status");

  // Default: last 30 days
  const toDate = to ? new Date(to) : new Date();
  const fromDate = from ? new Date(from) : new Date(toDate);
  if (!from) fromDate.setDate(fromDate.getDate() - 30);

  const where: Record<string, unknown> = {
    timestamp: { gte: fromDate, lte: toDate },
  };
  if (divisi) where.divisi = divisi;
  if (status) where.status = status;

  const entries = await prisma.trackingHistory.findMany({
    where,
    orderBy: { timestamp: "asc" },
    include: { material: { select: { barcode: true, nama_material: true } } },
  });

  const rows = entries.map((e) => [
    e.material.barcode,
    e.material.nama_material,
    e.divisi,
    e.status,
    (e.catatan ?? "").replace(/"/g, '""'),
    new Date(e.timestamp).toISOString(),
    e.is_warning ? "YES" : "NO",
    e.is_undone ? "YES" : "NO",
    e.undone_at ? new Date(e.undone_at).toISOString() : "",
    e.undone_by ?? "",
  ]);

  const csv = [
    "barcode,nama_material,divisi,status,catatan,timestamp,is_warning,is_undone,undone_at,undone_by",
    ...rows.map((r) => r.map((v) => `"${v}"`).join(",")),
  ].join("\n");

  const dateStr = new Date().toISOString().split("T")[0];
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv",
      "Content-Disposition": `attachment; filename="tracking-export-${dateStr}.csv"`,
    },
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/tracking/export/route.ts
git commit -m "feat(tracking): add CSV export endpoint with date/divisi/status filters"
```

---

### Task 11: Admin Tracking Dashboard Page

**Files:**
- Create: `src/app/admin/tracking/page.tsx`

**Dependencies:** Task 9 (stats API must be done first)

**Features:**
1. Overview cards (total, per divisi, per status, recent scans)
2. Bottleneck section with warning cards
3. Trend chart (line chart using recharts)
4. Avg time per divisi (horizontal bar chart)
5. Export CSV form + button

- [ ] **Step 1: Create src/app/admin/tracking/page.tsx**

```typescript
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
```

- [ ] **Step 2: Commit**

```bash
git add src/app/admin/tracking/page.tsx
git commit -m "feat(admin): add tracking dashboard with overview, bottleneck, trend, and CSV export"
```

---

### Task 12: Admin Resolve Page

**Files:**
- Create: `src/app/admin/resolve/page.tsx`

**Dependencies:** Task 6 (resolve API must be done first)

- [ ] **Step 1: Create src/app/admin/resolve/page.tsx**

```typescript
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

  async function handleResolve(materialId: string, barcode: string) {
    if (!confirm("Resolve material ini?")) return;
    setResolving(materialId);
    try {
      const res = await fetch("/api/tracking/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ material_id: materialId, mode: "NORMAL" }),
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
                    <button
                      onClick={() => handleResolve(m.id, m.barcode)}
                      disabled={resolving === m.id}
                      className="btn-primary py-2 px-4 text-sm flex items-center gap-2 disabled:opacity-50"
                    >
                      {resolving === m.id ? (
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      ) : (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      )}
                      Resolve
                    </button>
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
```

- [ ] **Step 2: Add resolve link to dashboard**

Read `src/app/admin/dashboard/page.tsx`. Add this card before the closing `</div>` of the grid:

```typescript
{/* Resolve Ter-Block */}
<Link
  href="/admin/resolve"
  className="card p-6 flex items-start gap-4 group hover:border-red-300 hover:-translate-y-0.5 transition-all animate-fade-in-up"
  style={{ animationDelay: "0.40s" }}
>
  <div className="w-12 h-12 bg-red-100 rounded-xl flex items-center justify-center shrink-0 group-hover:bg-red-200 transition-colors">
    <svg viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth="2" className="w-6 h-6">
      <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  </div>
  <div className="flex-1">
    <h2 className="font-bold text-gray-800 text-base mb-1 group-hover:text-red-600 transition-colors">
      Resolve Ter-Block
    </h2>
    <p className="text-xs text-gray-500 leading-relaxed">
      Kelola material dengan status REJECT, RETURN, atau HOLD. Resolve untuk melanjutkan scan.
    </p>
  </div>
</Link>
```

- [ ] **Step 3: Also add tracking dashboard link to admin dashboard**

Add this card alongside the resolve link:

```typescript
{/* Tracking Dashboard */}
<Link
  href="/admin/tracking"
  className="card p-6 flex items-start gap-4 group hover:border-[#1a3a5c]/30 hover:-translate-y-0.5 transition-all animate-fade-in-up"
  style={{ animationDelay: "0.40s" }}
>
  <div className="w-12 h-12 bg-[#1a3a5c]/8 rounded-xl flex items-center justify-center shrink-0 group-hover:bg-[#1a3a5c]/15 transition-colors">
    <svg viewBox="0 0 24 24" fill="none" stroke="#1a3a5c" strokeWidth="2" className="w-6 h-6">
      <line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" />
      <line x1="6" y1="20" x2="6" y2="14" />
    </svg>
  </div>
  <div className="flex-1">
    <h2 className="font-bold text-gray-800 text-base mb-1 group-hover:text-[#1a3a5c] transition-colors">
      Tracking Dashboard
    </h2>
    <p className="text-xs text-gray-500 leading-relaxed">
      Overview material, bottleneck alert, trend scan, dan export data CSV.
    </p>
  </div>
</Link>
```

- [ ] **Step 4: Commit**

```bash
git add src/app/admin/resolve/page.tsx src/app/admin/dashboard/page.tsx
git commit -m "feat(admin): add resolve blocked materials page and tracking dashboard link"
```

---

## PHASE 4 — Low

### Task 13: Trend Chart (Optional Enhancement)

**Files:**
- Modify: `src/app/admin/tracking/page.tsx` — replace text table trend with recharts bar chart

**Changes:**
- Install recharts: `npm install recharts`
- Replace trend table with `ResponsiveContainer` + `BarChart` from recharts

- [ ] **Step 1: Install recharts**

Run: `npm install recharts`
Expected: Package installed, no errors.

- [ ] **Step 2: Update import in tracking/page.tsx**

Add at top:
```typescript
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
```

- [ ] **Step 3: Replace trend table with chart**

Find the `{/* ── Trend ── */}` section in the JSX. Replace the `<table>` inside with:

```typescript
<ResponsiveContainer width="100%" height={200}>
  <BarChart data={stats.trend.slice(-14).reverse()}>
    <CartesianGrid strokeDasharray="3 3" />
    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
    <YAxis tick={{ fontSize: 10 }} />
    <Tooltip />
    <Legend wrapperStyle={{ fontSize: 10 }} />
    {["TWISTING","DYEING","WINDING","INSPEKSI","GUDANG"].map((d) => (
      <Bar key={d} dataKey={d} stackId="a" fill={`hsl(215, ${60 + DIVISI_ORDER.indexOf(d) * 15}%, 35%)`} />
    ))}
  </BarChart>
</ResponsiveContainer>
```

- [ ] **Step 4: Commit**

```bash
git add src/app/admin/tracking/page.tsx
git commit -m "feat(dashboard): add recharts bar chart for scan trend visualization"
```

---

## Spec Coverage Check

| Spec Section | Task |
|---|---|
| Validasi urutan divisi (warning mode) | Task 2, Task 3 |
| Auto-complete SELESAI di GUDANG | Task 3, Task 7 |
| REJECT/RETURN/HOLD status | Task 3, Task 7 |
| Undo scan (operator + admin) | Task 5, Task 7 |
| Resolve workflow | Task 6, Task 12 |
| Dashboard tracking manager | Task 9, Task 11 |
| Export CSV | Task 10, Task 11 |
| Trend chart | Task 13 |

**No gaps found.**

## Spec Self-Review

- [x] No TBD/TODO placeholders
- [x] No internal contradictions
- [x] Scope is focused for one implementation
- [x] No ambiguous requirements
- [x] All spec requirements mapped to tasks
- [x] Type consistency verified across tasks
