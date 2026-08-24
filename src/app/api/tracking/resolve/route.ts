import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { prisma } from "@/lib/prisma";
import { sessionOptions, SessionData } from "@/lib/session";
import { BLOCKED_STATUSES, DIVISI_ORDER, getNextDivisi, isBlockedStatus } from "@/lib/tracking";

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

    if (mode === "MANUAL" && target_divisi && !DIVISI_ORDER.includes(target_divisi as typeof DIVISI_ORDER[number])) {
      return NextResponse.json({ error: `target_divisi tidak valid. Nilai yang diizinkan: ${DIVISI_ORDER.join(", ")}.` }, { status: 400 });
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
