import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { prisma } from "@/lib/prisma";
import { VALID_STATUS, isBlockedStatus, validateDivisiSequence } from "@/lib/tracking";
import { scanSessionOptions, ScanSessionData } from "@/lib/scan-session";

export async function POST(request: NextRequest) {
  try {
    // Verify scan session
    const session = await getIronSession<{ scan: ScanSessionData }>(request, new Response(), scanSessionOptions);
    if (!session.scan?.isLoggedIn) {
      return NextResponse.json(
        { error: "Unauthorized. Silakan login terlebih dahulu." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { barcode, divisi, status, catatan } = body;

    // Verify divisi matches session — prevent cross-divisi abuse
    if (session.scan.divisi !== divisi) {
      return NextResponse.json(
        { error: "Divisi tidak sesuai dengan sesi login. Silakan logout dan login ulang." },
        { status: 403 }
      );
    }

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
