import React, { useState } from 'react';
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
  UserRound,
  ContactRound,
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
  { id: 'students', label: 'Registro de alumnos', mobileLabel: 'Registrar', icon: Users },
  { id: 'student-directory', label: 'Directorio de alumnos', mobileLabel: 'Directorio', icon: GraduationCap },
  { id: 'payments', label: 'Consulta de pagos', mobileLabel: 'Pagos', icon: CreditCard },
  { id: 'pending', label: 'Alumnos pendientes', mobileLabel: 'Faltan', icon: AlertCircle },
  { id: 'reports', label: 'Reportes', mobileLabel: 'Reportes', icon: BarChart3 },
  { id: 'attendance', label: 'Asistencias', mobileLabel: 'Asist.', icon: ClipboardCheck },
  { id: 'conduct', label: 'Conducta', mobileLabel: 'Conducta', icon: ShieldCheck },
  { id: 'grades', label: 'Calificaciones', mobileLabel: 'Notas', icon: GraduationCap },
  { id: 'course-assignments', label: 'Cursos y docentes', mobileLabel: 'Cursos', icon: BookOpen },
  { id: 'parent-access', label: 'Acceso de familias', mobileLabel: 'Familias', icon: Users },
  { id: 'teacher-profile', label: 'Mi perfil', mobileLabel: 'Perfil', icon: UserRound },
  { id: 'parent-teachers', label: 'Mis docentes', mobileLabel: 'Docentes', icon: ContactRound },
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
  const visibleNavItems = NAV_ITEMS.filter((item) => canAccessView(userRole, item.id) && !(userRole === 'administrador' && ['register-payment', 'students', 'student-directory', 'pending', 'reports'].includes(item.id)));
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const primaryMobileIds: AppView[] = userRole === 'docente' ? ['dashboard', 'attendance', 'grades', 'conduct'] : userRole === 'padre_de_familia' ? ['dashboard', 'payments', 'attendance', 'parent-teachers'] : ['dashboard', 'payments', 'attendance'];
  const primaryMobileItems = visibleNavItems.filter((item) => primaryMobileIds.includes(item.id));
  const secondaryMobileItems = visibleNavItems.filter((item) => !primaryMobileIds.includes(item.id));
  const managementIds: AppView[] = ['students', 'student-directory', 'attendance', 'grades', 'conduct', 'course-assignments', 'teacher-profile'];
  const financeIds: AppView[] = ['register-payment', 'payments', 'pending', 'reports', 'parent-access', 'parent-teachers'];
  const managementItems = visibleNavItems.filter((item) => managementIds.includes(item.id));
  const financeItems = visibleNavItems.filter((item) => financeIds.includes(item.id));
  const renderNavItem = (item: typeof NAV_ITEMS[number]) => {
    const Icon = item.icon;
    const active = currentView === item.id;
    return <button key={item.id} type="button" onClick={() => { onNavigate(item.id); setMobileMoreOpen(false); }} className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold transition-colors min-h-[44px] ${active ? 'bg-[#CCFBF1] text-[#0F766E] shadow-sm' : 'bg-white text-slate-700 hover:bg-slate-50 hover:text-[#0F766E]'}`}><Icon className={`h-5 w-5 shrink-0 ${active ? 'text-[#0F766E]' : 'text-[#0D9488]'}`} /><span className="truncate">{item.label}</span></button>;
  };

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
              Gestión Escolar
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-5" aria-label="Navegación principal">
          {visibleNavItems.some((item) => item.id === 'dashboard') && <section className="space-y-1.5"><p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">Principal</p>{visibleNavItems.filter((item) => item.id === 'dashboard').map(renderNavItem)}</section>}
          {userRole === 'padre_de_familia' ? <section className="space-y-1.5"><p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">Mi familia</p>{visibleNavItems.filter((item) => item.id !== 'dashboard').map(renderNavItem)}</section> : managementItems.length > 0 && <section className="space-y-1.5"><p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">{userRole === 'docente' ? 'Mi trabajo' : 'Gestión académica'}</p>{managementItems.map(renderNavItem)}</section>}
          {userRole !== 'padre_de_familia' && financeItems.length > 0 && <section className="space-y-1.5"><p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">Pagos y administración</p>{financeItems.map(renderNavItem)}</section>}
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

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-800">
                {userEmail || (userRole ? ROLE_LABELS[userRole] : 'Usuario')}
              </p>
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
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 pb-24 lg:pb-10 lg:pl-64">
        <div className={`mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8 ${['register-payment', 'students', 'student-directory', 'payments', 'pending', 'reports', 'attendance', 'grades'].includes(currentView) ? 'eliab-modern-ui' : ''}`}>{children}</div>
      </main>

      {/* Mobile Bottom Navigation Bar */}
      {mobileMoreOpen && <div className="no-print fixed inset-x-3 bottom-[4.5rem] z-50 max-h-[65vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-xl lg:hidden"><div className="mb-2 flex items-center justify-between px-2"><p className="text-xs font-bold uppercase tracking-wider text-slate-400">Más opciones</p><button type="button" onClick={() => setMobileMoreOpen(false)} className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-500">Cerrar</button></div><div className="space-y-1">{secondaryMobileItems.map(renderNavItem)}</div></div>}
      <nav aria-label="Navegación móvil" className="no-print fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-4 items-center border-t border-slate-200 bg-white/95 px-2 backdrop-blur-md lg:hidden">
        {primaryMobileItems.map((item) => { const Icon = item.icon; const active = currentView === item.id; return <button key={item.id} type="button" onClick={() => { onNavigate(item.id); setMobileMoreOpen(false); }} className={`flex h-full flex-col items-center justify-center gap-0.5 rounded-lg px-1 ${active ? "bg-[#CCFBF1] text-[#0F766E]" : "bg-white text-slate-500"}`}><Icon className="h-5 w-5" /><span className="text-[10px] font-semibold leading-none">{item.mobileLabel}</span></button>; })}
        {secondaryMobileItems.length > 0 && <button type="button" onClick={() => setMobileMoreOpen((open) => !open)} aria-expanded={mobileMoreOpen} className={`flex h-full flex-col items-center justify-center gap-0.5 rounded-lg px-1 ${mobileMoreOpen || secondaryMobileItems.some((item) => item.id === currentView) ? "bg-[#CCFBF1] text-[#0F766E]" : "text-slate-500"}`}><Users className="h-5 w-5" /><span className="text-[10px] font-semibold leading-none">Más</span></button>}
      </nav>
    </div>
  );
};
