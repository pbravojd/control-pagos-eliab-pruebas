import React, { useEffect, useMemo, useState } from 'react';
import { Ban, Download, FileText, Search, X } from 'lucide-react';
import {
  MONTHS_ES,
  OBLIGATION_CONCEPTS,
  PAYMENT_METHODS,
  formatObligationPeriod,
  formatPeruDateTime,
  formatSoles,
  getCurrentPeruMonthYear,
  getGradeLevelName,
  getOrderedLevels,
  isPaymentAnnulled,
  normalizeConceptLabel,
} from '../lib/constants';
import { downloadReceiptPng, formatReceiptNumber } from '../lib/receiptImage';
import { PaymentReceiptModal } from './PaymentReceiptModal';
import type { Grade, Payment, Student, StudentObligation, SchoolYear } from '../types';

interface PaymentsQueryViewProps {
  canManagePayments: boolean;
  isParent: boolean;
  grades: Grade[];
  students: Student[];
  payments: Payment[];
  obligations: StudentObligation[];
  schoolYears: SchoolYear[];
  onAnnulPayment: (id: string, reason: string) => Promise<void>;
}

export const PaymentsQueryView: React.FC<PaymentsQueryViewProps> = ({
  canManagePayments,
  isParent,
  grades,
  students,
  payments,
  obligations,
  schoolYears,
  onAnnulPayment,
}) => {
  const current = getCurrentPeruMonthYear();
  const [searchQuery, setSearchQuery] = useState('');
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [gradeFilter, setGradeFilter] = useState('all');
  const [conceptFilter, setConceptFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [yearFilter, setYearFilter] = useState<string>(String(current.year));
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'activo' | 'anulado'>('all');

  const [annulTarget, setAnnulTarget] = useState<Payment | null>(null);
  const [annulReason, setAnnulReason] = useState('');
  const [annulError, setAnnulError] = useState<string | null>(null);
  const [annulling, setAnnulling] = useState(false);

  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState(() => students[0]?.id ?? '');

  useEffect(() => {
    if (students.length === 0) {
      setSelectedStudentId('');
      return;
    }
    if (!students.some((student) => student.id === selectedStudentId)) {
      setSelectedStudentId(students[0].id);
    }
  }, [students, selectedStudentId]);

  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const gradeMap = useMemo(() => new Map(grades.map((g) => [g.id, g])), [grades]);
  const orderedLevels = useMemo(() => getOrderedLevels(grades), [grades]);

  const years = useMemo(() => {
    const list = [current.year - 1, current.year, current.year + 1];
    payments.forEach((p) => {
      if (!list.includes(p.payment_year)) list.push(p.payment_year);
    });
    return list.sort((a, b) => b - a);
  }, [current.year, payments]);

  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return payments.filter((p) => {
      if (gradeFilter !== 'all' && p.grade_id !== gradeFilter) return false;
      if (conceptFilter !== 'all' && normalizeConceptLabel(p.concept) !== conceptFilter) {
        return false;
      }
      if (monthFilter !== 'all' && p.payment_month !== Number(monthFilter)) return false;
      if (yearFilter !== 'all' && p.payment_year !== Number(yearFilter)) return false;
      if (methodFilter !== 'all' && p.payment_method !== methodFilter) return false;
      if (statusFilter === 'activo' && isPaymentAnnulled(p.status)) return false;
      if (statusFilter === 'anulado' && !isPaymentAnnulled(p.status)) return false;
      if (q) {
        const studentName =
          (p.obligation?.student?.full_name ?? studentMap.get(p.student_id)?.full_name ?? '').toLowerCase();
        const ref = p.reference_number?.toLowerCase() ?? '';
        const notes = p.notes?.toLowerCase() ?? '';
        if (!studentName.includes(q) && !ref.includes(q) && !notes.includes(q)) return false;
      }
      return true;
    });
  }, [
    payments,
    gradeFilter,
    conceptFilter,
    monthFilter,
    yearFilter,
    methodFilter,
    statusFilter,
    searchQuery,
    studentMap,
  ]);

  const totalActiveFiltered = useMemo(
    () =>
      filteredPayments
        .filter((p) => !isPaymentAnnulled(p.status))
        .reduce((sum, p) => sum + Number(p.amount), 0),
    [filteredPayments]
  );

  const handleOpenAnnul = (payment: Payment) => {
    setAnnulTarget(payment);
    setAnnulReason('');
    setAnnulError(null);
  };

  const handleConfirmAnnul = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annulTarget) return;
    if (!annulReason.trim()) {
      setAnnulError('Ingresa el motivo de la anulación.');
      return;
    }
    setAnnulling(true);
    setAnnulError(null);
    try {
      await onAnnulPayment(annulTarget.id, annulReason.trim());
      setAnnulTarget(null);
      setAnnulReason('');
    } catch (err) {
      setAnnulError(err instanceof Error ? err.message : 'No se pudo anular el pago.');
    } finally {
      setAnnulling(false);
    }
  };

  if (isParent) {
    const selectedStudent = students.find((student) => student.id === selectedStudentId) ?? null;
    const parentPayments = payments.filter((payment) => payment.student_id === selectedStudentId);
    const parentObligations = obligations
      .filter((obligation) => obligation.student_id === selectedStudentId)
      .sort((a, b) => {
        const yearA = schoolYears.find((item) => item.id === a.school_year_id)?.year ?? 0;
        const yearB = schoolYears.find((item) => item.id === b.school_year_id)?.year ?? 0;
        return yearA - yearB || (a.period_month ?? 0) - (b.period_month ?? 0);
      });
    const parentTotal = parentPayments
      .filter((payment) => !isPaymentAnnulled(payment.status))
      .reduce((sum, payment) => sum + Number(payment.amount), 0);
    const selectedGrade = selectedStudent ? gradeMap.get(selectedStudent.grade_id) ?? null : null;
    const selectedSection = selectedStudent?.current_enrollment?.sections ?? null;

    return (
      <div className="mx-auto max-w-4xl space-y-5">
        <header>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Pagos de mi hijo(a)</h1>
          <p className="mt-1 text-sm text-slate-600">Consulta todos los pagos registrados, sin filtros de año ni grado.</p>
        </header>

        {students.length > 1 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <label htmlFor="parent-student-select" className="mb-2 block text-sm font-semibold text-slate-800">
              Selecciona a tu hijo(a)
            </label>
            <select
              id="parent-student-select"
              value={selectedStudentId}
              onChange={(event) => setSelectedStudentId(event.target.value)}
              className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base font-medium text-slate-900 focus:border-[#0093B2] focus:outline-none"
            >
              {students.map((student) => (
                <option key={student.id} value={student.id}>{student.full_name}</option>
              ))}
            </select>
          </section>
        )}

        {!selectedStudent ? (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
            No hay estudiantes vinculados a esta cuenta. Comunícate con la secretaría del colegio para revisar tu acceso.
          </section>
        ) : (
          <>
            <section className="rounded-2xl border border-[#B8DCE8] bg-[#F0F8FB] p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#007A94]">Estudiante</p>
              <h2 className="mt-1 text-xl font-bold text-[#003B82]">{selectedStudent.full_name}</h2>
              <p className="mt-1 text-sm text-slate-600">
                {[selectedGrade?.name, selectedSection?.name ? `Sección ${selectedSection.name}` : null].filter(Boolean).join(' · ') || 'I.E.P. ELIAB'}
              </p>
            </section>

            <section className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-sm font-medium text-slate-500">Total pagado (pagos activos)</p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-[#003B82]">{formatSoles(parentTotal)}</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-sm font-medium text-slate-500">Pagos registrados</p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{parentPayments.length}</p>
                <p className="mt-1 text-xs text-slate-500">Incluye registros anulados identificados como tales.</p>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="mb-4">
                <h2 className="font-bold text-slate-900">Estado de pagos</h2>
                <p className="mt-1 text-xs text-slate-500">Los conceptos pagados aparecen sombreados en verde. Los pendientes permanecen sin sombreado.</p>
              </div>
              {parentObligations.length === 0 ? (
                <p className="py-5 text-center text-sm text-slate-500">Todavía no hay conceptos de pago generados para este estudiante.</p>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {parentObligations.map((obligation) => {
                    const paid = obligation.status === 'pagado';
                    const exonerated = obligation.status === 'exonerado';
                    const yearLabel = schoolYears.find((item) => item.id === obligation.school_year_id)?.year;
                    const conceptLabel = obligation.concept === 'Pensiones'
                      ? MONTHS_ES.find((month) => month.value === (obligation.period_month ?? 1))?.label ?? 'Pensión'
                      : obligation.concept;
                    return (
                      <article
                        key={obligation.id}
                        className={`rounded-xl border p-3 ${paid ? 'border-emerald-300 bg-emerald-50' : exonerated ? 'border-slate-200 bg-slate-50' : 'border-slate-200 bg-white'}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-800">{conceptLabel}</p>
                          {paid ? <span className="text-xs font-bold text-emerald-700">Pagado</span> : exonerated ? <span className="text-xs font-bold text-slate-600">Exonerado</span> : <span className="text-xs font-semibold text-amber-700">Pendiente</span>}
                        </div>
                        <p className="mt-2 text-base font-bold tabular-nums text-slate-900">{formatSoles(obligation.amount_total)}</p>
                        {yearLabel && <p className="mt-1 text-xs text-slate-500">{yearLabel}</p>}
                        {obligation.status === 'parcial' && <p className="mt-1 text-xs text-amber-700">Abonado: {formatSoles(obligation.amount_paid)} · Saldo: {formatSoles(obligation.balance_due)}</p>}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-bold text-slate-900">Historial completo de pagos</h2>
                <p className="mt-1 text-xs text-slate-500">Se muestran todos los años y conceptos disponibles.</p>
              </div>
              {parentPayments.length === 0 ? (
                <div className="px-5 py-10 text-center">
                  <p className="font-semibold text-slate-800">Todavía no hay pagos registrados.</p>
                  <p className="mt-1 text-sm text-slate-500">Cuando el colegio registre un pago, aparecerá aquí automáticamente.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {parentPayments.map((payment) => {
                    const annulled = isPaymentAnnulled(payment.status);
                    const period = formatObligationPeriod(payment.concept, payment.period_month, payment.payment_year);
                    return (
                      <article key={payment.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">{period}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            {formatPeruDateTime(payment.payment_date)} · {payment.payment_method}
                          </p>
                          {annulled && (
                            <p className="mt-1 text-xs font-medium text-red-700">
                              Pago anulado{payment.annulment_reason ? `: ${payment.annulment_reason}` : ''}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-3 sm:justify-end">
                          <div className="text-right">
                            <p className={`font-bold tabular-nums ${annulled ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{formatSoles(payment.amount)}</p>
                            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${annulled ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}><span className={`h-1.5 w-1.5 rounded-full ${annulled ? 'bg-red-600' : 'bg-emerald-600'}`} />{annulled ? 'Anulado' : 'Registrado'}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setReceiptPayment(payment)}
                            className="min-h-10 rounded-lg border border-[#0093B2]/40 bg-[#F2F8FC] px-3 text-xs font-semibold text-[#003B82]"
                          >
                            Ver boleta
                          </button>
                          <button
                            type="button"
                            onClick={() => void downloadReceiptPng({
                              payment,
                              student: selectedStudent,
                              grade: selectedGrade,
                              section: selectedSection,
                            })}
                            className="min-h-10 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700"
                          >
                            Descargar
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        <PaymentReceiptModal
          payment={receiptPayment}
          student={selectedStudent}
          grade={selectedGrade}
          section={selectedSection}
          onClose={() => setReceiptPayment(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Consulta de pagos</h2>
          <p className="mt-1 text-sm text-slate-600">
            Busca por alumno o número de operación. Usa «Más filtros» para afinar la consulta. Los pagos anulados conservan su motivo.
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-xs font-medium text-slate-500">
            Total activo mostrado ({filteredPayments.filter((p) => !isPaymentAnnulled(p.status)).length})
          </p>
          <p className="text-xl font-bold text-emerald-700 tabular-nums">
            {formatSoles(totalActiveFiltered)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-7">
        <div className="relative sm:col-span-2 lg:col-span-2">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar alumno o N° operación..."
            className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-3 text-sm text-slate-900 focus:border-[#0093B2] focus:bg-white focus:outline-none min-h-[44px]"
          />
        </div>

        <div className="flex items-center justify-between sm:col-span-2 lg:col-span-5">
          <p className="text-xs text-slate-500">Filtros adicionales</p>
          <button type="button" onClick={() => setShowMoreFilters((value) => !value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-[#003B82] hover:bg-slate-50">
            {showMoreFilters ? 'Ocultar filtros' : 'Más filtros'}
          </button>
        </div>
        {showMoreFilters && (
          <div className="grid grid-cols-1 gap-3 sm:col-span-2 sm:grid-cols-2 lg:col-span-7 lg:grid-cols-5">
                    <select
                      aria-label="Filtrar por grado"
                      value={gradeFilter}
                      onChange={(e) => setGradeFilter(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 focus:border-[#0093B2] focus:outline-none min-h-[44px]"
                    >
                      <option value="all">Todos los grados</option>
                      {orderedLevels.map((level) => {
                        const levelGrades = grades.filter((g) => getGradeLevelName(g) === level);
                        if (levelGrades.length === 0) return null;
                        return (
                          <optgroup key={level} label={level}>
                            {levelGrades.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name}
                              </option>
                            ))}
                          </optgroup>
                        );
                      })}
                      {grades
                        .filter((g) => !getGradeLevelName(g))
                        .map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                    </select>
            
                    <select
                      aria-label="Filtrar por concepto"
                      value={conceptFilter}
                      onChange={(e) => setConceptFilter(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 focus:border-[#0093B2] focus:outline-none min-h-[44px]"
                    >
                      <option value="all">Todos los conceptos</option>
                      {OBLIGATION_CONCEPTS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
            
                    <select
                      aria-label="Filtrar por mes"
                      value={monthFilter}
                      onChange={(e) => setMonthFilter(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 focus:border-[#0093B2] focus:outline-none min-h-[44px]"
                    >
                      <option value="all">Todos los meses</option>
                      {MONTHS_ES.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
            
                    <select
                      aria-label="Filtrar por año"
                      value={yearFilter}
                      onChange={(e) => setYearFilter(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 tabular-nums focus:border-[#0093B2] focus:outline-none min-h-[44px]"
                    >
                      <option value="all">Todos los años</option>
                      {years.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
            
                    <div className="grid grid-cols-2 gap-2 lg:col-span-1">
                      <select
                        aria-label="Filtrar por método"
                        value={methodFilter}
                        onChange={(e) => setMethodFilter(e.target.value)}
                        className="rounded-xl border border-slate-300 bg-white px-2.5 py-2.5 text-sm text-slate-800 focus:border-[#0093B2] focus:outline-none min-h-[44px]"
                      >
                        <option value="all">Método</option>
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
            
                      <select
                        aria-label="Filtrar por estado"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value as 'all' | 'activo' | 'anulado')}
                        className="rounded-xl border border-slate-300 bg-white px-2.5 py-2.5 text-sm text-slate-800 focus:border-[#0093B2] focus:outline-none min-h-[44px]"
                      >
                        <option value="all">Estado</option>
                        <option value="activo">Activos</option>
                        <option value="anulado">Anulados</option>
                      </select>
                    </div>
          </div>
        )}
      </div>

      {/* Results Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {filteredPayments.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-slate-700">
              No se encontraron pagos con estos filtros.
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Prueba cambiando el concepto, mes, año o el nombre buscado.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-5 py-3.5">Alumno</th>
                  <th className="px-4 py-3.5">Grado</th>
                  <th className="px-4 py-3.5">Concepto / Periodo</th>
                  <th className="px-4 py-3.5">Método</th>
                  <th className="px-4 py-3.5">Fecha (Perú)</th>
                  <th className="px-4 py-3.5">Estado</th>
                  <th className="px-4 py-3.5 text-right">Monto</th>
                  <th className="px-5 py-3.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPayments.map((payment) => {
                  const student =
                    payment.obligation?.student ?? studentMap.get(payment.student_id);
                  const grade =
                    payment.obligation?.grade ?? gradeMap.get(payment.grade_id);
                  const section = payment.obligation?.section;
                  const annulled = isPaymentAnnulled(payment.status);
                  const periodLabel = formatObligationPeriod(
                    payment.concept,
                    payment.period_month,
                    payment.payment_year
                  );

                  return (
                    <tr
                      key={payment.id}
                      className={annulled ? 'bg-slate-50/60 text-slate-500' : 'hover:bg-slate-50/70'}
                    >
                      <td className="px-5 py-3.5 font-semibold text-slate-900">
                        <div className={annulled ? 'line-through text-slate-500' : ''}>
                          {student?.full_name ?? 'Alumno'}
                        </div>
                        {(payment.reference_number || payment.notes) && (
                          <div className="text-xs font-normal text-slate-500">
                            {formatReceiptNumber(payment)}
                            {payment.reference_number ? ` · Op. ${payment.reference_number}` : ''}
                            {payment.notes ? ` · ${payment.notes}` : ''}
                          </div>
                        )}
                        {!payment.reference_number && !payment.notes && (
                          <div className="text-[11px] font-mono-tabular font-normal text-slate-400">
                            {formatReceiptNumber(payment)}
                          </div>
                        )}
                        {annulled && payment.annulment_reason && (
                          <div className="text-xs font-medium text-red-700">
                            Anulado: {payment.annulment_reason}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                        {grade?.name ?? 'Sin grado'}
                        {section ? ` · ${section.name}` : ''}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-800 whitespace-nowrap">
                        {periodLabel}
                      </td>
                      <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                        {payment.payment_method}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 tabular-nums whitespace-nowrap">
                        {formatPeruDateTime(payment.payment_date)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            annulled ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {annulled ? 'Anulado' : 'Activo'}
                        </span>
                      </td>
                      <td
                        className={`px-4 py-3.5 text-right font-bold tabular-nums whitespace-nowrap ${
                          annulled ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {formatSoles(payment.amount)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setReceiptPayment(payment)}
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#0093B2]/40 bg-[#F2F8FC] px-2.5 text-xs font-semibold text-[#003B82] hover:bg-[#E6F6FA]"
                            title="Ver boleta institucional"
                          >
                            <FileText className="h-3.5 w-3.5 text-[#007A94]" />
                            <span>Boleta</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void downloadReceiptPng({
                                payment,
                                student: student ?? null,
                                grade: grade ?? null,
                                section: section ?? null,
                              })
                            }
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#007A94] hover:border-[#0093B2] hover:bg-[#E6F6FA]"
                            aria-label="Descargar boleta como imagen PNG"
                            title="Descargar boleta como imagen (PNG)"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>

                          {canManagePayments && !annulled && (
                            <button
                              type="button"
                              onClick={() => handleOpenAnnul(payment)}
                              className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-red-700 hover:border-red-200 hover:bg-red-50"
                              aria-label="Anular pago"
                              title="Anular pago"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              <span>Anular</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Annulment Reason Modal */}
      {canManagePayments && annulTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmAnnul}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Anular pago</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  El registro se conservará en el historial con su motivo de anulación y el saldo pendiente se recalculará automáticamente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAnnulTarget(null)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label="Cerrar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <p className="font-bold text-slate-900">
                {annulTarget.obligation?.student?.full_name ??
                  studentMap.get(annulTarget.student_id)?.full_name ??
                  'Alumno'}
              </p>
              <p>
                {formatObligationPeriod(
                  annulTarget.concept,
                  annulTarget.period_month,
                  annulTarget.payment_year
                )}{' '}
                · {formatSoles(annulTarget.amount)} ({annulTarget.payment_method})
              </p>
            </div>

            <div>
              <label htmlFor="annul-reason" className="block text-sm font-semibold text-slate-800">
                Motivo de anulación *
              </label>
              <textarea
                id="annul-reason"
                rows={3}
                required
                value={annulReason}
                onChange={(e) => setAnnulReason(e.target.value)}
                placeholder="Ej. Monto digitado por error o transferencia revertida"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0093B2] focus:outline-none"
              />
            </div>

            {annulError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {annulError}
              </p>
            )}

            <div className="flex gap-3 pt-1">
              <button
                type="submit"
                disabled={annulling}
                className="flex-1 rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60 min-h-[44px]"
              >
                {annulling ? 'Anulando...' : 'Confirmar anulación'}
              </button>
              <button
                type="button"
                onClick={() => setAnnulTarget(null)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 min-h-[44px]"
              >
                Cancelar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Institutional Printable & Downloadable Receipt Modal */}
      <PaymentReceiptModal
        payment={receiptPayment}
        student={
          receiptPayment
            ? (receiptPayment.obligation?.student ??
              studentMap.get(receiptPayment.student_id) ??
              null)
            : null
        }
        grade={
          receiptPayment
            ? (receiptPayment.obligation?.grade ??
              gradeMap.get(receiptPayment.grade_id) ??
              null)
            : null
        }
        section={receiptPayment?.obligation?.section ?? null}
        onClose={() => setReceiptPayment(null)}
      />
    </div>
  );
};
