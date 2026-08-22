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
