"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { EmptyState, LoadingState } from "@/components/layout/EmptyState";
import { useToast } from "@/components/ui/ToastProvider";
import {
  UserCheck,
  Plus,
  Search,
  Edit2,
  Trash2,
  RefreshCw,
  Mail,
  Phone,
  AlertTriangle,
  Users,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { maskCPF, formatPhone, formatDateTime } from "@/lib/utils";

interface ProfileItem {
  id: string;
  name: string;
  cpf?: string | null;
  registration?: string | null;
  email?: string | null;
  phone?: string | null;
  category?: string | null;
  createdAt: string;
  updatedAt: string;
}

const EMPTY_FORM = {
  name: "",
  cpf: "",
  registration: "",
  category: "",
  email: "",
  phone: "",
};

export default function ParticipantProfilesPage() {
  const { data: session } = useSession();
  const isAdmin = session?.user?.role === "ADMIN";
  const { success, error } = useToast();

  const [profiles, setProfiles] = useState<ProfileItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<ProfileItem | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);

  const [profileToDelete, setProfileToDelete] = useState<ProfileItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchProfiles = useCallback(
    async (targetPage = page, targetSearch = search, silent = false) => {
      try {
        if (!silent) setIsLoading(true);
        const query = new URLSearchParams({
          page: String(targetPage),
          limit: "50",
        });
        if (targetSearch.trim()) {
          query.set("search", targetSearch.trim());
        }

        const res = await fetch(`/api/participants/profiles?${query.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Erro ao carregar perfis.");

        setProfiles(data.items || []);
        setTotal(data.total ?? 0);
        setPage(data.page ?? 1);
        setTotalPages(data.totalPages ?? 1);
      } catch (err: any) {
        if (!silent) error("Erro", err.message);
      } finally {
        if (!silent) setIsLoading(false);
      }
    },
    [page, search, error]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchProfiles(page, search);
    }, 150);
    return () => clearTimeout(timer);
  }, [page, search, fetchProfiles]);

  const openCreateModal = () => {
    setEditingProfile(null);
    setForm(EMPTY_FORM);
    setIsModalOpen(true);
  };

  const openEditModal = (p: ProfileItem) => {
    setEditingProfile(p);
    setForm({
      name: p.name || "",
      cpf: p.cpf || "",
      registration: p.registration || "",
      category: p.category || "",
      email: p.email || "",
      phone: p.phone || "",
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 3) {
      error("Atenção", "O nome deve ter no mínimo 3 caracteres.");
      return;
    }
    if (!form.cpf.trim() && !form.registration.trim()) {
      error("Atenção", "Informe pelo menos o CPF ou a Matrícula do participante.");
      return;
    }

    try {
      setIsSaving(true);
      const url = editingProfile
        ? `/api/participants/profiles/${editingProfile.id}`
        : "/api/participants/profiles";
      const method = editingProfile ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao salvar perfil.");

      success(
        editingProfile ? "Perfil Atualizado!" : "Perfil Cadastrado!",
        `${data.name} está salvo na base permanente.`
      );
      setIsModalOpen(false);
      setEditingProfile(null);
      setForm(EMPTY_FORM);
      await fetchProfiles(editingProfile ? page : 1, search, true);
    } catch (err: any) {
      error("Erro ao salvar", err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!profileToDelete) return;
    try {
      setIsDeleting(true);
      const res = await fetch(`/api/participants/profiles/${profileToDelete.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao excluir perfil.");

      success("Perfil Excluído", `${profileToDelete.name} foi removido dos perfis salvos.`);
      setProfileToDelete(null);
      await fetchProfiles(page, search, true);
    } catch (err: any) {
      error("Erro ao excluir", err.message);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: "Sorteio Rápido", href: "/admin/quick-draw" },
          { label: "Perfis Salvos" },
        ]}
        title="Perfis de Participantes"
        subtitle="Base permanente de participantes para check-in em 1 passo pelo CPF nos eventos via QR Code."
        actions={
          <Button
            variant="primary"
            size="sm"
            onClick={openCreateModal}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            + Novo Participante
          </Button>
        }
      />

      {/* Search & Summary Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
        <div className="w-full sm:w-96">
          <Input
            placeholder="Buscar por nome, CPF, matrícula, e-mail ou categoria..."
            leftIcon={<Search className="w-4 h-4" />}
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
          />
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
          <Badge variant="navy" className="py-1.5 px-3">
            <Users className="w-3.5 h-3.5 text-unifap-gold" />
            <span>
              {total} {total === 1 ? "perfil salvo" : "perfis salvos"}
            </span>
          </Badge>

          <button
            type="button"
            onClick={() => fetchProfiles(page, search, false)}
            className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 hover:text-unifap-navy transition"
            title="Atualizar lista"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Table / Empty State */}
      {isLoading && profiles.length === 0 ? (
        <LoadingState message="Carregando perfis permanentes de participantes..." />
      ) : profiles.length === 0 ? (
        <EmptyState
          icon={UserCheck}
          title={search ? "Nenhum perfil encontrado" : "Nenhum perfil cadastrado ainda"}
          description={
            search
              ? "Tente buscar com outro nome, CPF ou matrícula."
              : "Assim que os participantes se inscreverem pelo QR Code ou forem cadastrados aqui, seus perfis ficarão salvos para próximos eventos."
          }
          action={
            !search ? (
              <Button variant="primary" onClick={openCreateModal} leftIcon={<Plus className="w-4 h-4" />}>
                Cadastrar Primeiro Participante
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden border border-slate-200 shadow-sm">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3.5 px-5">Nome & Categoria</th>
                    <th className="py-3.5 px-4">CPF</th>
                    <th className="py-3.5 px-4">Matrícula</th>
                    <th className="py-3.5 px-4">Contato</th>
                    <th className="py-3.5 px-4">Atualizado em</th>
                    <th className="py-3.5 px-5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {profiles.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-3.5 px-5">
                        <div className="font-bold text-slate-900">{p.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {p.category || "Sem categoria"}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {maskCPF(p.cpf)}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {p.registration || "-"}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 space-y-0.5">
                        {p.email && (
                          <div className="flex items-center gap-1.5 truncate max-w-[220px]">
                            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{p.email}</span>
                          </div>
                        )}
                        {p.phone && (
                          <div className="flex items-center gap-1.5 whitespace-nowrap">
                            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{formatPhone(p.phone)}</span>
                          </div>
                        )}
                        {!p.email && !p.phone && <span className="text-slate-400">-</span>}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                        {formatDateTime(p.updatedAt)}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 hover:text-unifap-navy transition"
                            title="Editar perfil"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>

                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setProfileToDelete(p)}
                              className="p-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 transition"
                              title="Excluir perfil permanente"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between text-xs text-slate-600">
                <span>
                  Página <strong>{page}</strong> de <strong>{totalPages}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                    leftIcon={<ChevronLeft className="w-3.5 h-3.5" />}
                  >
                    Anterior
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                    rightIcon={<ChevronRight className="w-3.5 h-3.5" />}
                  >
                    Próxima
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Modal: Create / Edit Profile */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => !isSaving && setIsModalOpen(false)}
        title={editingProfile ? "Editar Perfil Permanente" : "Cadastrar Novo Participante"}
        description="Dados salvos aqui permitem que a pessoa faça check-in nos próximos eventos apenas informando CPF ou Matrícula."
        maxWidth="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <Label required>Nome Completo</Label>
            <Input
              placeholder="Nome completo do participante"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>CPF</Label>
              <Input
                placeholder="000.000.000-00"
                value={form.cpf}
                onChange={(e) => setForm({ ...form, cpf: e.target.value })}
              />
            </div>
            <div>
              <Label>Matrícula</Label>
              <Input
                placeholder="Ex: 202600123"
                value={form.registration}
                onChange={(e) => setForm({ ...form, registration: e.target.value })}
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-500 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
            Informe pelo menos o <strong>CPF</strong> ou a <strong>Matrícula</strong> para habilitar o check-in rápido no QR Code.
          </p>

          <div>
            <Label>Categoria / Curso / Setor</Label>
            <Input
              placeholder="Ex: Aluno de Graduação, Professor, Convidado..."
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>E-mail (Opcional)</Label>
              <Input
                type="email"
                placeholder="email@unifapce.edu.br"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div>
              <Label>Telefone / WhatsApp (Opcional)</Label>
              <Input
                placeholder="(88) 99999-9999"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsModalOpen(false)}
              disabled={isSaving}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary" isLoading={isSaving}>
              {editingProfile ? "Salvar Alterações" : "Cadastrar Perfil"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Delete Confirmation */}
      <Modal
        isOpen={!!profileToDelete}
        onClose={() => !isDeleting && setProfileToDelete(null)}
        title="Excluir Perfil Permanente?"
        description="Remove apenas o perfil salvo para futuros check-ins."
        maxWidth="md"
      >
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="text-xs text-rose-900 leading-relaxed">
              Você está prestes a excluir o perfil permanente de{" "}
              <strong className="font-bold">{profileToDelete?.name}</strong>. O histórico de sorteios e ganhadores em eventos já realizados permanece intacto para auditoria.
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setProfileToDelete(null)}
              disabled={isDeleting}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="danger"
              isLoading={isDeleting}
              onClick={handleConfirmDelete}
              leftIcon={<Trash2 className="w-4 h-4" />}
            >
              Sim, Excluir Perfil
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
