import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { Role, AuditAction } from "@/lib/types/enums";
import { AuditService } from "./services/auditService";
import { rateLimiter } from "./security/rateLimiter";

function readHeaderValue(
  headers: Record<string, string | string[] | undefined> | Headers | undefined,
  name: string
): string | undefined {
  if (!headers) return undefined;
  if (typeof (headers as Headers).get === "function") {
    return (headers as Headers).get(name) ?? undefined;
  }
  const record = headers as Record<string, string | string[] | undefined>;
  const raw = record[name] ?? record[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0];
  return raw;
}

function extractRequestIp(
  req: { headers?: Record<string, string | string[] | undefined> | Headers } | undefined
): string {
  const cfIp = readHeaderValue(req?.headers, "cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const forwarded = readHeaderValue(req?.headers, "x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  const realIp = readHeaderValue(req?.headers, "x-real-ip")?.trim();
  if (realIp) return realIp;

  return "unknown";
}

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  providers: [
    CredentialsProvider({
      name: "UniFAP Credentials",
      credentials: {
        email: { label: "E-mail", type: "email", placeholder: "admin@unifap.local" },
        password: { label: "Senha", type: "password" },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error("Informe o e-mail institucional e a senha.");
        }

        const email = credentials.email.trim().toLowerCase();
        const clientIp = extractRequestIp(req);
        const emailKey = `login-email:${email}`;
        const ipKey = `login-ip:${clientIp}`;
        const blockWindowMs = 15 * 60 * 1000;

        if (
          rateLimiter.isBlocked(emailKey, 10).blocked ||
          (clientIp !== "unknown" && rateLimiter.isBlocked(ipKey, 30).blocked)
        ) {
          throw new Error("Muitas tentativas de login incorretas. Aguarde alguns minutos e tente novamente.");
        }

        const user = await prisma.user.findUnique({
          where: { email },
        });

        if (!user || !user.active) {
          rateLimiter.recordAttempt(emailKey, blockWindowMs);
          if (clientIp !== "unknown") {
            rateLimiter.recordAttempt(ipKey, blockWindowMs);
          }
          throw new Error("Credenciais inválidas ou usuário inativo.");
        }

        const isValidPassword = await bcrypt.compare(credentials.password, user.passwordHash);

        if (!isValidPassword) {
          rateLimiter.recordAttempt(emailKey, blockWindowMs);
          if (clientIp !== "unknown") {
            rateLimiter.recordAttempt(ipKey, blockWindowMs);
          }
          throw new Error("Credenciais inválidas.");
        }

        rateLimiter.clear(emailKey);

        // Log login audit
        await AuditService.log({
          userId: user.id,
          action: AuditAction.LOGIN,
          entity: "User",
          entityId: user.id,
          metadata: { email: user.email, role: user.role },
        });

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role as Role,
          mustChangePassword: Boolean(user.mustChangePassword),
        };
      },
    }),
  ],
  callbacks: {
    async redirect({ url, baseUrl }) {
      // Allows relative callback URLs
      if (url.startsWith("/")) return url;
      // Allows callback URLs on the same origin
      try {
        if (new URL(url).origin === baseUrl) return url;
      } catch {
        // fallback
      }
      return baseUrl || "/login";
    },
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.role = user.role as Role;
        token.mustChangePassword = user.mustChangePassword ?? false;
      }
      if (trigger === "update" && session) {
        if (typeof session.mustChangePassword === "boolean") {
          token.mustChangePassword = session.mustChangePassword;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token) {
        session.user.id = token.id as string;
        session.user.role = token.role as Role;
        session.user.mustChangePassword = Boolean(token.mustChangePassword);
      }
      return session;
    },
  },
};
