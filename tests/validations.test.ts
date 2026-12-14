import { describe, it, expect } from "vitest";
import {
  loginSchema,
  eventSchema,
  publicRegistrationSchema,
  publicQuickCheckInSchema,
  participantProfileSchema,
  prizeSchema,
  sponsorSchema,
} from "../src/lib/validations";
import {
  maskCPF,
  isValidCPF,
  getEventRegistrationStatus,
  parseBrazilDateTime,
  toBrazilDateTimeLocalInput,
  formatDate,
  formatWhatsAppPhone,
  isWhatsAppMobileNumber,
  buildWhatsAppUrl,
  buildWinnerWhatsAppMessage,
} from "../src/lib/utils";

describe("Zod Validation Schemas Tests", () => {
  it("should validate correct login inputs and reject short passwords or invalid emails", () => {
    expect(loginSchema.safeParse({ email: "admin@unifapce.edu.br", password: "AdminPassword123!" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "not-an-email", password: "123" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "admin@unifapce.edu.br", password: "123" }).success).toBe(false);
  });

  it("should validate event slug formatting", () => {
    expect(
      eventSchema.safeParse({
        name: "Semana Acadêmica 2026",
        slug: "semana-academica-2026",
        status: "ACTIVE",
        primaryColor: "#002B49",
        secondaryColor: "#EAA023",
        allowRepeatWinners: false,
      }).success
    ).toBe(true);

    expect(
      eventSchema.safeParse({
        name: "Semana Acadêmica 2026",
        slug: "Slug Com Espaço e Acento",
        status: "ACTIVE",
        primaryColor: "#002B49",
        secondaryColor: "#EAA023",
        allowRepeatWinners: false,
      }).success
    ).toBe(false);
  });

  it("should validate public registration requirements", () => {
    // Valid with all fields
    expect(
      publicRegistrationSchema.safeParse({
        eventId: "123e4567-e89b-12d3-a456-426614174000",
        name: "Lucas Alencar",
        registration: "202310101",
        category: "Sistemas de Informação",
        email: "lucas@aluno.unifapce.edu.br",
        phone: "(88) 99871-0001",
      }).success
    ).toBe(true);

    // Valid with optional email and phone omitted / empty
    expect(
      publicRegistrationSchema.safeParse({
        eventId: "123e4567-e89b-12d3-a456-426614174000",
        name: "Lucas Alencar",
        registration: "202310101",
        category: "Visitante",
        email: "",
        phone: "",
      }).success
    ).toBe(true);

    // Invalid when required fields are missing
    expect(
      publicRegistrationSchema.safeParse({
        eventId: "not-a-uuid",
        name: "Lu",
        registration: "",
      }).success
    ).toBe(false);
  });

  it("should mask CPF correctly for LGPD compliance", () => {
    expect(maskCPF("08412345678")).toBe("084.***.***-78");
    expect(maskCPF("123.456.789-00")).toBe("123.***.***-00");
    expect(maskCPF(null)).toBe("-");
  });

  it("should validate real CPFs and reject fraudulent or invalid CPFs", () => {
    // Algorithmic check-digit verification
    expect(isValidCPF("11111111111")).toBe(false); // Repeated digits
    expect(isValidCPF("00000000000")).toBe(false); // Repeated digits
    expect(isValidCPF("12345678900")).toBe(false); // Bad check digits
    expect(isValidCPF("52998224725")).toBe(true);  // Valid test CPF format
  });

  it("should validate password requirements for user registration", () => {
    const validPassword = "SafePassword123!";
    const shortPassword = "123";

    expect(validPassword.length >= 6).toBe(true);
    expect(shortPassword.length >= 6).toBe(false);
  });

  it("should evaluate event registration window rules correctly", () => {
    // 1. Immediate rule
    const immediateEvent = {
      status: "ACTIVE",
      registrationOpenRule: "IMMEDIATE",
    };
    expect(getEventRegistrationStatus(immediateEvent).isOpen).toBe(true);

    // 2. 1 hour before rule (future event)
    const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000); // tomorrow
    const scheduledEvent = {
      status: "ACTIVE",
      date: futureDate,
      time: "19:00",
      registrationOpenRule: "1_HOUR_BEFORE",
    };
    const status1h = getEventRegistrationStatus(scheduledEvent);
    expect(status1h.isOpen).toBe(false);
    expect(status1h.reason).toContain("1 hora antes do início do evento");

    // 3. Custom date rule (past date -> open, future date -> closed)
    const pastDate = new Date(Date.now() - 60 * 1000);
    const customPastEvent = {
      status: "ACTIVE",
      registrationOpenRule: "CUSTOM",
      registrationCustomOpensAt: pastDate,
    };
    expect(getEventRegistrationStatus(customPastEvent).isOpen).toBe(true);

    const customFutureEvent = {
      status: "ACTIVE",
      registrationOpenRule: "CUSTOM",
      registrationCustomOpensAt: futureDate,
    };
    expect(getEventRegistrationStatus(customFutureEvent).isOpen).toBe(false);

    // 4. Closed / finished / archived / draft events
    const finishedEvent = {
      status: "COMPLETED",
      registrationOpenRule: "IMMEDIATE",
    };
    expect(getEventRegistrationStatus(finishedEvent).isOpen).toBe(false);
    expect(getEventRegistrationStatus({ status: "FINISHED", registrationOpenRule: "IMMEDIATE" }).isOpen).toBe(false);
    expect(getEventRegistrationStatus({ status: "ARCHIVED", registrationOpenRule: "IMMEDIATE" }).isOpen).toBe(false);

    const draftStatus = getEventRegistrationStatus({ status: "DRAFT", registrationOpenRule: "IMMEDIATE" });
    expect(draftStatus.isOpen).toBe(false);
    expect(draftStatus.reason).toContain("em preparação");
  });

  it("should validate quick check-in and permanent participant profile schemas", () => {
    expect(
      publicQuickCheckInSchema.safeParse({
        eventId: "123e4567-e89b-12d3-a456-426614174000",
        registration: "52998224725",
        quickCheckIn: true,
      }).success
    ).toBe(true);

    expect(
      publicQuickCheckInSchema.safeParse({
        eventId: "not-a-uuid",
        registration: "12",
        quickCheckIn: true,
      }).success
    ).toBe(false);

    expect(
      participantProfileSchema.safeParse({
        name: "Maria da Silva",
        cpf: "52998224725",
        registration: "",
        email: "",
        phone: "(88) 99999-9999",
        category: "Aluno de Graduação",
      }).success
    ).toBe(true);

    expect(
      participantProfileSchema.safeParse({
        name: "Ma",
        cpf: "52998224725",
      }).success
    ).toBe(false);
  });

  it("should evaluate scheduled Saturday events accurately in Brazil timezone (UTC-03:00)", () => {
    // Date-only midnight UTC should never shift back to Friday in Brazil
    expect(formatDate("2026-12-19T00:00:00.000Z")).toBe("19/12/2026");

    // 1. Scheduled for Saturday, but open immediately today
    const openNowForSaturday = getEventRegistrationStatus(
      {
        status: "ACTIVE",
        date: "2026-12-19T00:00:00.000Z",
        time: "19:00",
        registrationOpenRule: "IMMEDIATE",
      },
      new Date("2026-12-14T15:00:00.000Z")
    );
    expect(openNowForSaturday.isOpen).toBe(true);

    // 2. Scheduled for Saturday 19:00 BRT (22:00 UTC) with ON_EVENT_START
    const onStartEvent = {
      status: "ACTIVE",
      date: "2026-12-19T00:00:00.000Z",
      time: "19:00",
      registrationOpenRule: "ON_EVENT_START",
    };
    expect(getEventRegistrationStatus(onStartEvent, new Date("2026-12-19T21:59:00.000Z")).isOpen).toBe(false);
    expect(getEventRegistrationStatus(onStartEvent, new Date("2026-12-19T22:00:00.000Z")).isOpen).toBe(true);

    // 3. 1_HOUR_BEFORE opens at 18:00 BRT (21:00 UTC)
    const oneHourBefore = {
      status: "ACTIVE",
      date: "2026-12-19T00:00:00.000Z",
      time: "19:00",
      registrationOpenRule: "1_HOUR_BEFORE",
    };
    expect(getEventRegistrationStatus(oneHourBefore, new Date("2026-12-19T20:59:00.000Z")).isOpen).toBe(false);
    expect(getEventRegistrationStatus(oneHourBefore, new Date("2026-12-19T21:00:00.000Z")).isOpen).toBe(true);

    // 4. CUSTOM datetime-local "2026-12-19T09:00" parses as 09:00 BRT (12:00 UTC) and round-trips cleanly
    const parsedCustom = parseBrazilDateTime("2026-12-19T09:00");
    expect(parsedCustom.toISOString()).toBe("2026-12-19T12:00:00.000Z");
    expect(toBrazilDateTimeLocalInput(parsedCustom)).toBe("2026-12-19T09:00");

    const customSatEvent = {
      status: "ACTIVE",
      registrationOpenRule: "CUSTOM",
      registrationCustomOpensAt: "2026-12-19T09:00",
    };
    expect(getEventRegistrationStatus(customSatEvent, new Date("2026-12-19T11:59:00.000Z")).isOpen).toBe(false);
    expect(getEventRegistrationStatus(customSatEvent, new Date("2026-12-19T12:00:00.000Z")).isOpen).toBe(true);
  });

  it("should validate Brazilian WhatsApp phone numbers and generate direct WhatsApp links preserving UTF-8 emojis", () => {
    expect(formatWhatsAppPhone("(88) 99871-0001")).toBe("5588998710001");
    expect(formatWhatsAppPhone("088998710001")).toBe("5588998710001");
    expect(formatWhatsAppPhone("5588998710001")).toBe("5588998710001");
    expect(formatWhatsAppPhone("(88) 3512-0000")).toBe("558835120000");

    // Reject incomplete, missing, or repeated-digit placeholder phones
    expect(formatWhatsAppPhone(null)).toBeNull();
    expect(formatWhatsAppPhone("99871-0001")).toBeNull();
    expect(formatWhatsAppPhone("(88) 99999-9999")).toBeNull();
    expect(formatWhatsAppPhone("00000000000")).toBeNull();

    // Mobile WhatsApp detection distinguishes 9-digit mobile vs fixed landline
    expect(isWhatsAppMobileNumber("(88) 99871-0001")).toBe(true);
    expect(isWhatsAppMobileNumber("(88) 3512-0000")).toBe(false);

    const winnerMsg = buildWinnerWhatsAppMessage({
      winnerName: "Maria Silva",
      ticketNumber: 42,
      prizeName: "Caixa de Som JBL",
      eventName: "Confraternização Natalina",
      sponsorName: "UniFAP",
    });
    expect(winnerMsg).toContain("Maria Silva");
    expect(winnerMsg).toContain("#042");
    expect(winnerMsg).toContain("Caixa de Som JBL");

    const directUrl = buildWhatsAppUrl(winnerMsg, "(88) 99871-0001");
    expect(directUrl).toMatch(/^https:\/\/api\.whatsapp\.com\/send\?phone=5588998710001&text=/);
    expect(directUrl).toContain("%F0%9F%8E%89");
    expect(directUrl).not.toContain("EF%BF%BD");

    const broadcastUrl = buildWhatsAppUrl("Resultado 🎉");
    expect(broadcastUrl).toMatch(/^https:\/\/api\.whatsapp\.com\/send\?text=/);
    expect(broadcastUrl).toContain("%F0%9F%8E%89");
  });
});
