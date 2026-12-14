import { describe, it, expect, beforeEach } from "vitest";
import { escapeHtml, maskCPF } from "../src/lib/utils";
import { ExportService } from "../src/lib/services/exportService";
import { rateLimiter } from "../src/lib/security/rateLimiter";

describe("Security & Sanitization Tests", () => {
  describe("escapeHtml", () => {
    it("should escape HTML characters properly", () => {
      const malicious = '<script>alert("xss")</script>';
      const escaped = escapeHtml(malicious);
      expect(escaped).toBe("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
      expect(escaped.includes("<script>")).toBe(false);
    });

    it("should handle null and undefined safely", () => {
      expect(escapeHtml(null)).toBe("");
      expect(escapeHtml(undefined)).toBe("");
      expect(escapeHtml("")).toBe("");
    });

    it("should escape quotes and ampersands", () => {
      expect(escapeHtml("Tom & Jerry's \"Show\"")).toBe("Tom &amp; Jerry&#039;s &quot;Show&quot;");
    });
  });

  describe("ExportService XSS Protection", () => {
    it("should escape malicious participant inputs in printable HTML", () => {
      const maliciousItems = [
        {
          ticketNumber: 1,
          name: '<img src=x onerror=alert("hacked")>',
          email: '<script>alert("email")</script>',
          registration: '<b onmouseover=alert(1)>2023001</b>',
          category: '<svg onload=alert(2)>',
          isWinner: false,
          isEligible: true,
        },
      ];

      const html = ExportService.generateParticipantsPrintableHtml(
        "<script>Evento Inseguro</script>",
        new Date(),
        maliciousItems
      );

      expect(html.includes("<script>alert")).toBe(false);
      expect(html.includes("<img src=x onerror")).toBe(false);
      expect(html.includes("&lt;img src=x onerror=alert(&quot;hacked&quot;)&gt;")).toBe(true);
      expect(html.includes("&lt;script&gt;Evento Inseguro&lt;/script&gt;")).toBe(true);
    });

    it("should escape malicious winner inputs in printable report", () => {
      const maliciousWinners = [
        {
          drawnNumber: 1,
          winnerName: '<script>alert("winner")</script>',
          registration: '<b>202401</b>',
          cpf: "12345678901",
          prizeName: '<marquee>Notebook Gamer</marquee>',
          sponsorName: '<div onclick=steal()>Sponsor</div>',
          drawDate: new Date(),
        },
      ];

      const html = ExportService.generatePrintableHtmlReport(
        "Evento Oficial",
        new Date(),
        maliciousWinners
      );

      expect(html.includes("<script>alert")).toBe(false);
      expect(html.includes("<marquee>")).toBe(false);
      expect(html.includes("&lt;script&gt;alert(&quot;winner&quot;)&lt;/script&gt;")).toBe(true);
      expect(html.includes("&lt;marquee&gt;Notebook Gamer&lt;/marquee&gt;")).toBe(true);
      expect(html.includes("&lt;div onclick=steal()&gt;Sponsor&lt;/div&gt;")).toBe(true);
    });
  });

  describe("maskCPF Utility", () => {
    it("should mask intermediate digits of 11-digit CPFs", () => {
      expect(maskCPF("12345678901")).toBe("123.***.***-01");
      expect(maskCPF("123.456.789-01")).toBe("123.***.***-01");
    });

    it("should handle null and non-11 digits gracefully", () => {
      expect(maskCPF(null)).toBe("-");
      expect(maskCPF(undefined)).toBe("-");
      expect(maskCPF("12345")).toBe("12345");
    });
  });

  describe("RateLimiter Durability", () => {
    beforeEach(() => {
      rateLimiter.reset();
    });

    it("should allow requests up to limit and block afterwards", () => {
      const ip = "192.168.1.50";
      for (let i = 0; i < 5; i++) {
        const res = rateLimiter.check(ip, 5, 60000);
        expect(res.allowed).toBe(true);
      }

      const blockedRes = rateLimiter.check(ip, 5, 60000);
      expect(blockedRes.allowed).toBe(false);
      expect(blockedRes.remaining).toBe(0);
    });

    it("should allow other IPs independently", () => {
      const ipA = "10.0.0.1";
      const ipB = "10.0.0.2";

      for (let i = 0; i < 3; i++) {
        rateLimiter.check(ipA, 3, 60000);
      }
      expect(rateLimiter.check(ipA, 3, 60000).allowed).toBe(false);
      expect(rateLimiter.check(ipB, 3, 60000).allowed).toBe(true);
    });

    it("should block after repeated failed login attempts and clear on success", () => {
      const key = "login-email:admin@unifapce.edu.br";
      expect(rateLimiter.isBlocked(key, 3).blocked).toBe(false);

      rateLimiter.recordAttempt(key, 60000);
      rateLimiter.recordAttempt(key, 60000);
      expect(rateLimiter.isBlocked(key, 3).blocked).toBe(false);

      rateLimiter.recordAttempt(key, 60000);
      const blocked = rateLimiter.isBlocked(key, 3);
      expect(blocked.blocked).toBe(true);
      expect(blocked.remaining).toBe(0);
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

      rateLimiter.clear(key);
      expect(rateLimiter.isBlocked(key, 3).blocked).toBe(false);
    });

    it("should track qr-ip and qr-doc namespaces independently", () => {
      const eventId = "evt-123";
      const ipKey = `qr-ip:${eventId}:200.1.2.3`;
      const docKeyA = `qr-doc:${eventId}:12345678901`;
      const docKeyB = `qr-doc:${eventId}:98765432100`;

      for (let i = 0; i < 10; i++) {
        expect(rateLimiter.check(ipKey, 120, 60000).allowed).toBe(true);
        expect(rateLimiter.check(docKeyA, 10, 60000).allowed).toBe(true);
      }

      // docKeyA reached its per-document limit, while campus Wi-Fi IP and docKeyB remain open
      expect(rateLimiter.check(docKeyA, 10, 60000).allowed).toBe(false);
      expect(rateLimiter.check(ipKey, 120, 60000).allowed).toBe(true);
      expect(rateLimiter.check(docKeyB, 10, 60000).allowed).toBe(true);
    });
  });
});
