"use client";

import React from "react";
import { useSession } from "next-auth/react";
import { Menu, Shield } from "lucide-react";

export interface AdminHeaderProps {
  onOpenMenu?: () => void;
}

export function AdminHeader({ onOpenMenu }: AdminHeaderProps = {}) {
  const { data: session } = useSession();

  return (
    <header className="h-14 sm:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-3.5 sm:px-6 lg:pl-10 lg:pr-8 flex items-center justify-between gap-2 shrink-0 shadow-sm sticky top-0 lg:static z-20 lg:z-10">
      <div className="flex items-center gap-2.5 min-w-0">
        {onOpenMenu && (
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Abrir menu"
            className="lg:hidden min-w-[44px] min-h-[44px] -ml-1.5 rounded-xl flex items-center justify-center text-unifap-navy hover:bg-slate-100 active:scale-95 transition shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        <div className="flex items-center gap-2 min-w-0 lg:hidden">
          <span className="text-sm font-extrabold text-unifap-navy tracking-tight truncate">
            UniFAP Sorteios
          </span>
          <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
        </div>

        <div className="hidden lg:flex items-center gap-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Centro Universitário Paraíso — UniFAP
          </span>
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500" />
          <span className="text-xs font-medium text-emerald-600">Sistema Conectado</span>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-4 shrink-0">
        {session?.user && (
          <div className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px] sm:text-xs font-semibold text-slate-700">
            <Shield className="w-3.5 h-3.5 text-unifap-navy shrink-0" />
            <span>
              <span className="hidden sm:inline">Perfil: </span>
              {session.user.role}
            </span>
          </div>
        )}
      </div>
    </header>
  );
}
