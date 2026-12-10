import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { isValidCPF } from "@/lib/utils";
import { ParticipantProfileInput } from "@/lib/validations";

function normalizeProfileFields(input: ParticipantProfileInput) {
  const cleanName = input.name.trim();
  const rawCpf = input.cpf ? input.cpf.replace(/\D/g, "") : "";
  if (rawCpf.length > 0 && !isValidCPF(rawCpf)) {
    throw new Error("CPF inválido. Verifique os 11 dígitos informados.");
  }

  const rawReg = input.registration ? input.registration.trim() : "";
  const rawEmail = input.email ? input.email.trim().toLowerCase() : "";
  const rawPhone = input.phone ? input.phone.trim() : "";
  const rawCategory = input.category ? input.category.trim() : "";

  return {
    name: cleanName,
    cpf: rawCpf.length > 0 ? rawCpf : null,
    registration: rawReg.length > 0 ? rawReg : null,
    email: rawEmail.length > 0 ? rawEmail : null,
    phone: rawPhone.length > 0 ? rawPhone : null,
    category: rawCategory.length > 0 ? rawCategory : null,
  };
}

export class ParticipantProfileService {
  /**
   * Finds a permanent participant profile by CPF or Matrícula, with fallback to past events.
   */
  public static async findByDocument(rawDoc: string) {
    const trimmed = rawDoc.trim();
    const cleanDigits = trimmed.replace(/\D/g, "");
    if (!trimmed) return null;

    const docConditions: Prisma.ParticipantProfileWhereInput[] = [];
    const participantDocConditions: Prisma.ParticipantWhereInput[] = [];

    if (cleanDigits.length === 11) {
      docConditions.push({ cpf: cleanDigits }, { registration: cleanDigits }, { registration: trimmed });
      participantDocConditions.push({ cpf: cleanDigits }, { registration: cleanDigits }, { registration: trimmed });
    } else {
      docConditions.push({ registration: trimmed });
      participantDocConditions.push({ registration: trimmed });
      if (cleanDigits.length > 0 && cleanDigits !== trimmed) {
        docConditions.push({ registration: cleanDigits });
        participantDocConditions.push({ registration: cleanDigits });
      }
    }

    const profile = await prisma.participantProfile.findFirst({
      where: { OR: docConditions },
      orderBy: { updatedAt: "desc" },
    });

    if (profile) {
      return {
        id: profile.id,
        name: profile.name,
        cpf: profile.cpf,
        registration: profile.registration,
        email: profile.email,
        phone: profile.phone,
        category: profile.category,
        source: "profile" as const,
      };
    }

    const historical = await prisma.participant.findFirst({
      where: {
        anonymizedAt: null,
        AND: [
          {
            OR: [
              { category: null },
              { category: { not: "Sorteio por Intervalo" } },
            ],
          },
          { OR: participantDocConditions },
        ],
      },
      orderBy: { registeredAt: "desc" },
    });

    if (!historical) return null;

    const resolvedCpf =
      historical.cpf ||
      (cleanDigits.length === 11 && isValidCPF(cleanDigits) ? cleanDigits : null);

    return {
      id: historical.id,
      name: historical.name,
      cpf: resolvedCpf,
      registration: historical.registration,
      email: historical.email,
      phone: historical.phone,
      category: historical.category,
      source: "historical" as const,
    };
  }

  /**
   * Creates or refreshes a permanent profile whenever a participant registers in an event.
   */
  public static async upsertFromRegistration(input: ParticipantProfileInput) {
    const normalized = normalizeProfileFields(input);
    if (!normalized.cpf && !normalized.registration) {
      return null;
    }

    const byCpf = normalized.cpf
      ? await prisma.participantProfile.findUnique({ where: { cpf: normalized.cpf } })
      : null;
    const byReg = normalized.registration
      ? await prisma.participantProfile.findUnique({ where: { registration: normalized.registration } })
      : null;

    const target = byCpf || byReg;
    if (target) {
      return await prisma.participantProfile.update({
        where: { id: target.id },
        data: {
          name: normalized.name,
          ...(normalized.cpf && (!byCpf || byCpf.id === target.id) ? { cpf: normalized.cpf } : {}),
          ...(normalized.registration && (!byReg || byReg.id === target.id)
            ? { registration: normalized.registration }
            : {}),
          email: normalized.email ?? target.email,
          phone: normalized.phone ?? target.phone,
          category: normalized.category ?? target.category,
        },
      });
    }

    return await prisma.participantProfile.create({
      data: normalized,
    });
  }

  /**
   * Paginated listing and search for Admin profile management.
   */
  public static async listProfiles(options?: { search?: string; page?: number; limit?: number }) {
    const page = Math.max(1, options?.page || 1);
    const limit = Math.min(200, Math.max(1, options?.limit || 50));
    const skip = (page - 1) * limit;
    const rawSearch = (options?.search || "").trim();
    const cleanDigits = rawSearch.replace(/\D/g, "");

    const where: Prisma.ParticipantProfileWhereInput = {};
    if (rawSearch) {
      const orClauses: Prisma.ParticipantProfileWhereInput[] = [
        { name: { contains: rawSearch, mode: "insensitive" } },
        { registration: { contains: rawSearch, mode: "insensitive" } },
        { email: { contains: rawSearch, mode: "insensitive" } },
        { phone: { contains: rawSearch, mode: "insensitive" } },
        { category: { contains: rawSearch, mode: "insensitive" } },
      ];
      if (cleanDigits.length > 0) {
        orClauses.push({ cpf: { contains: cleanDigits } });
      }
      where.OR = orClauses;
    }

    const [total, items] = await Promise.all([
      prisma.participantProfile.count({ where }),
      prisma.participantProfile.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        take: limit,
        skip,
      }),
    ]);

    return {
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      items,
    };
  }

  public static async createProfile(input: ParticipantProfileInput) {
    const normalized = normalizeProfileFields(input);
    if (!normalized.cpf && !normalized.registration) {
      throw new Error("Informe pelo menos o CPF ou a Matrícula do participante.");
    }

    if (normalized.cpf) {
      const dupCpf = await prisma.participantProfile.findUnique({ where: { cpf: normalized.cpf } });
      if (dupCpf) {
        throw new Error("Já existe um perfil cadastrado com este CPF.");
      }
    }

    if (normalized.registration) {
      const dupReg = await prisma.participantProfile.findUnique({
        where: { registration: normalized.registration },
      });
      if (dupReg) {
        throw new Error("Já existe um perfil cadastrado com esta matrícula.");
      }
    }

    return await prisma.participantProfile.create({ data: normalized });
  }

  public static async updateProfile(id: string, input: ParticipantProfileInput) {
    const existing = await prisma.participantProfile.findUnique({ where: { id } });
    if (!existing) {
      throw new Error("Perfil de participante não encontrado.");
    }

    const normalized = normalizeProfileFields(input);
    if (!normalized.cpf && !normalized.registration) {
      throw new Error("Informe pelo menos o CPF ou a Matrícula do participante.");
    }

    if (normalized.cpf) {
      const dupCpf = await prisma.participantProfile.findFirst({
        where: { cpf: normalized.cpf, id: { not: id } },
      });
      if (dupCpf) {
        throw new Error("Já existe outro perfil cadastrado com este CPF.");
      }
    }

    if (normalized.registration) {
      const dupReg = await prisma.participantProfile.findFirst({
        where: { registration: normalized.registration, id: { not: id } },
      });
      if (dupReg) {
        throw new Error("Já existe outro perfil cadastrado com esta matrícula.");
      }
    }

    return await prisma.participantProfile.update({
      where: { id },
      data: normalized,
    });
  }

  public static async deleteProfile(id: string) {
    const existing = await prisma.participantProfile.findUnique({ where: { id } });
    if (!existing) {
      throw new Error("Perfil de participante não encontrado.");
    }

    return await prisma.participantProfile.delete({ where: { id } });
  }
}
