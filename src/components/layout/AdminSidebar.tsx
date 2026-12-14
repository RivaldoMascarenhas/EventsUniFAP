"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import {
  LayoutDashboard,
  CalendarDays,
  Gift,
  Building2,
  Trophy,
  History,
  ShieldCheck,
  Users,
  LogOut,
  Loader2,
  ExternalLink,
  Zap,
  UserCheck,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import Image from "next/image";

import { BrandLogo } from "@/components/branding/BrandLogo";

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  adminOnly?: boolean;
  hideForPresenter?: boolean;
}

const navItems: NavItem[] = [
  { label: "Sorteio Rápido", href: "/admin/quick-draw", icon: Zap, hideForPresenter: true },
  { label: "Dashboard", href: "/admin/dashboard", icon: LayoutDashboard },
  { label: "Eventos", href: "/admin/events", icon: CalendarDays },
  { label: "Perfis Salvos", href: "/admin/participants", icon: UserCheck, hideForPresenter: true },
  { label: "Patrocinadores", href: "/admin/sponsors", icon: Building2 },
  { label: "Resultados & Histórico", href: "/admin/results", icon: History },
  { label: "Usuários & Equipe", href: "/admin/users", icon: Users, adminOnly: true },
  { label: "Trilha de Auditoria", href: "/admin/audit", icon: ShieldCheck, adminOnly: true },
];

export interface AdminSidebarProps {
  mobile?: boolean;
  onClose?: () => void;
}

export function AdminSidebar({ mobile = false, onClose }: AdminSidebarProps = {}) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const isAdmin = session?.user?.role === "ADMIN";
  const isPresenter = session?.user?.role === "PRESENTER";

  const [isLoggingOut, setIsLoggingOut] = React.useState(false);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await signOut({ redirect: false });
    } catch (err) {
      console.error("Erro ao encerrar sessão:", err);
    } finally {
      window.location.href = "/login";
    }
  };

  return (
    <aside
      className={cn(
        "bg-unifap-navy text-white flex-col shrink-0 border-r border-unifap-blue/40 select-none shadow-xl",
        mobile
          ? "flex w-full h-full"
          : "hidden lg:flex w-64 h-screen sticky top-0 z-30"
      )}
    >
      {/* Brand Header */}
      <div className="p-4 sm:p-5 border-b border-white/10 flex flex-col gap-2 shrink-0">
        <div className="flex items-start justify-between gap-2 min-w-0">
          <Link
            href={isPresenter ? "/admin/dashboard" : "/admin/quick-draw"}
            onClick={() => onClose?.()}
            className={cn(
              "flex flex-col gap-2 group transition opacity-95 hover:opacity-100 flex-1",
              mobile && "min-w-0"
            )}
          >
            <div className={cn("flex items-center justify-between gap-2", mobile && "w-full min-w-0")}>
              <BrandLogo
                variant="white"
                width={mobile ? 158 : 170}
                height={mobile ? 39 : 42}
                priority
                className={mobile ? "min-w-0 shrink justify-start" : "h-7 w-auto shrink-0"}
                imgClassName={mobile ? "h-7 w-auto max-w-full object-contain" : "h-11 w-auto object-contain"}
              />
              <span className="text-[10px] uppercase font-black tracking-wider px-2 py-0.5 rounded-full bg-unifap-gold text-slate-950 shadow-sm whitespace-nowrap shrink-0 relative z-30">
                Sorteios
              </span>
            </div>
            <div className="text-[11px] text-blue-200/80 font-medium tracking-wide text-left sm:text-center">
              Painel Institucional de Gestão
            </div>
          </Link>

          {mobile && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar menu"
              className="min-w-[44px] min-h-[44px] -mt-1 -mr-1 rounded-xl flex items-center justify-center text-blue-200 hover:text-white hover:bg-white/10 transition shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 p-3.5 sm:p-4 space-y-1 overflow-y-auto overscroll-contain">
        <div className="text-[10px] uppercase font-bold text-blue-300/60 px-3 mb-2 tracking-wider">
          Menu Principal
        </div>
        {navItems.map((item) => {
          if (item.adminOnly && !isAdmin) return null;
          if (item.hideForPresenter && isPresenter) return null;
          const isActive = pathname === item.href || (item.href !== "/admin/dashboard" && pathname.startsWith(item.href));
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => onClose?.()}
              className={cn(
                "flex items-center gap-3 px-3.5 rounded-xl text-sm font-medium transition-all duration-150 group",
                mobile ? "py-3 min-h-[46px]" : "py-2.5",
                isActive
                  ? "bg-unifap-gold text-unifap-dark font-bold shadow-md shadow-amber-500/20"
                  : "text-blue-100 hover:bg-white/10 hover:text-white"
              )}
            >
              <Icon
                className={cn(
                  "w-4 h-4 transition-transform group-hover:scale-110 shrink-0",
                  isActive ? "text-unifap-dark" : "text-blue-300"
                )}
              />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* User Session & Logout */}
      <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:pb-4 border-t border-unifap-blue/40 bg-unifap-dark/50 shrink-0 mt-auto">
        <div className="flex items-center gap-3 mb-3 px-2">
          <div className="w-8 h-8 rounded-full bg-unifap-gold/20 border border-unifap-gold/50 flex items-center justify-center text-unifap-gold text-xs font-bold shrink-0">
            {session?.user?.name ? session.user.name.charAt(0).toUpperCase() : "U"}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-white truncate">{session?.user?.name || "Usuário UniFAP"}</p>
            <p className="text-[10px] text-amber-400 font-semibold uppercase">{session?.user?.role || "OPERATOR"}</p>
          </div>
        </div>

        <button
          onClick={handleLogout}
          disabled={isLoggingOut}
          className={cn(
            "w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200 border group",
            isLoggingOut
              ? "bg-rose-950/70 text-rose-200 border-rose-800/80 cursor-wait shadow-inner"
              : "text-rose-300 bg-rose-950/20 hover:bg-rose-950/60 hover:text-rose-100 border-rose-900/40 hover:border-rose-800/80 active:scale-[0.98]"
          )}
        >
          {isLoggingOut ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-300 shrink-0" />
          ) : (
            <LogOut className="w-3.5 h-3.5 text-rose-400 group-hover:text-rose-200 transition-transform duration-200 group-hover:translate-x-0.5 shrink-0" />
          )}
          <span>{isLoggingOut ? "Encerrando sessão..." : "Encerrar Sessão"}</span>
        </button>
      </div>
    </aside>
  );
}
