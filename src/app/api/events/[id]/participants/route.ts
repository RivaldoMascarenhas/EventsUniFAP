import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ParticipantService, NON_RANGE_PARTICIPANT_FILTER } from "@/lib/services/participantService";
import { ParticipantProfileService } from "@/lib/services/participantProfileService";
import { participantSchema } from "@/lib/validations";
import { isValidCPF } from "@/lib/utils";
import { AuditService } from "@/lib/services/auditService";
import { AuditAction } from "@/lib/types/enums";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== "ADMIN" && session.user.role !== "OPERATOR")) {
      return NextResponse.json({ error: "Acesso restrito a administradores e operadores" }, { status: 403 });
    }

    const { id: eventId } = await params;
    const { searchParams } = new URL(req.url);

    const search = searchParams.get("search") || undefined;
    const category = searchParams.get("category") || undefined;
    const isEligibleParam = searchParams.get("isEligible");
    const isEligible = isEligibleParam !== null ? isEligibleParam === "true" : undefined;
    const excludeRangePlaceholders = searchParams.get("excludeRangePlaceholders") === "true";
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "100", 10);

    const result = await ParticipantService.getParticipants(eventId, {
      search,
      category,
      isEligible,
      excludeRangePlaceholders,
      page,
      limit,
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("[GET /api/events/[id]/participants]", error);
    return NextResponse.json({ error: error.message || "Erro ao buscar participantes" }, { status: 500 });
  }
}

import { realtimeService } from "@/lib/services/realtimeService";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== "ADMIN" && session.user.role !== "OPERATOR")) {
      return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
    }

    const { id: eventId } = await params;
    const body = await req.json();

    const validated = participantSchema.parse({
      ...body,
      eventId,
    });

    const regDigits = validated.registration ? validated.registration.replace(/\D/g, "") : "";
    const normalizedCpf =
      validated.cpf && validated.cpf.trim()
        ? validated.cpf.replace(/\D/g, "")
        : regDigits.length === 11 && isValidCPF(regDigits)
          ? regDigits
          : null;
    const normalizedRegistration =
      !validated.cpf && normalizedCpf && regDigits === normalizedCpf
        ? null
        : validated.registration?.trim() || null;

    const participant = await ParticipantService.registerParticipant({
      ...validated,
      cpf: normalizedCpf,
      registration: normalizedRegistration,
    });

    ParticipantProfileService.upsertFromRegistration({
      name: participant.name,
      cpf: normalizedCpf,
      registration: normalizedRegistration,
      email: participant.email,
      phone: participant.phone,
      category: participant.category,
    }).catch(() => {});

    await AuditService.log({
      userId: session.user.id,
      action: AuditAction.PARTICIPANT_CREATED,
      entity: "Participant",
      entityId: participant.id,
      metadata: { name: participant.name, ticketNumber: participant.ticketNumber },
    });

    // Realtime Broadcast to Presentation Screen & Admin Dashboards
    const totalParticipants = await prisma.participant.count({
      where: {
        eventId,
        ...NON_RANGE_PARTICIPANT_FILTER,
      },
    });

    realtimeService.publish(eventId, {
      type: "participant:registered",
      eventId,
      participantCount: totalParticipants,
      latestParticipant: {
        name: participant.name,
        ticketNumber: participant.ticketNumber,
      },
    }).catch(() => {});

    realtimeService.broadcastGlobalUpdate({
      type: "participant:registered",
      eventId,
      metadata: { participantCount: totalParticipants },
    }).catch(() => {});

    return NextResponse.json(participant, { status: 201 });
  } catch (error: any) {
    console.error("[POST /api/events/[id]/participants]", error);
    return NextResponse.json({ error: error.message || "Erro ao cadastrar participante" }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== "ADMIN") {
      return NextResponse.json({ error: "Apenas administradores podem limpar a lista de participantes" }, { status: 403 });
    }

    const { id: eventId } = await params;

    // Delete all real non-winner participants without completed draws, cleaning cancelled draw FKs first
    const deletedCount = await prisma.$transaction(async (tx) => {
      const targets = await tx.participant.findMany({
        where: {
          eventId,
          isWinner: false,
          ...NON_RANGE_PARTICIPANT_FILTER,
          Draw: { none: { status: "COMPLETED" } },
        },
        select: { id: true },
      });
      const targetIds = targets.map((t) => t.id);
      if (targetIds.length === 0) return 0;

      await tx.winner.deleteMany({
        where: { participantId: { in: targetIds } },
      });
      await tx.draw.deleteMany({
        where: { winnerParticipantId: { in: targetIds } },
      });
      const res = await tx.participant.deleteMany({
        where: { id: { in: targetIds } },
      });
      return res.count;
    });

    await AuditService.log({
      userId: session.user.id,
      action: AuditAction.PARTICIPANT_DELETED,
      entity: "Event",
      entityId: eventId,
      metadata: { action: "CLEAR_ALL_PARTICIPANTS", countDeleted: deletedCount },
    });

    const [remainingCount, latestRemaining] = await Promise.all([
      prisma.participant.count({
        where: {
          eventId,
          ...NON_RANGE_PARTICIPANT_FILTER,
        },
      }),
      prisma.participant.findFirst({
        where: {
          eventId,
          ...NON_RANGE_PARTICIPANT_FILTER,
        },
        orderBy: { registeredAt: "desc" },
        select: { name: true, ticketNumber: true },
      }),
    ]);

    realtimeService.publish(eventId, {
      type: "participant:registered",
      eventId,
      participantCount: remainingCount,
      latestParticipant: latestRemaining ?? null,
    }).catch(() => {});

    realtimeService.broadcastGlobalUpdate({
      type: "participant:registered",
      eventId,
      metadata: { participantCount: remainingCount },
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      countDeleted: deletedCount,
      remainingCount,
      message: `${deletedCount} participantes foram removidos com sucesso.`,
    });
  } catch (error: any) {
    console.error("[DELETE /api/events/[id]/participants]", error);
    return NextResponse.json({ error: error.message || "Erro ao limpar participantes" }, { status: 400 });
  }
}
