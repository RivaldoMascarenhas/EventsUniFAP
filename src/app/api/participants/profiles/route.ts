import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ParticipantProfileService } from "@/lib/services/participantProfileService";
import { participantProfileSchema } from "@/lib/validations";
import { AuditService } from "@/lib/services/auditService";
import { AuditAction } from "@/lib/types/enums";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== "ADMIN" && session.user.role !== "OPERATOR")) {
      return NextResponse.json(
        { error: "Acesso restrito a administradores e operadores" },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || undefined;
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "50", 10);

    const result = await ParticipantProfileService.listProfiles({
      search,
      page: Number.isNaN(page) ? 1 : page,
      limit: Number.isNaN(limit) ? 50 : limit,
    });

    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error: any) {
    console.error("[GET /api/participants/profiles]", error);
    return NextResponse.json(
      { error: error.message || "Erro ao listar perfis de participantes" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== "ADMIN" && session.user.role !== "OPERATOR")) {
      return NextResponse.json(
        { error: "Apenas administradores e operadores podem cadastrar perfis" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const validated = participantProfileSchema.parse(body);

    const created = await ParticipantProfileService.createProfile(validated);

    await AuditService.log({
      userId: session.user.id,
      action: AuditAction.PARTICIPANT_CREATED,
      entity: "ParticipantProfile",
      entityId: created.id,
      metadata: {
        name: created.name,
        hasCpf: Boolean(created.cpf),
        registration: created.registration,
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error: any) {
    console.error("[POST /api/participants/profiles]", error);
    return NextResponse.json(
      { error: error.message || "Erro ao cadastrar perfil de participante" },
      { status: 400 }
    );
  }
}
