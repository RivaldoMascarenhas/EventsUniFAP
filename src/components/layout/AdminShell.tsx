"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Zap,
  CalendarDays,
  UserCheck,
  History,
  Menu,
  LayoutDashboard,
} from "lucide-react";
import { AdminSidebar } from "@/components/layout/AdminSidebar";
import { AdminHeader } from "@/components/layout/AdminHeader";
import { cn } from "@/lib/utils";

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const isPresenter = session?.user?.role === "PRESENTER";
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Close mobile drawer automatically on route navigation
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [pathname]);

  // Close drawer with Escape and lock background scrolling while open
  useEffect(() => {
    if (!isMobileMenuOpen) return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsMobileMenuOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKey);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [isMobileMenuOpen]);

  const bottomItems = isPresenter
    ? [
        { label: "Painel", href: "/admin/dashboard", icon: LayoutDashboard },
        { label: "Eventos", href: "/admin/events", icon: CalendarDays },
        { label: "Resultados", href: "/admin/results", icon: History },
      ]
    : [
        { label: "Sorteio", href: "/admin/quick-draw", icon: Zap },
        { label: "Eventos", href: "/admin/events", icon: CalendarDays },
        { label: "Perfis", href: "/admin/participants", icon: UserCheck },
        { label: "Resultados", href: "/admin/results", icon: History },
      ];

  return (
    <div className="min-h-[100dvh] lg:h-[100dvh] flex flex-col lg:flex-row lg:overflow-hidden bg-slate-50 text-slate-900 overflow-x-hidden">
      {/* Desktop Permanent Sidebar */}
      <AdminSidebar />

      {/* Mobile Slide-Over Navigation Drawer */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileMenuOpen(false)}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
              aria-hidden="true"
            />
            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 34 }}
              className="relative z-10 w-[min(85vw,300px)] h-[100dvh] shadow-2xl"
              role="dialog"
              aria-modal="true"
              aria-label="Menu de navegação"
            >
              <AdminSidebar mobile onClose={() => setIsMobileMenuOpen(false)} />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:h-[100dvh] lg:overflow-hidden">
        <AdminHeader onOpenMenu={() => setIsMobileMenuOpen(true)} />

        <main className="flex-1 px-3.5 py-4 pb-24 sm:px-6 sm:py-6 lg:p-8 lg:pb-8 max-w-7xl w-full mx-auto lg:overflow-y-auto min-w-0">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Thumb-Zone Navigation */}
      <nav
        aria-label="Navegação rápida móvel"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_20px_rgba(15,23,42,0.08)] pb-[env(safe-area-inset-bottom)] no-print"
      >
        <div
          className={cn(
            "grid items-stretch",
            isPresenter ? "grid-cols-4" : "grid-cols-5"
          )}
        >
          {bottomItems.map((item) => {
            const isActive =
              pathname === item.href ||
              (item.href !== "/admin/dashboard" && pathname.startsWith(item.href));
            const Icon = item.icon;

            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "relative flex flex-col items-center justify-center gap-1 min-h-[58px] py-1.5 px-1 text-[10px] font-bold transition active:bg-slate-100/80",
                  isActive ? "text-unifap-navy" : "text-slate-500 hover:text-slate-800"
                )}
              >
                {isActive && (
                  <span className="absolute top-0 inset-x-4 h-[3px] rounded-b-full bg-unifap-gold" />
                )}
                <Icon
                  className={cn(
                    "w-5 h-5 shrink-0",
                    isActive ? "text-unifap-gold" : "text-slate-400"
                  )}
                />
                <span className="truncate max-w-full leading-none">{item.label}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center gap-1 min-h-[58px] py-1.5 px-1 text-[10px] font-bold text-slate-500 hover:text-slate-800 active:bg-slate-100/80 transition"
          >
            <Menu className="w-5 h-5 shrink-0 text-slate-400" />
            <span className="leading-none">Menu</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
