"use client";

import React, { useState, useEffect, useRef, use, Suspense } from "react";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { soundEngine } from "@/lib/sound/soundEngine";
import { fireInstitutionalConfetti } from "@/components/ui/ConfettiEffect";
import { SlotNumberReel } from "@/components/ui/SlotNumberReel";
import { BrandLogo } from "@/components/branding/BrandLogo";
import { StageArtwork } from "@/components/ui/StageArtwork";
import { getSupabaseBrowserClient } from "@/lib/supabaseClient";
import QRCode from "qrcode";
import {
  Trophy,
  Sparkles,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Building2,
  QrCode,
  Users,
  Smartphone,
  CheckCircle,
  Wifi,
  WifiOff,
  Calendar,
  MapPin,
  ImageIcon,
} from "lucide-react";
import { padNumber, formatDate } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";

type PresentationState = "IDLE" | "SHOWING_QR_CODE" | "SHOWING_EVENT_LOGO" | "SHOWING_PRIZE" | "DRAWING" | "RESULT";

function PresentationContent({ eventId }: { eventId: string }) {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [event, setEvent] = useState<any>(null);
  const eventRef = useRef<any>(null);
  useEffect(() => {
    eventRef.current = event;
  }, [event]);
  const [state, setState] = useState<PresentationState>("IDLE");
  const stateRef = useRef<PresentationState>("IDLE");
  const [currentPrize, setCurrentPrize] = useState<any>(null);
  const [currentWinner, setCurrentWinner] = useState<any>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>("");
  const [participantCount, setParticipantCount] = useState<number>(0);
  const [latestRegistrant, setLatestRegistrant] = useState<{ name: string; ticketNumber: number } | null>(null);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pendingDrawResult, setPendingDrawResult] = useState<any>(null);
  const pendingDrawResultRef = useRef<any>(null);
  const [drawingDigits, setDrawingDigits] = useState<number>(3);
  const [audioFeedback, setAudioFeedback] = useState<string | null>(null);

  // Restore audio settings from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`unifap_telao_sound_${eventId}`);
      if (saved !== null) {
        const isEnabled = saved === "true";
        setSoundEnabled(isEnabled);
        soundEngine.setEnabled(isEnabled);
      }
    } catch {}
  }, [eventId]);

  const setSafeState = (newState: PresentationState) => {
    if (stateRef.current !== newState) {
      stateRef.current = newState;
      setState(newState);
    }
  };

  // Initial event data fetch
  const fetchEvent = async () => {
    try {
      const eventUrl = token
        ? `/api/events/${eventId}?token=${encodeURIComponent(token)}`
        : `/api/events/${eventId}`;
      const res = await fetch(eventUrl, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setEvent(data);
        setParticipantCount(data._count?.participants ?? data.participants?.length ?? 0);
        setLatestRegistrant(data.latestParticipant || null);

        // Generate QR code for presentation
        const appUrl = typeof window !== "undefined" ? window.location.origin : "";
        const regUrl = `${appUrl}/public/event/${data.slug}`;
        const qr = await QRCode.toDataURL(regUrl, {
          width: 720,
          margin: 2,
          color: {
            dark: "#002B49",
            light: "#FFFFFF",
          },
        });
        setQrCodeDataUrl(qr);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchEvent();
  }, [eventId, token]);

  const lastAnimatedDrawIdRef = useRef<string | null>(null);
  const lastProcessedTimestampRef = useRef<number>(0);
  const isAnimatingRef = useRef(false);
  const audioFeedbackTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const getDisplayDigits = (num: number, maxBound?: number) => {
    const highest = Math.max(num || 0, maxBound || 0);
    if (highest >= 1000) return String(highest).length;
    return highest > 99 ? 3 : 2;
  };

  const handleReelComplete = () => {
    const winnerData = pendingDrawResultRef.current;
    pendingDrawResultRef.current = null;
    setPendingDrawResult(null);
    isAnimatingRef.current = false;

    if (!winnerData) return;
    setCurrentWinner(winnerData);
    setSafeState("RESULT");

    soundEngine.play("DRAW_RESULT");
    setTimeout(() => {
      soundEngine.play("WINNER");
      fireInstitutionalConfetti();
    }, 120);
  };

  const resolveFullPrize = (incomingPrize: any) => {
    if (!incomingPrize) return incomingPrize;
    const prizeList = event?.prizes || eventRef.current?.prizes;
    const found = prizeList?.find(
      (p: any) => p.id === incomingPrize.id || p.id === incomingPrize.prizeId
    );
    if (!found) return incomingPrize;

    const mergedSponsor =
      incomingPrize.sponsor || found.sponsor
        ? {
            ...(found.sponsor || {}),
            ...(incomingPrize.sponsor || {}),
          }
        : null;

    return {
      ...found,
      ...incomingPrize,
      imageUrl: incomingPrize.imageUrl || found.imageUrl,
      description: incomingPrize.description ?? found.description,
      order: incomingPrize.order ?? found.order,
      sponsor: mergedSponsor,
    };
  };

  // Central State Dispatcher for all realtime transports (Supabase Broadcast, SSE, Polling)
  const handleIncomingState = (payload: any, isInitialLoad = false) => {
    if (!payload || !payload.type) return;

    // Discard delayed / out-of-order network packets
    const msgTimestamp = typeof payload.timestamp === "number" ? payload.timestamp : 0;
    if (!isInitialLoad && msgTimestamp > 0 && msgTimestamp < lastProcessedTimestampRef.current) {
      return;
    }
    if (msgTimestamp > 0) {
      lastProcessedTimestampRef.current = Math.max(lastProcessedTimestampRef.current, msgTimestamp);
    }

    const drawKey = payload.drawId || payload.winner?.drawId || (payload.winner?.drawnNumber ? `num-${payload.winner.drawnNumber}-${payload.winner.prize?.id || ''}` : null);

    const beginReelLanding = (winnerData: any) => {
      if (drawKey) lastAnimatedDrawIdRef.current = drawKey;
      isAnimatingRef.current = true;
      const resolvedPrize = resolveFullPrize(winnerData.prize || payload.prize);
      if (resolvedPrize) setCurrentPrize(resolvedPrize);

      const targetNum = Number(winnerData?.drawnNumber ?? winnerData?.winner?.ticketNumber ?? 0);
      const maxBound = winnerData?.maxNumber ? Number(winnerData.maxNumber) : Math.max(targetNum, 100);
      setDrawingDigits(getDisplayDigits(targetNum, maxBound));

      pendingDrawResultRef.current = winnerData;
      setPendingDrawResult(winnerData);
      setSafeState("DRAWING");
    };

    if (payload.type === "state:sync") {
      if (!isAnimatingRef.current) {
        const isAlreadyProcessed = drawKey && lastAnimatedDrawIdRef.current === drawKey;
        if (!isInitialLoad && payload.state === "RESULT" && payload.winner && !isAlreadyProcessed) {
          beginReelLanding(payload.winner);
        } else {
          if (payload.state) setSafeState(payload.state);
          if (payload.prize !== undefined) setCurrentPrize(resolveFullPrize(payload.prize));
          if (payload.winner !== undefined) {
            if (drawKey) lastAnimatedDrawIdRef.current = drawKey;
            setCurrentWinner(payload.winner);
          }
        }
      }
    } else if (payload.type === "qr:show") {
      pendingDrawResultRef.current = null;
      setPendingDrawResult(null);
      isAnimatingRef.current = false;
      setSafeState("SHOWING_QR_CODE");
      setCurrentWinner(null);
      fetchEvent();
    } else if (payload.type === "logo:show") {
      pendingDrawResultRef.current = null;
      setPendingDrawResult(null);
      isAnimatingRef.current = false;
      setSafeState("SHOWING_EVENT_LOGO");
      setCurrentWinner(null);
    } else if (payload.type === "idle:show") {
      pendingDrawResultRef.current = null;
      setPendingDrawResult(null);
      isAnimatingRef.current = false;
      setSafeState("IDLE");
      setCurrentWinner(null);
    } else if (payload.type === "prize:show") {
      pendingDrawResultRef.current = null;
      setPendingDrawResult(null);
      isAnimatingRef.current = false;
      setSafeState("SHOWING_PRIZE");
      if (payload.prize) setCurrentPrize(resolveFullPrize(payload.prize));
      setCurrentWinner(null);
    } else if (payload.type === "draw:start") {
      if (isInitialLoad) {
        setSafeState("IDLE");
      } else if (!isAnimatingRef.current) {
        isAnimatingRef.current = true;
        pendingDrawResultRef.current = null;
        setPendingDrawResult(null);
        const maxBound = payload.maxNumber ? Number(payload.maxNumber) : undefined;
        if (maxBound) setDrawingDigits(getDisplayDigits(maxBound, maxBound));
        if (payload.prize) setCurrentPrize(resolveFullPrize(payload.prize));
        setSafeState("DRAWING");
        soundEngine.play("DRAW_START");
      }
    } else if (payload.type === "draw:result") {
      if (payload.winner) {
        const isAlreadyProcessed = drawKey && lastAnimatedDrawIdRef.current === drawKey;
        if (drawKey) lastAnimatedDrawIdRef.current = drawKey;

        // If page is just loading, or already played this draw, show RESULT statically without spinning roulette
        if (isInitialLoad || isAlreadyProcessed) {
          if (!isAnimatingRef.current) {
            setCurrentWinner(payload.winner);
            const resolved = resolveFullPrize(payload.winner.prize || payload.prize);
            if (resolved) setCurrentPrize(resolved);
            setSafeState("RESULT");
          }
        } else {
          beginReelLanding(payload.winner);
        }
      }
    } else if (payload.type === "draw:cancel") {
      pendingDrawResultRef.current = null;
      setPendingDrawResult(null);
      isAnimatingRef.current = false;
      setSafeState("IDLE");
      setCurrentWinner(null);
    } else if (payload.type === "audio:config") {
      if (typeof payload.soundEnabled === "boolean") {
        setSoundEnabled(payload.soundEnabled);
        soundEngine.setEnabled(payload.soundEnabled);
        try {
          localStorage.setItem(`unifap_telao_sound_${eventId}`, String(payload.soundEnabled));
        } catch {}

        if (!isInitialLoad) {
          if (audioFeedbackTimeoutRef.current) clearTimeout(audioFeedbackTimeoutRef.current);
          setAudioFeedback(payload.soundEnabled ? "Áudio dos Telões Ativado" : "Áudio dos Telões Silenciado pelo Operador");
          audioFeedbackTimeoutRef.current = setTimeout(() => {
            setAudioFeedback(null);
          }, 2500);
        }
      }
      if (typeof payload.volume === "number") {
        soundEngine.setVolume(payload.volume);
      }
    } else if (payload.type === "participant:registered") {
      if (typeof payload.participantCount === "number") {
        setParticipantCount(payload.participantCount);
      } else {
        setParticipantCount((prev) => prev + 1);
      }
      if (payload.latestParticipant?.name) {
        setLatestRegistrant({
          name: payload.latestParticipant.name,
          ticketNumber: Number(payload.latestParticipant.ticketNumber ?? 0),
        });
      } else if (payload.latestParticipant === null || payload.participantCount === 0) {
        setLatestRegistrant(null);
      }
      return;
    }

    // Auto-sync participant count if present in any broadcast payload
    if (typeof payload.participantCount === "number") {
      setParticipantCount(payload.participantCount);
    }

    // Auto-sync audio state if present in any broadcast payload
    if (typeof payload.soundEnabled === "boolean" && payload.type !== "audio:config") {
      setSoundEnabled(payload.soundEnabled);
      soundEngine.setEnabled(payload.soundEnabled);
    }
    if (typeof payload.volume === "number" && payload.type !== "audio:config") {
      soundEngine.setVolume(payload.volume);
    }
  };

  // 1. Primary: Supabase Realtime WebSocket Broadcast (Instant delivery on all devices)
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    const channel = supabase.channel(`presentation:${eventId}`);
    channel
      .on("broadcast", { event: "state_change" }, ({ payload }) => {
        setIsConnected(true);
        handleIncomingState(payload, false);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setIsConnected(true);
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId]);

  // 2. Secondary: Background Polling Sync (Runs every 2.5 seconds to guarantee mobile phones never desync)
  useEffect(() => {
    let isMounted = true;
    let isInitialSync = true;

    const syncState = async () => {
      // Never interrupt live 60fps rolling animation with network fetch
      if (isAnimatingRef.current) return;

      const isFirst = isInitialSync;

      try {
        const res = await fetch(`/api/events/${eventId}/realtime?poll=true${token ? `&token=${token}` : ""}`, {
          cache: "no-store",
        });
        if (res.ok && isMounted && !isAnimatingRef.current) {
          const payload = await res.json();
          setIsConnected(true);
          if (typeof payload?.participantCount === "number") {
            setParticipantCount(payload.participantCount);
          }
          if (payload?.latestParticipant !== undefined) {
            setLatestRegistrant(payload.latestParticipant);
          }
          if (payload && payload.state) {
            handleIncomingState(payload, isFirst);
          }
        }
      } catch {
        // Fallback
      } finally {
        isInitialSync = false;
      }
    };

    syncState();
    const interval = setInterval(syncState, 2500);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [eventId, token]);

  // 3. Tertiary: Standard SSE Connection
  useEffect(() => {
    const sseUrl = `/api/events/${eventId}/realtime${token ? `?token=${token}` : ""}`;
    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource(sseUrl);

      eventSource.onopen = () => {
        setIsConnected(true);
      };

      eventSource.onmessage = (e) => {
        try {
          const payload = JSON.parse(e.data);
          handleIncomingState(payload, false);
        } catch (err) {
          console.error("Error parsing SSE payload", err);
        }
      };

      eventSource.onerror = () => {
        // Handled gracefully by Supabase Realtime and Polling
      };
    } catch {
      // Ignore
    }

    return () => {
      if (eventSource) eventSource.close();
    };
  }, [eventId, token]);

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      soundEngine.setEnabled(next);
      try {
        localStorage.setItem(`unifap_telao_sound_${eventId}`, String(next));
      } catch {}
      return next;
    });
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "m") toggleSound();
      if (e.key.toLowerCase() === "f") toggleFullscreen();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  return (
    <div className="fixed inset-0 bg-mesh-presentation text-white flex flex-col justify-between p-5 sm:p-8 lg:px-10 lg:py-6 select-none overflow-hidden font-sans">
      {/* Symmetrical Stage Spotlight Aura */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(90vw,1200px)] h-[70vh] bg-unifap-light/10 rounded-full blur-[180px] pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(65vw,820px)] h-[46vh] bg-unifap-gold/[0.08] rounded-full blur-[150px] pointer-events-none" />

      {/* Top Header: UniFAP Official Brand Logo & Status */}
      <header className="relative z-20 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <BrandLogo variant="white" width={220} height={56} priority />
          <div className="hidden md:block h-8 w-[1px] bg-white/20" />
          <div className="hidden md:block">
            <h2 className="text-sm lg:text-base font-bold text-white tracking-wide">
              {event?.name || "Semana Acadêmica UniFAP 2026"}
            </h2>
            <p className="text-[11px] text-unifap-gold font-semibold uppercase tracking-wider">
              Centro Universitário Paraíso — UniFAP
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Audio Remote Feedback Pill */}
          {audioFeedback && (
            <div className="hidden sm:flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 backdrop-blur-md shadow-lg transition-all duration-300">
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{audioFeedback}</span>
            </div>
          )}

          {/* Live Sync Status indicator */}
          <div
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold backdrop-blur-md border ${
              isConnected
                ? "bg-emerald-950/40 text-emerald-300 border-emerald-500/30"
                : "bg-rose-950/40 text-rose-300 border-rose-500/30"
            }`}
          >
            {isConnected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5 animate-pulse" />}
            <span className="text-[11px]">{isConnected ? "Sincronizado" : "Reconectando..."}</span>
          </div>

          <button
            onClick={toggleSound}
            className={`p-3 rounded-2xl border transition backdrop-blur-md ${
              soundEnabled
                ? "bg-white/[0.06] hover:bg-white/15 border-white/15 text-white"
                : "bg-rose-950/50 border-rose-500/30 text-rose-300"
            }`}
            title={soundEnabled ? "Desativar Sons dos Telões (M)" : "Ativar Sons dos Telões (M)"}
          >
            {soundEnabled ? <Volume2 className="w-5 h-5 text-unifap-gold" /> : <VolumeX className="w-5 h-5 text-rose-400" />}
          </button>
          <button
            onClick={toggleFullscreen}
            className="p-3 rounded-2xl bg-white/[0.06] hover:bg-white/15 border border-white/15 text-white transition backdrop-blur-md"
            title="Alternar Tela Cheia (F)"
          >
            {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Main Center Stage */}
      <main className="relative z-20 flex-1 min-h-0 w-full flex flex-col items-center justify-center my-auto text-center px-2 sm:px-6 py-2">
        <AnimatePresence mode="wait">
          {/* STATE 1: IDLE */}
          {state === "IDLE" && (
            <motion.div
              key="idle"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="space-y-5 lg:space-y-7 max-w-6xl w-full flex flex-col items-center"
            >
              <div className="inline-flex items-center gap-2.5 px-6 py-2.5 rounded-full bg-unifap-gold/20 border border-unifap-gold/40 text-unifap-gold text-sm sm:text-base lg:text-lg font-extrabold uppercase tracking-widest backdrop-blur-md">
                <Sparkles className="w-4 h-4 sm:w-5 sm:h-5" />
                <span>Palco Oficial de Premiações</span>
              </div>

              <h1 className="text-5xl sm:text-7xl lg:text-8xl xl:text-[112px] font-black text-white tracking-tight leading-none drop-shadow-2xl">
                Uni<span className="text-unifap-gold">FAP</span> Sorteios
              </h1>

              {event?.name && (
                <div className="text-xl sm:text-3xl lg:text-4xl font-bold text-slate-100 tracking-tight">
                  {event.name}
                </div>
              )}

              <p className="text-base sm:text-xl lg:text-2xl text-slate-300 max-w-3xl mx-auto font-light leading-relaxed">
                Aguardando o operador autorizar a próxima rodada de sorteio no palco.
              </p>

              <div className="pt-2">
                <div className="inline-flex items-center gap-3 px-6 py-3 rounded-2xl bg-white/10 border border-white/15 text-sm sm:text-base lg:text-lg text-slate-200 backdrop-blur-md">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
                  <span>Transmissão em tempo real ativa{event?.location ? ` • ${event.location}` : ""}</span>
                </div>
              </div>
            </motion.div>
          )}

          {/* STATE 2: SHOWING_EVENT_LOGO (PROJETAR LOGO DO EVENTO) */}
          {state === "SHOWING_EVENT_LOGO" && (
            <motion.div
              key="event-logo"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.2 }}
              className="space-y-4 sm:space-y-5 max-w-[min(94vw,1520px)] w-full flex flex-col items-center"
            >
              <div className="inline-flex items-center gap-2.5 px-6 py-2.5 rounded-full bg-unifap-gold text-slate-950 text-sm sm:text-base lg:text-lg font-black uppercase tracking-widest shadow-xl">
                <Sparkles className="w-4 h-4 sm:w-5 sm:h-5" />
                <span>Evento Oficial UniFAP</span>
              </div>

              {/* Custom Logo / Emblem Presentation */}
              {event?.logoUrl || event?.coverUrl ? (
                (() => {
                  const rawLogo = event.logoUrl || event.coverUrl;
                  const isDefaultUnifap = rawLogo === "/branding/unifap-logo.svg";

                  if (isDefaultUnifap) {
                    return (
                      <div className="w-fit max-w-[min(88vw,1360px)] p-6 sm:p-10 2xl:p-12 rounded-3xl bg-white/10 backdrop-blur-xl border border-white/20 shadow-[0_0_80px_rgba(234,160,35,0.28)] mx-auto overflow-hidden">
                        <StageArtwork
                          src="/branding/unifap-logo-white.svg"
                          alt={event.name}
                          containerClassName="w-[min(80vw,1200px)] h-[32vh] sm:h-[38vh] 2xl:h-[44vh]"
                        />
                      </div>
                    );
                  }

                  return (
                    <StageArtwork
                      src={rawLogo}
                      alt={event.name}
                      containerClassName="w-full max-w-[min(92vw,1440px)] h-[40vh] sm:h-[46vh] lg:h-[48vh] 2xl:h-[56vh] min-h-[200px]"
                      imgClassName="rounded-[24px] ring-1 ring-unifap-gold/50 bg-slate-950/30 shadow-[0_30px_90px_rgba(0,0,0,0.72),0_0_85px_rgba(234,160,35,0.25)]"
                    />
                  );
                })()
              ) : (
                <div className="p-6 sm:p-8 2xl:p-10 rounded-3xl bg-white/10 backdrop-blur-xl border border-white/20 shadow-[0_0_80px_rgba(234,160,35,0.28)] flex flex-col items-center justify-center">
                  <BrandLogo
                    variant="square-white"
                    width={460}
                    height={460}
                    priority
                    className="mb-3 sm:mb-4"
                    imgClassName="w-[32vh] h-[32vh] sm:w-[38vh] sm:h-[38vh] 2xl:w-[44vh] 2xl:h-[44vh] min-w-[180px] min-h-[180px] max-w-[75vw] object-contain"
                  />
                  <div className="text-xs sm:text-sm uppercase tracking-[0.22em] text-unifap-gold font-extrabold">
                    Centro Universitário Paraíso
                  </div>
                </div>
              )}

              <div>
                <h1 className="text-3xl sm:text-5xl xl:text-6xl font-black text-white tracking-tight leading-tight drop-shadow-2xl">
                  {event?.name || "Semana Acadêmica UniFAP 2026"}
                </h1>
                {event?.description && (
                  <p className="text-base sm:text-xl xl:text-2xl text-slate-300 font-light mt-2 max-w-4xl mx-auto leading-relaxed line-clamp-2">
                    {event.description}
                  </p>
                )}
              </div>

              {/* Event Meta Badges */}
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                {event?.date && (
                  <div className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-2xl bg-white/10 border border-white/15 text-sm sm:text-base lg:text-lg text-slate-200">
                    <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-unifap-gold" />
                    <span>{formatDate(event.date)}</span>
                  </div>
                )}
                {event?.location && (
                  <div className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-2xl bg-white/10 border border-white/15 text-sm sm:text-base lg:text-lg text-slate-200">
                    <MapPin className="w-4 h-4 sm:w-5 sm:h-5 text-unifap-light" />
                    <span>{event.location}</span>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {/* STATE 3: SHOWING_QR_CODE */}
          {state === "SHOWING_QR_CODE" && (
            <motion.div
              key="qrcode"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.2 }}
              className="w-full max-w-5xl mx-auto flex flex-col lg:flex-row items-center justify-center gap-8 lg:gap-14"
            >
              <div className="flex-1 flex flex-col items-center lg:items-start text-center lg:text-left space-y-5 lg:space-y-6">
                <div className="inline-flex items-center gap-2.5 px-6 py-2.5 rounded-full bg-unifap-gold text-slate-950 text-sm sm:text-base lg:text-lg font-black uppercase tracking-widest shadow-lg">
                  <Smartphone className="w-4 h-4 sm:w-5 sm:h-5" />
                  <span>Inscrições Abertas{event?.location ? ` • ${event.location}` : ""}</span>
                </div>

                <div>
                  <h1 className="text-4xl sm:text-5xl lg:text-6xl xl:text-7xl font-black text-white tracking-tight leading-[1.05] drop-shadow-xl">
                    Escaneie o QR Code e Participe!
                  </h1>
                  <p className="text-base sm:text-xl lg:text-2xl text-slate-300 font-light mt-3 max-w-2xl leading-relaxed">
                    Aponte a câmera do seu celular para cadastrar seu nome e gerar seu <strong className="text-unifap-gold">Número da Sorte</strong> oficial.
                  </p>
                </div>

                {/* Participants Counter badge */}
                <div className="space-y-3 flex flex-col items-center lg:items-start">
                  <div className="inline-flex items-center gap-3 px-7 py-4 rounded-2xl bg-white/10 border border-white/20 text-base sm:text-xl lg:text-2xl text-slate-200 backdrop-blur-md shadow-xl transition-all">
                    <Users className="w-6 h-6 text-unifap-gold" />
                    <span>
                      <strong className="text-unifap-gold font-mono font-black text-2xl sm:text-3xl lg:text-4xl">
                        {participantCount}
                      </strong>{" "}
                      {participantCount === 1 ? "participante já inscrito" : "participantes já inscritos"}
                    </span>
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse ml-1" />
                  </div>

                  {latestRegistrant && (
                    <div className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-2xl bg-emerald-950/50 border border-emerald-400/35 text-sm sm:text-base lg:text-lg text-emerald-200 backdrop-blur-md shadow-lg">
                      <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0" />
                      <span>
                        Último inscrito: <strong className="text-white">{latestRegistrant.name}</strong>{" "}
                        <span className="font-mono font-black text-unifap-gold">
                          (#{padNumber(latestRegistrant.ticketNumber, 3)})
                        </span>
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* QR Code Card with Glow */}
              <div className="shrink-0 flex justify-center">
                <div className="relative group p-5 sm:p-7 rounded-3xl bg-white/10 backdrop-blur-xl border-2 border-unifap-gold/60 shadow-[0_0_70px_rgba(234,160,35,0.35)] flex flex-col items-center">
                  {qrCodeDataUrl ? (
                    <div className="bg-white p-4 sm:p-5 rounded-2xl shadow-2xl">
                      <img
                        src={qrCodeDataUrl}
                        alt="QR Code Inscrição"
                        className="w-[34vh] h-[34vh] sm:w-[42vh] sm:h-[42vh] 2xl:w-[50vh] 2xl:h-[50vh] min-w-[220px] min-h-[220px] max-w-[75vw] object-contain"
                      />
                    </div>
                  ) : (
                    <div className="w-72 h-72 bg-white/20 animate-pulse rounded-2xl flex items-center justify-center">
                      <QrCode className="w-20 h-20 text-white/40" />
                    </div>
                  )}

                  <div className="mt-4 flex items-center gap-2 px-5 py-2 rounded-full bg-black/40 border border-white/15 text-xs sm:text-sm text-blue-200 font-mono">
                    <span>unifapce.edu.br • Evento Oficial</span>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* STATE 4: SHOWING_PRIZE */}
          {state === "SHOWING_PRIZE" && (
            <motion.div
              key="prize"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.2 }}
              className="w-full max-w-[min(90vw,1320px)] mx-auto flex flex-col items-center text-center"
            >
              {currentPrize ? (
                currentPrize.imageUrl ? (
                  <div className="w-full flex flex-col items-center text-center space-y-4 sm:space-y-5">
                    {/* Unified Centered Top Gala Badge */}
                    <div className="inline-flex items-center gap-3 px-4 sm:px-5 py-1.5 sm:py-2 rounded-full bg-white/[0.08] border border-unifap-gold/45 backdrop-blur-xl shadow-[0_0_30px_rgba(234,160,35,0.2)]">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-unifap-gold text-slate-950 text-xs sm:text-sm font-black uppercase tracking-widest">
                        <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        Próximo Prêmio
                      </span>
                      <span className="text-xs sm:text-sm lg:text-base font-extrabold uppercase tracking-[0.22em] text-unifap-gold pr-1">
                        Rodada #{currentPrize.order || 1}
                      </span>
                    </div>

                    {/* Dead-Center Massive Prize Artwork */}
                    <StageArtwork
                      src={currentPrize.imageUrl}
                      alt={currentPrize.name}
                      containerClassName={
                        currentPrize.sponsor
                          ? "w-full max-w-[min(86vw,1180px)] h-[42vh] sm:h-[48vh] 2xl:h-[54vh] min-h-[200px]"
                          : "w-full max-w-[min(86vw,1240px)] h-[48vh] sm:h-[55vh] 2xl:h-[62vh] min-h-[220px]"
                      }
                      imgClassName="rounded-[24px] ring-1 ring-unifap-gold/50 bg-slate-950/30 shadow-[0_30px_90px_rgba(0,0,0,0.72),0_0_85px_rgba(234,160,35,0.25)]"
                    />

                    {/* Centered Title & Optional Description */}
                    <div className="space-y-1.5 max-w-4xl mx-auto">
                      <h1 className="text-3xl sm:text-5xl xl:text-6xl font-black text-white tracking-tight leading-tight drop-shadow-[0_6px_24px_rgba(0,0,0,0.65)]">
                        {currentPrize.name}
                      </h1>
                      {currentPrize.description && (
                        <p className="text-sm sm:text-lg xl:text-xl text-slate-300 font-light max-w-3xl mx-auto leading-relaxed line-clamp-1">
                          {currentPrize.description}
                        </p>
                      )}
                    </div>

                    {/* Centered Sleek Sponsor Pill */}
                    {currentPrize.sponsor && (
                      <div className="inline-flex items-center gap-4 px-5 py-2.5 rounded-2xl bg-white/[0.10] border border-unifap-gold/50 backdrop-blur-xl shadow-xl max-w-2xl">
                        {currentPrize.sponsor.logoUrl ? (
                          <div className="h-12 sm:h-14 w-28 sm:w-36 bg-white/95 p-2 rounded-xl flex items-center justify-center shrink-0 shadow-md">
                            <img
                              src={currentPrize.sponsor.logoUrl}
                              alt={currentPrize.sponsor.name}
                              className="max-h-full max-w-full object-contain"
                            />
                          </div>
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-unifap-gold/20 border border-unifap-gold/40 flex items-center justify-center text-unifap-gold shrink-0">
                            <Building2 className="w-6 h-6" />
                          </div>
                        )}
                        <div className="text-left min-w-0">
                          <div className="text-[11px] font-black uppercase tracking-widest text-unifap-gold">
                            Patrocínio Oficial
                          </div>
                          <div className="text-lg sm:text-2xl font-black text-white leading-tight truncate">
                            {currentPrize.sponsor.name}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-6 max-w-5xl w-full flex flex-col items-center text-center">
                    <div className="inline-flex items-center gap-3 px-4 sm:px-5 py-1.5 sm:py-2 rounded-full bg-white/[0.08] border border-unifap-gold/45 backdrop-blur-xl shadow-[0_0_30px_rgba(234,160,35,0.2)]">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-unifap-gold text-slate-950 text-xs sm:text-sm font-black uppercase tracking-widest">
                        <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        Próximo Prêmio
                      </span>
                      <span className="text-xs sm:text-sm lg:text-base font-extrabold uppercase tracking-[0.22em] text-unifap-gold pr-1">
                        Rodada #{currentPrize.order || 1}
                      </span>
                    </div>

                    <div className="w-36 h-36 xl:w-44 xl:h-44 mx-auto rounded-3xl bg-unifap-gold/20 border-2 border-unifap-gold/40 flex items-center justify-center shadow-2xl backdrop-blur-md">
                      <Trophy className="w-20 h-20 xl:w-24 xl:h-24 text-unifap-gold" />
                    </div>

                    <div>
                      <h1 className="text-5xl sm:text-7xl xl:text-8xl font-black text-white tracking-tight drop-shadow-2xl">
                        {currentPrize.name}
                      </h1>
                      {currentPrize.description && (
                        <p className="text-lg sm:text-2xl text-slate-300 font-light mt-3 max-w-3xl mx-auto leading-relaxed">
                          {currentPrize.description}
                        </p>
                      )}
                    </div>

                    {/* Sponsor Spotlight Showcase */}
                    {currentPrize.sponsor && (
                      <div className="mt-4 p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-white/[0.10] via-white/[0.15] to-white/[0.08] backdrop-blur-xl border-2 border-unifap-gold/55 shadow-[0_0_40px_rgba(234,160,35,0.2)] max-w-3xl w-full mx-auto flex items-center justify-center gap-6">
                        {currentPrize.sponsor.logoUrl ? (
                          <div className="h-20 sm:h-24 w-36 sm:w-48 bg-white/95 p-2.5 rounded-2xl flex items-center justify-center shrink-0 shadow-lg border border-white/60 transition-transform duration-300 hover:scale-105">
                            <img
                              src={currentPrize.sponsor.logoUrl}
                              alt={currentPrize.sponsor.name}
                              className="max-h-full max-w-full object-contain filter drop-shadow-xs"
                            />
                          </div>
                        ) : (
                          <div className="w-16 h-16 rounded-2xl bg-unifap-gold/20 border border-unifap-gold/40 flex items-center justify-center text-unifap-gold shrink-0 shadow-md">
                            <Building2 className="w-8 h-8" />
                          </div>
                        )}

                        <div className="text-left flex-1 min-w-0">
                          <div className="text-xs font-black uppercase tracking-widest text-unifap-gold flex items-center gap-1.5 mb-0.5">
                            <Trophy className="w-3.5 h-3.5" />
                            <span>Patrocínio & Apoio Oficial</span>
                          </div>
                          <div className="text-xl sm:text-3xl font-black text-white leading-tight truncate">
                            {currentPrize.sponsor.name}
                          </div>
                          {currentPrize.sponsor.description && (
                            <p className="text-xs sm:text-sm text-slate-300 font-light mt-1 line-clamp-1">
                              {currentPrize.sponsor.description}
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )
              ) : (
                <div className="text-center py-8 max-w-4xl w-full space-y-5">
                  <div className="w-28 h-28 mx-auto rounded-3xl bg-unifap-gold/20 border border-unifap-gold/30 flex items-center justify-center shadow-2xl backdrop-blur-md">
                    <Trophy className="w-14 h-14 text-unifap-gold animate-bounce" />
                  </div>
                  <h1 className="text-4xl sm:text-6xl font-black text-white">Aguardando Seleção do Prêmio</h1>
                  <p className="text-lg sm:text-2xl text-slate-300">O operador está selecionando o prêmio desta rodada.</p>
                </div>
              )}
            </motion.div>
          )}

          {/* STATE 5: DRAWING (ROULETTE SUSPENSE) */}
          {state === "DRAWING" && (
            <motion.div
              key="drawing"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ duration: 0.2 }}
              className="space-y-5 lg:space-y-7 max-w-[min(94vw,1520px)] w-full flex flex-col items-center"
            >
              <div className="inline-flex items-center gap-2.5 px-7 py-2.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-sm sm:text-base lg:text-lg font-extrabold uppercase tracking-widest backdrop-blur-md animate-pulse">
                <Sparkles className="w-5 h-5" />
                <span>Sorteando Agora...</span>
              </div>

              {/* Suspense Slot Number Reel */}
              <div className="relative w-full max-w-6xl p-8 sm:p-12 lg:p-14 rounded-[32px] bg-slate-950/90 border-2 border-unifap-gold/80 shadow-[0_0_100px_rgba(234,160,35,0.4)] flex items-center justify-center">
                <SlotNumberReel
                  digits={drawingDigits}
                  targetNumber={
                    pendingDrawResult
                      ? Number(pendingDrawResult.drawnNumber ?? pendingDrawResult.winner?.ticketNumber ?? 0)
                      : null
                  }
                  durationMs={3200}
                  size="hero"
                  onComplete={handleReelComplete}
                />
              </div>

              {currentPrize && (
                <div className="w-fit max-w-4xl mx-auto px-6 py-4 rounded-3xl bg-white/10 backdrop-blur-xl border border-white/20 flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6 shadow-2xl">
                  {currentPrize.imageUrl && (
                    <div className="h-20 sm:h-24 lg:h-28 max-w-[220px] rounded-xl border border-unifap-gold/40 bg-slate-950/40 p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                      <img
                        src={currentPrize.imageUrl}
                        alt={currentPrize.name}
                        className="h-full w-auto max-w-full object-contain rounded-lg"
                      />
                    </div>
                  )}
                  <div className="text-center sm:text-left min-w-0 flex-1 space-y-1.5">
                    <div className="text-xs sm:text-sm text-unifap-gold font-black uppercase tracking-widest">
                      Prêmio em Disputa
                    </div>
                    <div className="text-2xl sm:text-3xl lg:text-4xl font-black text-white leading-tight truncate">
                      {currentPrize.name}
                    </div>
                    {currentPrize.sponsor && (
                      <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 border border-white/20 text-sm sm:text-base font-semibold text-unifap-gold backdrop-blur-md">
                        <Building2 className="w-4 h-4" />
                        <span>Patrocínio: {currentPrize.sponsor.name}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* STATE 6: RESULT */}
          {state === "RESULT" && (
            <motion.div
              key="result"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ type: "spring", stiffness: 280, damping: 20 }}
              className="max-w-[min(94vw,1600px)] w-full flex flex-col items-center"
            >
              {currentWinner ? (
                (() => {
                  const isSimpleRangeResult =
                    currentWinner.drawType === "RANGE" &&
                    !currentWinner.winner?.registration &&
                    (!currentWinner.winner?.category || currentWinner.winner.category === "Sorteio por Intervalo");
                  const resultNumber = Number(currentWinner.drawnNumber ?? currentWinner.winner?.ticketNumber ?? 0);
                  const resultDigits = getDisplayDigits(resultNumber, currentWinner.maxNumber);
                  const resultPrize = resolveFullPrize(currentWinner.prize || currentPrize);
                  const resultSponsor = resultPrize?.sponsor;

                  if (isSimpleRangeResult) {
                    if (resultPrize?.imageUrl) {
                      return (
                        <div className="space-y-4 sm:space-y-5 max-w-5xl w-full mx-auto flex flex-col items-center text-center">
                          <div className="inline-flex items-center gap-2.5 px-7 py-2 rounded-full bg-unifap-gold text-unifap-dark text-sm sm:text-base xl:text-lg font-black uppercase tracking-widest shadow-2xl">
                            <Sparkles className="w-5 h-5 fill-current" />
                            NÚMERO CONTEMPLADO!
                          </div>

                          {/* Dead-Center Monumental Winning Number */}
                          <div
                            className={`${
                              resultDigits >= 5
                                ? "text-7xl sm:text-[116px] lg:text-[136px] xl:text-[160px]"
                                : "text-7xl sm:text-[132px] lg:text-[156px] 2xl:text-[184px]"
                            } font-black font-mono text-white tracking-tight drop-shadow-[0_12px_55px_rgba(234,160,35,0.65)] leading-none`}
                          >
                            #{padNumber(resultNumber, resultDigits)}
                          </div>

                          {/* Centered Cohesive Prize Showcase Card */}
                          <div className="w-fit max-w-[min(90vw,1080px)] px-5 sm:px-7 py-4 sm:py-5 rounded-[28px] bg-white/[0.10] border-2 border-unifap-gold/70 backdrop-blur-xl shadow-[0_24px_80px_rgba(0,0,0,0.6),0_0_70px_rgba(234,160,35,0.28)] flex flex-col sm:flex-row items-center justify-center gap-5 sm:gap-8">
                            <img
                              src={resultPrize.imageUrl}
                              alt={resultPrize.name}
                              className="block h-[22vh] sm:h-[26vh] 2xl:h-[30vh] min-h-[130px] w-auto max-w-[420px] object-contain rounded-2xl ring-1 ring-unifap-gold/45 shadow-2xl shrink-0"
                            />

                            <div className="text-center sm:text-left min-w-0 space-y-1.5">
                              <div className="text-xs sm:text-sm font-black uppercase tracking-[0.22em] text-blue-200">
                                Prêmio Conquistado
                              </div>
                              <h2 className="text-2xl sm:text-4xl xl:text-5xl font-black text-unifap-gold tracking-tight leading-tight break-words">
                                {resultPrize?.name || "Premiação Oficial"}
                              </h2>
                              {resultPrize?.description && (
                                <p className="text-sm sm:text-lg text-slate-200 font-light line-clamp-2 max-w-xl">
                                  {resultPrize.description}
                                </p>
                              )}

                              {resultSponsor && (
                                <div className="pt-1.5 inline-flex items-center gap-3 px-4 py-2 rounded-xl bg-white/10 border border-unifap-gold/45">
                                  {resultSponsor.logoUrl ? (
                                    <div className="h-9 w-24 bg-white/95 p-1.5 rounded-lg flex items-center justify-center shrink-0">
                                      <img
                                        src={resultSponsor.logoUrl}
                                        alt={resultSponsor.name}
                                        className="max-h-full max-w-full object-contain"
                                      />
                                    </div>
                                  ) : (
                                    <Building2 className="w-4 h-4 text-unifap-gold shrink-0" />
                                  )}
                                  <div className="text-left">
                                    <div className="text-[10px] uppercase font-black tracking-widest text-unifap-gold">
                                      Patrocínio Oficial
                                    </div>
                                    <div className="text-sm sm:text-base font-black text-white leading-tight">
                                      {resultSponsor.name}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div className="space-y-6 max-w-5xl w-full flex flex-col items-center text-center">
                        <div className="inline-flex items-center gap-2.5 px-7 py-2.5 rounded-full bg-unifap-gold text-unifap-dark text-sm sm:text-base xl:text-lg font-black uppercase tracking-widest shadow-2xl">
                          <Sparkles className="w-5 h-5 fill-current" />
                          NÚMERO CONTEMPLADO!
                        </div>

                        {/* Giant Number Reveal */}
                        <div
                          className={`${
                            resultDigits >= 5
                              ? "text-7xl sm:text-[136px] lg:text-[168px]"
                              : "text-8xl sm:text-[168px] lg:text-[196px] 2xl:text-[220px]"
                          } font-black font-mono text-white tracking-tight drop-shadow-[0_12px_60px_rgba(234,160,35,0.6)] leading-none`}
                        >
                          #{padNumber(resultNumber, resultDigits)}
                        </div>

                        {/* Prize Showcase Card */}
                        <div className="p-6 sm:p-8 rounded-3xl bg-white/15 border-2 border-unifap-gold/80 backdrop-blur-xl shadow-2xl max-w-4xl w-full mx-auto flex flex-col sm:flex-row items-center justify-center gap-6">
                          <div className="h-24 w-24 rounded-2xl bg-unifap-gold/20 border border-unifap-gold/40 flex items-center justify-center shrink-0">
                            <Trophy className="w-12 h-12 text-unifap-gold" />
                          </div>

                          <div className="text-center sm:text-left min-w-0 flex-1 space-y-2">
                            <div className="text-xs sm:text-sm font-black uppercase tracking-widest text-blue-200">
                              Prêmio Conquistado
                            </div>
                            <h2 className="text-3xl sm:text-5xl font-black text-unifap-gold tracking-tight leading-tight">
                              {resultPrize?.name || "Premiação Oficial"}
                            </h2>
                            {resultPrize?.description && (
                              <p className="text-sm sm:text-lg text-slate-200 font-light line-clamp-2">
                                {resultPrize.description}
                              </p>
                            )}
                          </div>
                        </div>

                        {resultSponsor && (
                          <div className="flex justify-center">
                            <div className="flex items-center gap-4 px-6 py-3.5 rounded-2xl bg-white/15 border-2 border-unifap-gold/60 backdrop-blur-xl shadow-xl">
                              {resultSponsor.logoUrl ? (
                                <div className="h-14 w-36 bg-white/95 p-2 rounded-xl flex items-center justify-center shrink-0 shadow-md">
                                  <img
                                    src={resultSponsor.logoUrl}
                                    alt={resultSponsor.name}
                                    className="max-h-full max-w-full object-contain"
                                  />
                                </div>
                              ) : (
                                <Building2 className="w-6 h-6 text-unifap-gold shrink-0" />
                              )}
                              <div className="text-left">
                                <div className="text-xs uppercase font-black tracking-widest text-unifap-gold">
                                  Patrocínio Oficial
                                </div>
                                <div className="text-base sm:text-xl font-black text-white">{resultSponsor.name}</div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-5 lg:space-y-6 max-w-[min(94vw,1520px)] w-full flex flex-col items-center text-center">
                      <div className="inline-flex items-center gap-2.5 px-7 py-2.5 rounded-full bg-unifap-gold text-unifap-dark text-sm sm:text-base xl:text-lg font-black uppercase tracking-widest shadow-2xl">
                        <Sparkles className="w-5 h-5 fill-current" />
                        PARABÉNS AO CONTEMPLADO!
                      </div>

                      {/* Giant Number Reveal */}
                      <div className="text-7xl sm:text-[144px] xl:text-[180px] font-black font-mono text-white tracking-tight drop-shadow-[0_10px_50px_rgba(255,255,255,0.4)] leading-none">
                        #{padNumber(resultNumber, resultDigits)}
                      </div>

                      {/* Winner Name Banner */}
                      <div className="w-full max-w-5xl p-6 sm:p-8 rounded-3xl bg-white/15 border-2 border-unifap-gold/80 backdrop-blur-xl shadow-2xl">
                        <h2 className="text-4xl sm:text-6xl xl:text-7xl font-black text-unifap-gold tracking-tight leading-tight">
                          {currentWinner.winner?.name || currentWinner.drawnName || "Participante Contemplado"}
                        </h2>
                        {currentWinner.winner?.category && (
                          <p className="text-base sm:text-xl text-slate-200 font-semibold mt-2">
                            {currentWinner.winner.category} {currentWinner.winner.registration ? `• Matrícula: ${currentWinner.winner.registration}` : ""}
                          </p>
                        )}
                      </div>

                      {/* Prize & Sponsor Showcase */}
                      <div className="flex flex-wrap items-center justify-center gap-5 max-w-5xl w-full mx-auto">
                        <div className="flex items-center gap-4 px-6 py-4 rounded-2xl bg-white/10 border border-white/20 backdrop-blur-md text-base sm:text-xl text-slate-200">
                          {resultPrize?.imageUrl ? (
                            <div className="h-20 sm:h-24 w-auto max-w-[180px] rounded-xl bg-slate-950/40 border border-unifap-gold/40 p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                              <img
                                src={resultPrize.imageUrl}
                                alt={resultPrize.name}
                                className="h-full w-auto max-w-full object-contain rounded-lg"
                              />
                            </div>
                          ) : (
                            <Trophy className="w-7 h-7 text-unifap-gold shrink-0" />
                          )}
                          <div className="text-left">
                            <div className="text-xs uppercase font-black tracking-widest text-blue-200">Prêmio</div>
                            <strong className="text-white text-lg sm:text-2xl font-black">
                              {resultPrize?.name || "Premiação Oficial"}
                            </strong>
                          </div>
                        </div>

                        {resultSponsor && (
                          <div className="flex items-center gap-4 px-6 py-4 rounded-2xl bg-white/15 border-2 border-unifap-gold/60 backdrop-blur-xl shadow-xl">
                            {resultSponsor.logoUrl ? (
                              <div className="h-14 w-36 bg-white/95 p-2 rounded-xl flex items-center justify-center shrink-0 shadow-md">
                                <img src={resultSponsor.logoUrl} alt={resultSponsor.name} className="max-h-full max-w-full object-contain" />
                              </div>
                            ) : (
                              <Building2 className="w-6 h-6 text-unifap-gold shrink-0" />
                            )}
                            <div className="text-left">
                              <div className="text-xs uppercase font-black tracking-widest text-unifap-gold">Patrocínio Oficial</div>
                              <div className="text-base sm:text-xl font-black text-white">{resultSponsor.name}</div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="space-y-4">
                  <h2 className="text-4xl font-bold text-white">Aguardando Próximo Sorteio</h2>
                  <p className="text-lg text-slate-300">O operador iniciará a rodada em instantes.</p>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Bottom Footer: Brand Watermark */}
      <footer className="relative z-20 flex items-center justify-between border-t border-white/[0.08] pt-3 text-xs text-slate-400/80">
        <div className="flex items-center gap-2 font-semibold">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>UniFAP Sorteios • Sistema Auditado e Criptografado</span>
        </div>
        <div>
          Centro Universitário Paraíso — Juazeiro do Norte / CE
        </div>
      </footer>
    </div>
  );
}

export default function PresentationPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = use(params);

  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-950 text-white flex items-center justify-center font-bold">Conectando ao Telão 4K...</div>}>
      <PresentationContent eventId={eventId} />
    </Suspense>
  );
}
