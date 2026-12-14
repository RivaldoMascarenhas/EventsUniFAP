"use client";

import React, { useState, useMemo } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";
import {
  Copy,
  Download,
  CheckCircle2,
  Trophy,
  Sparkles,
  MessageSquare,
  MessageCircle,
  FileSpreadsheet,
  Printer,
  Send,
  Phone,
  BellRing,
} from "lucide-react";
import {
  formatDate,
  formatPhone,
  padNumber,
  formatWhatsAppPhone,
  isWhatsAppMobileNumber,
  buildWhatsAppUrl,
  buildWinnerWhatsAppMessage,
} from "@/lib/utils";

interface WinnerItem {
  id?: string;
  drawId?: string;
  drawnNumber?: number;
  drawnName?: string;
  timestamp?: string | Date;
  winnerParticipant?: {
    id?: string;
    name: string;
    ticketNumber: number;
    registration?: string | null;
    category?: string | null;
    phone?: string | null;
  };
  prize?: {
    name: string;
    description?: string | null;
    sponsor?: {
      name: string;
    } | null;
  };
}

interface WinnerShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  eventName: string;
  eventDate?: Date | string | null;
  eventSlug?: string;
  eventId?: string;
  winners: WinnerItem[];
}

export function WinnerShareModal({
  isOpen,
  onClose,
  eventName,
  eventDate,
  eventSlug,
  eventId,
  winners,
}: WinnerShareModalProps) {
  const { success, info, error } = useToast();
  const [activeTab, setActiveTab] = useState<"whatsapp" | "visual" | "notify" | "exports">("whatsapp");
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [isSendingCard, setIsSendingCard] = useState(false);
  const [notifiedWinnerKeys, setNotifiedWinnerKeys] = useState<Record<string, boolean>>({});

  // Count winners with a reachable WhatsApp phone number
  const notifySummary = useMemo(() => {
    let mobileCount = 0;
    let totalWithPhone = 0;
    winners.forEach((w) => {
      const ph = w.winnerParticipant?.phone;
      if (formatWhatsAppPhone(ph)) {
        totalWithPhone++;
        if (isWhatsAppMobileNumber(ph)) mobileCount++;
      }
    });
    return { mobileCount, totalWithPhone };
  }, [winners]);

  // Generate formatted WhatsApp summary text
  const whatsAppText = useMemo(() => {
    let text = `🎓 *CENTRO UNIVERSITÁRIO PARAÍSO — UNIFAP*\n`;
    text += `🏆 *RESULTADOS OFICIAIS DOS SORTEIOS*\n\n`;
    text += `📍 *Evento:* ${eventName}\n`;
    if (eventDate) {
      text += `📅 *Data:* ${formatDate(eventDate)}\n`;
    }
    text += `━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
    text += `🎉 *RELAÇÃO DOS GANHADORES:*\n\n`;

    if (winners.length === 0) {
      text += `Nenhum sorteio foi realizado ainda para este evento.\n\n`;
    } else {
      winners.forEach((w, idx) => {
        const num = padNumber(w.drawnNumber || w.winnerParticipant?.ticketNumber || idx + 1, 3);
        const name = w.winnerParticipant?.name || w.drawnName || "Participante";
        const prize = w.prize?.name || "Prêmio";
        const sponsor = w.prize?.sponsor?.name;

        text += `🎫 *Bilhete #${num}* — ${name}\n`;
        text += `🎁 *Prêmio:* ${prize}\n`;
        if (sponsor) {
          text += `🤝 *Parceria:* ${sponsor}\n`;
        }
        text += `\n`;
      });
    }

    text += `━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
    text += `✨ *Parabéns a todos os contemplados!*\n`;
    text += `🌐 _Sistema Institucional UniFAP Sorteios • unifapce.edu.br_`;

    return text;
  }, [eventName, eventDate, winners]);

  const copyToClipboard = () => {
    navigator.clipboard.writeText(whatsAppText);
    success("Copiado com Sucesso!", "Texto formatado pronto para colar no WhatsApp ou Telegram.");
  };

  const openTextInWhatsApp = () => {
    if (whatsAppText.length > 3800) {
      navigator.clipboard.writeText(whatsAppText).catch(() => {});
      const shortSummary = `🏆 *RESULTADOS OFICIAIS — ${eventName}*\n\nConfira a lista completa de ${winners.length} ganhadores! (Lista completa copiada na área de transferência — pressione Ctrl+V ou Colar para enviar tudo).`;
      window.open(buildWhatsAppUrl(shortSummary), "_blank", "noopener,noreferrer");
      info(
        "WhatsApp Aberto!",
        "Como a lista é longa, o texto completo foi copiado — basta colar (Ctrl+V) na conversa escolhida."
      );
      return;
    }

    window.open(buildWhatsAppUrl(whatsAppText), "_blank", "noopener,noreferrer");
  };

  // Shared canvas generator returning PNG blob + dataUrl
  const buildCardImage = async (): Promise<{ blob: Blob; dataUrl: string; filename: string } | null> => {
    const width = 1080;
    const rowHeight = 76;
    const headerHeight = 320;
    const footerHeight = 120;
    const listCount = Math.max(winners.length, 1);
    const height = headerHeight + listCount * rowHeight + footerHeight;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // 1. Background (UniFAP Navy Gradient)
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, "#001B2E");
    bgGrad.addColorStop(0.5, "#002B49");
    bgGrad.addColorStop(1, "#001524");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Gold Border Accent
    ctx.strokeStyle = "#EAA023";
    ctx.lineWidth = 12;
    ctx.strokeRect(16, 16, width - 32, height - 32);

    // 2. Header
    ctx.fillStyle = "#EAA023";
    ctx.font = "bold 24px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("CENTRO UNIVERSITÁRIO PARAÍSO — UNIFAP", width / 2, 80);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "900 46px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
    ctx.fillText("🏆 RESULTADOS OFICIAIS", width / 2, 140);

    ctx.fillStyle = "#E2E8F0";
    ctx.font = "bold 28px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
    ctx.fillText(eventName, width / 2, 195);

    if (eventDate) {
      ctx.fillStyle = "#94A3B8";
      ctx.font = "500 20px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      ctx.fillText(`Realizado em ${formatDate(eventDate)}`, width / 2, 230);
    }

    // Divider line
    ctx.strokeStyle = "rgba(234, 160, 35, 0.4)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(80, 270);
    ctx.lineTo(width - 80, 270);
    ctx.stroke();

    // 3. Winners List
    const startY = 320;
    if (winners.length === 0) {
      ctx.fillStyle = "#94A3B8";
      ctx.font = "italic 24px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      ctx.fillText("Nenhum sorteio registrado ainda para este evento.", width / 2, startY + 40);
    } else {
      winners.forEach((w, i) => {
        const y = startY + i * rowHeight;

        ctx.fillStyle = i % 2 === 0 ? "rgba(255, 255, 255, 0.08)" : "rgba(255, 255, 255, 0.04)";
        ctx.beginPath();
        ctx.roundRect(80, y, width - 160, 64, 14);
        ctx.fill();

        const ticketNum = padNumber(w.drawnNumber || w.winnerParticipant?.ticketNumber || i + 1, 3);
        ctx.fillStyle = "#EAA023";
        ctx.beginPath();
        ctx.roundRect(96, y + 10, 100, 44, 10);
        ctx.fill();

        ctx.fillStyle = "#001B2E";
        ctx.font = "900 22px monospace";
        ctx.textAlign = "center";
        ctx.fillText(`#${ticketNum}`, 146, y + 40);

        ctx.fillStyle = "#FFFFFF";
        ctx.font = "bold 22px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
        ctx.textAlign = "left";
        const rawWinnerName = w.winnerParticipant?.name || w.drawnName || "Participante";
        const displayWinner = rawWinnerName.length > 26 ? `${rawWinnerName.slice(0, 24)}...` : rawWinnerName;
        ctx.fillText(displayWinner, 215, y + 40);

        ctx.fillStyle = "#FDE68A";
        ctx.font = "600 18px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
        ctx.textAlign = "right";
        const prizeName = w.prize?.name || "Prêmio";
        const displayPrize = prizeName.length > 28 ? `${prizeName.slice(0, 26)}...` : prizeName;
        ctx.fillText(`🎁 ${displayPrize}`, width - 106, y + 40);
      });
    }

    // 4. Footer
    const footerY = height - 60;
    ctx.fillStyle = "#EAA023";
    ctx.font = "bold 20px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("✨ Parabéns aos ganhadores! • unifapce.edu.br", width / 2, footerY);

    const dataUrl = canvas.toDataURL("image/png");
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Falha ao gerar imagem PNG."))), "image/png");
    });

    return {
      blob,
      dataUrl,
      filename: `ganhadores-${eventSlug || "unifap"}.png`,
    };
  };

  const downloadCardImage = async () => {
    setIsGeneratingImage(true);
    try {
      const card = await buildCardImage();
      if (!card) return;
      const link = document.createElement("a");
      link.download = card.filename;
      link.href = card.dataUrl;
      link.click();
      success("Imagem Baixada!", "O card visual em alta definição foi salvo no dispositivo.");
    } catch (err: any) {
      error("Erro ao gerar card", err.message || "Falha ao salvar imagem.");
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const copyCardImage = async () => {
    setIsGeneratingImage(true);
    try {
      const card = await buildCardImage();
      if (!card) return;
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": card.blob })]);
        success("Imagem Copiada!", "Agora abra qualquer conversa no WhatsApp e pressione Ctrl+V (ou Colar).");
      } else {
        const link = document.createElement("a");
        link.download = card.filename;
        link.href = card.dataUrl;
        link.click();
        info("Imagem Baixada", "Seu navegador não permite copiar imagem direto; o PNG foi baixado para anexar.");
      }
    } catch (err: any) {
      error("Erro ao copiar card", err.message || "Use o botão de baixar imagem PNG.");
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const sendCardToWhatsApp = async () => {
    setIsSendingCard(true);
    try {
      const card = await buildCardImage();
      if (!card) return;

      const file = new File([card.blob], card.filename, { type: "image/png" });
      const shortCaption = `🏆 *Resultados Oficiais — ${eventName}*\n✨ Parabéns a todos os contemplados!`;

      // Mobile / Web Share API with native image attachment
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [file] })
      ) {
        try {
          await navigator.share({
            files: [file],
            title: `Resultados — ${eventName}`,
            text: shortCaption,
          });
          success("Compartilhado!", "Selecione o contato ou grupo do WhatsApp para concluir o envio do card.");
          return;
        } catch (shareErr: any) {
          if (shareErr?.name === "AbortError") {
            return;
          }
          // Fall through cleanly to clipboard + WhatsApp URL on desktop browsers that reject share
        }
      }

      // Desktop fallback: copy PNG to clipboard (or download) + open WhatsApp Web
      let copiedImage = false;
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": card.blob })]);
          copiedImage = true;
        } catch {
          copiedImage = false;
        }
      }

      if (!copiedImage) {
        const link = document.createElement("a");
        link.download = card.filename;
        link.href = card.dataUrl;
        link.click();
      }

      window.open(buildWhatsAppUrl(shortCaption), "_blank", "noopener,noreferrer");
      info(
        copiedImage ? "Card Copiado + WhatsApp Aberto!" : "Card Baixado + WhatsApp Aberto!",
        copiedImage
          ? "No WhatsApp aberto, escolha o grupo/contato e pressione Ctrl+V para enviar a imagem do card junto."
          : "Anexe a imagem PNG baixada na conversa que acabou de abrir no WhatsApp."
      );
    } catch (err: any) {
      error("Erro ao enviar card", err.message || "Falha ao preparar imagem do card.");
    } finally {
      setIsSendingCard(false);
    }
  };

  const handleNotifyWinnerOnWhatsApp = (w: WinnerItem, idx: number) => {
    const key = w.id || w.drawId || `${w.winnerParticipant?.id || idx}`;
    const num = w.drawnNumber || w.winnerParticipant?.ticketNumber || idx + 1;
    const name = w.winnerParticipant?.name || w.drawnName || "Participante";
    const message = buildWinnerWhatsAppMessage({
      winnerName: name,
      ticketNumber: num,
      prizeName: w.prize?.name || "Prêmio",
      eventName,
      sponsorName: w.prize?.sponsor?.name,
    });

    window.open(buildWhatsAppUrl(message, w.winnerParticipant?.phone), "_blank", "noopener,noreferrer");
    setNotifiedWinnerKeys((prev) => ({ ...prev, [key]: true }));
  };

  const handleCopyWinnerMessage = (w: WinnerItem, idx: number) => {
    const num = w.drawnNumber || w.winnerParticipant?.ticketNumber || idx + 1;
    const name = w.winnerParticipant?.name || w.drawnName || "Participante";
    const message = buildWinnerWhatsAppMessage({
      winnerName: name,
      ticketNumber: num,
      prizeName: w.prize?.name || "Prêmio",
      eventName,
      sponsorName: w.prize?.sponsor?.name,
    });
    navigator.clipboard.writeText(message);
    success("Mensagem Copiada!", `Aviso individual para ${name} copiado para colar no WhatsApp.`);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Divulgar e Exportar Resultados do Evento"
      description={`Envie direto no WhatsApp em texto ou card visual, avise os ganhadores com telefone salvo ou baixe relatórios de "${eventName}".`}
      maxWidth="2xl"
    >
      <div className="space-y-5">
        {/* Tab Selector (2x2 grid on phones, 4 cols on desktop) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 rounded-2xl bg-slate-100 border border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab("whatsapp")}
            className={`flex items-center justify-center gap-1.5 py-2.5 sm:py-2 px-2.5 rounded-xl text-xs font-bold transition ${
              activeTab === "whatsapp"
                ? "bg-white text-emerald-700 shadow-sm border border-slate-200/80"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <MessageSquare className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="truncate">Texto WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("visual")}
            className={`flex items-center justify-center gap-1.5 py-2.5 sm:py-2 px-2.5 rounded-xl text-xs font-bold transition ${
              activeTab === "visual"
                ? "bg-white text-unifap-navy shadow-sm border border-slate-200/80"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Sparkles className="w-4 h-4 text-unifap-gold shrink-0" />
            <span className="truncate">Card (PNG)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("notify")}
            className={`flex items-center justify-center gap-1.5 py-2.5 sm:py-2 px-2.5 rounded-xl text-xs font-bold transition ${
              activeTab === "notify"
                ? "bg-white text-emerald-700 shadow-sm border border-slate-200/80"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <BellRing className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="truncate">Avisar ({notifySummary.totalWithPhone})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("exports")}
            className={`flex items-center justify-center gap-1.5 py-2.5 sm:py-2 px-2.5 rounded-xl text-xs font-bold transition ${
              activeTab === "exports"
                ? "bg-white text-unifap-navy shadow-sm border border-slate-200/80"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Download className="w-4 h-4 text-unifap-blue shrink-0" />
            <span className="truncate">Excel / PDF</span>
          </button>
        </div>

        {/* TAB 1: WhatsApp Text */}
        {activeTab === "whatsapp" && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Mensagem pronta com emojis e negritos para enviar no WhatsApp em 1 clique.</span>
              </div>
              <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                <Button
                  variant="primary"
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700 border-emerald-700/40 text-white"
                  onClick={openTextInWhatsApp}
                  leftIcon={<Send className="w-3.5 h-3.5" />}
                >
                  Enviar no WhatsApp
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="bg-white border-emerald-300 text-emerald-800 hover:bg-emerald-100"
                  onClick={copyToClipboard}
                  leftIcon={<Copy className="w-3.5 h-3.5" />}
                >
                  Copiar Texto
                </Button>
              </div>
            </div>

            <div className="relative">
              <textarea
                readOnly
                rows={11}
                value={whatsAppText}
                className="w-full p-4 rounded-2xl bg-slate-900 text-emerald-400 font-mono text-xs border border-slate-800 leading-relaxed focus:outline-none select-all"
              />
            </div>
          </div>
        )}

        {/* TAB 2: Visual Card */}
        {activeTab === "visual" && (
          <div className="space-y-4">
            {/* Visual Preview Card */}
            <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-unifap-dark via-unifap-navy to-slate-950 text-white border-2 border-unifap-gold/60 shadow-xl text-center space-y-4">
              <div>
                <div className="text-[10px] uppercase font-bold tracking-widest text-unifap-gold mb-1">
                  Centro Universitário Paraíso — UniFAP
                </div>
                <h3 className="text-base sm:text-lg font-black text-white flex items-center justify-center gap-2">
                  <Trophy className="w-5 h-5 text-unifap-gold shrink-0" />
                  <span>Resultado Oficial dos Sorteados</span>
                </h3>
                <div className="text-xs font-semibold text-blue-200 mt-0.5">{eventName}</div>
              </div>

              <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                {winners.length === 0 ? (
                  <div className="p-4 text-xs text-slate-400">Nenhum sorteio registrado ainda.</div>
                ) : (
                  winners.map((w, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl bg-white/10 border border-white/10 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 text-left min-w-0">
                        <span className="font-mono font-black text-slate-950 bg-unifap-gold px-2 py-0.5 rounded-md text-[11px] shrink-0">
                          #{padNumber(w.drawnNumber || w.winnerParticipant?.ticketNumber || idx + 1, 3)}
                        </span>
                        <span className="font-bold text-white truncate">
                          {w.winnerParticipant?.name || w.drawnName}
                        </span>
                      </div>
                      <div className="text-amber-300 font-semibold text-[11px] truncate max-w-full sm:max-w-[45%]">
                        🎁 {w.prize?.name}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="pt-2 border-t border-white/10 text-[11px] text-blue-200/80">
                ✨ Parabéns aos contemplados!
              </div>
            </div>

            <div className="space-y-2.5">
              <Button
                variant="primary"
                size="lg"
                className="w-full font-black text-sm bg-emerald-600 hover:bg-emerald-700 border-emerald-700/50 text-white shadow-lg shadow-emerald-600/20"
                onClick={sendCardToWhatsApp}
                isLoading={isSendingCard}
                leftIcon={<Send className="w-4 h-4" />}
              >
                Enviar Card Direto no WhatsApp
              </Button>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <Button
                  variant="gold"
                  size="md"
                  className="w-full font-bold text-xs shadow-md shadow-amber-500/15"
                  onClick={downloadCardImage}
                  isLoading={isGeneratingImage}
                  leftIcon={<Download className="w-4 h-4" />}
                >
                  Baixar Card (PNG)
                </Button>
                <Button
                  variant="outline"
                  size="md"
                  className="w-full font-bold text-xs"
                  onClick={copyCardImage}
                  isLoading={isGeneratingImage}
                  leftIcon={<Copy className="w-4 h-4" />}
                >
                  Copiar Imagem (Ctrl+V)
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: Notify Individual Winners on WhatsApp */}
        {activeTab === "notify" && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-blue-50/80 border border-blue-200 text-xs text-unifap-navy flex items-start gap-2.5 leading-relaxed">
              <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <strong>Aviso direto para o WhatsApp do ganhador:</strong> identificamos automaticamente os ganhadores com telefone salvo na inscrição (<strong>{notifySummary.mobileCount}</strong> celular(es) com WhatsApp provável). Clique para abrir a conversa já com os parabéns e o prêmio preenchidos.
              </div>
            </div>

            {winners.length === 0 ? (
              <div className="p-8 rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-400">
                Nenhum ganhador sorteado neste evento ainda.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white max-h-80 overflow-y-auto">
                {winners.map((w, idx) => {
                  const key = w.id || w.drawId || `${w.winnerParticipant?.id || idx}`;
                  const num = w.drawnNumber || w.winnerParticipant?.ticketNumber || idx + 1;
                  const name = w.winnerParticipant?.name || w.drawnName || "Participante";
                  const phone = w.winnerParticipant?.phone;
                  const waNormalized = formatWhatsAppPhone(phone);
                  const isMobileWa = isWhatsAppMobileNumber(phone);
                  const wasNotified = Boolean(notifiedWinnerKeys[key]);

                  return (
                    <div
                      key={key}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="px-2.5 py-1 rounded-xl bg-unifap-navy text-unifap-gold font-mono font-black text-xs shrink-0">
                          #{padNumber(num, 3)}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="text-xs font-bold text-slate-900 truncate">{name}</div>
                          <div className="text-[11px] text-slate-600 truncate">
                            🎁 {w.prize?.name || "Prêmio"}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isMobileWa ? (
                              <Badge variant="success" className="text-[10px]">
                                <Phone className="w-3 h-3 mr-1" />
                                WhatsApp: {formatPhone(phone)}
                              </Badge>
                            ) : waNormalized ? (
                              <Badge variant="gold" className="text-[10px]">
                                <Phone className="w-3 h-3 mr-1" />
                                Fixo / Outro: {formatPhone(phone)}
                              </Badge>
                            ) : (
                              <Badge variant="default" className="text-[10px] text-slate-500">
                                Sem WhatsApp cadastrado
                              </Badge>
                            )}
                            {wasNotified && (
                              <Badge variant="primary" className="text-[10px]">
                                ✓ Aberto no Zap
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        {waNormalized ? (
                          <Button
                            type="button"
                            variant={isMobileWa ? "primary" : "outline"}
                            size="sm"
                            className={
                              isMobileWa
                                ? "bg-emerald-600 hover:bg-emerald-700 border-emerald-700/40 text-white"
                                : "border-amber-300 text-amber-800 hover:bg-amber-50"
                            }
                            onClick={() => handleNotifyWinnerOnWhatsApp(w, idx)}
                            leftIcon={<MessageCircle className="w-3.5 h-3.5" />}
                          >
                            {isMobileWa ? "Avisar no WhatsApp" : "Tentar WhatsApp"}
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleCopyWinnerMessage(w, idx)}
                            leftIcon={<Copy className="w-3.5 h-3.5" />}
                          >
                            Copiar Aviso
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: File Exports */}
        {activeTab === "exports" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <a
              href={eventId ? `/api/events/${eventId}/export?format=xlsx` : `/api/results/export?format=xlsx`}
              download
              className="p-5 rounded-2xl bg-slate-50 hover:bg-slate-100 border border-slate-200 transition flex flex-col items-center text-center space-y-3 group"
            >
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center group-hover:scale-110 transition-transform">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <div>
                <div className="font-bold text-sm text-slate-800">Planilha Excel (.xlsx)</div>
                <div className="text-xs text-slate-500 mt-0.5">Tabela estruturada com bilhetes, nomes, CPFs e prêmios.</div>
              </div>
              <span className="text-xs font-bold text-emerald-700 underline">Baixar Planilha</span>
            </a>

            <a
              href={eventId ? `/api/events/${eventId}/export?format=html` : `/api/results/export?format=html`}
              target="_blank"
              rel="noreferrer"
              className="p-5 rounded-2xl bg-slate-50 hover:bg-slate-100 border border-slate-200 transition flex flex-col items-center text-center space-y-3 group"
            >
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-unifap-navy border border-blue-200 flex items-center justify-center group-hover:scale-110 transition-transform">
                <Printer className="w-6 h-6" />
              </div>
              <div>
                <div className="font-bold text-sm text-slate-800">Ata de Resultados (PDF)</div>
                <div className="text-xs text-slate-500 mt-0.5">Documento institucional para impressão ou arquivamento.</div>
              </div>
              <span className="text-xs font-bold text-unifap-navy underline">Abrir / Imprimir PDF</span>
            </a>
          </div>
        )}
      </div>
    </Modal>
  );
}
