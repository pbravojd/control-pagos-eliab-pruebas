import React from 'react';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  CreditCard,
  ClipboardCheck,
  ShieldCheck,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  PlusCircle,
  Users,
} from 'lucide-react';
import { ChristianWatermark } from './ChristianWatermark';
import { OfficialBadge } from './OfficialBadge';
import { PWAInstallButton } from './PWAInstallButton';
import { ROLE_LABELS, canAccessView } from '../lib/roles';
import type { AppView, UserRole } from '../types';

interface SidebarLayoutProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  userEmail: string | null;
  userRole: UserRole | null;
  isPreviewMode: boolean;
  onSignOut: () => void;
  onOpenGuide: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: {
  id: AppView;
  label: string;
  mobileLabel: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Panel principal', mobileLabel: 'Inicio', icon: LayoutDashboard },
  { id: 'register-payment', label: 'Registrar pago', mobileLabel: 'Cobrar', icon: PlusCircle },
  { id: 'students', label: 'Registro de alumnos', mobileLabel: 'Alumnos', icon: Users },
  { id: 'payments', label: 'Consulta de pagos', mobileLabel: 'Pagos', icon: CreditCard },
  { id: 'pending', label: 'Alumnos pendientes', mobileLabel: 'Faltan', icon: AlertCircle },
  { id: 'reports', label: 'Reportes', mobileLabel: 'Reportes', icon: BarChart3 },
  { id: 'attendance', label: 'Asistencias', mobileLabel: 'Asist.', icon: ClipboardCheck },
  { id: 'conduct', label: 'Conducta', mobileLabel: 'Conducta', icon: ShieldCheck },
  { id: 'grades', label: 'Calificaciones', mobileLabel: 'Notas', icon: GraduationCap },
  { id: 'course-assignments', label: 'Cursos y docentes', mobileLabel: 'Cursos', icon: BookOpen },
  { id: 'parent-access', label: 'Acceso de familias', mobileLabel: 'Familias', icon: Users },
];

export const SidebarLayout: React.FC<SidebarLayoutProps> = ({
  currentView,
  onNavigate,
  userEmail,
  userRole,
  isPreviewMode,
  onSignOut,
  onOpenGuide,
  children,
}) => {
  const visibleNavItems = NAV_ITEMS.filter((item) => canAccessView(userRole, item.id));

  return (
    <div className="relative min-h-screen bg-[#F5F7FA] text-slate-900">
      <ChristianWatermark variant="workspace" />

      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-20 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white">
        <div className="flex items-center gap-3 border-b border-slate-200 bg-gradient-to-b from-[#F8FBFE] to-white px-4 py-4">
          <OfficialBadge size="sm" />
          <div className="min-w-0">
            <p className="truncate text-base font-bold tracking-tight text-[#003B82]">
              I.E.P. ELIAB
            </p>
            <p className="truncate text-xs font-medium text-[#007A94]">
              Control de Pagos
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1.5 px-3 py-5" aria-label="Navegación principal">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = currentView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left text-sm font-semibold transition-colors min-h-[46px] ${
                  active
                    ? 'bg-[#CCFBF1] text-[#0F766E] shadow-sm'
                    : 'bg-white text-slate-700 hover:text-[#0F766E]'
                }`}
              >
                <Icon
                  className={`h-5 w-5 shrink-0 ${active ? 'text-[#0F766E]' : 'text-[#0D9488]'}`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-slate-200 p-4">
          <div className="flex flex-col gap-2">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onOpenGuide}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 min-h-[42px]"
            >
              <BookOpen className="h-4 w-4 text-[#007A94]" />
              <span>{isPreviewMode ? 'Conectar Supabase' : 'Guía de Supabase'}</span>
            </button>
          </div>

          {userEmail && (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-800">{userEmail}</p>
                <p className="text-[11px] text-slate-500">{userRole ? ROLE_LABELS[userRole] : 'Acceso no habilitado'}</p>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50"
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
              >
                <LogOut className="h-4 w-4" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Compact Header */}
      <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-md lg:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <OfficialBadge size="xs" />
          <span className="truncate text-base font-bold tracking-tight text-[#003B82]">
            I.E.P. ELIAB
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onOpenGuide}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700"
            aria-label="Guía Supabase"
            title="Guía Supabase"
          >
            <BookOpen className="h-4 w-4 text-[#007A94]" />
          </button>
          {userEmail && (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 text-xs font-semibold text-red-700"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
            >
              <LogOut className="h-4 w-4" />
              <span>Salir</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 pb-24 lg:pb-10 lg:pl-64">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</div>
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navegación móvil"
        className="no-print fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-flow-col auto-cols-fr items-center border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden"
      >
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const active = currentView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`flex h-full flex-col items-center justify-center gap-0.5 rounded-lg px-1 transition-colors ${
                active ? 'bg-[#CCFBF1] text-[#0F766E]' : 'bg-white text-slate-500'
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? 'text-[#0F766E]' : ''}`} />
              <span className="text-[10px] font-semibold leading-none tracking-tight">
                {item.mobileLabel}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
