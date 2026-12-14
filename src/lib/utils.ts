import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value?: number | null): string {
  if (value === null || value === undefined) return "R$ 0,00";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

export function formatDate(date?: Date | string | null): string {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "-";
  const isMidnightUtc =
    d.getUTCHours() === 0 &&
    d.getUTCMinutes() === 0 &&
    d.getUTCSeconds() === 0 &&
    d.getUTCMilliseconds() === 0;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: isMidnightUtc ? "UTC" : "America/Fortaleza",
  }).format(d);
}

export function formatDateTime(date?: Date | string | null): string {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Fortaleza",
  }).format(d);
}

export function parseBrazilDateTime(value: Date | string): Date {
  if (value instanceof Date) return value;
  const trimmed = value.trim();
  if (/([zZ]|[+-]\d{2}:\d{2})$/.test(trimmed)) {
    return new Date(trimmed);
  }
  const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed}:00-03:00`
    : `${trimmed}-03:00`;
  return new Date(normalized);
}

export function toBrazilDateTimeLocalInput(date?: Date | string | null): string {
  if (!date) return "";
  const d = parseBrazilDateTime(date);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

export function formatCPF(cpf?: string | null): string {
  if (!cpf) return "-";
  const cleaned = cpf.replace(/\D/g, "");
  if (cleaned.length !== 11) return cpf;
  return cleaned.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
}

export function isValidCPF(cpf: string): boolean {
  const clean = cpf.replace(/\D/g, "");
  if (clean.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(clean)) return false; // Reject repeated digits like 111.111.111-11

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(clean.charAt(i)) * (10 - i);
  }
  let rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(clean.charAt(9))) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(clean.charAt(i)) * (11 - i);
  }
  rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(clean.charAt(10))) return false;

  return true;
}

export function maskCPF(cpf?: string | null): string {
  if (!cpf) return "-";
  const cleaned = cpf.replace(/\D/g, "");
  if (cleaned.length !== 11) return cpf;
  return cleaned.replace(/(\d{3})\d{3}\d{3}(\d{2})/, "$1.***.***-$2");
}

export function formatPhone(phone?: string | null): string {
  if (!phone) return "-";
  const cleaned = phone.replace(/\D/g, "");
  if (cleaned.length === 11) {
    return cleaned.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3");
  }
  if (cleaned.length === 10) {
    return cleaned.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3");
  }
  return phone;
}

export function padNumber(num: number, length: number = 3): string {
  return String(num).padStart(length, "0");
}

export function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "-")
    .replace(/[^\w-]+/g, "")
    .replace(/--+/g, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "");
}

export interface EventRegistrationStatus {
  isOpen: boolean;
  reason?: string;
  opensAt?: Date | null;
  rule: string;
}

export function getEventRegistrationStatus(
  event: {
    status?: string | null;
    date?: Date | string | null;
    time?: string | null;
    registrationOpenRule?: string | null;
    registrationCustomOpensAt?: Date | string | null;
  },
  now: Date = new Date()
): EventRegistrationStatus {
  if (
    event.status === "FINISHED" ||
    event.status === "ARCHIVED" ||
    event.status === "COMPLETED" ||
    event.status === "CANCELLED"
  ) {
    return {
      isOpen: false,
      reason: "As inscrições para este evento foram encerradas.",
      rule: event.registrationOpenRule || "IMMEDIATE",
    };
  }

  if (event.status === "DRAFT") {
    return {
      isOpen: false,
      reason: "Este evento ainda está em preparação e não aceita inscrições.",
      rule: event.registrationOpenRule || "IMMEDIATE",
    };
  }

  const rule = event.registrationOpenRule || "IMMEDIATE";

  if (rule === "IMMEDIATE") {
    return { isOpen: true, rule };
  }

  if (rule === "CUSTOM" && event.registrationCustomOpensAt) {
    const opensAt = parseBrazilDateTime(event.registrationCustomOpensAt);
    if (!Number.isNaN(opensAt.getTime()) && now < opensAt) {
      return {
        isOpen: false,
        reason: `As inscrições abrirão em ${formatDateTime(opensAt)}.`,
        opensAt,
        rule,
      };
    }
    return { isOpen: true, opensAt, rule };
  }

  if (event.date) {
    const baseDate = new Date(event.date);
    if (!Number.isNaN(baseDate.getTime())) {
      const datePart = baseDate.toISOString().slice(0, 10);
      let hours = 0;
      let minutes = 0;
      if (event.time) {
        const parts = event.time.split(":");
        const parsedH = parseInt(parts[0], 10);
        const parsedM = parseInt(parts[1] || "0", 10);
        if (!Number.isNaN(parsedH) && !Number.isNaN(parsedM)) {
          hours = parsedH;
          minutes = parsedM;
        }
      }
      const eventDateTime = new Date(
        `${datePart}T${padNumber(hours, 2)}:${padNumber(minutes, 2)}:00-03:00`
      );

      let opensAt = new Date(eventDateTime);
      if (rule === "1_HOUR_BEFORE") {
        opensAt = new Date(eventDateTime.getTime() - 60 * 60 * 1000);
      } else if (rule === "2_HOURS_BEFORE") {
        opensAt = new Date(eventDateTime.getTime() - 2 * 60 * 60 * 1000);
      } else if (rule === "ON_EVENT_START") {
        opensAt = eventDateTime;
      }

      if (now < opensAt) {
        let label = "no início do evento";
        if (rule === "1_HOUR_BEFORE") label = "1 hora antes do início do evento";
        if (rule === "2_HOURS_BEFORE") label = "2 horas antes do início do evento";

        return {
          isOpen: false,
          reason: `As inscrições abrirão automaticamente ${label} (${formatDateTime(opensAt)}).`,
          opensAt,
          rule,
        };
      }

      return { isOpen: true, opensAt, rule };
    }
  }

  return { isOpen: true, rule };
}

export function escapeHtml(unsafe?: string | null): string {
  if (!unsafe) return "";
  return String(unsafe)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Normalizes a Brazilian or international phone string to WhatsApp E.164 digits (without '+').
 * Returns null if empty, incomplete, or clearly invalid placeholder digits.
 */
export function formatWhatsAppPhone(phone?: string | null): string | null {
  if (!phone) return null;
  let digits = String(phone).replace(/\D/g, "");
  if (!digits) return null;

  digits = digits.replace(/^0+/, "");
  if (!digits || /^(\d)\1+$/.test(digits)) return null;

  // Local Brazil: 10 digits (DDD + 8) or 11 digits (DDD + 9 + 8)
  if (digits.length === 10 || digits.length === 11) {
    const ddd = parseInt(digits.slice(0, 2), 10);
    if (Number.isNaN(ddd) || ddd < 11 || ddd > 99) return null;
    digits = `55${digits}`;
  }

  if (digits.startsWith("55")) {
    if (digits.length !== 12 && digits.length !== 13) return null;
    const ddd = parseInt(digits.slice(2, 4), 10);
    if (Number.isNaN(ddd) || ddd < 11 || ddd > 99) return null;
    const subscriber = digits.slice(4);
    if (/^(\d)\1+$/.test(subscriber)) return null;
    return digits;
  }

  if (digits.length >= 11 && digits.length <= 15) {
    return digits;
  }

  return null;
}

/**
 * Checks whether a saved phone number is a cellular number typically registered on WhatsApp.
 */
export function isWhatsAppMobileNumber(phone?: string | null): boolean {
  const waDigits = formatWhatsAppPhone(phone);
  if (!waDigits) return false;
  if (waDigits.startsWith("55")) {
    const subscriber = waDigits.slice(4);
    // 9-digit Brazilian mobile (9XXXXXXXX) or legacy 8-digit mobile range ([6-9]XXXXXXX)
    if (subscriber.length === 9) return subscriber.startsWith("9");
    return /^[6-9]/.test(subscriber);
  }
  return true;
}

/**
 * Builds a direct api.whatsapp.com/send link (bypasses wa.me 302 redirect that replaces UTF-8 emojis with U+FFFD).
 */
export function buildWhatsAppUrl(message: string, phone?: string | null): string {
  const waPhone = formatWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message);
  return waPhone
    ? `https://api.whatsapp.com/send?phone=${waPhone}&text=${encoded}`
    : `https://api.whatsapp.com/send?text=${encoded}`;
}

/**
 * Generates an individualized WhatsApp notification message for an awarded winner.
 */
export function buildWinnerWhatsAppMessage(params: {
  winnerName: string;
  ticketNumber: number | string;
  prizeName: string;
  eventName: string;
  sponsorName?: string | null;
}): string {
  const padded = padNumber(Number(params.ticketNumber) || 0, 3);
  let msg = `🎉 *PARABÉNS, ${params.winnerName}!* 🎓\n\n`;
  msg += `Você foi *CONTEMPLADO(A)* no sorteio oficial da *UniFAP*!\n\n`;
  msg += `📍 *Evento:* ${params.eventName}\n`;
  msg += `🎫 *Número da Sorte:* #${padded}\n`;
  msg += `🎁 *Prêmio:* ${params.prizeName}\n`;
  if (params.sponsorName) {
    msg += `🤝 *Patrocínio:* ${params.sponsorName}\n`;
  }
  msg += `\nProcure a equipe organizadora ou responda esta mensagem para retirar seu prêmio! ✨`;
  return msg;
}


