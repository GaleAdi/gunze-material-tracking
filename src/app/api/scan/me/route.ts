import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { scanSessionOptions } from "@/lib/scan-session";
import { ScanSessionData } from "@/lib/session";

export async function GET(request: NextRequest) {
  try {
    const response = NextResponse.next({ request });
    const session = await getIronSession<{ scan: ScanSessionData }>(
      request,
      response,
      scanSessionOptions
    );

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
