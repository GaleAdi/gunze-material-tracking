import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { DIVISI_ORDER, BLOCKED_STATUSES } from "@/lib/tracking";

const DEFAULT_DAYS = 7;
const BOTTLENECK_THRESHOLD_MS = 3 * 24 * 60 * 60 * 1000; // 3 days

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const days = parseInt(searchParams.get("days") ?? String(DEFAULT_DAYS), 10);
  const clamped = Math.min(Math.max(days, 1), 365);

  try {
    const since = new Date();
    since.setDate(since.getDate() - clamped);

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
        status_terakhir: { notIn: [...BLOCKED_STATUSES] },
        NOT: { status_terakhir: null },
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
    for (let i = 0; i < clamped; i++) {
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
