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
    is_undone: false,
  };
  if (divisi) where.divisi = divisi;
  if (status) where.status = status;

  const entries = await prisma.trackingHistory.findMany({
    where,
    orderBy: { timestamp: "asc" },
    include: { material: { select: { barcode: true, nama_material: true } } },
  });

  const rows = entries.map((e) => {
    // Extract resolved_from from catatan for RESOLVED entries
    const catatanStr = e.catatan ?? "";
    const resolvedFromMatch = catatanStr.match(/Resolved dari (\S+)/);
    const resolvedFrom = resolvedFromMatch ? resolvedFromMatch[1] : "";

    const escape = (v: string) => (v ?? "").replace(/"/g, '""');

    return [
      e.material.barcode,
      escape(e.material.nama_material),
      e.divisi,
      e.status,
      escape(catatanStr),
      new Date(e.timestamp).toISOString(),
      e.is_warning ? "YES" : "NO",
      resolvedFrom,
    ];
  });

  const csv = [
    "barcode,nama_material,divisi,status,catatan,timestamp,is_warning,resolved_from",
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
