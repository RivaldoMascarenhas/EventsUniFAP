import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ParticipantProfileService } from "@/lib/services/participantProfileService";
import { participantProfileSchema } from "@/lib/validations";
import { AuditService } from "@/lib/services/auditService";
import { AuditAction } from "@/lib/types/enums";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== "ADMIN" && session.user.role !== "OPERATOR")) {
      return NextResponse.json(
        { error: "Acesso restrito a administradores e operadores" },
        { status: 403 }
      );
    }

    const { id } = await params;
    const body = await req.json();
    const validated = participantProfileSchema.parse(body);

    const updated = await ParticipantProfileService.updateProfile(id, validated);

    await AuditService.log({
      userId: session.user.id,
      action: AuditAction.PARTICIPANT_UPDATED,
      entity: "ParticipantProfile",
      entityId: id,
      metadata: { name: updated.name },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error("[PATCH /api/participants/profiles/[id]]", error);
    return NextResponse.json(
      { error: error.message || "Erro ao atualizar perfil de participante" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Apenas administradores podem excluir perfis de participantes" },
        { status: 403 }
      );
    }

    const { id } = await params;
    const deleted = await ParticipantProfileService.deleteProfile(id);

    await AuditService.log({
      userId: session.user.id,
      action: AuditAction.PARTICIPANT_DELETED,
      entity: "ParticipantProfile",
      entityId: id,
      metadata: { name: deleted.name },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("[DELETE /api/participants/profiles/[id]]", error);
    return NextResponse.json(
      { error: error.message || "Erro ao excluir perfil de participante" },
      { status: 400 }
    );
  }
}
