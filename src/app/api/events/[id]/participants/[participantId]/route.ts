import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AuditService } from "@/lib/services/auditService";
import { AuditAction, PrizeStatus } from "@/lib/types/enums";
import { realtimeService } from "@/lib/services/realtimeService";
import { NON_RANGE_PARTICIPANT_FILTER } from "@/lib/services/participantService";
import { ParticipantProfileService } from "@/lib/services/participantProfileService";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; participantId: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== "ADMIN" && session.user.role !== "OPERATOR")) {
      return NextResponse.json({ error: "Acesso restrito a administradores e operadores" }, { status: 403 });
    }

    const { id: eventId, participantId } = await params;

    const participant = await prisma.participant.findFirst({
      where: {
        id: participantId,
        eventId,
      },
      include: {
        drawsWon: true,
        Draw: true,
      },
    });

    if (!participant) {
      return NextResponse.json({ error: "Participante não encontrado neste evento" }, { status: 404 });
    }

    const hasActiveWin =
      participant.isWinner ||
      participant.drawsWon.length > 0 ||
      participant.Draw.some((d) => d.status === "COMPLETED");

    if (hasActiveWin && session.user.role !== "ADMIN") {
      return NextResponse.json(
        {
          error:
            "Este participante é vencedor de um sorteio ativo. Anule o sorteio antes ou solicite a exclusão a um administrador.",
        },
        { status: 400 }
      );
    }

    // Delete participant and clean dependent Draw/Winner rows atomically
    await prisma.$transaction(async (tx) => {
      const participantDraws = await tx.draw.findMany({
        where: { winnerParticipantId: participantId },
        select: { id: true, prizeId: true, status: true },
      });
      const drawIds = participantDraws.map((d) => d.id);
      const completedPrizeIds = Array.from(
        new Set(participantDraws.filter((d) => d.status === "COMPLETED").map((d) => d.prizeId))
      );

      await tx.winner.deleteMany({
        where: drawIds.length > 0 ? { OR: [{ participantId }, { drawId: { in: drawIds } }] } : { participantId },
      });

      if (drawIds.length > 0) {
        await tx.draw.deleteMany({
          where: { id: { in: drawIds } },
        });
      }

      for (const prizeId of completedPrizeIds) {
        const remainingCompleted = await tx.draw.count({
          where: { prizeId, status: "COMPLETED" },
        });
        if (remainingCompleted === 0) {
          await tx.prize.update({
            where: { id: prizeId },
            data: { status: PrizeStatus.AVAILABLE },
          });
        }
      }

      await tx.participant.delete({
        where: { id: participantId },
      });
    });

    await AuditService.log({
      userId: session.user.id,
      action: AuditAction.PARTICIPANT_DELETED,
      entity: "Participant",
      entityId: participant.id,
      metadata: {
        name: participant.name,
        ticketNumber: participant.ticketNumber,
        eventId,
        cleanedDraws: participant.Draw.length,
      },
    });

    // Realtime Broadcast to Presentation Screen & Admin Dashboards
    const [totalParticipants, latestRemaining] = await Promise.all([
      prisma.participant.count({
        where: { eventId, ...NON_RANGE_PARTICIPANT_FILTER },
      }),
      prisma.participant.findFirst({
        where: { eventId, ...NON_RANGE_PARTICIPANT_FILTER },
        orderBy: { registeredAt: "desc" },
        select: { name: true, ticketNumber: true },
      }),
    ]);

    if (hasActiveWin && realtimeService.getState(eventId).winner?.winner?.id === participantId) {
      realtimeService.publish(eventId, {
        type: "draw:cancel",
        eventId,
        state: "IDLE",
      }).catch(() => {});
    }

    realtimeService.publish(eventId, {
      type: "participant:registered",
      eventId,
      participantCount: totalParticipants,
      latestParticipant: latestRemaining ?? null,
    }).catch(() => {});

    realtimeService.broadcastGlobalUpdate({
      type: "participant:registered",
      eventId,
      metadata: { participantCount: totalParticipants },
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: `Participante "${participant.name}" (#${participant.ticketNumber}) excluído com sucesso.`,
      remainingCount: totalParticipants,
    });
  } catch (error: any) {
    console.error("[DELETE /api/events/[id]/participants/[participantId]]", error);
    return NextResponse.json({ error: error.message || "Erro ao excluir participante" }, { status: 400 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; participantId: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== "ADMIN" && session.user.role !== "OPERATOR")) {
      return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
    }

    const { id: eventId, participantId } = await params;
    const body = await req.json();

    const participant = await prisma.participant.findFirst({
      where: { id: participantId, eventId },
    });

    if (!participant) {
      return NextResponse.json({ error: "Participante não encontrado" }, { status: 404 });
    }

    const updated = await prisma.participant.update({
      where: { id: participantId },
      data: {
        name: body.name !== undefined ? body.name.trim() : undefined,
        registration: body.registration !== undefined ? (body.registration ? body.registration.trim() : null) : undefined,
        cpf: body.cpf !== undefined ? (body.cpf ? body.cpf.replace(/\D/g, "") : null) : undefined,
        email: body.email !== undefined ? (body.email ? body.email.trim().toLowerCase() : null) : undefined,
        phone: body.phone !== undefined ? (body.phone ? body.phone.trim() : null) : undefined,
        category: body.category !== undefined ? (body.category ? body.category.trim() : "Geral") : undefined,
        isEligible: body.isEligible !== undefined ? Boolean(body.isEligible) : undefined,
      },
    });

    if (updated.cpf || updated.registration) {
      ParticipantProfileService.upsertFromRegistration({
        name: updated.name,
        cpf: updated.cpf,
        registration: updated.registration,
        email: updated.email,
        phone: updated.phone,
        category: updated.category,
      }).catch(() => {});
    }

    await AuditService.log({
      userId: session.user.id,
      action: AuditAction.PARTICIPANT_UPDATED,
      entity: "Participant",
      entityId: updated.id,
      metadata: { name: updated.name, isEligible: updated.isEligible },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error("[PATCH /api/events/[id]/participants/[participantId]]", error);
    return NextResponse.json({ error: error.message || "Erro ao atualizar participante" }, { status: 400 });
  }
}
