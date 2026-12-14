"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { ImageUpload } from "@/components/ui/ImageUpload";
import { WinnerShareModal } from "@/components/events/WinnerShareModal";
import { LoadingState } from "@/components/layout/EmptyState";
import { useToast } from "@/components/ui/ToastProvider";
import { soundEngine } from "@/lib/sound/soundEngine";
import { fireInstitutionalConfetti } from "@/components/ui/ConfettiEffect";
import { SlotNumberReel } from "@/components/ui/SlotNumberReel";
import { getSupabaseBrowserClient } from "@/lib/supabaseClient";
import {
  padNumber,
  slugify,
  formatDateTime,
  getEventRegistrationStatus,
  formatWhatsAppPhone,
  isWhatsAppMobileNumber,
  buildWhatsAppUrl,
  buildWinnerWhatsAppMessage,
} from "@/lib/utils";
import { motion } from "framer-motion";
import QRCode from "qrcode";
import {
  Zap,
  Trophy,
  Gift,
  Play,
  Tv,
  Copy,
  Plus,
  Edit2,
  Trash2,
  Volume2,
  VolumeX,
  ImageIcon,
  RotateCcw,
  Share2,
  Undo2,
  AlertTriangle,
  Sparkles,
  Building2,
  Hash,
  ArrowRight,
  RefreshCw,
  CalendarPlus,
  QrCode,
  Users,
  Download,
  ExternalLink,
  UserPlus,
  Search,
  MessageCircle,
  Save,
  Printer,
} from "lucide-react";

const RANGE_PRESETS = [
  { label: "1–50", min: 1, max: 50 },
  { label: "1–100", min: 1, max: 100 },
  { label: "1–200", min: 1, max: 200 },
  { label: "1–500", min: 1, max: 500 },
];

const MAX_RANGE_SPAN = 100000;

function getDisplayDigits(num: number, maxBound?: number) {
  const highest = Math.max(num || 0, maxBound || 0);
  if (highest >= 1000) return String(highest).length;
  return highest > 99 ? 3 : 2;
}

function parsePositiveBound(raw: string, fallback: number): number {
  const parsed = parseInt(raw, 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.max(1, Math.min(1000000, parsed));
}

interface CancelTarget {
  drawId: string;
  drawnNumber: number;
  prizeName: string;
}

function isParticipantDrawWinner(
  drawType?: string | null,
  participant?: { category?: string | null; registration?: string | null } | null
) {
  if (drawType && drawType !== "RANGE") return true;
  if (!participant) return false;
  return Boolean(participant.registration) || participant.category !== "Sorteio por Intervalo";
}

export default function QuickDrawPage() {
  const { success, error, info } = useToast();

  // Global lists
  const [eventsList, setEventsList] = useState<any[]>([]);
  const [sponsors, setSponsors] = useState<any[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>("");
  const [isInitialLoading, setIsInitialLoading] = useState(true);

  // Selected event details
  const [eventData, setEventData] = useState<any>(null);
  const [ineligibleNumbers, setIneligibleNumbers] = useState<number[]>([]);
  const [presentationTokenUrl, setPresentationTokenUrl] = useState<string>("");
  const [isEventLoading, setIsEventLoading] = useState(false);

  // Dual mode: RANGE (Intervalo Rápido) or PARTICIPANTS (QR Code / Inscritos)
  const [drawMode, setDrawMode] = useState<"RANGE" | "PARTICIPANTS">("RANGE");
  const [registeredParticipants, setRegisteredParticipants] = useState<any[]>([]);
  const [registeredTotal, setRegisteredTotal] = useState(0);
  const [registeredEligible, setRegisteredEligible] = useState(0);
  const [participantSearch, setParticipantSearch] = useState("");
  const [isLoadingParticipants, setIsLoadingParticipants] = useState(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState("");
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);

  // Modal: Manual Participant
  const [isAddParticipantModalOpen, setIsAddParticipantModalOpen] = useState(false);
  const [manualParticipantForm, setManualParticipantForm] = useState({
    name: "",
    registration: "",
    category: "",
  });
  const [isSavingParticipant, setIsSavingParticipant] = useState(false);

  // Modal: Delete Participant
  const [participantToDelete, setParticipantToDelete] = useState<any | null>(null);
  const [isDeletingParticipant, setIsDeletingParticipant] = useState(false);

  // Range inputs (string state for smooth typing, numeric derived for calculations)
  const [minInput, setMinInput] = useState("1");
  const [maxInput, setMaxInput] = useState("100");
  const effectiveMin = useMemo(() => {
    const a = parsePositiveBound(minInput, 1);
    const b = parsePositiveBound(maxInput, 100);
    return Math.min(a, b);
  }, [minInput, maxInput]);
  const effectiveMax = useMemo(() => {
    const a = parsePositiveBound(minInput, 1);
    const b = parsePositiveBound(maxInput, 100);
    return Math.max(a, b);
  }, [minInput, maxInput]);

  // Selected prize & stage state
  const [selectedPrizeId, setSelectedPrizeId] = useState<string>("");
  const [isDrawing, setIsDrawing] = useState(false);
  const [pendingDrawResult, setPendingDrawResult] = useState<any>(null);
  const pendingDrawResultRef = useRef<any>(null);
  const [latestWinner, setLatestWinner] = useState<any>(null);

  // Audio controls
  const [localSoundEnabled, setLocalSoundEnabled] = useState(true);
  const [telaoSoundEnabled, setTelaoSoundEnabled] = useState(true);

  // Modals: New Event
  const [isNewEventModalOpen, setIsNewEventModalOpen] = useState(false);
  const [newEventName, setNewEventName] = useState("");
  const [newEventLogoUrl, setNewEventLogoUrl] = useState("");
  const [newEventMaxParticipants, setNewEventMaxParticipants] = useState("");
  const [newEventLocation, setNewEventLocation] = useState("");
  const [newEventDate, setNewEventDate] = useState("");
  const [newEventTime, setNewEventTime] = useState("");
  const [newEventOpenRule, setNewEventOpenRule] = useState("IMMEDIATE");
  const [newEventCustomOpensAt, setNewEventCustomOpensAt] = useState("");
  const [isCreatingEvent, setIsCreatingEvent] = useState(false);

  // Modals: Create / Edit Prize
  const [isPrizeModalOpen, setIsPrizeModalOpen] = useState(false);
  const [editingPrize, setEditingPrize] = useState<any | null>(null);
  const [prizeForm, setPrizeForm] = useState({
    name: "",
    imageUrl: "",
    sponsorId: "",
    description: "",
  });
  const [isSavingPrize, setIsSavingPrize] = useState(false);

  // Modals: Delete Prize
  const [prizeToDelete, setPrizeToDelete] = useState<any | null>(null);
  const [isDeletingPrize, setIsDeletingPrize] = useState(false);

  // Modals: Cancel Draw
  const [cancelTarget, setCancelTarget] = useState<CancelTarget | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBlockNumber, setCancelBlockNumber] = useState(true);
  const [isCancellingDraw, setIsCancellingDraw] = useState(false);

  // History view tab (Válidos vs Anulados) & eligibility toggle
  const [historyTab, setHistoryTab] = useState<"COMPLETED" | "CANCELLED">("COMPLETED");
  const [togglingParticipantId, setTogglingParticipantId] = useState<string | null>(null);

  // Modal: Share Winners
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);

  const supabaseChannelRef = useRef<any>(null);

  // Load initial events and sponsors
  const loadInitialLists = useCallback(async () => {
    try {
      setIsInitialLoading(true);
      const [resEvents, resSponsors] = await Promise.all([
        fetch("/api/events", { cache: "no-store" }),
        fetch("/api/sponsors", { cache: "no-store" }),
      ]);

      if (resSponsors.ok) {
        setSponsors(await resSponsors.json());
      }

      if (resEvents.ok) {
        const events = await resEvents.json();
        setEventsList(events);

        if (events.length > 0) {
          let urlEventId: string | null = null;
          let savedId: string | null = null;
          try {
            if (typeof window !== "undefined") {
              urlEventId = new URLSearchParams(window.location.search).get("eventId");
            }
            savedId = localStorage.getItem("unifap_quick_draw_event_id");
          } catch {}

          const urlMatch = urlEventId ? events.find((e: any) => e.id === urlEventId) : null;
          const savedMatch = savedId ? events.find((e: any) => e.id === savedId) : null;
          const activeMatch = events.find((e: any) => e.status === "ACTIVE");
          const chosen = urlMatch || savedMatch || activeMatch || events[0];
          setSelectedEventId(chosen.id);
        }
      }
    } catch (err: any) {
      error("Erro ao carregar", err.message || "Falha ao buscar eventos e patrocinadores.");
    } finally {
      setIsInitialLoading(false);
    }
  }, [error]);

  useEffect(() => {
    loadInitialLists();
  }, [loadInitialLists]);

  // Restore local audio preference on mount
  useEffect(() => {
    try {
      const savedLocal = localStorage.getItem("unifap_operator_local_sound");
      if (savedLocal !== null) {
        const enabled = savedLocal === "true";
        setLocalSoundEnabled(enabled);
        soundEngine.setEnabled(enabled);
      }
    } catch {}
  }, []);

  // Fetch registered participants (excluding synthetic range placeholders)
  const fetchRegisteredParticipants = useCallback(
    async (eventId: string, search = "", silent = false) => {
      if (!eventId) return;
      try {
        if (!silent) setIsLoadingParticipants(true);
        const query = new URLSearchParams({
          excludeRangePlaceholders: "true",
          limit: "200",
        });
        if (search.trim()) query.set("search", search.trim());

        const res = await fetch(`/api/events/${eventId}/participants?${query.toString()}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const data = await res.json();
          setRegisteredParticipants(data.items || []);
          if (!search.trim() && typeof data.total === "number") {
            setRegisteredTotal(data.total);
          }
          if (typeof data.eligibleCount === "number") {
            setRegisteredEligible(data.eligibleCount);
          } else if (!search.trim() && typeof data.total === "number") {
            setRegisteredEligible(data.total);
          }
        }
      } catch {
        // Non-blocking background refresh
      } finally {
        if (!silent) setIsLoadingParticipants(false);
      }
    },
    []
  );

  // Fetch details for the selected event
  const fetchSelectedEventDetails = useCallback(
    async (eventId: string, silent = false) => {
      if (!eventId) return;
      try {
        if (!silent) setIsEventLoading(true);
        const [resEvent, resToken, resIneligible] = await Promise.all([
          fetch(`/api/events/${eventId}`, { cache: "no-store" }),
          fetch(`/api/events/${eventId}/presentation-token`, { cache: "no-store" }),
          fetch(`/api/events/${eventId}/participants?isEligible=false&limit=1000`, { cache: "no-store" }),
        ]);

        if (!resEvent.ok) throw new Error("Não foi possível carregar os dados do evento.");
        const detail = await resEvent.json();
        setEventData(detail);

        if (resToken.ok) {
          const tokenData = await resToken.json();
          setPresentationTokenUrl(tokenData.presentationUrl || `/presentation/${eventId}`);
        } else {
          setPresentationTokenUrl(`/presentation/${eventId}`);
        }

        if (resIneligible.ok) {
          const inelData = await resIneligible.json();
          const nums = (inelData.items || [])
            .map((p: any) => p.ticketNumber)
            .filter((n: unknown): n is number => typeof n === "number");
          setIneligibleNumbers(nums);
        }

        const avail = (detail.prizes || []).filter((p: any) => p.status === "AVAILABLE");
        setSelectedPrizeId((prev) => {
          if (avail.some((p: any) => p.id === prev)) return prev;
          return avail.length > 0 ? avail[0].id : "";
        });

        await fetchRegisteredParticipants(eventId, "", silent);
      } catch (err: any) {
        if (!silent) error("Erro", err.message);
      } finally {
        if (!silent) setIsEventLoading(false);
      }
    },
    [error, fetchRegisteredParticipants]
  );

  // Sync localStorage & realtime channel when selectedEventId changes
  useEffect(() => {
    if (!selectedEventId) return;

    try {
      localStorage.setItem("unifap_quick_draw_event_id", selectedEventId);

      if (typeof window !== "undefined") {
        const currentUrlEventId = new URLSearchParams(window.location.search).get("eventId");
        if (currentUrlEventId && currentUrlEventId !== selectedEventId) {
          window.history.replaceState(null, "", `/admin/quick-draw?eventId=${encodeURIComponent(selectedEventId)}`);
        }
      }

      const savedMode = localStorage.getItem(`unifap_quick_mode_${selectedEventId}`);
      setDrawMode(savedMode === "PARTICIPANTS" ? "PARTICIPANTS" : "RANGE");

      const savedRange = localStorage.getItem(`unifap_quick_range_${selectedEventId}`);
      if (savedRange) {
        const parsed = JSON.parse(savedRange);
        if (parsed?.min && parsed?.max) {
          setMinInput(String(parsed.min));
          setMaxInput(String(parsed.max));
        }
      } else {
        setMinInput("1");
        setMaxInput("100");
      }

      const savedTelao = localStorage.getItem(`unifap_telao_sound_${selectedEventId}`);
      setTelaoSoundEnabled(savedTelao !== null ? savedTelao === "true" : true);
    } catch {}

    setParticipantSearch("");
    setRegisteredParticipants([]);
    setRegisteredTotal(0);
    setRegisteredEligible(0);
    setLatestWinner(null);
    fetchSelectedEventDetails(selectedEventId);

    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    const ch = supabase.channel(`presentation:${selectedEventId}`);
    ch.on("broadcast", { event: "state_change" }, ({ payload }) => {
      if (payload?.type === "participant:registered") {
        fetchRegisteredParticipants(selectedEventId, "", true);
      }
    }).subscribe();
    supabaseChannelRef.current = ch;

    return () => {
      supabase.removeChannel(ch);
      supabaseChannelRef.current = null;
    };
  }, [selectedEventId, fetchSelectedEventDetails, fetchRegisteredParticipants]);

  // Light background polling while managing QR Code / Inscritos tab
  useEffect(() => {
    if (!selectedEventId || drawMode !== "PARTICIPANTS") return;
    const interval = setInterval(() => {
      if (!isDrawing) {
        fetchRegisteredParticipants(selectedEventId, "", true);
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [selectedEventId, drawMode, isDrawing, fetchRegisteredParticipants]);

  // Generate QR Code data URL for public registration link
  useEffect(() => {
    if (!eventData?.slug || typeof window === "undefined") {
      setQrCodeDataUrl("");
      return;
    }
    const regUrl = `${window.location.origin}/public/event/${eventData.slug}`;
    QRCode.toDataURL(regUrl, {
      width: 800,
      margin: 2,
      color: {
        dark: "#002B49",
        light: "#FFFFFF",
      },
    })
      .then(setQrCodeDataUrl)
      .catch(() => setQrCodeDataUrl(""));
  }, [eventData?.slug]);

  // Persist range per event
  const persistRange = useCallback(
    (minVal: number, maxVal: number) => {
      if (!selectedEventId) return;
      try {
        localStorage.setItem(
          `unifap_quick_range_${selectedEventId}`,
          JSON.stringify({ min: minVal, max: maxVal })
        );
      } catch {}
    },
    [selectedEventId]
  );

  const applyRangePreset = (minVal: number, maxVal: number) => {
    setMinInput(String(minVal));
    setMaxInput(String(maxVal));
    persistRange(minVal, maxVal);
  };

  const handleRangeBlur = () => {
    const cleanMin = parsePositiveBound(minInput, 1);
    const cleanMax = parsePositiveBound(maxInput, 100);
    const low = Math.min(cleanMin, cleanMax);
    const high = Math.max(cleanMin, cleanMax);
    setMinInput(String(low));
    setMaxInput(String(high));
    persistRange(low, high);
  };

  // Realtime broadcast helper
  const broadcastRealtime = useCallback(
    async (payload: any) => {
      if (!selectedEventId) return;
      const enriched = { ...payload, timestamp: Date.now() };

      if (supabaseChannelRef.current) {
        supabaseChannelRef.current
          .send({
            type: "broadcast",
            event: "state_change",
            payload: enriched,
          })
          .catch(() => {});
      }

      try {
        await fetch(`/api/events/${selectedEventId}/realtime`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(enriched),
        });
      } catch {}
    },
    [selectedEventId]
  );

  // Derived lists and range availability
  const availablePrizes = useMemo(
    () => (eventData?.prizes || []).filter((p: any) => p.status === "AVAILABLE"),
    [eventData]
  );

  const completedDraws = useMemo(
    () => (eventData?.draws || []).filter((d: any) => d.status === "COMPLETED"),
    [eventData]
  );

  const cancelledDraws = useMemo(
    () => (eventData?.draws || []).filter((d: any) => d.status === "CANCELLED"),
    [eventData]
  );

  const selectedPrize = useMemo(
    () => availablePrizes.find((p: any) => p.id === selectedPrizeId) || null,
    [availablePrizes, selectedPrizeId]
  );

  const blockedNumbersInRange = useMemo(() => {
    const drawnSet = new Set<number>();
    completedDraws.forEach((d: any) => {
      if (typeof d.drawnNumber === "number") drawnSet.add(d.drawnNumber);
    });
    ineligibleNumbers.forEach((n) => drawnSet.add(n));

    return Array.from(drawnSet)
      .filter((n) => n >= effectiveMin && n <= effectiveMax)
      .sort((a, b) => a - b);
  }, [completedDraws, ineligibleNumbers, effectiveMin, effectiveMax]);

  const totalInRange = Math.max(0, effectiveMax - effectiveMin + 1);
  const remainingInRange = Math.max(0, totalInRange - blockedNumbersInRange.length);
  const isRangeTooLarge = effectiveMax - effectiveMin > MAX_RANGE_SPAN;

  const filteredParticipants = useMemo(() => {
    const q = participantSearch.trim().toLowerCase();
    if (!q) return registeredParticipants;
    return registeredParticipants.filter((p) => {
      const nameMatch = (p.name || "").toLowerCase().includes(q);
      const regMatch = (p.registration || "").toLowerCase().includes(q);
      const numMatch = String(p.ticketNumber || "").includes(q);
      return nameMatch || regMatch || numMatch;
    });
  }, [registeredParticipants, participantSearch]);

  const maxParticipantTicket = useMemo(() => {
    let highest = 100;
    registeredParticipants.forEach((p) => {
      if (typeof p.ticketNumber === "number" && p.ticketNumber > highest) {
        highest = p.ticketNumber;
      }
    });
    return highest;
  }, [registeredParticipants]);

  const stageDigits =
    drawMode === "PARTICIPANTS"
      ? getDisplayDigits(maxParticipantTicket, maxParticipantTicket)
      : getDisplayDigits(effectiveMax, effectiveMax);

  const registrationUrl = useMemo(() => {
    if (!eventData?.slug || typeof window === "undefined") return "";
    return `${window.location.origin}/public/event/${eventData.slug}`;
  }, [eventData?.slug]);

  const handleSwitchMode = (mode: "RANGE" | "PARTICIPANTS") => {
    if (isDrawing) return;
    setDrawMode(mode);
    if (selectedEventId) {
      try {
        localStorage.setItem(`unifap_quick_mode_${selectedEventId}`, mode);
      } catch {}
      if (mode === "PARTICIPANTS") {
        fetchRegisteredParticipants(selectedEventId, participantSearch, true);
      }
    }
  };

  const handleShowQrOnScreen = async () => {
    if (!selectedEventId) return;
    await broadcastRealtime({
      type: "qr:show",
      state: "SHOWING_QR_CODE",
      participantCount: registeredTotal,
    });
    info("QR Code no Telão", "Tela de inscrição por QR Code projetada no Telão 4K.");
  };

  const handleCopyRegistrationUrl = () => {
    if (!registrationUrl) return;
    navigator.clipboard.writeText(registrationUrl);
    info("Link de Inscrição Copiado!", "Compartilhe ou abra em qualquer celular para cadastrar participantes.");
  };

  const handleDownloadQrPng = () => {
    if (!qrCodeDataUrl || !eventData?.slug) return;
    const link = document.createElement("a");
    link.href = qrCodeDataUrl;
    link.download = `qrcode-${eventData.slug}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleAddManualParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEventId) return;
    const cleanName = manualParticipantForm.name.trim();
    if (cleanName.length < 3) {
      error("Atenção", "O nome do participante deve ter no mínimo 3 caracteres.");
      return;
    }

    try {
      setIsSavingParticipant(true);
      const res = await fetch(`/api/events/${selectedEventId}/participants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: selectedEventId,
          name: cleanName,
          registration: manualParticipantForm.registration.trim() || null,
          category: manualParticipantForm.category.trim() || null,
          isEligible: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao adicionar participante.");

      success("Participante Inscrito!", `${data.name} recebeu o número #${padNumber(data.ticketNumber, 3)}.`);
      setManualParticipantForm({ name: "", registration: "", category: "" });
      setIsAddParticipantModalOpen(false);
      await fetchRegisteredParticipants(selectedEventId, "", true);
    } catch (err: any) {
      error("Erro ao cadastrar", err.message);
    } finally {
      setIsSavingParticipant(false);
    }
  };

  const handleConfirmDeleteParticipant = async () => {
    if (!participantToDelete || !selectedEventId) return;
    try {
      setIsDeletingParticipant(true);
      const deletedId = participantToDelete.id;
      const res = await fetch(`/api/events/${selectedEventId}/participants/${deletedId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao remover participante.");

      success("Participante Removido", data.message || `"${participantToDelete.name}" foi excluído.`);
      if (latestWinner?.winner?.id === deletedId) {
        setLatestWinner(null);
      }
      setParticipantToDelete(null);
      await fetchSelectedEventDetails(selectedEventId, true);
    } catch (err: any) {
      error("Erro ao excluir participante", err.message);
    } finally {
      setIsDeletingParticipant(false);
    }
  };

  // Actions: Copy screen link
  const copyPresentationUrl = () => {
    if (!selectedEventId || typeof window === "undefined") return;
    const path = presentationTokenUrl || `/presentation/${selectedEventId}`;
    navigator.clipboard.writeText(`${window.location.origin}${path}`);
    info("Link do Telão Copiado!", "Abra este link no computador conectado ao projetor/TV.");
  };

  // Actions: Audio toggles
  const toggleTelaoAudio = async () => {
    if (!selectedEventId) return;
    const next = !telaoSoundEnabled;
    setTelaoSoundEnabled(next);
    try {
      localStorage.setItem(`unifap_telao_sound_${selectedEventId}`, String(next));
    } catch {}

    await broadcastRealtime({
      type: "audio:config",
      soundEnabled: next,
      volume: next ? 0.85 : 0,
    });
    info(next ? "Áudio dos Telões Ativado" : "Telões Silenciados", next ? "Som ligado nas TVs conectadas." : "Todas as TVs foram colocadas no mudo.");
  };

  const toggleLocalAudio = () => {
    const next = !localSoundEnabled;
    setLocalSoundEnabled(next);
    soundEngine.setEnabled(next);
    try {
      localStorage.setItem("unifap_operator_local_sound", String(next));
    } catch {}
  };

  // Actions: Create quick event
  const handleCreateQuickEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newEventName.trim();
    if (cleanName.length < 3) {
      error("Atenção", "O nome do sorteio deve ter no mínimo 3 caracteres.");
      return;
    }

    let parsedMaxParticipants: number | null = null;
    if (newEventMaxParticipants.trim() !== "") {
      const parsed = Number.parseInt(newEventMaxParticipants.trim(), 10);
      if (!Number.isInteger(parsed) || parsed < 1) {
        error("Atenção", "A capacidade máxima deve ser um número inteiro maior que zero.");
        return;
      }
      parsedMaxParticipants = parsed;
    }

    try {
      setIsCreatingEvent(true);
      const uniqueSuffix = Date.now().toString(36).slice(-4);
      const baseSlug = slugify(cleanName) || "sorteio";
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          slug: `${baseSlug}-${uniqueSuffix}`,
          date: newEventDate || null,
          time: newEventTime || null,
          location: newEventLocation.trim() || null,
          maxParticipants: parsedMaxParticipants,
          logoUrl: newEventLogoUrl || null,
          coverUrl: newEventLogoUrl || null,
          status: "ACTIVE",
          allowRepeatWinners: false,
          registrationOpenRule: newEventOpenRule,
          registrationCustomOpensAt:
            newEventOpenRule === "CUSTOM" && newEventCustomOpensAt ? newEventCustomOpensAt : null,
        }),
      });

      const created = await res.json();
      if (!res.ok) throw new Error(created.error || "Erro ao criar sorteio.");

      success("Sorteio Criado!", `"${created.name}" está pronto para receber prêmios.`);
      setIsNewEventModalOpen(false);
      setNewEventName("");
      setNewEventLogoUrl("");
      setNewEventMaxParticipants("");
      setNewEventLocation("");
      setNewEventDate("");
      setNewEventTime("");
      setNewEventOpenRule("IMMEDIATE");
      setNewEventCustomOpensAt("");
      setEventsList((prev) => [created, ...prev]);
      setSelectedEventId(created.id);
    } catch (err: any) {
      error("Erro", err.message);
    } finally {
      setIsCreatingEvent(false);
    }
  };

  // Actions: Prize selection -> immediately project to 4K screen
  const handleSelectPrize = async (prize: any) => {
    if (isDrawing) return;
    setSelectedPrizeId(prize.id);
    setLatestWinner(null);
    await broadcastRealtime({
      type: "prize:show",
      state: "SHOWING_PRIZE",
      prizeId: prize.id,
      prize,
    });
    info("Telão Atualizado", `Prêmio projetado: ${prize.name}`);
  };

  // Actions: Open prize modal
  const openNewPrizeModal = () => {
    setEditingPrize(null);
    setPrizeForm({ name: "", imageUrl: "", sponsorId: "", description: "" });
    setIsPrizeModalOpen(true);
  };

  const openEditPrizeModal = (prize: any) => {
    setEditingPrize(prize);
    setPrizeForm({
      name: prize.name || "",
      imageUrl: prize.imageUrl || "",
      sponsorId: prize.sponsorId || "",
      description: prize.description || "",
    });
    setIsPrizeModalOpen(true);
  };

  const handleSavePrize = async (keepOpen = false) => {
    if (!selectedEventId) return;
    const cleanName = prizeForm.name.trim();
    if (cleanName.length < 2) {
      error("Atenção", "Informe o nome do prêmio (mínimo 2 caracteres).");
      return;
    }

    try {
      setIsSavingPrize(true);

      if (editingPrize) {
        const res = await fetch(`/api/prizes/${editingPrize.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: cleanName,
            imageUrl: prizeForm.imageUrl || null,
            sponsorId: prizeForm.sponsorId || null,
            description: prizeForm.description.trim() || null,
          }),
        });
        const updated = await res.json();
        if (!res.ok) throw new Error(updated.error || "Erro ao atualizar prêmio.");

        success("Prêmio Atualizado!", `"${updated.name}" foi salvo.`);
        setIsPrizeModalOpen(false);
        setEditingPrize(null);
        await fetchSelectedEventDetails(selectedEventId, true);
        if (selectedPrizeId === updated.id) {
          broadcastRealtime({
            type: "prize:show",
            state: "SHOWING_PRIZE",
            prizeId: updated.id,
            prize: updated,
          });
        }
        return;
      }

      const nextOrder = (eventData?.prizes?.length || 0) + 1;
      const res = await fetch("/api/prizes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: selectedEventId,
          name: cleanName,
          imageUrl: prizeForm.imageUrl || null,
          sponsorId: prizeForm.sponsorId || null,
          description: prizeForm.description.trim() || null,
          quantity: 1,
          order: nextOrder,
          status: "AVAILABLE",
        }),
      });

      const created = await res.json();
      if (!res.ok) throw new Error(created.error || "Erro ao cadastrar prêmio.");

      const wasEmpty = availablePrizes.length === 0;
      success("Prêmio Adicionado!", `"${created.name}" já está disponível para sorteio.`);

      if (keepOpen) {
        setPrizeForm({ name: "", imageUrl: "", sponsorId: "", description: "" });
      } else {
        setIsPrizeModalOpen(false);
      }

      await fetchSelectedEventDetails(selectedEventId, true);

      if (wasEmpty) {
        setSelectedPrizeId(created.id);
        broadcastRealtime({
          type: "prize:show",
          state: "SHOWING_PRIZE",
          prizeId: created.id,
          prize: created,
        });
      }
    } catch (err: any) {
      error("Erro ao salvar prêmio", err.message);
    } finally {
      setIsSavingPrize(false);
    }
  };

  const handleConfirmDeletePrize = async () => {
    if (!prizeToDelete || !selectedEventId) return;
    try {
      setIsDeletingPrize(true);
      const res = await fetch(`/api/prizes/${prizeToDelete.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao excluir prêmio.");

      success("Prêmio Removido", `"${prizeToDelete.name}" foi excluído.`);
      setPrizeToDelete(null);
      await fetchSelectedEventDetails(selectedEventId, true);
    } catch (err: any) {
      error("Erro", err.message);
    } finally {
      setIsDeletingPrize(false);
    }
  };

  const handleStageReelComplete = useCallback(() => {
    const winner = pendingDrawResultRef.current;
    pendingDrawResultRef.current = null;
    setPendingDrawResult(null);
    setIsDrawing(false);

    if (!winner) return;
    setLatestWinner(winner);

    const isNamedWinner = isParticipantDrawWinner(winner.drawType, winner.winner);
    const digits = getDisplayDigits(
      winner.drawnNumber,
      isNamedWinner ? maxParticipantTicket : effectiveMax
    );
    const formattedNum = `#${padNumber(winner.drawnNumber, digits)}`;
    soundEngine.play("DRAW_RESULT");
    setTimeout(() => {
      soundEngine.play("WINNER");
      fireInstitutionalConfetti();
      if (isNamedWinner) {
        success(
          "Ganhador Sorteado!",
          `${formattedNum} — ${winner.winner?.name || winner.drawnName} (${winner.prize?.name})`
        );
      } else {
        success("Número Sorteado!", `${formattedNum} — ${winner.prize?.name}`);
      }
    }, 120);

    fetchSelectedEventDetails(selectedEventId, true);
  }, [effectiveMax, maxParticipantTicket, selectedEventId, fetchSelectedEventDetails, success]);

  // Actions: Direct draw execution (no confirmation popup)
  const handleQuickDraw = async () => {
    if (isDrawing || !selectedEventId || !selectedPrize) return;

    const isParticipantsMode = drawMode === "PARTICIPANTS";

    if (isParticipantsMode) {
      if (registeredEligible <= 0) {
        error(
          "Sem Inscritos Elegíveis",
          "Projete o QR Code no Telão ou cadastre participantes antes de sortear neste modo."
        );
        return;
      }
    } else {
      if (isRangeTooLarge) {
        error("Intervalo muito grande", `O intervalo máximo permitido é de ${MAX_RANGE_SPAN.toLocaleString("pt-BR")} números.`);
        return;
      }

      if (remainingInRange <= 0) {
        error("Intervalo Esgotado", `Todos os números entre ${effectiveMin} e ${effectiveMax} já foram sorteados ou bloqueados.`);
        return;
      }

      persistRange(effectiveMin, effectiveMax);
    }

    pendingDrawResultRef.current = null;
    setPendingDrawResult(null);
    setLatestWinner(null);
    setIsDrawing(true);
    soundEngine.play("DRAW_START");

    const boundForStage = isParticipantsMode ? maxParticipantTicket : effectiveMax;

    // Project drawing state immediately to 4K screen
    await broadcastRealtime({
      type: "draw:start",
      state: "DRAWING",
      prizeId: selectedPrize.id,
      prize: selectedPrize,
      minNumber: isParticipantsMode ? 1 : effectiveMin,
      maxNumber: boundForStage,
    });

    const idempotencyKey =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `quick-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    try {
      const requestBody = isParticipantsMode
        ? {
            prizeId: selectedPrize.id,
            drawType: "NUMBER",
            idempotencyKey,
          }
        : {
            prizeId: selectedPrize.id,
            drawType: "RANGE",
            minNumber: effectiveMin,
            maxNumber: effectiveMax,
            idempotencyKey,
          };

      const res = await fetch(`/api/events/${selectedEventId}/draw`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(requestBody),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Falha ao executar sorteio.");
      }

      // Feed result into already-spinning SlotNumberReel for seamless deceleration
      pendingDrawResultRef.current = data;
      setPendingDrawResult(data);
    } catch (err: any) {
      pendingDrawResultRef.current = null;
      setPendingDrawResult(null);
      setIsDrawing(false);
      await broadcastRealtime({
        type: "prize:show",
        state: "SHOWING_PRIZE",
        prizeId: selectedPrize.id,
        prize: selectedPrize,
      });
      error("Falha no Sorteio", err.message);
    }
  };

  // Next available prize shortcut after draw
  const handleAdvanceToNextPrize = async () => {
    if (availablePrizes.length === 0) return;
    const nextPrize = availablePrizes[0];
    setLatestWinner(null);
    setSelectedPrizeId(nextPrize.id);
    await broadcastRealtime({
      type: "prize:show",
      state: "SHOWING_PRIZE",
      prizeId: nextPrize.id,
      prize: nextPrize,
    });
    info("Próximo Prêmio", `"${nextPrize.name}" projetado no Telão 4K.`);
  };

  // Open cancel modal
  const openCancelDrawModal = (target: CancelTarget) => {
    setCancelTarget(target);
    setCancelReason("");
    setCancelBlockNumber(true);
  };

  const handleConfirmCancelDraw = async () => {
    if (!cancelTarget || !selectedEventId) return;
    try {
      setIsCancellingDraw(true);
      const res = await fetch(`/api/events/${selectedEventId}/draws/${cancelTarget.drawId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: cancelReason.trim() || "Anulado no Sorteio Rápido",
          markIneligible: cancelBlockNumber,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao anular sorteio.");

      const numLabel = `#${padNumber(cancelTarget.drawnNumber, stageDigits)}`;
      success(
        "Sorteio Anulado!",
        cancelBlockNumber
          ? `Número ${numLabel} bloqueado para não repetir e "${cancelTarget.prizeName}" voltou para os disponíveis.`
          : `O prêmio "${cancelTarget.prizeName}" voltou para os disponíveis (número ${numLabel} mantido na urna).`
      );
      if (latestWinner?.drawId === cancelTarget.drawId) {
        setLatestWinner(null);
      }
      setCancelTarget(null);
      await fetchSelectedEventDetails(selectedEventId, true);
    } catch (err: any) {
      error("Erro ao anular", err.message);
    } finally {
      setIsCancellingDraw(false);
    }
  };

  const handleToggleCancelledEligibility = async (draw: any) => {
    if (!selectedEventId || !draw?.winnerParticipantId) return;
    const currentlyBlocked = draw.winnerParticipant?.isEligible === false;
    const nextEligible = currentlyBlocked;
    const num = draw.drawnNumber ?? draw.winnerParticipant?.ticketNumber ?? 0;

    try {
      setTogglingParticipantId(draw.winnerParticipantId);
      const res = await fetch(`/api/events/${selectedEventId}/participants/${draw.winnerParticipantId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isEligible: nextEligible }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao atualizar status do número.");

      info(
        nextEligible ? "Número Liberado" : "Número Bloqueado",
        nextEligible
          ? `O número #${padNumber(num, stageDigits)} voltou para a urna e pode ser sorteado novamente.`
          : `O número #${padNumber(num, stageDigits)} foi bloqueado e não sairá novamente neste evento.`
      );
      await fetchSelectedEventDetails(selectedEventId, true);
    } catch (err: any) {
      error("Erro ao atualizar", err.message);
    } finally {
      setTogglingParticipantId(null);
    }
  };

  if (isInitialLoading) {
    return <LoadingState message="Carregando modo Sorteio Rápido..." />;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[
          { label: "Sorteio Rápido" },
        ]}
        title="Sorteio Rápido"
        subtitle="Crie eventos em segundos, sorteie por intervalo de números ou receba inscritos pelo QR Code com controle total do Telão 4K."
        actions={
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full xl:w-auto">
            <Button
              variant="outline"
              size="sm"
              className="w-full sm:w-auto"
              onClick={() => setIsNewEventModalOpen(true)}
              leftIcon={<CalendarPlus className="w-4 h-4 text-unifap-navy" />}
            >
              Novo Sorteio
            </Button>

            {selectedEventId && (
              <>
                <Button
                  variant="gold"
                  size="sm"
                  className="w-full sm:w-auto"
                  onClick={() => {
                    fetchSelectedEventDetails(selectedEventId, true);
                    setIsShareModalOpen(true);
                  }}
                  leftIcon={<Share2 className="w-4 h-4 text-slate-950" />}
                >
                  Divulgar Ganhadores
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  className="w-full sm:w-auto"
                  onClick={copyPresentationUrl}
                  leftIcon={<Copy className="w-4 h-4 text-slate-600" />}
                >
                  Copiar Link do Telão
                </Button>

                <Link
                  href={presentationTokenUrl || `/presentation/${selectedEventId}`}
                  target="_blank"
                  className="w-full sm:w-auto"
                >
                  <Button variant="primary" size="sm" className="w-full sm:w-auto" leftIcon={<Tv className="w-4 h-4" />}>
                    Abrir Telão 4K
                  </Button>
                </Link>
              </>
            )}
          </div>
        }
      />

      {/* Event Selector & Quick Stage Controls Bar */}
      <Card className="p-3.5 sm:p-4 border border-slate-200/80 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-2.5 flex-1 min-w-0">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 shrink-0">
              Evento / Sorteio:
            </label>
            <div className="flex items-center gap-2 flex-1 min-w-0">
              {eventsList.length > 0 ? (
                <select
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  disabled={isDrawing}
                  className="flex-1 min-w-0 lg:max-w-md h-11 sm:h-10 rounded-xl border border-slate-300 bg-slate-50 px-3 text-base sm:text-sm font-bold text-unifap-navy focus:bg-white focus:outline-none focus:ring-2 focus:ring-unifap-navy"
                >
                  {eventsList.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs text-slate-500 flex-1">Nenhum evento cadastrado ainda.</span>
              )}

              {selectedEventId && (
                <button
                  type="button"
                  onClick={() => fetchSelectedEventDetails(selectedEventId, true)}
                  className="h-11 w-11 sm:h-10 sm:w-10 shrink-0 flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 hover:text-unifap-navy transition"
                  title="Atualizar dados"
                >
                  <RefreshCw className={`w-4 h-4 ${isEventLoading ? "animate-spin" : ""}`} />
                </button>
              )}
            </div>
          </div>

          {selectedEventId && (
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
              <button
                type="button"
                onClick={toggleTelaoAudio}
                className={`px-3 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                  telaoSoundEnabled
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-700 hover:bg-amber-500/20"
                    : "bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100"
                }`}
              >
                {telaoSoundEnabled ? <Volume2 className="w-3.5 h-3.5 shrink-0" /> : <VolumeX className="w-3.5 h-3.5 shrink-0" />}
                <span>{telaoSoundEnabled ? "Telão: Som" : "Telão: Mudo"}</span>
              </button>

              <button
                type="button"
                onClick={toggleLocalAudio}
                className={`px-3 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                  localSoundEnabled
                    ? "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                    : "bg-slate-100 border-slate-200 text-slate-500 hover:bg-slate-200"
                }`}
              >
                {localSoundEnabled ? <Volume2 className="w-3.5 h-3.5 shrink-0" /> : <VolumeX className="w-3.5 h-3.5 shrink-0" />}
                <span>{localSoundEnabled ? "Local: Som" : "Local: Mudo"}</span>
              </button>

              <Button
                variant="outline"
                size="sm"
                className="w-full sm:w-auto"
                onClick={handleShowQrOnScreen}
                leftIcon={<QrCode className="w-3.5 h-3.5 text-unifap-navy" />}
              >
                QR Code no Telão
              </Button>

              <Button
                variant="outline"
                size="sm"
                className="w-full sm:w-auto"
                onClick={() => broadcastRealtime({ type: "logo:show", state: "SHOWING_EVENT_LOGO" })}
                leftIcon={<ImageIcon className="w-3.5 h-3.5 text-unifap-light" />}
              >
                Logo no Telão
              </Button>

              <Button
                variant="outline"
                size="sm"
                className="col-span-2 sm:col-span-1 w-full sm:w-auto"
                onClick={() => broadcastRealtime({ type: "idle:show", state: "IDLE" })}
                leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
              >
                Tela Inicial
              </Button>
            </div>
          )}
        </div>
      </Card>

      {selectedEventId && eventData && (
        <div className="lg:hidden grid grid-cols-4 gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-xs sticky top-[3.75rem] z-10">
          <a
            href="#quick-stage"
            className="flex flex-col items-center justify-center py-2 px-1 rounded-xl bg-unifap-navy text-white text-[11px] font-bold text-center leading-tight"
          >
            <Play className="w-3.5 h-3.5 text-unifap-gold mb-0.5 fill-current" />
            <span>Palco</span>
          </a>
          <a
            href="#quick-mode"
            className="flex flex-col items-center justify-center py-2 px-1 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 text-[11px] font-bold text-center leading-tight"
          >
            <QrCode className="w-3.5 h-3.5 text-unifap-navy mb-0.5" />
            <span>Modo/QR</span>
          </a>
          <a
            href="#quick-prizes"
            className="flex flex-col items-center justify-center py-2 px-1 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 text-[11px] font-bold text-center leading-tight"
          >
            <Trophy className="w-3.5 h-3.5 text-unifap-gold mb-0.5" />
            <span>Prêmios ({availablePrizes.length})</span>
          </a>
          <a
            href="#quick-history"
            className="flex flex-col items-center justify-center py-2 px-1 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 text-[11px] font-bold text-center leading-tight"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500 mb-0.5" />
            <span>Lista ({completedDraws.length})</span>
          </a>
        </div>
      )}

      {!selectedEventId ? (
        <Card className="p-12 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto text-unifap-gold">
            <Zap className="w-8 h-8" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-unifap-navy">Crie seu primeiro Sorteio Rápido</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Basta dar um nome ao evento, informar os números de início e fim, cadastrar os prêmios e começar a sortear.
            </p>
          </div>
          <Button variant="gold" onClick={() => setIsNewEventModalOpen(true)} leftIcon={<Plus className="w-4 h-4" />}>
            Criar Novo Sorteio
          </Button>
        </Card>
      ) : isEventLoading && !eventData ? (
        <LoadingState message="Carregando prêmios e números do evento..." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* LEFT COLUMN (5 cols): Step 1 Range + Step 2 Prizes (second on mobile so Stage is on top) */}
          <div className="lg:col-span-5 space-y-5 order-2 lg:order-1">
            {/* Passo 1: Participantes / Modo de Sorteio */}
            <div id="quick-mode" className="scroll-mt-20">
            <Card>
              <CardHeader className="pb-3 space-y-3">
                <div className="flex flex-row items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    {drawMode === "RANGE" ? (
                      <Hash className="w-4 h-4 text-unifap-gold" />
                    ) : (
                      <QrCode className="w-4 h-4 text-unifap-gold" />
                    )}
                    <span>1. Participantes / Modo</span>
                  </CardTitle>
                  {drawMode === "RANGE" ? (
                    <Badge variant={remainingInRange > 0 ? "gold" : "danger"}>
                      {remainingInRange} de {totalInRange} livres
                    </Badge>
                  ) : (
                    <Badge variant={registeredEligible > 0 ? "success" : "gold"}>
                      {registeredEligible} {registeredEligible === 1 ? "elegível" : "elegíveis"}
                    </Badge>
                  )}
                </div>

                {/* Mode Switcher Tabs */}
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200">
                  <button
                    type="button"
                    disabled={isDrawing}
                    onClick={() => handleSwitchMode("RANGE")}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold transition ${
                      drawMode === "RANGE"
                        ? "bg-white text-unifap-navy shadow-sm border border-slate-200"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Hash className="w-3.5 h-3.5 text-unifap-gold shrink-0" />
                    <span>Intervalo Rápido</span>
                  </button>
                  <button
                    type="button"
                    disabled={isDrawing}
                    onClick={() => handleSwitchMode("PARTICIPANTS")}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold transition ${
                      drawMode === "PARTICIPANTS"
                        ? "bg-white text-unifap-navy shadow-sm border border-slate-200"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <QrCode className="w-3.5 h-3.5 text-unifap-navy shrink-0" />
                    <span>QR Code / Inscritos</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none ${
                        drawMode === "PARTICIPANTS"
                          ? "bg-unifap-navy text-unifap-gold"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {registeredTotal}
                    </span>
                  </button>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                {drawMode === "RANGE" ? (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-[11px] font-bold uppercase text-slate-500">Do número</Label>
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={1000000}
                          value={minInput}
                          onChange={(e) => setMinInput(e.target.value)}
                          onBlur={handleRangeBlur}
                          disabled={isDrawing}
                          className="text-center font-mono text-xl font-black h-12"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] font-bold uppercase text-slate-500">Até o número</Label>
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={1000000}
                          value={maxInput}
                          onChange={(e) => setMaxInput(e.target.value)}
                          onBlur={handleRangeBlur}
                          disabled={isDrawing}
                          className="text-center font-mono text-xl font-black h-12"
                        />
                      </div>
                    </div>

                    {/* Quick Range Presets */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-400 mr-1">Atalhos:</span>
                      {RANGE_PRESETS.map((preset) => {
                        const isActive = effectiveMin === preset.min && effectiveMax === preset.max;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            disabled={isDrawing}
                            onClick={() => applyRangePreset(preset.min, preset.max)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                              isActive
                                ? "bg-unifap-navy text-white border-unifap-navy shadow-xs"
                                : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    {isRangeTooLarge && (
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                        Reduza o intervalo para no máximo {MAX_RANGE_SPAN.toLocaleString("pt-BR")} números.
                      </div>
                    )}

                    {blockedNumbersInRange.length > 0 && (
                      <div className="pt-2 border-t border-slate-100">
                        <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                          Já sorteados / bloqueados neste intervalo ({blockedNumbersInRange.length}):
                        </div>
                        <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto pr-1">
                          {blockedNumbersInRange.map((num) => (
                            <span
                              key={num}
                              className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-mono font-bold"
                            >
                              #{padNumber(num, stageDigits)}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-4">
                    {/* QR Code Registration Card */}
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                      <div className="flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left gap-3">
                        <button
                          type="button"
                          onClick={() => qrCodeDataUrl && setIsQrModalOpen(true)}
                          className="w-32 h-32 sm:w-24 sm:h-24 rounded-xl bg-white border border-slate-200 p-1.5 shadow-sm hover:border-unifap-gold transition shrink-0 flex items-center justify-center"
                          title="Clique para ampliar o QR Code"
                        >
                          {qrCodeDataUrl ? (
                            <img src={qrCodeDataUrl} alt="QR Code de Inscrição" className="w-full h-full object-contain" />
                          ) : (
                            <QrCode className="w-8 h-8 text-slate-300" />
                          )}
                        </button>

                        <div className="flex-1 min-w-0 space-y-1.5">
                          {(() => {
                            const regStatus = eventData ? getEventRegistrationStatus(eventData) : null;
                            const isOpenNow = regStatus ? regStatus.isOpen : eventData?.status === "ACTIVE";
                            return (
                              <>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-black text-unifap-navy">Cadastro por QR Code</span>
                                  <Badge variant={isOpenNow ? "success" : "gold"}>
                                    {isOpenNow ? "Inscrições Abertas" : "Agendadas"}
                                  </Badge>
                                </div>
                                <p className="text-[11px] text-slate-500 leading-relaxed">
                                  {!isOpenNow && regStatus?.reason
                                    ? regStatus.reason
                                    : "O público escaneia, informa o CPF ou nome e ganha um Número da Sorte único automaticamente."}
                                </p>
                              </>
                            );
                          })()}
                          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 pt-0.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-700">
                              {eventData?.maxParticipants
                                ? `Bilhetes QR: 1 a ${eventData.maxParticipants} (${registeredTotal}/${eventData.maxParticipants})`
                                : "Bilhetes QR: 1 a 1000 (ilimitada)"}
                            </span>
                            {eventData?.location && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-medium text-slate-600 max-w-full truncate">
                                Local: {eventData.location}
                              </span>
                            )}
                          </div>
                          {registrationUrl && (
                            <div className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-mono text-slate-600 truncate">
                              {registrationUrl}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          variant="gold"
                          size="sm"
                          onClick={handleShowQrOnScreen}
                          leftIcon={<QrCode className="w-3.5 h-3.5 text-slate-950" />}
                        >
                          Projetar no Telão
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleCopyRegistrationUrl}
                          leftIcon={<Copy className="w-3.5 h-3.5" />}
                        >
                          Copiar Link
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleDownloadQrPng}
                          disabled={!qrCodeDataUrl}
                          leftIcon={<Download className="w-3.5 h-3.5" />}
                        >
                          Baixar PNG
                        </Button>
                        {registrationUrl && (
                          <a href={registrationUrl} target="_blank" rel="noopener noreferrer" className="w-full">
                            <Button
                              variant="outline"
                              size="sm"
                              className="w-full"
                              leftIcon={<ExternalLink className="w-3.5 h-3.5" />}
                            >
                              Abrir Página
                            </Button>
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Registered Participants Live List */}
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                          <Users className="w-4 h-4 text-unifap-navy" />
                          <span>Inscritos ({registeredTotal})</span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isDrawing}
                            onClick={() => setIsAddParticipantModalOpen(true)}
                            leftIcon={<UserPlus className="w-3.5 h-3.5 text-unifap-navy" />}
                          >
                            Manual
                          </Button>
                          {selectedEventId && registeredTotal > 0 ? (
                            <>
                              <a
                                href={`/api/events/${selectedEventId}/export?type=participants&format=xlsx`}
                                download
                                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-emerald-700 hover:border-emerald-300 transition"
                                title="Salvar lista de participantes (Excel)"
                                aria-label="Salvar lista de participantes (Excel)"
                              >
                                <Save className="w-3.5 h-3.5" />
                              </a>
                              <a
                                href={`/api/events/${selectedEventId}/export?type=participants&format=html`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-unifap-navy hover:border-unifap-navy/30 transition"
                                title="Imprimir ou salvar PDF da lista de participantes"
                                aria-label="Imprimir lista de participantes"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </a>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled
                                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 text-slate-300 cursor-not-allowed"
                                title="Nenhum participante inscrito para salvar"
                                aria-label="Salvar lista de participantes"
                              >
                                <Save className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled
                                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 text-slate-300 cursor-not-allowed"
                                title="Nenhum participante inscrito para imprimir"
                                aria-label="Imprimir lista de participantes"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => fetchRegisteredParticipants(selectedEventId, participantSearch, false)}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 hover:text-unifap-navy transition"
                            title="Atualizar inscritos"
                            aria-label="Atualizar inscritos"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingParticipants ? "animate-spin" : ""}`} />
                          </button>
                        </div>
                      </div>

                      {registeredTotal > 5 && (
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <Input
                            value={participantSearch}
                            onChange={(e) => setParticipantSearch(e.target.value)}
                            placeholder="Buscar por nome, matrícula ou nº..."
                            className="h-9 pl-8 text-xs"
                          />
                        </div>
                      )}

                      {filteredParticipants.length === 0 ? (
                        <div className="p-5 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-center space-y-2">
                          <Users className="w-7 h-7 text-slate-400 mx-auto" />
                          <p className="text-xs text-slate-500 leading-relaxed">
                            {registeredTotal === 0
                              ? "Nenhum participante inscrito via QR Code ainda. Projete o QR Code no Telão ou envie o link."
                              : "Nenhum inscrito corresponde à busca informada."}
                          </p>
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 max-h-56 overflow-y-auto bg-white">
                          {filteredParticipants.map((p: any) => (
                            <div key={p.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="px-2 py-0.5 rounded-md bg-unifap-navy text-unifap-gold font-mono font-black text-[11px] shrink-0">
                                  #{padNumber(p.ticketNumber, stageDigits)}
                                </span>
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 truncate">{p.name}</div>
                                  <div className="text-[10px] text-slate-500 truncate">
                                    {p.category || "Geral"}
                                    {p.registration ? ` • ${p.registration}` : ""}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {p.isWinner ? (
                                  <Badge variant="gold" className="text-[10px] shrink-0">
                                    Já ganhou
                                  </Badge>
                                ) : p.isEligible ? (
                                  <Badge variant="success" className="text-[10px] shrink-0">
                                    Elegível
                                  </Badge>
                                ) : (
                                  <Badge variant="danger" className="text-[10px] shrink-0">
                                    Bloqueado
                                  </Badge>
                                )}
                                <button
                                  type="button"
                                  disabled={isDrawing}
                                  onClick={() => setParticipantToDelete(p)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition disabled:opacity-40"
                                  title="Remover inscrito"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
            </div>

            {/* Passo 2: Prêmios */}
            <div id="quick-prizes" className="scroll-mt-20">
            <Card>
              <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Trophy className="w-4 h-4 text-unifap-gold" />
                  <span>2. Prêmios ({availablePrizes.length} disp.)</span>
                </CardTitle>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={openNewPrizeModal}
                  disabled={isDrawing}
                  leftIcon={<Plus className="w-3.5 h-3.5" />}
                >
                  Novo Prêmio
                </Button>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {availablePrizes.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-center space-y-3">
                    <Gift className="w-8 h-8 text-unifap-gold mx-auto" />
                    <div className="text-xs text-slate-600 font-medium">
                      Nenhum prêmio disponível para sortear agora.
                    </div>
                    <Button
                      variant="gold"
                      size="sm"
                      onClick={openNewPrizeModal}
                      leftIcon={<Plus className="w-4 h-4" />}
                    >
                      Cadastrar Prêmio
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
                    {availablePrizes.map((p: any) => {
                      const isSelected = selectedPrizeId === p.id;
                      return (
                        <div
                          key={p.id}
                          onClick={() => handleSelectPrize(p)}
                          className={`p-3 rounded-2xl border cursor-pointer transition flex items-center gap-3 ${
                            isSelected
                              ? "bg-unifap-navy text-white border-unifap-navy shadow-md"
                              : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800"
                          }`}
                        >
                          {/* Thumbnail */}
                          <div
                            className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 overflow-hidden border ${
                              isSelected
                                ? "bg-white/95 border-unifap-gold/60"
                                : "bg-white border-slate-200"
                            }`}
                          >
                            {p.imageUrl ? (
                              <img
                                src={p.imageUrl}
                                alt={p.name}
                                className="w-full h-full object-contain p-1"
                              />
                            ) : (
                              <Gift className="w-5 h-5 text-unifap-gold" />
                            )}
                          </div>

                          {/* Info */}
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-bold truncate">
                              #{p.order} • {p.name}
                            </div>
                            <div
                              className={`text-[11px] truncate mt-0.5 ${
                                isSelected ? "text-amber-300" : "text-slate-500"
                              }`}
                            >
                              {p.sponsor?.name ? `Patrocínio: ${p.sponsor.name}` : "UniFAP"}
                            </div>
                          </div>

                          {/* Edit / Delete actions */}
                          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              disabled={isDrawing}
                              onClick={() => openEditPrizeModal(p)}
                              className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg transition ${
                                isSelected
                                  ? "text-blue-200 hover:text-white hover:bg-white/10"
                                  : "text-slate-400 hover:text-unifap-navy hover:bg-slate-200/70"
                              }`}
                              title="Editar prêmio"
                            >
                              <Edit2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isDrawing}
                              onClick={() => setPrizeToDelete(p)}
                              className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg transition ${
                                isSelected
                                  ? "text-rose-300 hover:text-white hover:bg-rose-500/30"
                                  : "text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                              }`}
                              title="Excluir prêmio"
                            >
                              <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <p className="text-[11px] text-slate-400 pt-1">
                  Clique em um prêmio para selecioná-lo e exibi-lo automaticamente no Telão 4K.
                </p>
              </CardContent>
            </Card>
            </div>
          </div>

          {/* RIGHT COLUMN (7 cols): Step 3 Stage + Drawn Numbers History (first on mobile) */}
          <div className="lg:col-span-7 space-y-5 order-1 lg:order-2">
            {/* Palco de Sorteio Direto */}
            <div id="quick-stage" className="scroll-mt-20">
            <Card className="bg-gradient-to-br from-unifap-darker to-unifap-navy text-white border-none shadow-2xl overflow-hidden relative min-h-[340px] sm:min-h-[420px] flex flex-col justify-between">
              <div className="absolute -top-24 -right-24 w-80 h-80 bg-unifap-light/20 rounded-full blur-3xl pointer-events-none" />
              <div className="absolute -bottom-24 -left-24 w-72 h-72 bg-unifap-gold/10 rounded-full blur-3xl pointer-events-none" />

              {/* Stage Top Bar */}
              <div className="px-4 sm:px-6 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 relative z-10">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-200">
                    3. Palco & Sorteio Direto
                  </span>
                </div>
                <div className="px-2.5 sm:px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] sm:text-xs font-mono font-bold text-amber-300 max-w-full truncate">
                  {drawMode === "PARTICIPANTS"
                    ? `QR Code: ${registeredTotal} inscritos • ${registeredEligible} elegíveis`
                    : `Intervalo: #${padNumber(effectiveMin, stageDigits)} até #${padNumber(effectiveMax, stageDigits)} • ${remainingInRange} livres`}
                </div>
              </div>

              {/* Stage Body */}
              <div className="p-4 sm:p-8 my-auto text-center relative z-10 flex flex-col items-center justify-center">
                {isDrawing ? (
                  <div className="space-y-5 w-full flex flex-col items-center">
                    <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-extrabold uppercase tracking-widest">
                      <Sparkles className="w-4 h-4" />
                      <span>Sorteando no Telão 4K...</span>
                    </div>

                    <SlotNumberReel
                      digits={stageDigits}
                      targetNumber={pendingDrawResult ? Number(pendingDrawResult.drawnNumber) : null}
                      durationMs={3200}
                      size="stage"
                      onComplete={handleStageReelComplete}
                    />

                    {selectedPrize && (
                      <div className="flex items-center justify-center gap-3 text-sm font-bold text-blue-100">
                        {selectedPrize.imageUrl && (
                          <img
                            src={selectedPrize.imageUrl}
                            alt={selectedPrize.name}
                            className="w-10 h-10 rounded-lg bg-white p-0.5 object-contain"
                          />
                        )}
                        <span>Prêmio: {selectedPrize.name}</span>
                      </div>
                    )}
                  </div>
                ) : latestWinner ? (
                  (() => {
                    const showParticipantDetails = isParticipantDrawWinner(
                      latestWinner.drawType,
                      latestWinner.winner
                    );
                    const winnerDigits = getDisplayDigits(
                      latestWinner.drawnNumber,
                      showParticipantDetails ? maxParticipantTicket : effectiveMax
                    );

                    return (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ type: "spring", stiffness: 280, damping: 20 }}
                        className="space-y-5 w-full max-w-xl"
                      >
                        <div className="inline-flex items-center gap-2 px-5 py-1.5 rounded-full bg-unifap-gold text-unifap-dark font-black text-xs uppercase tracking-widest shadow-lg">
                          <Sparkles className="w-4 h-4 fill-current" />
                          <span>{showParticipantDetails ? "GANHADOR CONTEMPLADO!" : "NÚMERO CONTEMPLADO!"}</span>
                        </div>

                        <div className="text-5xl sm:text-7xl md:text-8xl font-black font-mono text-white tracking-tight drop-shadow-xl leading-none">
                          #{padNumber(latestWinner.drawnNumber, winnerDigits)}
                        </div>

                        {showParticipantDetails && (
                          <div className="px-5 py-3 rounded-2xl bg-unifap-gold/15 border border-unifap-gold/60 backdrop-blur-md">
                            <div className="text-2xl font-black text-unifap-gold leading-tight">
                              {latestWinner.winner?.name || latestWinner.drawnName}
                            </div>
                            {(latestWinner.winner?.category || latestWinner.winner?.registration) && (
                              <div className="text-xs text-slate-200 mt-1 font-semibold">
                                {latestWinner.winner?.category || "Inscrito"}
                                {latestWinner.winner?.registration ? ` • Matrícula/CPF: ${latestWinner.winner.registration}` : ""}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="p-4 rounded-2xl bg-white/10 border border-unifap-gold/50 backdrop-blur-md flex items-center gap-4 text-left">
                          {latestWinner.prize?.imageUrl ? (
                            <div className="w-16 h-16 rounded-xl bg-white/95 p-1.5 flex items-center justify-center shrink-0">
                              <img
                                src={latestWinner.prize.imageUrl}
                                alt={latestWinner.prize.name}
                                className="max-h-full max-w-full object-contain"
                              />
                            </div>
                          ) : (
                            <div className="w-14 h-14 rounded-xl bg-unifap-gold/20 border border-unifap-gold/40 flex items-center justify-center shrink-0">
                              <Trophy className="w-7 h-7 text-unifap-gold" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] uppercase font-bold tracking-wider text-blue-200">
                              Prêmio Sorteado
                            </div>
                            <div className="text-lg font-black text-unifap-gold truncate">
                              {latestWinner.prize?.name}
                            </div>
                            {latestWinner.prize?.sponsor?.name && (
                              <div className="text-xs text-slate-300 mt-0.5 flex items-center gap-1">
                                <Building2 className="w-3.5 h-3.5 text-unifap-gold" />
                                <span>{latestWinner.prize.sponsor.name}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                          {availablePrizes.length > 0 && (
                            <Button
                              variant="gold"
                              size="lg"
                              onClick={handleAdvanceToNextPrize}
                              rightIcon={<ArrowRight className="w-4 h-4" />}
                              className="font-black shadow-lg shadow-amber-500/25"
                            >
                              Próximo Prêmio
                            </Button>
                          )}
                          {formatWhatsAppPhone(latestWinner.winner?.phone) && (
                            <a
                              href={buildWhatsAppUrl(
                                buildWinnerWhatsAppMessage({
                                  winnerName: latestWinner.winner?.name || latestWinner.drawnName || "Participante",
                                  ticketNumber: latestWinner.drawnNumber,
                                  prizeName: latestWinner.prize?.name || "Prêmio",
                                  eventName: eventData?.name || "UniFAP Sorteios",
                                  sponsorName: latestWinner.prize?.sponsor?.name,
                                }),
                                latestWinner.winner?.phone
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white shadow-lg shadow-emerald-500/25 text-xs font-black transition"
                            >
                              <MessageCircle className="w-4 h-4" />
                              <span>
                                {isWhatsAppMobileNumber(latestWinner.winner?.phone)
                                  ? "Avisar no WhatsApp"
                                  : "Tentar WhatsApp"}
                              </span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              openCancelDrawModal({
                                drawId: latestWinner.drawId,
                                drawnNumber: latestWinner.drawnNumber,
                                prizeName: latestWinner.prize?.name || "Prêmio",
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 border border-rose-400/30 text-xs font-bold transition"
                          >
                            <Undo2 className="w-4 h-4" />
                            <span>Anular / Refazer Sorteio</span>
                          </button>
                        </div>
                      </motion.div>
                    );
                  })()
                ) : selectedPrize ? (
                  <div className="space-y-6 w-full max-w-lg">
                    {/* Selected Prize Preview */}
                    <div className="p-5 rounded-3xl bg-white/10 border border-white/15 backdrop-blur-md flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left">
                      {selectedPrize.imageUrl ? (
                        <div className="w-24 h-24 rounded-2xl bg-white/95 p-2 flex items-center justify-center shrink-0 shadow-lg">
                          <img
                            src={selectedPrize.imageUrl}
                            alt={selectedPrize.name}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      ) : (
                        <div className="w-20 h-20 rounded-2xl bg-unifap-gold/20 border border-unifap-gold/40 flex items-center justify-center shrink-0">
                          <Trophy className="w-10 h-10 text-unifap-gold" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] uppercase font-bold tracking-widest text-unifap-gold">
                          Prêmio da Rodada (#{selectedPrize.order})
                        </div>
                        <h3 className="text-2xl font-black text-white leading-tight mt-0.5">
                          {selectedPrize.name}
                        </h3>
                        <p className="text-xs text-blue-200 mt-1">
                          Patrocínio: <strong>{selectedPrize.sponsor?.name || "UniFAP"}</strong>
                        </p>
                      </div>
                    </div>

                    <Button
                      variant="gold"
                      size="xl"
                      onClick={handleQuickDraw}
                      disabled={
                        drawMode === "PARTICIPANTS"
                          ? registeredEligible <= 0
                          : remainingInRange <= 0 || isRangeTooLarge
                      }
                      leftIcon={<Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />}
                      className="w-full py-4 sm:py-5 text-base sm:text-lg font-black uppercase tracking-wider shadow-2xl shadow-amber-500/30"
                    >
                      {drawMode === "PARTICIPANTS" ? "SORTEAR INSCRITO AGORA!" : "SORTEAR AGORA!"}
                    </Button>

                    {drawMode === "PARTICIPANTS" && registeredEligible <= 0 && (
                      <p className="text-xs text-amber-300/90 font-medium">
                        Aguardando inscritos via QR Code (ou adicione um participante manualmente na coluna ao lado).
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4 max-w-md">
                    <div className="w-16 h-16 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center mx-auto">
                      <Gift className="w-8 h-8 text-unifap-gold" />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-white">Pronto para começar</h3>
                      <p className="text-xs text-blue-200/80 mt-1">
                        Cadastre um prêmio na coluna ao lado para liberar o sorteio no palco e exibi-lo no Telão 4K.
                      </p>
                    </div>
                    <Button
                      variant="gold"
                      onClick={openNewPrizeModal}
                      leftIcon={<Plus className="w-4 h-4" />}
                    >
                      Cadastrar Primeiro Prêmio
                    </Button>
                  </div>
                )}
              </div>

              {/* Stage Footer */}
              <div className="px-4 sm:px-6 py-3 sm:py-3.5 bg-black/35 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 relative z-10">
                <div className="flex items-center gap-2 min-w-0">
                  <Building2 className="w-4 h-4 text-unifap-gold shrink-0" />
                  <span className="truncate">
                    Patrocinador:{" "}
                    <strong>{selectedPrize?.sponsor?.name || latestWinner?.prize?.sponsor?.name || "UniFAP"}</strong>
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">
                  {drawMode === "PARTICIPANTS" ? "Sem repetição entre inscritos" : "Sem repetição no intervalo"}
                </div>
              </div>
            </Card>
            </div>

            {/* Números Sorteados & Anulados (Histórico do Evento) */}
            <div id="quick-history" className="scroll-mt-20">
            <Card>
              <CardHeader className="pb-3 flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-unifap-gold" />
                  <span>
                    {historyTab === "COMPLETED"
                      ? `Números Sorteados (${completedDraws.length})`
                      : `Números Anulados (${cancelledDraws.length})`}
                  </span>
                </CardTitle>

                <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setHistoryTab("COMPLETED")}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                      historyTab === "COMPLETED"
                        ? "bg-white text-unifap-navy shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    Válidos ({completedDraws.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryTab("CANCELLED")}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                      historyTab === "CANCELLED"
                        ? "bg-rose-600 text-white shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    Anulados ({cancelledDraws.length})
                  </button>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {historyTab === "COMPLETED" ? (
                  completedDraws.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      Nenhum número sorteado neste evento ainda.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                      {completedDraws.map((d: any) => {
                        const num = d.drawnNumber ?? d.winnerParticipant?.ticketNumber ?? 0;
                        const digits = getDisplayDigits(num, Math.max(effectiveMax, maxParticipantTicket));
                        const hasWinnerName = isParticipantDrawWinner(d.drawType, d.winnerParticipant);
                        return (
                          <div
                            key={d.id}
                            className="px-3.5 sm:px-5 py-3 sm:py-3.5 flex items-center justify-between gap-2.5 sm:gap-3 hover:bg-slate-50 transition"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="px-2.5 py-1 rounded-xl bg-unifap-navy text-unifap-gold font-mono font-black text-sm shrink-0">
                                #{padNumber(num, digits)}
                              </span>
                              {d.prize?.imageUrl && (
                                <img
                                  src={d.prize.imageUrl}
                                  alt={d.prize.name}
                                  className="w-9 h-9 rounded-lg border border-slate-200 bg-white object-contain p-0.5 shrink-0"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 truncate">
                                  {hasWinnerName
                                    ? `${d.winnerParticipant?.name || d.drawnName} • ${d.prize?.name || "Prêmio"}`
                                    : d.prize?.name || "Prêmio"}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {d.prize?.sponsor?.name || "UniFAP"} • {formatDateTime(d.timestamp)}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {formatWhatsAppPhone(d.winnerParticipant?.phone) && (
                                <a
                                  href={buildWhatsAppUrl(
                                    buildWinnerWhatsAppMessage({
                                      winnerName: d.winnerParticipant?.name || d.drawnName || "Participante",
                                      ticketNumber: num,
                                      prizeName: d.prize?.name || "Prêmio",
                                      eventName: eventData?.name || "UniFAP Sorteios",
                                      sponsorName: d.prize?.sponsor?.name,
                                    }),
                                    d.winnerParticipant?.phone
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold flex items-center gap-1 shrink-0 transition"
                                  title={
                                    isWhatsAppMobileNumber(d.winnerParticipant?.phone)
                                      ? "Avisar ganhador direto no WhatsApp"
                                      : "Tentar abrir telefone salvo no WhatsApp"
                                  }
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">Zap</span>
                                </a>
                              )}
                              <button
                                type="button"
                                disabled={isDrawing}
                                onClick={() =>
                                  openCancelDrawModal({
                                    drawId: d.id,
                                    drawnNumber: num,
                                    prizeName: d.prize?.name || "Prêmio",
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold flex items-center gap-1 shrink-0 transition"
                                title="Anular sorteio e liberar prêmio"
                              >
                                <Undo2 className="w-3.5 h-3.5" />
                                <span>Anular</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : cancelledDraws.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Nenhum sorteio foi anulado neste evento.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                    {cancelledDraws.map((d: any) => {
                      const num = d.drawnNumber ?? d.winnerParticipant?.ticketNumber ?? 0;
                      const digits = getDisplayDigits(num, Math.max(effectiveMax, maxParticipantTicket));
                      const hasWinnerName = isParticipantDrawWinner(d.drawType, d.winnerParticipant);
                      const isBlocked = d.winnerParticipant?.isEligible === false;
                      return (
                        <div
                          key={d.id}
                          className="px-3.5 sm:px-5 py-3 sm:py-3.5 flex items-center justify-between gap-2.5 sm:gap-3 bg-rose-50/30 hover:bg-rose-50/60 transition"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="px-2.5 py-1 rounded-xl bg-rose-100 text-rose-800 border border-rose-200 font-mono font-black text-sm shrink-0 line-through">
                              #{padNumber(num, digits)}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs font-bold text-slate-900 truncate">
                                  {hasWinnerName
                                    ? `${d.winnerParticipant?.name || d.drawnName} • ${d.prize?.name || "Prêmio"}`
                                    : d.prize?.name || "Prêmio"}
                                </span>
                                <Badge variant={isBlocked ? "danger" : "gold"} className="text-[10px]">
                                  {isBlocked ? "Bloqueado" : "Na urna"}
                                </Badge>
                              </div>
                              <div className="text-[11px] text-slate-500 truncate mt-0.5">
                                {d.notes || "Anulado pelo operador"} • {formatDateTime(d.timestamp)}
                              </div>
                            </div>
                          </div>

                          {d.winnerParticipantId && (
                            <button
                              type="button"
                              disabled={isDrawing || togglingParticipantId === d.winnerParticipantId}
                              onClick={() => handleToggleCancelledEligibility(d)}
                              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold shrink-0 transition disabled:opacity-50 ${
                                isBlocked
                                  ? "border-slate-200 bg-white hover:bg-slate-100 text-slate-700"
                                  : "border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700"
                              }`}
                              title={
                                isBlocked
                                  ? "Permitir que este número volte a participar dos próximos sorteios"
                                  : "Bloquear este número para que não saia novamente"
                              }
                            >
                              {togglingParticipantId === d.winnerParticipantId
                                ? "Salvando..."
                                : isBlocked
                                  ? "Liberar nº"
                                  : "Bloquear nº"}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create Quick Event */}
      <Modal
        isOpen={isNewEventModalOpen}
        onClose={() => !isCreatingEvent && setIsNewEventModalOpen(false)}
        title="Criar Novo Sorteio Rápido"
        description="Crie uma sala de sorteio com nome, capacidade/local opcionais e regras do QR Code."
      >
        <form onSubmit={handleCreateQuickEvent} className="space-y-4">
          <div>
            <Label required>Nome do Sorteio / Evento</Label>
            <Input
              placeholder="Ex: Sorteio da Semana Acadêmica"
              value={newEventName}
              onChange={(e) => setNewEventName(e.target.value)}
              required
            />
          </div>

          <ImageUpload
            label="Logo do Evento (Opcional)"
            helperText="Será exibida quando você clicar em 'Logo no Telão'"
            folder="events"
            value={newEventLogoUrl}
            onChange={(url) => setNewEventLogoUrl(url || "")}
          />

          <div className="space-y-1.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <Label>Capacidade (Opcional)</Label>
                <Input
                  type="number"
                  min={1}
                  step={1}
                  placeholder="Ex: 100, 200, 500"
                  value={newEventMaxParticipants}
                  onChange={(e) => setNewEventMaxParticipants(e.target.value)}
                />
              </div>
              <div>
                <Label>Local / Campus (Opcional)</Label>
                <Input
                  placeholder="Ex: Auditório Principal — UniFAP"
                  value={newEventLocation}
                  onChange={(e) => setNewEventLocation(e.target.value)}
                />
              </div>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug">
              Os bilhetes do QR Code serão sorteados de 1 até a capacidade informada (vazio = 1 a 1000).
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200/80 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>Data do Evento (Opcional)</Label>
                <Input
                  type="date"
                  value={newEventDate}
                  onChange={(e) => setNewEventDate(e.target.value)}
                />
              </div>
              <div>
                <Label>Horário (Opcional)</Label>
                <Input
                  type="time"
                  value={newEventTime}
                  onChange={(e) => setNewEventTime(e.target.value)}
                />
              </div>
            </div>

            <div>
              <Label>Abertura das Inscrições (QR Code)</Label>
              <select
                className="flex h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-unifap-navy"
                value={newEventOpenRule}
                onChange={(e) => setNewEventOpenRule(e.target.value)}
              >
                <option value="IMMEDIATE">Abertas Imediatamente (já libera hoje)</option>
                <option value="1_HOUR_BEFORE">1 Hora Antes do Início do Evento</option>
                <option value="2_HOURS_BEFORE">2 Horas Antes do Início do Evento</option>
                <option value="ON_EVENT_START">No Horário de Início do Evento</option>
                <option value="CUSTOM">Data e Horário Personalizado</option>
              </select>
            </div>

            {newEventOpenRule === "CUSTOM" && (
              <div>
                <Label required>Abrir inscrições em</Label>
                <Input
                  type="datetime-local"
                  value={newEventCustomOpensAt}
                  onChange={(e) => setNewEventCustomOpensAt(e.target.value)}
                  required
                />
              </div>
            )}
          </div>

          <p className="text-[11px] text-slate-500 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
            Você pode liberar o QR Code imediatamente ou agendar para abrir automaticamente no dia e horário escolhidos.
          </p>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsNewEventModalOpen(false)}
              disabled={isCreatingEvent}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary" isLoading={isCreatingEvent}>
              Criar Sorteio
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Create / Edit Prize */}
      <Modal
        isOpen={isPrizeModalOpen}
        onClose={() => !isSavingPrize && setIsPrizeModalOpen(false)}
        title={editingPrize ? "Editar Prêmio" : "Cadastrar Prêmio"}
        description="A foto e o patrocinador aparecem com destaque no Telão 4K durante o sorteio."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSavePrize(false);
          }}
          className="space-y-4"
        >
          <div>
            <Label required>Nome do Prêmio</Label>
            <Input
              placeholder="Ex: Caixa de Som JBL, Pix R$ 200, Kit UniFAP..."
              value={prizeForm.name}
              onChange={(e) => setPrizeForm({ ...prizeForm, name: e.target.value })}
              required
            />
          </div>

          <ImageUpload
            label="Foto do Prêmio (Opcional)"
            helperText="Aparecerá em destaque no Telão 4K ao selecionar e revelar o prêmio"
            folder="prizes"
            value={prizeForm.imageUrl}
            onChange={(url) => setPrizeForm({ ...prizeForm, imageUrl: url || "" })}
          />

          <div>
            <Label>Patrocinador (Opcional)</Label>
            <select
              className="flex h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-unifap-navy"
              value={prizeForm.sponsorId}
              onChange={(e) => setPrizeForm({ ...prizeForm, sponsorId: e.target.value })}
            >
              <option value="">UniFAP (Próprio da Instituição)</option>
              {sponsors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <Label>Descrição Curta (Opcional)</Label>
            <Textarea
              placeholder="Detalhes do prêmio exibidos no telão..."
              value={prizeForm.description}
              onChange={(e) => setPrizeForm({ ...prizeForm, description: e.target.value })}
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-4 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsPrizeModalOpen(false)}
              disabled={isSavingPrize}
            >
              Cancelar
            </Button>
            {!editingPrize && (
              <Button
                type="button"
                variant="gold"
                disabled={isSavingPrize}
                onClick={() => handleSavePrize(true)}
              >
                Salvar e Adicionar Outro
              </Button>
            )}
            <Button type="submit" variant="primary" isLoading={isSavingPrize}>
              {editingPrize ? "Salvar Alterações" : "Salvar"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Delete Prize Confirmation */}
      <Modal
        isOpen={!!prizeToDelete}
        onClose={() => !isDeletingPrize && setPrizeToDelete(null)}
        title="Excluir Prêmio?"
        description="Esta ação remove o prêmio da lista deste sorteio."
        maxWidth="md"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            Deseja realmente excluir o prêmio <strong>{prizeToDelete?.name}</strong>?
          </p>
          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPrizeToDelete(null)}
              disabled={isDeletingPrize}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="danger"
              isLoading={isDeletingPrize}
              onClick={handleConfirmDeletePrize}
            >
              Sim, Excluir
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal: Cancel / Redo Draw */}
      <Modal
        isOpen={!!cancelTarget}
        onClose={() => !isCancellingDraw && setCancelTarget(null)}
        title="Anular / Refazer Sorteio"
        description="O prêmio voltará imediatamente para a lista de prêmios disponíveis."
        maxWidth="md"
      >
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-950 text-xs space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-rose-900">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>Anular número #{cancelTarget ? padNumber(cancelTarget.drawnNumber, stageDigits) : ""}</span>
            </div>
            <p>
              O prêmio <strong>{cancelTarget?.prizeName}</strong> voltará a ficar disponível para ser sorteado novamente.
            </p>
          </div>

          <div>
            <Label>Motivo (Opcional)</Label>
            <Input
              placeholder="Ex: Pessoa ausente no momento do sorteio"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={cancelBlockNumber}
              onChange={(e) => setCancelBlockNumber(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded text-rose-600 border-slate-300 focus:ring-rose-500"
            />
            <div className="text-xs">
              <span className="font-bold text-slate-800">
                Bloquear número #{cancelTarget ? padNumber(cancelTarget.drawnNumber, stageDigits) : ""} (ausente) para não sair novamente
              </span>
              <p className="text-slate-500 text-[11px] mt-0.5">
                Se marcado, este número não voltará para o pool disponível neste evento.
              </p>
            </div>
          </label>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCancelTarget(null)}
              disabled={isCancellingDraw}
            >
              Manter Sorteio
            </Button>
            <Button
              type="button"
              variant="danger"
              isLoading={isCancellingDraw}
              onClick={handleConfirmCancelDraw}
              leftIcon={<Undo2 className="w-4 h-4" />}
            >
              Confirmar Anulação
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal: Enlarged QR Code */}
      <Modal
        isOpen={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
        title="QR Code de Inscrição"
        description={eventData?.name || "Escaneie com a câmera do celular para participar."}
        maxWidth="md"
      >
        <div className="space-y-4 text-center">
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 inline-flex items-center justify-center mx-auto">
            {qrCodeDataUrl ? (
              <img src={qrCodeDataUrl} alt="QR Code Ampliado" className="w-72 h-72 object-contain rounded-xl bg-white p-2 shadow-sm" />
            ) : (
              <QrCode className="w-24 h-24 text-slate-300" />
            )}
          </div>

          {registrationUrl && (
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-600 break-all">
              {registrationUrl}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <Button
              variant="gold"
              size="sm"
              onClick={() => {
                handleShowQrOnScreen();
                setIsQrModalOpen(false);
              }}
              leftIcon={<QrCode className="w-4 h-4 text-slate-950" />}
            >
              Projetar no Telão 4K
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopyRegistrationUrl}
              leftIcon={<Copy className="w-4 h-4" />}
            >
              Copiar Link
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleDownloadQrPng}
              disabled={!qrCodeDataUrl}
              leftIcon={<Download className="w-4 h-4" />}
            >
              Baixar PNG
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal: Add Manual Participant */}
      <Modal
        isOpen={isAddParticipantModalOpen}
        onClose={() => !isSavingParticipant && setIsAddParticipantModalOpen(false)}
        title="Adicionar Participante Manualmente"
        description="Gera automaticamente um Número da Sorte único neste evento."
        maxWidth="md"
      >
        <form onSubmit={handleAddManualParticipant} className="space-y-4">
          <div>
            <Label required>Nome Completo</Label>
            <Input
              placeholder="Ex: Maria da Silva"
              value={manualParticipantForm.name}
              onChange={(e) => setManualParticipantForm({ ...manualParticipantForm, name: e.target.value })}
              required
            />
          </div>

          <div>
            <Label>Matrícula ou CPF (Opcional)</Label>
            <Input
              placeholder="Ex: 202600123 ou CPF"
              value={manualParticipantForm.registration}
              onChange={(e) => setManualParticipantForm({ ...manualParticipantForm, registration: e.target.value })}
            />
          </div>

          <div>
            <Label>Categoria / Curso / Setor (Opcional)</Label>
            <Input
              placeholder="Ex: Aluno de Graduação, Convidado..."
              value={manualParticipantForm.category}
              onChange={(e) => setManualParticipantForm({ ...manualParticipantForm, category: e.target.value })}
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAddParticipantModalOpen(false)}
              disabled={isSavingParticipant}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary" isLoading={isSavingParticipant}>
              Adicionar Inscrito
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Delete Participant Confirmation */}
      <Modal
        isOpen={!!participantToDelete}
        onClose={() => !isDeletingParticipant && setParticipantToDelete(null)}
        title="Remover Participante?"
        description="Esta ação remove o inscrito deste evento."
        maxWidth="md"
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
            <div className="font-bold text-slate-900">
              #{participantToDelete ? padNumber(participantToDelete.ticketNumber, stageDigits) : ""} — {participantToDelete?.name}
            </div>
            {participantToDelete?.category && (
              <div className="text-slate-500">{participantToDelete.category}</div>
            )}
          </div>

          {participantToDelete?.isWinner && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
              Este participante já foi contemplado neste evento. Se você for administrador, o prêmio vinculado voltará automaticamente para a lista de disponíveis.
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setParticipantToDelete(null)}
              disabled={isDeletingParticipant}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="danger"
              isLoading={isDeletingParticipant}
              onClick={handleConfirmDeleteParticipant}
            >
              Sim, Excluir
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal: Share Winners */}
      {eventData && (
        <WinnerShareModal
          isOpen={isShareModalOpen}
          onClose={() => setIsShareModalOpen(false)}
          eventName={eventData.name}
          eventDate={eventData.date}
          eventSlug={eventData.slug}
          eventId={eventData.id}
          winners={completedDraws}
        />
      )}
    </div>
  );
}
