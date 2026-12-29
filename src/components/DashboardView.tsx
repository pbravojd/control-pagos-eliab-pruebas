import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  CreditCard,
  ClipboardCheck,
  GraduationCap,
  ShieldCheck,
  PlusCircle,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  MONTHS_ES,
  PAYMENT_METHODS,
  formatObligationPeriod,
  formatPeruDateTime,
  formatSoles,
  getCurrentPeruMonthYear,
  getPeruDateTimeLocalValue,
  getMonthName,
  getGradeLevelName,
  isObligationExonerated,
  isObligationPaid,
  isPaymentAnnulled,
  isPensionConcept,
  peruLocalToIso,
} from '../lib/constants';
import type { AppView, Grade, Payment, PaymentMethod, Student, StudentObligation, UserRole } from '../types';

interface DashboardViewProps {
  userRole: UserRole;
  grades: Grade[];
  students: Student[];
  obligations: StudentObligation[];
  payments: Payment[];
  onCreatePayment: (input: { obligation_id: string; amount: number; payment_method: PaymentMethod; payment_date: string }) => Promise<Payment>;
  onNavigate: (view: AppView) => void;
  isPreviewMode: boolean;
  onLoadSampleData: () => void;
  onClearSampleData: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  userRole,
  grades,
  students,
  obligations,
  payments,
  onCreatePayment,
  onNavigate,
  isPreviewMode,
  onLoadSampleData,
  onClearSampleData,
}) => {
  const current = getCurrentPeruMonthYear();
  const [selectedMonth, setSelectedMonth] = useState<number>(current.month);
  const [selectedYear, setSelectedYear] = useState<number>(current.year);
  const [quickStudentId, setQuickStudentId] = useState<string>(students.find((student) => student.active)?.id ?? '');
  const [quickObligationId, setQuickObligationId] = useState<string>('');
  const [quickAmount, setQuickAmount] = useState<string>('');
  const [quickMethod, setQuickMethod] = useState<PaymentMethod>('Yape');
  const [quickSubmitting, setQuickSubmitting] = useState(false);
  const [quickFeedback, setQuickFeedback] = useState<string | null>(null);

  const activeStudents = useMemo(() => students.filter((s) => s.active), [students]);

  const activePayments = useMemo(
    () => payments.filter((p) => !isPaymentAnnulled(p.status)),
    [payments]
  );

  const monthPayments = useMemo(
    () =>
      activePayments.filter(
        (p) => p.payment_month === selectedMonth && p.payment_year === selectedYear
      ),
    [activePayments, selectedMonth, selectedYear]
  );

  const totalCollected = useMemo(
    () => monthPayments.reduce((sum, p) => sum + Number(p.amount), 0),
    [monthPayments]
  );

  // Track students with pending Pensiones obligations for the selected month, or fallback to activePayments
  const monthObligations = useMemo(
    () =>
      obligations.filter(
        (o) => isPensionConcept(o.concept) && o.period_month === selectedMonth
      ),
    [obligations, selectedMonth]
  );

  const { paidCount, pendingCount } = useMemo(() => {
    if (monthObligations.length > 0) {
      const pendingStudentIds = new Set(
        monthObligations
          .filter(
            (o) =>
              !isObligationExonerated(o.status) &&
              !isObligationPaid(o.status, o.balance_due) &&
              o.balance_due > 0
          )
          .map((o) => o.student_id)
      );
      const activeIds = new Set(activeStudents.map((s) => s.id));
      const pending = Array.from(pendingStudentIds).filter((id) => activeIds.has(id)).length;
      const paidStudentIds = new Set(
        monthObligations
          .filter(
            (o) =>
              !pendingStudentIds.has(o.student_id) &&
              (isObligationPaid(o.status, o.balance_due) || isObligationExonerated(o.status))
          )
          .map((o) => o.student_id)
      );
      const paid = Array.from(paidStudentIds).filter((id) => activeIds.has(id)).length;
      return { paidCount: paid, pendingCount: pending };
    }

    const paidStudentIds = new Set(monthPayments.map((p) => p.student_id));
    const paid = activeStudents.filter((s) => paidStudentIds.has(s.id)).length;
    return {
      paidCount: paid,
      pendingCount: Math.max(activeStudents.length - paid, 0),
    };
  }, [monthObligations, activeStudents, monthPayments]);

  const recentPayments = useMemo(() => activePayments.slice(0, 6), [activePayments]);
  const quickStudent = useMemo(() => activeStudents.find((student) => student.id === quickStudentId) ?? null, [activeStudents, quickStudentId]);
  const quickObligations = useMemo(() => obligations.filter((obligation) => obligation.student_id === quickStudentId && !isObligationExonerated(obligation.status) && obligation.balance_due > 0), [obligations, quickStudentId]);
  const quickSelectedObligation = quickObligations.find((obligation) => obligation.id === quickObligationId) ?? quickObligations[0] ?? null;

  useEffect(() => {
    const firstPayable = obligations.find((obligation) => obligation.student_id === quickStudentId && !isObligationExonerated(obligation.status) && obligation.balance_due > 0);
    setQuickObligationId(firstPayable?.id ?? '');
    setQuickAmount(firstPayable ? String(firstPayable.balance_due) : '');
    setQuickFeedback(null);
  }, [quickStudentId, obligations]);

  const handleQuickPayment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!quickStudent || !quickSelectedObligation) {
      setQuickFeedback('Selecciona un alumno con saldo pendiente.');
      return;
    }
    const amount = Number(quickAmount);
    if (!Number.isFinite(amount) || Math.abs(amount - quickSelectedObligation.balance_due) > 0.0001) {
      setQuickFeedback('Debes ingresar el saldo pendiente exacto. No se permiten pagos parciales ni sobrepagos.');
      return;
    }
    setQuickSubmitting(true);
    setQuickFeedback(null);
    try {
      await onCreatePayment({
        obligation_id: quickSelectedObligation.id,
        amount,
        payment_method: quickMethod,
        payment_date: peruLocalToIso(getPeruDateTimeLocalValue()),
      });
      setQuickFeedback('Pago registrado correctamente.');
      setQuickAmount('');
      setQuickObligationId('');
    } catch (error) {
      setQuickFeedback(error instanceof Error ? error.message : 'No se pudo registrar el pago.');
    } finally {
      setQuickSubmitting(false);
    }
  };

  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const gradeMap = useMemo(() => new Map(grades.map((g) => [g.id, g])), [grades]);

  const years = useMemo(() => {
    const base = [current.year - 1, current.year, current.year + 1];
    payments.forEach((p) => {
      if (!base.includes(p.payment_year)) base.push(p.payment_year);
    });
    return base.sort((a, b) => b - a);
  }, [current.year, payments]);

  if (userRole === 'padre_de_familia') {
    const parentActions = [
      { view: 'payments' as const, title: 'Pagos', description: 'Revisa conceptos, saldos y comprobantes.', icon: CreditCard, tone: 'emerald', action: 'Consultar pagos' },
      { view: 'attendance' as const, title: 'Asistencias', description: 'Consulta las asistencias y tardanzas registradas de tus hijos.', icon: ClipboardCheck, tone: 'emerald', action: 'Ver asistencias' },
      { view: 'grades' as const, title: 'Calificaciones', description: 'Consulta bimestres, cursos, evaluaciones y notas publicadas.', icon: GraduationCap, tone: 'blue', action: 'Ver calificaciones' },
      { view: 'conduct' as const, title: 'Conducta', description: 'Consulta incidencias y puntaje de conducta.', icon: ShieldCheck, tone: 'amber', action: 'Ver conducta' },
    ];
    return (
      <div className="mx-auto max-w-5xl space-y-7">
        <header className="rounded-3xl bg-gradient-to-br from-[#0F766E] to-[#115E59] px-6 py-7 text-white shadow-sm sm:px-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-100">Portal de familias · I.E.P. ELIAB</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Panel de familia</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-teal-50">Selecciona una opción para consultar la información de tus hijos.</p>
        </header>
        <section>
          <div className="mb-4">
            <h2 className="text-lg font-bold text-slate-900">¿Qué deseas consultar?</h2>
            <p className="mt-1 text-sm text-slate-500">Cada módulo se abre al pulsar su botón.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {parentActions.map((item) => {
              const Icon = item.icon;
              return <button key={item.view} type="button" onClick={() => onNavigate(item.view)}
                className="group flex min-h-[190px] flex-col rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-100 sm:p-6">
                <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${item.tone === 'emerald' ? 'bg-emerald-50 text-emerald-700' : item.tone === 'blue' ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-700'}`}>
                  <Icon className="h-6 w-6" />
                </span>
                <span className="mt-4 text-lg font-bold text-slate-900">{item.title}</span>
                <span className="mt-1 text-sm leading-5 text-slate-500">{item.description}</span>
                <span className="mt-auto flex w-full items-center justify-between pt-5 text-sm font-bold text-teal-700">{item.action}<span aria-hidden="true" className="text-lg transition-transform group-hover:translate-x-1">→</span></span>
              </button>;
            })}
          </div>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center gap-2"><Users className="h-5 w-5 text-teal-700" /><h2 className="text-base font-bold text-slate-900">Hijos vinculados a tu cuenta</h2></div>
          {activeStudents.length === 0 ? (
            <p className="text-sm text-slate-600">No hay estudiantes vinculados a esta cuenta. Comunícate con el colegio.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {activeStudents.map((student) => {
                const grade = gradeMap.get(student.grade_id);
                const section = student.current_enrollment?.sections?.name;
                return <button key={student.id} type="button" onClick={() => onNavigate('grades')} className="flex min-h-20 items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4 text-left transition-colors hover:border-teal-300 hover:bg-teal-50">
                  <span><span className="block font-semibold text-slate-900">{student.full_name}</span><span className="mt-1 block text-sm text-slate-500">{[grade?.name, section ? `Sección ${section}` : null].filter(Boolean).join(' · ') || 'Datos académicos disponibles en el colegio'}</span></span>
                  <span className="text-sm font-bold text-teal-700">Ver →</span>
                </button>;
              })}
            </div>
          )}
        </section>
        <p className="text-center text-xs text-slate-500">La cuenta familiar tiene acceso de consulta. Los registros oficiales solo pueden modificarse desde el colegio.</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header + Period filter */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Panel principal</h2>
          <p className="mt-1 text-sm text-slate-600">
            Resumen general de pagos para {getMonthName(selectedMonth)} {selectedYear} ·{' '}
            {grades.length} grados escolares activos
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Mes del resumen"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(Number(e.target.value))}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-[#0093B2] focus:outline-none min-h-[44px]"
          >
            {MONTHS_ES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Año del resumen"
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 tabular-nums focus:border-[#0093B2] focus:outline-none min-h-[44px]"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Preview mode helper bar (only when Supabase is not connected yet) */}
      {isPreviewMode && userRole === 'administrador' && (
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              Modo de prueba local activo (sin datos reales)
            </p>
            <p className="mt-0.5 text-sm text-slate-600">
              Puedes registrar alumnos ficticios y probar pagos ahora mismo antes de conectar Supabase.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            {students.length === 0 ? (
              <button
                type="button"
                onClick={onLoadSampleData}
                className="rounded-xl border border-[#0093B2] bg-[#E6F6FA] px-4 py-2.5 text-sm font-semibold text-[#003B82] hover:bg-[#D4EFF7] whitespace-nowrap min-h-[44px]"
              >
                Cargar 4 alumnos ficticios de prueba
              </button>
            ) : (
              <button
                type="button"
                onClick={onClearSampleData}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap min-h-[44px]"
              >
                Limpiar datos de prueba
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">Recaudado en el mes</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatSoles(totalCollected)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {getMonthName(selectedMonth)} {selectedYear}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">Pagos registrados</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-[#003B82] tabular-nums">
            {monthPayments.length}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">Comprobantes activos del periodo</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-500">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>Alumnos al día</span>
          </div>
          <p className="mt-2 text-3xl font-bold tracking-tight text-emerald-700 tabular-nums">
            {paidCount}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            De {activeStudents.length} alumnos activos
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-500">
            <AlertCircle className="h-4 w-4 text-amber-600" />
            <span>Alumnos pendientes</span>
          </div>
          <p className="mt-2 text-3xl font-bold tracking-tight text-amber-700 tabular-nums">
            {pendingCount}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Con saldo en {getMonthName(selectedMonth)}
          </p>
        </div>
      </div>

      {userRole === 'administrador' && <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><div className="flex items-center gap-2"><Users className="h-5 w-5 text-teal-700" /><h3 className="text-base font-bold text-slate-900">Directorio de alumnos</h3></div><p className="mt-1 text-sm text-slate-500">{activeStudents.length} alumnos activos · consulta organizados por nivel y grado.</p></div>
          <button type="button" onClick={() => onNavigate('student-directory')} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#003B82] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#002D66]">Ver todos los alumnos</button>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {['Inicial', 'Primaria', 'Secundaria'].map((level) => {
            const levelGrades = grades.filter((grade) => getGradeLevelName(grade) === level);
            const count = activeStudents.filter((student) => levelGrades.some((grade) => grade.id === student.grade_id)).length;
            return <button key={level} type="button" onClick={() => onNavigate('student-directory')} className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-left hover:border-teal-300 hover:bg-teal-50/50"><span className="text-sm font-semibold text-slate-700">{level}</span><span className="text-sm font-bold tabular-nums text-slate-900">{count}</span></button>;
          })}
        </div>
      </section>}

      {/* Administrative quick actions */}
      {userRole === 'administrador' && <section aria-labelledby="quick-actions-heading">
        <h3 id="quick-actions-heading" className="text-base font-bold text-slate-900">
          Acciones rápidas
        </h3>
        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => onNavigate('register-payment')}
            className="flex items-center gap-4 rounded-2xl bg-[#003B82] p-5 text-left text-white transition-colors hover:bg-[#002D66] min-h-[76px]"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15">
              <PlusCircle className="h-6 w-6 text-[#7DD3FC]" />
            </div>
            <div>
              <span className="block text-base font-bold">Registrar pago</span>
              <span className="block text-xs text-sky-100">Matrícula, cuota o pensión</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('students')}
            className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-left text-slate-900 transition-colors hover:border-[#0093B2] hover:bg-slate-50 min-h-[76px]"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#E6F6FA] text-[#007A94]">
              <UserPlus className="h-6 w-6" />
            </div>
            <div>
              <span className="block text-base font-bold">Registrar alumno</span>
              <span className="block text-xs text-slate-500">Agregar estudiante por grado</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('pending')}
            className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-left text-slate-900 transition-colors hover:border-[#0093B2] hover:bg-slate-50 min-h-[76px]"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <Users className="h-6 w-6" />
            </div>
            <div>
              <span className="block text-base font-bold">Alumnos pendientes</span>
              <span className="block text-xs text-slate-500">Ver deudas y exoneraciones</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-left text-slate-900 transition-colors hover:border-[#0093B2] hover:bg-slate-50 min-h-[76px]"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#EAF1FA] text-[#003B82]">
              <BarChart3 className="h-6 w-6" />
            </div>
            <div>
              <span className="block text-base font-bold">Reportes por grado</span>
              <span className="block text-xs text-slate-500">Resumen mensual y Excel CSV</span>
            </div>
          </button>
        </div>
      </section>}

      {/* Recent payments and compact payment entry */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.85fr)]">
      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <CreditCard className="h-5 w-5 text-[#007A94]" />
            <h3 className="text-base font-bold text-slate-900">Últimos pagos registrados</h3>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('payments')}
            className="text-sm font-semibold text-[#007A94] hover:text-[#003B82] hover:underline whitespace-nowrap min-h-[40px]"
          >
            Ver todos
          </button>
        </div>

        {recentPayments.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              Aún no hay pagos registrados.
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Registra un alumno primero y luego presiona &laquo;Registrar pago&raquo;.
            </p>
            {userRole === 'administrador' && <button
              type="button"
              onClick={() => onNavigate(students.length === 0 ? 'students' : 'register-payment')}
              className="mt-4 inline-flex items-center justify-center rounded-xl bg-[#003B82] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#002D66] min-h-[44px]"
            >
              {students.length === 0 ? 'Registrar primer alumno' : 'Registrar primer pago'}
            </button>}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {recentPayments.map((payment) => {
              const student =
                payment.obligation?.student ?? studentMap.get(payment.student_id);
              const grade =
                payment.obligation?.grade ?? gradeMap.get(payment.grade_id);
              const periodLabel = formatObligationPeriod(
                payment.concept,
                payment.period_month,
                payment.payment_year
              );
              return (
                <li
                  key={payment.id}
                  className="flex flex-col gap-2 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {student?.full_name ?? 'Alumno'}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      <span>{grade?.name ?? 'Sin grado'}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{periodLabel}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{payment.payment_method}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatPeruDateTime(payment.payment_date)}</span>
                    </p>
                  </div>
                  <p className="text-base font-bold text-slate-900 tabular-nums shrink-0">
                    {formatSoles(payment.amount)}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {userRole === 'administrador' && <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center gap-2.5">
          <PlusCircle className="h-5 w-5 text-[#007A94]" />
          <div>
            <h3 className="text-base font-bold text-slate-900">Registrar pago rápido</h3>
            <p className="text-xs text-slate-500">Elige al alumno y cancela el saldo completo.</p>
          </div>
        </div>
        <form onSubmit={handleQuickPayment} className="space-y-3">
          <div>
            <label htmlFor="dashboard-quick-student" className="mb-1 block text-xs font-semibold text-slate-700">Alumno</label>
            <select id="dashboard-quick-student" value={quickStudentId} onChange={(event) => setQuickStudentId(event.target.value)} required className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800">
              <option value="">Seleccionar alumno</option>
              {activeStudents.map((student) => <option key={student.id} value={student.id}>{student.full_name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="dashboard-quick-obligation" className="mb-1 block text-xs font-semibold text-slate-700">Concepto pendiente</label>
            <select id="dashboard-quick-obligation" value={quickSelectedObligation?.id ?? ''} onChange={(event) => { setQuickObligationId(event.target.value); const selected = quickObligations.find((obligation) => obligation.id === event.target.value); setQuickAmount(selected ? String(selected.balance_due) : ''); }} required disabled={quickObligations.length === 0} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 disabled:bg-slate-100">
              {quickObligations.length === 0 ? <option value="">Sin saldo pendiente</option> : quickObligations.map((obligation) => <option key={obligation.id} value={obligation.id}>{obligation.concept}{obligation.period_month ? ` · ${getMonthName(obligation.period_month)}` : ''} · {formatSoles(obligation.balance_due)}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="dashboard-quick-amount" className="mb-1 block text-xs font-semibold text-slate-700">Importe (S/)</label>
              <input id="dashboard-quick-amount" type="number" min="0.01" step="0.01" value={quickAmount} onChange={(event) => setQuickAmount(event.target.value)} required disabled={!quickSelectedObligation} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold tabular-nums text-slate-900 disabled:bg-slate-100" />
            </div>
            <div>
              <label htmlFor="dashboard-quick-method" className="mb-1 block text-xs font-semibold text-slate-700">Método</label>
              <select id="dashboard-quick-method" value={quickMethod} onChange={(event) => setQuickMethod(event.target.value as PaymentMethod)} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800">
                {PAYMENT_METHODS.map((method) => <option key={method} value={method}>{method}</option>)}
              </select>
            </div>
          </div>
          {quickSelectedObligation && <p className="text-xs text-slate-500">Saldo exacto por cancelar: <strong className="text-slate-800">{formatSoles(quickSelectedObligation.balance_due)}</strong>. Fecha y hora: ahora (Perú).</p>}
          {quickFeedback && <p role="status" className="rounded-lg bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">{quickFeedback}</p>}
          <button type="submit" disabled={quickSubmitting || !quickSelectedObligation || !quickStudent} className="min-h-11 w-full rounded-xl bg-[#003B82] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#002D66] disabled:cursor-not-allowed disabled:bg-slate-300">{quickSubmitting ? 'Registrando…' : 'Confirmar pago'}</button>
          <button type="button" onClick={() => onNavigate('register-payment')} className="w-full py-1 text-xs font-semibold text-[#007A94] hover:underline">Abrir registro completo</button>
        </form>
      </section>}
      </div>
    </div>
  );
};
