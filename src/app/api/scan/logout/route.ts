import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { scanSessionOptions } from "@/lib/scan-session";
import { ScanSessionData } from "@/lib/session";

export async function POST(request: NextRequest) {
  try {
    const response = NextResponse.json({ success: true });
    const session = await getIronSession<{ scan: ScanSessionData }>(
      request,
      response,
      scanSessionOptions
    );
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
