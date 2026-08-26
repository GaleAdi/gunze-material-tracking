import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { scanSessionOptions, getPinEnv, VALID_DIVISI, ScanSessionData } from "@/lib/scan-session";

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
    const session = await getIronSession<{ scan: ScanSessionData }>(request, response, scanSessionOptions);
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
