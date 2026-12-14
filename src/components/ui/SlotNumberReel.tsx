"use client";

import React, { useEffect, useRef, useState } from "react";
import { padNumber } from "@/lib/utils";
import { soundEngine } from "@/lib/sound/soundEngine";

export interface SlotNumberReelProps {
  digits: number;
  targetNumber: number | null;
  durationMs?: number;
  size?: "stage" | "hero";
  playAudio?: boolean;
  onComplete?: () => void;
}

const REEL_CELLS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0];

export function SlotNumberReel({
  digits,
  targetNumber,
  durationMs = 3200,
  size = "stage",
  playAudio = true,
  onComplete,
}: SlotNumberReelProps) {
  const effectiveDigits =
    targetNumber !== null
      ? Math.max(digits, String(Math.abs(Math.trunc(targetNumber))).length)
      : Math.max(1, digits);

  const [lockedFlags, setLockedFlags] = useState<boolean[]>(() =>
    Array.from({ length: effectiveDigits }, () => false)
  );

  const stripRefs = useRef<(HTMLDivElement | null)[]>([]);
  const positionsRef = useRef<number[]>([]);
  const phaseRef = useRef<"spinning" | "landing" | "done">("spinning");
  const startPositionsRef = useRef<number[]>([]);
  const endPositionsRef = useRef<number[]>([]);
  const targetDigitsRef = useRef<number[]>([]);
  const drumDurationsRef = useRef<number[]>([]);
  const lockedFlagsRef = useRef<boolean[]>([]);
  const landStartTimeRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number>(0);
  const lastTickSoundAtRef = useRef<number>(0);
  const lastCrossedIntRef = useRef<number>(0);
  const completedRef = useRef<boolean>(false);
  const completeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const playAudioRef = useRef(playAudio);
  playAudioRef.current = playAudio;

  // Ensure initial continuous positions exist per drum
  if (positionsRef.current.length !== effectiveDigits) {
    const nextPositions: number[] = [];
    for (let i = 0; i < effectiveDigits; i++) {
      nextPositions.push(positionsRef.current[i] ?? (i * 3.1) % 10);
    }
    positionsRef.current = nextPositions;
  }

  // Transition into landing phase whenever targetNumber arrives
  useEffect(() => {
    if (targetNumber === null) {
      phaseRef.current = "spinning";
      completedRef.current = false;
      if (completeTimeoutRef.current) {
        clearTimeout(completeTimeoutRef.current);
        completeTimeoutRef.current = null;
      }
      const resetFlags = Array.from({ length: effectiveDigits }, () => false);
      lockedFlagsRef.current = resetFlags;
      setLockedFlags(resetFlags);
      return;
    }

    const padded = padNumber(Math.abs(Math.trunc(targetNumber)), effectiveDigits);
    const parsedTargetDigits = padded.slice(-effectiveDigits).split("").map(Number);

    const startPositions: number[] = [];
    const endPositions: number[] = [];
    const drumDurations: number[] = [];

    for (let i = 0; i < effectiveDigits; i++) {
      const startPos = positionsRef.current[i] ?? (i * 3.1) % 10;
      const currentMod = ((startPos % 10) + 10) % 10;
      let delta = (parsedTargetDigits[i] - currentMod + 10) % 10;
      if (delta < 2) delta += 10;
      const extraTurns = (2 + i) * 10;

      startPositions.push(startPos);
      endPositions.push(startPos + extraTurns + delta);

      const drumDuration =
        effectiveDigits <= 1
          ? durationMs
          : Math.round(durationMs * (0.46 + (0.54 * i) / (effectiveDigits - 1)));
      drumDurations.push(drumDuration);
    }

    startPositionsRef.current = startPositions;
    endPositionsRef.current = endPositions;
    targetDigitsRef.current = parsedTargetDigits;
    drumDurationsRef.current = drumDurations;
    landStartTimeRef.current = performance.now();
    lastCrossedIntRef.current = Math.floor(startPositions[effectiveDigits - 1] ?? 0);
    phaseRef.current = "landing";
    completedRef.current = false;
  }, [targetNumber, effectiveDigits, durationMs]);

  // Single 60/120fps GPU-accelerated animation loop (no per-frame React setState)
  useEffect(() => {
    let rafId = 0;
    lastFrameTimeRef.current = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTimeRef.current) / 1000));
      lastFrameTimeRef.current = now;

      if (phaseRef.current === "spinning") {
        for (let i = 0; i < effectiveDigits; i++) {
          const nextPos = (positionsRef.current[i] ?? 0) + dt * (18 + i * 2.5);
          positionsRef.current[i] = nextPos;
          const wrapped = ((nextPos % 10) + 10) % 10;
          const strip = stripRefs.current[i];
          if (strip) {
            strip.style.transform = `translate3d(0, ${-wrapped * 100}%, 0)`;
            strip.style.filter = "blur(0.6px)";
          }
        }

        if (playAudioRef.current && now - lastTickSoundAtRef.current >= 85) {
          lastTickSoundAtRef.current = now;
          soundEngine.play("DRAW_TICK");
        }
      } else if (phaseRef.current === "landing") {
        const elapsed = now - landStartTimeRef.current;
        let allLocked = true;
        let lastActiveDrum = -1;
        let lastActiveT = 0;

        for (let i = 0; i < effectiveDigits; i++) {
          const drumDur = drumDurationsRef.current[i] || durationMs;
          const t = Math.min(1, elapsed / drumDur);

          if (t >= 1) {
            const targetDigit = targetDigitsRef.current[i] ?? 0;
            positionsRef.current[i] = endPositionsRef.current[i] ?? targetDigit;
            const strip = stripRefs.current[i];
            if (strip) {
              strip.style.transform = `translate3d(0, ${-targetDigit * 100}%, 0)`;
              strip.style.filter = "none";
            }

            if (!lockedFlagsRef.current[i]) {
              lockedFlagsRef.current[i] = true;
              setLockedFlags([...lockedFlagsRef.current]);
              if (playAudioRef.current) {
                soundEngine.play("DIGIT_LOCK", i);
              }
            }
          } else {
            allLocked = false;
            lastActiveDrum = i;
            lastActiveT = t;

            const startPos = startPositionsRef.current[i] ?? 0;
            const endPos = endPositionsRef.current[i] ?? startPos + 20;
            const eased = 1 - Math.pow(1 - t, 4);
            const currentPos = startPos + (endPos - startPos) * eased;
            positionsRef.current[i] = currentPos;

            const wrapped = ((currentPos % 10) + 10) % 10;
            const strip = stripRefs.current[i];
            if (strip) {
              strip.style.transform = `translate3d(0, ${-wrapped * 100}%, 0)`;
              strip.style.filter = t < 0.55 ? "blur(0.5px)" : "none";
            }
          }
        }

        if (lastActiveDrum >= 0 && playAudioRef.current) {
          const trackedInt = Math.floor(positionsRef.current[lastActiveDrum] ?? 0);
          if (trackedInt !== lastCrossedIntRef.current && now - lastTickSoundAtRef.current >= 65) {
            lastCrossedIntRef.current = trackedInt;
            lastTickSoundAtRef.current = now;
            soundEngine.play(lastActiveT > 0.62 ? "DRAW_SLOWDOWN" : "DRAW_TICK");
          }
        }

        if (allLocked) {
          phaseRef.current = "done";
          if (!completedRef.current) {
            completedRef.current = true;
            completeTimeoutRef.current = setTimeout(() => {
              onCompleteRef.current?.();
            }, 220);
          }
        }
      }

      if (phaseRef.current !== "done") {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(rafId);
      if (completeTimeoutRef.current) {
        clearTimeout(completeTimeoutRef.current);
        completeTimeoutRef.current = null;
      }
    };
  }, [effectiveDigits, durationMs, targetNumber]);

  const sizeClass =
    size === "hero"
      ? effectiveDigits >= 5
        ? "text-5xl sm:text-[116px] lg:text-[148px] xl:text-[168px] 2xl:text-[192px]"
        : "text-6xl sm:text-[136px] lg:text-[168px] xl:text-[196px] 2xl:text-[220px]"
      : effectiveDigits >= 5
        ? "text-3xl sm:text-6xl"
        : effectiveDigits >= 4
          ? "text-4xl sm:text-7xl"
          : "text-5xl sm:text-7xl";

  return (
    <div
      className={`inline-flex items-center justify-center gap-1.5 sm:gap-3 font-mono font-black select-none ${sizeClass}`}
      aria-label="Roleta numérica do sorteio"
    >
      <span className="text-unifap-gold drop-shadow-[0_4px_20px_rgba(234,160,35,0.45)] mr-0.5">
        #
      </span>

      {Array.from({ length: effectiveDigits }).map((_, idx) => {
        const isLocked = lockedFlags[idx];
        return (
          <div
            key={idx}
            className={`relative overflow-hidden w-[0.82em] h-[1.22em] rounded-2xl border-2 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 transition-all duration-200 ${
              isLocked
                ? "border-unifap-gold shadow-[0_0_30px_rgba(234,160,35,0.55)] scale-[1.03]"
                : "border-white/20 shadow-inner"
            }`}
          >
            {/* Moving 11-cell digit strip */}
            <div
              ref={(el) => {
                stripRefs.current[idx] = el;
              }}
              className="w-full h-full will-change-transform"
              style={{
                transform: `translate3d(0, ${-(((positionsRef.current[idx] ?? 0) % 10 + 10) % 10) * 100}%, 0)`,
              }}
            >
              {REEL_CELLS.map((cell, cellIdx) => (
                <div
                  key={cellIdx}
                  className={`w-full h-full flex items-center justify-center leading-none ${
                    isLocked ? "text-unifap-goldLight" : "text-white"
                  }`}
                >
                  {cell}
                </div>
              ))}
            </div>

            {/* 3D drum depth shading */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/70" />
            <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[42%] bg-gradient-to-b from-white/[0.04] via-white/[0.08] to-white/[0.04] border-y border-white/10" />
          </div>
        );
      })}
    </div>
  );
}
