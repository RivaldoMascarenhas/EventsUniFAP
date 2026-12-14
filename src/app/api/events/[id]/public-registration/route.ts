import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ParticipantService, NON_RANGE_PARTICIPANT_FILTER } from "@/lib/services/participantService";
import { ParticipantProfileService } from "@/lib/services/participantProfileService";
import { publicQuickCheckInSchema, publicRegistrationSchema } from "@/lib/validations";
import { isValidCPF, getEventRegistrationStatus } from "@/lib/utils";
import { rateLimiter } from "@/lib/security/rateLimiter";
import { realtimeService } from "@/lib/services/realtimeService";

function buildPublicParticipantResponse(
  participant: { id: string; name: string; ticketNumber: number; registeredAt: Date },
  eventName: string
) {
  return {
    id: participant.id,
    name: participant.name,
    ticketNumber: participant.ticketNumber,
    eventName,
    registeredAt: participant.registeredAt,
  };
}

async function broadcastParticipantJoined(
  eventId: string,
  participant: { name: string; ticketNumber: number }
) {
  const totalParticipants = await prisma.participant.count({
    where: {
      eventId,
      ...NON_RANGE_PARTICIPANT_FILTER,
    },
  });

  realtimeService
    .publish(eventId, {
      type: "participant:registered",
      eventId,
      participantCount: totalParticipants,
      latestParticipant: {
        name: participant.name,
        ticketNumber: participant.ticketNumber,
      },
    })
    .catch(() => {});

  realtimeService
    .broadcastGlobalUpdate({
      type: "participant:registered",
      eventId,
      metadata: { participantCount: totalParticipants },
    })
    .catch(() => {});
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: eventId } = await params;
    const body = await req.json();

    // 1. Anti-Bot Honeypot Trap
    if (body._hp_unifap || body.botField) {
      return NextResponse.json({ success: true, message: "Inscrição processada" }, { status: 200 });
    }

    // 2. Anti-Flood Rate Limiting (campus Wi-Fi NAT-safe per IP + per document)
    const clientIp =
      req.headers.get("cf-connecting-ip")?.trim() ||
      req.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
      req.headers.get("x-real-ip")?.trim() ||
      "127.0.0.1";

    const { allowed: ipAllowed } = rateLimiter.check(`qr-ip:${eventId}:${clientIp}`, 120, 60000);
    if (!ipAllowed) {
      return NextResponse.json(
        {
          error: "Muitas inscrições simultâneas desta rede. Aguarde alguns segundos e tente novamente.",
        },
        { status: 429 }
      );
    }

    if (typeof body.registration === "string" && body.registration.trim().length > 0) {
      const docKey = body.registration.trim().replace(/\s+/g, "").toLowerCase();
      const { allowed: docAllowed } = rateLimiter.check(`qr-doc:${eventId}:${docKey}`, 10, 60000);
      if (!docAllowed) {
        return NextResponse.json(
          {
            error: "Limite de tentativas excedido para este documento. Aguarde 1 minuto para tentar novamente.",
          },
          { status: 429 }
        );
      }
    }

    const event = await prisma.event.findUnique({
      where: { id: eventId },
      select: {
        id: true,
        name: true,
        status: true,
        date: true,
        time: true,
        registrationOpenRule: true,
        registrationCustomOpensAt: true,
      },
    });

    if (!event) {
      return NextResponse.json({ error: "Evento não encontrado." }, { status: 404 });
    }

    const regStatus = getEventRegistrationStatus(event);
    if (!regStatus.isOpen) {
      return NextResponse.json(
        { error: regStatus.reason || "As inscrições para este evento ainda não estão abertas." },
        { status: 400 }
      );
    }

    // 3A. Fast 1-Step Quick Check-In (CPF or Matrícula lookup from permanent profile)
    if (body.quickCheckIn === true) {
      const quickParsed = publicQuickCheckInSchema.parse({
        ...body,
        eventId,
      });

      const rawDoc = quickParsed.registration.trim();
      const cleanDoc = rawDoc.replace(/\D/g, "");
      let isCpf = false;

      if (cleanDoc.length === 11) {
        if (!isValidCPF(cleanDoc)) {
          return NextResponse.json(
            { error: "O CPF informado é inválido. Por favor, verifique os 11 dígitos digitados." },
            { status: 400 }
          );
        }
        isCpf = true;
      }

      const existingInEvent = await prisma.participant.findFirst({
        where: {
          eventId: event.id,
          OR: isCpf
            ? [{ cpf: cleanDoc }, { registration: cleanDoc }, { registration: rawDoc }]
            : [{ registration: rawDoc }],
        },
      });

      if (existingInEvent) {
        return NextResponse.json(
          {
            success: true,
            alreadyRegistered: true,
            message: `Você já está inscrito neste sorteio! Seu Número da Sorte é #${existingInEvent.ticketNumber}.`,
            participant: buildPublicParticipantResponse(existingInEvent, event.name),
          },
          { status: 200 }
        );
      }

      const savedProfile = await ParticipantProfileService.findByDocument(rawDoc);
      if (!savedProfile) {
        return NextResponse.json({ needsRegistration: true }, { status: 200 });
      }

      const profileEmailTaken = savedProfile.email
        ? await prisma.participant.findFirst({
            where: { eventId: event.id, email: savedProfile.email.toLowerCase() },
            select: { id: true },
          })
        : null;

      const resolvedCpf = savedProfile.cpf || (isCpf ? cleanDoc : null);
      const resolvedRegistration =
        savedProfile.registration && savedProfile.registration !== resolvedCpf
          ? savedProfile.registration
          : !isCpf
            ? rawDoc
            : null;

      try {
        const participant = await ParticipantService.registerParticipant({
          eventId: event.id,
          name: savedProfile.name.trim(),
          cpf: resolvedCpf,
          registration: resolvedRegistration,
          email: profileEmailTaken ? null : savedProfile.email,
          phone: savedProfile.phone,
          category: savedProfile.category || "Aluno de Graduação",
          isEligible: true,
        });

        ParticipantProfileService.upsertFromRegistration({
          name: participant.name,
          cpf: resolvedCpf,
          registration: resolvedRegistration,
          email: savedProfile.email,
          phone: savedProfile.phone,
          category: participant.category,
        }).catch(() => {});

        await broadcastParticipantJoined(event.id, participant);

        return NextResponse.json(
          {
            success: true,
            alreadyRegistered: false,
            quickRegistered: true,
            participant: buildPublicParticipantResponse(participant, event.name),
          },
          { status: 201 }
        );
      } catch (quickErr: any) {
        const existingAfterRace = await prisma.participant.findFirst({
          where: {
            eventId: event.id,
            OR: isCpf
              ? [{ cpf: cleanDoc }, { registration: cleanDoc }, { registration: rawDoc }]
              : [{ registration: rawDoc }],
          },
        });
        if (existingAfterRace) {
          return NextResponse.json(
            {
              success: true,
              alreadyRegistered: true,
              message: `Você já está inscrito neste sorteio! Seu Número da Sorte é #${existingAfterRace.ticketNumber}.`,
              participant: buildPublicParticipantResponse(existingAfterRace, event.name),
            },
            { status: 200 }
          );
        }
        throw quickErr;
      }
    }

    // 3B. Full First-Time Registration
    const validated = publicRegistrationSchema.parse({
      ...body,
      eventId,
    });

    const rawDoc = validated.registration.trim();
    const cleanDoc = rawDoc.replace(/\D/g, "");
    let isCpf = false;
    let isMatricula = false;

    if (cleanDoc.length === 11) {
      if (!isValidCPF(cleanDoc)) {
        return NextResponse.json(
          {
            error: "O CPF informado é inválido. Por favor, verifique os 11 dígitos digitados.",
          },
          { status: 400 }
        );
      }
      isCpf = true;
    } else {
      isMatricula = true;
    }

    const dupConditions: any[] = [];
    if (isCpf) {
      dupConditions.push({ cpf: cleanDoc }, { registration: cleanDoc }, { registration: rawDoc });
    }
    if (isMatricula) {
      dupConditions.push({ registration: rawDoc });
    }
    if (validated.email && validated.email.trim()) {
      dupConditions.push({ email: validated.email.trim().toLowerCase() });
    }

    const existing = await prisma.participant.findFirst({
      where: {
        eventId: event.id,
        OR: dupConditions,
      },
    });

    if (existing) {
      return NextResponse.json(
        {
          success: true,
          alreadyRegistered: true,
          message: `Você já está inscrito neste sorteio! Seu Número da Sorte é #${existing.ticketNumber}.`,
          participant: buildPublicParticipantResponse(existing, event.name),
        },
        { status: 200 }
      );
    }

    try {
      const cleanEmail = validated.email ? validated.email.trim().toLowerCase() : null;
      const cleanPhone = validated.phone ? validated.phone.trim() : null;
      const cleanCategory = validated.category || "Aluno de Graduação";

      const participant = await ParticipantService.registerParticipant({
        eventId: event.id,
        name: validated.name.trim(),
        cpf: isCpf ? cleanDoc : null,
        registration: isMatricula ? rawDoc : null,
        email: cleanEmail,
        phone: cleanPhone,
        category: cleanCategory,
        isEligible: true,
      });

      // Persist permanent profile for future 1-step CPF check-ins
      ParticipantProfileService.upsertFromRegistration({
        name: participant.name,
        cpf: isCpf ? cleanDoc : null,
        registration: isMatricula ? rawDoc : null,
        email: cleanEmail,
        phone: cleanPhone,
        category: cleanCategory,
      }).catch(() => {});

      await broadcastParticipantJoined(event.id, participant);

      return NextResponse.json(
        {
          success: true,
          alreadyRegistered: false,
          participant: buildPublicParticipantResponse(participant, event.name),
        },
        { status: 201 }
      );
    } catch (regError: any) {
      const existingAfterRace = await prisma.participant.findFirst({
        where: {
          eventId: event.id,
          OR: dupConditions,
        },
      });

      if (existingAfterRace) {
        return NextResponse.json(
          {
            success: true,
            alreadyRegistered: true,
            message: `Você já está inscrito neste sorteio! Seu Número da Sorte é #${existingAfterRace.ticketNumber}.`,
            participant: buildPublicParticipantResponse(existingAfterRace, event.name),
          },
          { status: 200 }
        );
      }

      throw regError;
    }
  } catch (error: any) {
    console.error("[POST /api/events/[id]/public-registration]", error);
    const zodMessage = error?.issues?.[0]?.message || error?.errors?.[0]?.message;
    return NextResponse.json(
      { error: zodMessage || error.message || "Erro ao realizar inscrição" },
      { status: 400 }
    );
  }
}
