import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NON_RANGE_PARTICIPANT_FILTER } from "@/lib/services/participantService";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
    }

    const [
      totalEvents,
      activeEventsCount,
      scheduledEventsCount,
      finishedEventsCount,
      totalParticipants,
      totalDraws,
      totalWinners,
      latestEventsRaw,
      latestDraws,
      realParticipantCounts,
    ] = await Promise.all([
      prisma.event.count(),
      prisma.event.count({ where: { status: "ACTIVE" } }),
      prisma.event.count({ where: { status: "SCHEDULED" } }),
      prisma.event.count({ where: { status: "FINISHED" } }),
      prisma.participant.count({ where: NON_RANGE_PARTICIPANT_FILTER }),
      prisma.draw.count({ where: { status: "COMPLETED" } }),
      prisma.winner.count(),
      prisma.event.findMany({
        orderBy: { createdAt: "desc" },
        take: 4,
        include: {
          _count: {
            select: { participants: true, prizes: true, winners: true, draws: true },
          },
        },
      }),
      prisma.draw.findMany({
        where: { status: "COMPLETED" },
        orderBy: { timestamp: "desc" },
        take: 6,
        include: {
          event: { select: { id: true, name: true, slug: true } },
          prize: { select: { name: true, sponsor: { select: { name: true } } } },
          winnerParticipant: { select: { name: true, ticketNumber: true, category: true } },
        },
      }),
      prisma.participant.groupBy({
        by: ["eventId"],
        where: NON_RANGE_PARTICIPANT_FILTER,
        _count: { _all: true },
      }),
    ]);

    const realCountMap = new Map(realParticipantCounts.map((c) => [c.eventId, c._count._all]));
    const latestEvents = latestEventsRaw.map((ev) => ({
      ...ev,
      _count: {
        ...ev._count,
        participants: realCountMap.get(ev.id) ?? 0,
      },
    }));

    return NextResponse.json(
      {
        metrics: {
          totalEvents,
          activeEventsCount,
          scheduledEventsCount,
          finishedEventsCount,
          totalParticipants,
          totalDraws,
          totalWinners,
        },
        latestEvents,
        latestDraws,
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Erro ao carregar dashboard" }, { status: 500 });
  }
}
