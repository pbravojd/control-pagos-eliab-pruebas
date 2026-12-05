import React, { useMemo, useState } from 'react';
import { CheckCircle2, Search, ShieldOff, Wallet, X } from 'lucide-react';
import {
  MONTHS_ES,
  OBLIGATION_CONCEPTS,
  formatObligationPeriod,
  formatSoles,
  getCurrentPeruMonthYear,
  getDatePartsInPeru,
  getGradeLevelName,
  getOrderedLevels,
  isObligationExonerated,
  isObligationPaid,
  isPensionConcept,
  normalizeConceptLabel,
} from '../lib/constants';
import type { Grade, SchoolYear, Student, StudentObligation } from '../types';

interface PendingStudentsViewProps {
  grades: Grade[];
  students: Student[];
  obligations: StudentObligation[];
  schoolYears: SchoolYear[];
  onPayPendingObligation: (student: Student, obligation: StudentObligation) => void;
  onExonerateObligation: (obligationId: string, reason: string) => Promise<void>;
}

export const PendingStudentsView: React.FC<PendingStudentsViewProps> = ({
  grades,
  students,
  obligations,
  schoolYears,
  onPayPendingObligation,
  onExonerateObligation,
}) => {
  const current = getCurrentPeruMonthYear();
  const [conceptFilter, setConceptFilter] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>(String(current.month));
  const [selectedYear, setSelectedYear] = useState<string>(String(current.year));
  const [gradeFilter, setGradeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const [exonerateTarget, setExonerateTarget] = useState<StudentObligation | null>(null);
  const [exonerateReason, setExonerateReason] = useState('');
  const [exonerateError, setExonerateError] = useState<string | null>(null);
  const [exonerating, setExonerating] = useState(false);

  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const gradeMap = useMemo(() => new Map(grades.map((g) => [g.id, g])), [grades]);
  const orderedLevels = useMemo(() => getOrderedLevels(grades), [grades]);
  const schoolYearMap = useMemo(
    () => new Map(schoolYears.map((y) => [y.id, y.year])),
    [schoolYears]
  );

  const years = useMemo(() => {
    const list = [current.year - 1, current.year, current.year + 1];
    schoolYears.forEach((y) => {
      if (!list.includes(y.year)) list.push(y.year);
    });
    return list.sort((a, b) => b - a);
  }, [current.year, schoolYears]);

  const pendingObligations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return obligations
      .filter((ob) => !isObligationExonerated(ob.status))
      .filter((ob) => !isObligationPaid(ob.status, ob.balance_due) && ob.balance_due > 0)
      .filter((ob) => {
        const student = studentMap.get(ob.student_id);
        return student ? student.active : ob.student?.active !== false;
      })
      .filter((ob) => {
        if (conceptFilter !== 'all' && normalizeConceptLabel(ob.concept) !== conceptFilter) {
          return false;
        }
        if (gradeFilter !== 'all' && ob.grade_id !== gradeFilter) {
          return false;
        }
        if (selectedMonth !== 'all') {
          if (!isPensionConcept(ob.concept)) {
            if (conceptFilter === 'Pensiones') return false;
          } else if (ob.period_month !== Number(selectedMonth)) {
            return false;
          }
        }
        if (selectedYear !== 'all') {
          const obYear =
            schoolYearMap.get(ob.school_year_id) ??
            (ob.due_date ? getDatePartsInPeru(ob.due_date).year : current.year);
          if (obYear !== Number(selectedYear)) return false;
        }
        if (q) {
          const name = (
            ob.student?.full_name ??
            studentMap.get(ob.student_id)?.full_name ??
            ''
          ).toLowerCase();
          if (!name.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ga = (a.grade ?? gradeMap.get(a.grade_id))?.sort_order ?? 99;
        const gb = (b.grade ?? gradeMap.get(b.grade_id))?.sort_order ?? 99;
        if (ga !== gb) return ga - gb;
        const nameA = a.student?.full_name ?? studentMap.get(a.student_id)?.full_name ?? '';
        const nameB = b.student?.full_name ?? studentMap.get(b.student_id)?.full_name ?? '';
        const nameDiff = nameA.localeCompare(nameB, 'es');
        if (nameDiff !== 0) return nameDiff;
        return (a.period_month ?? 0) - (b.period_month ?? 0);
      });
  }, [
    obligations,
    studentMap,
    gradeMap,
    schoolYearMap,
    conceptFilter,
    gradeFilter,
    selectedMonth,
    selectedYear,
    searchQuery,
    current.year,
  ]);

  const totalPendingBalance = useMemo(
    () => pendingObligations.reduce((sum, ob) => sum + Number(ob.balance_due ?? 0), 0),
    [pendingObligations]
  );

  const handleConfirmExonerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exonerateTarget) return;
    if (!exonerateReason.trim()) {
      setExonerateError('Ingresa el motivo de la exoneración.');
      return;
    }
    setExonerating(true);
    setExonerateError(null);
    try {
      await onExonerateObligation(exonerateTarget.id, exonerateReason.trim());
      setExonerateTarget(null);
      setExonerateReason('');
    } catch (err) {
      setExonerateError(
        err instanceof Error ? err.message : 'No se pudo exonerar la obligación.'
      );
    } finally {
      setExonerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Obligaciones y alumnos pendientes
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Busca al alumno y revisa el saldo pendiente. Usa «Más filtros» para elegir concepto, mes, año o grado.
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-xs font-medium text-slate-500">
            Pendientes: {pendingObligations.length} obligaciones
          </p>
          <p className="text-xl font-bold text-amber-700 tabular-nums">
            Saldo por cobrar: {formatSoles(totalPendingBalance)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar alumno..."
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
          <div className="grid grid-cols-1 gap-3 sm:col-span-2 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-4">
                    <select
                      aria-label="Concepto"
                      value={conceptFilter}
                      onChange={(e) => setConceptFilter(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-800 focus:border-[#0093B2] focus:outline-none min-h-[44px]"
                    >
                      <option value="all">Todos los conceptos</option>
                      {OBLIGATION_CONCEPTS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
            
                    <select
                      aria-label="Mes pendiente"
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-800 focus:border-[#0093B2] focus:outline-none min-h-[44px]"
                    >
                      <option value="all">Todos los meses</option>
                      {MONTHS_ES.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
            
                    <select
                      aria-label="Año pendiente"
                      value={selectedYear}
                      onChange={(e) => setSelectedYear(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-800 tabular-nums focus:border-[#0093B2] focus:outline-none min-h-[44px]"
                    >
                      <option value="all">Todos los años</option>
                      {years.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
            
                    <select
                      aria-label="Grado escolar"
                      value={gradeFilter}
                      onChange={(e) => setGradeFilter(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-800 focus:border-[#0093B2] focus:outline-none min-h-[44px]"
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
          </div>
        )}
      </div>

      {/* Pending list */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {students.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-slate-700">
              Todavía no hay alumnos registrados en el sistema.
            </p>
          </div>
        ) : pendingObligations.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
            <p className="mt-3 text-base font-bold text-slate-900">
              No hay deudas pendientes para esta selección
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Todas las obligaciones filtradas están pagadas o exoneradas.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {pendingObligations.map((ob) => {
              const student = studentMap.get(ob.student_id);
              const grade = ob.grade ?? gradeMap.get(ob.grade_id);
              const obYear = schoolYearMap.get(ob.school_year_id);
              const isPartial = ob.amount_paid > 0;

              return (
                <li
                  key={ob.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-50/70"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-base font-bold text-slate-900">
                        {ob.student?.full_name ?? student?.full_name ?? 'Alumno'}
                      </p>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          isPartial
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {isPartial ? 'Pago parcial' : 'Pendiente'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      <span>{grade?.name ?? 'Sin matrícula'}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-semibold text-slate-700">
                        {formatObligationPeriod(ob.concept, ob.period_month, obYear)}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums">
                        Total: {formatSoles(ob.amount_total)} · Pagado:{' '}
                        {formatSoles(ob.amount_paid)} · Saldo:{' '}
                        <strong className="text-amber-700">{formatSoles(ob.balance_due)}</strong>
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {ob.amount_paid <= 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setExonerateTarget(ob);
                          setExonerateReason('');
                          setExonerateError(null);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap min-h-[44px]"
                      >
                        <ShieldOff className="h-3.5 w-3.5" />
                        <span>Exonerar</span>
                      </button>
                    )}

                    {student && (
                      <button
                        type="button"
                        onClick={() => onPayPendingObligation(student, ob)}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#003B82] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#002D66] whitespace-nowrap min-h-[44px]"
                      >
                        <Wallet className="h-4 w-4" />
                        <span>Registrar pago</span>
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Exoneration Modal */}
      {exonerateTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmExonerate}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Exonerar obligación</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  La obligación quedará exonerada y no podrá recibir pagos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExonerateTarget(null)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label="Cerrar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <p className="font-bold text-slate-900">
                {exonerateTarget.student?.full_name ??
                  studentMap.get(exonerateTarget.student_id)?.full_name ??
                  'Alumno'}
              </p>
              <p>
                {formatObligationPeriod(
                  exonerateTarget.concept,
                  exonerateTarget.period_month,
                  schoolYearMap.get(exonerateTarget.school_year_id)
                )}{' '}
                · {formatSoles(exonerateTarget.amount_total)}
              </p>
            </div>

            <div>
              <label
                htmlFor="exonerate-reason"
                className="block text-sm font-semibold text-slate-800"
              >
                Motivo de exoneración *
              </label>
              <textarea
                id="exonerate-reason"
                rows={3}
                required
                value={exonerateReason}
                onChange={(e) => setExonerateReason(e.target.value)}
                placeholder="Ej. Beca completa aprobada por dirección"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0093B2] focus:outline-none"
              />
            </div>

            {exonerateError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {exonerateError}
              </p>
            )}

            <div className="flex gap-3 pt-1">
              <button
                type="submit"
                disabled={exonerating}
                className="flex-1 rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 min-h-[44px]"
              >
                {exonerating ? 'Exonerando...' : 'Confirmar exoneración'}
              </button>
              <button
                type="button"
                onClick={() => setExonerateTarget(null)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 min-h-[44px]"
              >
                Cancelar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
