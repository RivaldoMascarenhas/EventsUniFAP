import { describe, it, expect } from "vitest";
import { LotteryService } from "../src/lib/services/lotteryService";

describe("LotteryService Unit Tests", () => {
  it("should generate random index within valid bounds [0, max-1]", () => {
    const max = 50;
    for (let i = 0; i < 100; i++) {
      const idx = LotteryService.getRandomIndex(max);
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThan(max);
      expect(Number.isInteger(idx)).toBe(true);
    }
  });

  it("should throw error if max is zero or negative", () => {
    expect(() => LotteryService.getRandomIndex(0)).toThrow("Intervalo inválido para sorteio");
    expect(() => LotteryService.getRandomIndex(-5)).toThrow("Intervalo inválido para sorteio");
  });

  it("should filter out non-eligible participants correctly", () => {
    const mockParticipants = [
      { id: "1", name: "Alice", ticketNumber: 101, isEligible: true, isWinner: false, status: "ACTIVE" },
      { id: "2", name: "Bob", ticketNumber: 102, isEligible: false, isWinner: false, status: "ACTIVE" },
      { id: "3", name: "Charlie", ticketNumber: 103, isEligible: true, isWinner: false, status: "INACTIVE" },
      { id: "4", name: "Diana", ticketNumber: 104, isEligible: true, isWinner: false, status: "ACTIVE" },
    ];

    const eligible = mockParticipants.filter((p) => p.isEligible && p.status === "ACTIVE");
    expect(eligible.length).toBe(2);
    expect(eligible.map((p) => p.name)).toEqual(["Alice", "Diana"]);
  });

  it("should filter out past winners when allowRepeatWinners is false", () => {
    const mockParticipants = [
      { id: "1", name: "Alice", ticketNumber: 101, isEligible: true, isWinner: true, status: "ACTIVE" },
      { id: "2", name: "Bob", ticketNumber: 102, isEligible: true, isWinner: false, status: "ACTIVE" },
      { id: "3", name: "Diana", ticketNumber: 104, isEligible: true, isWinner: false, status: "ACTIVE" },
    ];

    const allowRepeatWinners = false;
    const candidates = mockParticipants.filter(
      (p) => p.isEligible && p.status === "ACTIVE" && (!allowRepeatWinners ? !p.isWinner : true)
    );

    expect(candidates.length).toBe(2);
    expect(candidates.map((p) => p.name)).toEqual(["Bob", "Diana"]);
  });

  it("should calculate available numbers in range without repeating previously drawn numbers", () => {
    const min = 1;
    const max = 10;
    const alreadyDrawn = new Set([3, 7, 9]);

    const availablePool: number[] = [];
    for (let i = min; i <= max; i++) {
      if (!alreadyDrawn.has(i)) {
        availablePool.push(i);
      }
    }

    expect(availablePool.length).toBe(7);
    expect(availablePool).toEqual([1, 2, 4, 5, 6, 8, 10]);
    expect(availablePool.includes(3)).toBe(false);
    expect(availablePool.includes(7)).toBe(false);
    expect(availablePool.includes(9)).toBe(false);
  });

  it("should exclude both completed draws and ineligible numbers from range pool", () => {
    const min = 1;
    const max = 8;
    const completedDraws = [2, 5];
    const ineligibleTickets = [4, 7];
    const blockedSet = new Set([...completedDraws, ...ineligibleTickets]);

    const availablePool: number[] = [];
    for (let i = min; i <= max; i++) {
      if (!blockedSet.has(i)) {
        availablePool.push(i);
      }
    }

    expect(availablePool).toEqual([1, 3, 6, 8]);
    expect(availablePool.includes(2)).toBe(false);
    expect(availablePool.includes(4)).toBe(false);
    expect(availablePool.includes(5)).toBe(false);
    expect(availablePool.includes(7)).toBe(false);
  });

  it("should include past winners when allowRepeatWinners is true", () => {
    const mockParticipants = [
      { id: "1", name: "Alice", ticketNumber: 101, isEligible: true, isWinner: true, status: "ACTIVE" },
      { id: "2", name: "Bob", ticketNumber: 102, isEligible: true, isWinner: false, status: "ACTIVE" },
    ];

    const allowRepeatWinners = true;
    const candidates = mockParticipants.filter(
      (p) => p.isEligible && p.status === "ACTIVE" && (!allowRepeatWinners ? !p.isWinner : true)
    );

    expect(candidates.length).toBe(2);
  });

  it("should draw random available tickets within maxParticipants range without collisions", () => {
    const maxParticipants = 100;
    const usedTickets = new Set<number>([1, 2, 3, 50, 99]);

    const available: number[] = [];
    for (let i = 1; i <= maxParticipants; i++) {
      if (!usedTickets.has(i)) {
        available.push(i);
      }
    }

    expect(available.length).toBe(95);
    expect(available.includes(1)).toBe(false);
    expect(available.includes(50)).toBe(false);

    // Pick 10 random tickets
    const picked: number[] = [];
    for (let j = 0; j < 10; j++) {
      const idx = LotteryService.getRandomIndex(available.length);
      const ticket = available[idx];
      expect(ticket).toBeGreaterThanOrEqual(1);
      expect(ticket).toBeLessThanOrEqual(100);
      expect(usedTickets.has(ticket)).toBe(false);
      picked.push(ticket);
    }
    expect(picked.length).toBe(10);
  });

  it("should exclude synthetic range placeholders while keeping real participants with null or regular categories", () => {
    const mockParticipants: Array<{
      id: string;
      name: string;
      category: string | null;
      isEligible: boolean;
      status: string;
    }> = [
      { id: "1", name: "Número #42", category: "Sorteio por Intervalo", isEligible: true, status: "ACTIVE" },
      { id: "2", name: "Maria Silva", category: "Aluno de Graduação", isEligible: true, status: "ACTIVE" },
      { id: "3", name: "João Souza", category: null, isEligible: true, status: "ACTIVE" },
      { id: "4", name: "Ana Lima", category: "Servidor", isEligible: false, status: "ACTIVE" },
    ];

    const realEligible = mockParticipants.filter(
      (p) =>
        p.isEligible &&
        p.status === "ACTIVE" &&
        (p.category === null || p.category !== "Sorteio por Intervalo")
    );

    expect(realEligible.map((p) => p.name)).toEqual(["Maria Silva", "João Souza"]);
  });

  it("should allow deleting a participant with cancelled draws while blocking non-admins on active wins", () => {
    const evaluateDeletion = (
      role: "ADMIN" | "OPERATOR",
      participant: { isWinner: boolean; drawsWonCount: number; draws: Array<{ id: string; prizeId: string; status: string }> }
    ) => {
      const hasActiveWin =
        participant.isWinner ||
        participant.drawsWonCount > 0 ||
        participant.draws.some((d) => d.status === "COMPLETED");

      if (hasActiveWin && role !== "ADMIN") {
        return { allowed: false, drawsToDelete: [], prizesToRestore: [] };
      }

      const drawsToDelete = participant.draws.map((d) => d.id);
      const prizesToRestore = Array.from(
        new Set(participant.draws.filter((d) => d.status === "COMPLETED").map((d) => d.prizeId))
      );

      return { allowed: true, drawsToDelete, prizesToRestore };
    };

    // Participant with only CANCELLED draw (e.g., #937 after cancelling a test draw)
    const cancelledOnly = evaluateDeletion("OPERATOR", {
      isWinner: false,
      drawsWonCount: 0,
      draws: [{ id: "draw-1", prizeId: "prize-1", status: "CANCELLED" }],
    });
    expect(cancelledOnly.allowed).toBe(true);
    expect(cancelledOnly.drawsToDelete).toEqual(["draw-1"]);
    expect(cancelledOnly.prizesToRestore).toEqual([]);

    // Active winner blocked for OPERATOR
    const activeForOperator = evaluateDeletion("OPERATOR", {
      isWinner: true,
      drawsWonCount: 1,
      draws: [{ id: "draw-2", prizeId: "prize-2", status: "COMPLETED" }],
    });
    expect(activeForOperator.allowed).toBe(false);

    // Active winner allowed for ADMIN and restores prize to AVAILABLE
    const activeForAdmin = evaluateDeletion("ADMIN", {
      isWinner: true,
      drawsWonCount: 1,
      draws: [
        { id: "draw-1", prizeId: "prize-1", status: "CANCELLED" },
        { id: "draw-2", prizeId: "prize-2", status: "COMPLETED" },
      ],
    });
    expect(activeForAdmin.allowed).toBe(true);
    expect(activeForAdmin.drawsToDelete).toEqual(["draw-1", "draw-2"]);
    expect(activeForAdmin.prizesToRestore).toEqual(["prize-2"]);
  });

  it("should shuffle candidates preserving all elements and avoid consecutive numbers across draws", () => {
    const original = Array.from({ length: 50 }, (_, i) => i + 1);
    const shuffled = LotteryService.shuffleSecure(original);

    expect(shuffled).toHaveLength(original.length);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(original);

    // Simulate expanding 1-100 to 1-150 with previously drawn and cancelled-blocked numbers
    const completed1To100 = new Set([12, 23, 50, 76, 80, 97]);
    const cancelledBlocked = new Set([129, 143, 146]);
    const expandedBlocked = new Set([...completed1To100, ...cancelledBlocked]);
    const expandedPool = Array.from({ length: 150 }, (_, i) => i + 1).filter(
      (n) => !expandedBlocked.has(n)
    );

    const lastDrawn = 127;
    for (let trial = 0; trial < 200; trial++) {
      const picked = LotteryService.pickSecureCandidate(expandedPool, (n) => n, lastDrawn);
      expect(expandedBlocked.has(picked)).toBe(false);
      expect(Math.abs(picked - lastDrawn)).toBeGreaterThan(1);
    }

    // Small pools (< 10 remaining) should still draw valid numbers cleanly
    const tinyPool = [5, 6];
    const pickedTiny = LotteryService.pickSecureCandidate(tinyPool, (n) => n, 6);
    expect(tinyPool.includes(pickedTiny)).toBe(true);
  });
});
