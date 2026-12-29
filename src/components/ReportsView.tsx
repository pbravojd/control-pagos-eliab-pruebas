import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  MONTHS_ES,
  OBLIGATION_CONCEPTS,
  formatSoles,
  getCurrentPeruMonthYear,
  getGradeLevelName,
  getMonthName,
  getOrderedLevels,
  isObligationExonerated,
  isObligationPaid,
  isPaymentAnnulled,
  isPensionConcept,
  normalizeConceptLabel,
} from '../lib/constants';
import type { Grade, Payment, Student, StudentObligation } from '../types';

interface ReportsViewProps {
  grades: Grade[];
  students: Student[];
  obligations: StudentObligation[];
  payments: Payment[];
}

interface GradeReportRow {
  grade: Grade;
  totalStudents: number;
  paidCount: number;
  pendingCount: number;
  yapeTotal: number;
  transferTotal: number;
  cashTotal: number;
  grandTotal: number;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  grades,
  students,
  obligations,
  payments,
}) => {
  const current = getCurrentPeruMonthYear();
  const [selectedMonth, setSelectedMonth] = useState<number>(current.month);
  const [selectedYear, setSelectedYear] = useState<number>(current.year);
  const [conceptFilter, setConceptFilter] = useState<string>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const years = useMemo(() => {
    const list = [current.year - 1, current.year, current.year + 1];
    payments.forEach((p) => {
      if (!list.includes(p.payment_year)) list.push(p.payment_year);
    });
    return list.sort((a, b) => b - a);
  }, [current.year, payments]);

  const orderedLevels = useMemo(() => getOrderedLevels(grades), [grades]);

  const rows: GradeReportRow[] = useMemo(() => {
    const activePeriodPayments = payments
      .filter((p) => !isPaymentAnnulled(p.status))
      .filter((p) => p.payment_month === selectedMonth && p.payment_year === selectedYear)
      .filter(
        (p) => conceptFilter === 'all' || normalizeConceptLabel(p.concept) === conceptFilter
      );

    const periodObligations = obligations.filter((o) => {
      if (conceptFilter !== 'all' && normalizeConceptLabel(o.concept) !== conceptFilter) {
        return false;
      }
      if (isPensionConcept(o.concept)) {
        return o.period_month === selectedMonth;
      }
      return conceptFilter !== 'Pensiones';
    });

    return grades
      .filter((g) => (levelFilter === 'all' ? true : getGradeLevelName(g) === levelFilter))
      .map((grade) => {
        const gradeStudents = students.filter((s) => s.active && s.grade_id === grade.id);
        const gradePayments = activePeriodPayments.filter((p) => p.grade_id === grade.id);
        const gradeObs = periodObligations.filter((o) => o.grade_id === grade.id);

        let paidCount = 0;
        let pendingCount = 0;
        if (gradeObs.length > 0) {
          const pendingIds = new Set(
            gradeObs
              .filter(
                (o) =>
                  !isObligationExonerated(o.status) &&
                  !isObligationPaid(o.status, o.balance_due) &&
                  o.balance_due > 0
              )
              .map((o) => o.student_id)
          );
          const paidOrExoneratedIds = new Set(
            gradeObs
              .filter(
                (o) =>
                  !pendingIds.has(o.student_id) &&
                  (isObligationPaid(o.status, o.balance_due) || isObligationExonerated(o.status))
              )
              .map((o) => o.student_id)
          );
          pendingCount = gradeStudents.filter((s) => pendingIds.has(s.id)).length;
          paidCount = gradeStudents.filter((s) => paidOrExoneratedIds.has(s.id)).length;
        } else {
          const paidStudentIds = new Set(gradePayments.map((p) => p.student_id));
          paidCount = gradeStudents.filter((s) => paidStudentIds.has(s.id)).length;
          pendingCount = Math.max(gradeStudents.length - paidCount, 0);
        }

        const yapeTotal = gradePayments
          .filter((p) => p.payment_method === 'Yape')
          .reduce((sum, p) => sum + Number(p.amount), 0);
        const transferTotal = gradePayments
          .filter((p) => p.payment_method === 'Transferencia')
          .reduce((sum, p) => sum + Number(p.amount), 0);
        const cashTotal = gradePayments
          .filter((p) => p.payment_method === 'Efectivo')
          .reduce((sum, p) => sum + Number(p.amount), 0);
        const otherTotal = gradePayments
          .filter(
            (p) =>
              p.payment_method !== 'Yape' &&
              p.payment_method !== 'Transferencia' &&
              p.payment_method !== 'Efectivo'
          )
          .reduce((sum, p) => sum + Number(p.amount), 0);

        return {
          grade,
          totalStudents: gradeStudents.length,
          paidCount,
          pendingCount,
          yapeTotal,
          transferTotal,
          cashTotal,
          grandTotal: yapeTotal + transferTotal + cashTotal + otherTotal,
        };
      });
  }, [
    grades,
    students,
    obligations,
    payments,
    selectedMonth,
    selectedYear,
    conceptFilter,
    levelFilter,
  ]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        students: acc.students + r.totalStudents,
        paid: acc.paid + r.paidCount,
        pending: acc.pending + r.pendingCount,
        yape: acc.yape + r.yapeTotal,
        transfer: acc.transfer + r.transferTotal,
        cash: acc.cash + r.cashTotal,
        grand: acc.grand + r.grandTotal,
      }),
      { students: 0, paid: 0, pending: 0, yape: 0, transfer: 0, cash: 0, grand: 0 }
    );
  }, [rows]);

  const handleExportCsv = () => {
    const header = [
      'Nivel',
      'Grado',
      'Alumnos activos',
      'Al día',
      'Pendientes',
      'Yape (S/)',
      'Transferencia (S/)',
      'Efectivo (S/)',
      'Total recaudado (S/)',
    ];

    const body = rows.map((r) => [
      getGradeLevelName(r.grade),
      r.grade.name,
      String(r.totalStudents),
      String(r.paidCount),
      String(r.pendingCount),
      r.yapeTotal.toFixed(2),
      r.transferTotal.toFixed(2),
      r.cashTotal.toFixed(2),
      r.grandTotal.toFixed(2),
    ]);

    body.push([
      'TOTAL',
      '',
      String(totals.students),
      String(totals.paid),
      String(totals.pending),
      totals.yape.toFixed(2),
      totals.transfer.toFixed(2),
      totals.cash.toFixed(2),
      totals.grand.toFixed(2),
    ]);

    const csv = [header, ...body]
      .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `reporte-pagos-${getMonthName(selectedMonth).toLowerCase()}-${selectedYear}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Reportes por grado y mes
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Recaudación y cumplimiento de {getMonthName(selectedMonth)} {selectedYear}. Elige mes y año; los demás criterios están en «Más filtros».
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#003B82] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#002D66] whitespace-nowrap min-h-[44px]"
        >
          <Download className="h-4 w-4" />
          <span>Descargar CSV</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <select
          aria-label="Mes del reporte"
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
          aria-label="Año del reporte"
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

        <button type="button" onClick={() => setShowMoreFilters((value) => !value)} className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold text-[#003B82] hover:bg-slate-50 min-h-[44px]">
          {showMoreFilters ? 'Ocultar filtros' : 'Más filtros'}
        </button>
        {showMoreFilters && (
          <div className="flex flex-wrap gap-3 w-full">
                    <select
                      aria-label="Concepto del reporte"
                      value={conceptFilter}
                      onChange={(e) => setConceptFilter(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-[#0093B2] focus:outline-none min-h-[44px]"
                    >
                      <option value="all">Todos los conceptos</option>
                      {OBLIGATION_CONCEPTS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
            
                    <select
                      aria-label="Nivel educativo"
                      value={levelFilter}
                      onChange={(e) => setLevelFilter(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-[#0093B2] focus:outline-none min-h-[44px]"
                    >
                      <option value="all">Todos los niveles</option>
                      {orderedLevels.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
          </div>
        )}
      </div>

      {/* Summary Totals Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
          <p className="text-xs font-semibold text-emerald-800">Total recaudado</p>
          <p className="mt-1.5 text-2xl font-bold text-[#003B82] tabular-nums">
            {formatSoles(totals.grand)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Yape</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {formatSoles(totals.yape)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Transferencia</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {formatSoles(totals.transfer)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Efectivo</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {formatSoles(totals.cash)}
          </p>
        </div>
      </div>

      {/* Report Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-5 py-3.5">Grado escolar</th>
                <th className="px-4 py-3.5 text-right">Alumnos</th>
                <th className="px-4 py-3.5 text-right">Al día</th>
                <th className="px-4 py-3.5 text-right">Pendientes</th>
                <th className="px-4 py-3.5 text-right">Yape</th>
                <th className="px-4 py-3.5 text-right">Transferencia</th>
                <th className="px-4 py-3.5 text-right">Efectivo</th>
                <th className="px-5 py-3.5 text-right">Total S/</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.grade.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5 font-semibold text-slate-900 whitespace-nowrap">
                    <span>{r.grade.name}</span>
                    <span className="ml-2 text-xs font-normal text-slate-400">
                      {getGradeLevelName(r.grade)}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-right text-slate-700 tabular-nums">
                    {r.totalStudents}
                  </td>
                  <td className="px-4 py-3.5 text-right font-semibold text-emerald-700 tabular-nums">
                    {r.paidCount}
                  </td>
                  <td className="px-4 py-3.5 text-right font-semibold text-amber-700 tabular-nums">
                    {r.pendingCount}
                  </td>
                  <td className="px-4 py-3.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                    {formatSoles(r.yapeTotal)}
                  </td>
                  <td className="px-4 py-3.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                    {formatSoles(r.transferTotal)}
                  </td>
                  <td className="px-4 py-3.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                    {formatSoles(r.cashTotal)}
                  </td>
                  <td className="px-5 py-3.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                    {formatSoles(r.grandTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-900">
              <tr>
                <td className="px-5 py-4">Total general</td>
                <td className="px-4 py-4 text-right tabular-nums">{totals.students}</td>
                <td className="px-4 py-4 text-right text-emerald-700 tabular-nums">{totals.paid}</td>
                <td className="px-4 py-4 text-right text-amber-700 tabular-nums">
                  {totals.pending}
                </td>
                <td className="px-4 py-4 text-right tabular-nums whitespace-nowrap">
                  {formatSoles(totals.yape)}
                </td>
                <td className="px-4 py-4 text-right tabular-nums whitespace-nowrap">
                  {formatSoles(totals.transfer)}
                </td>
                <td className="px-4 py-4 text-right tabular-nums whitespace-nowrap">
                  {formatSoles(totals.cash)}
                </td>
                <td className="px-5 py-4 text-right text-[#003B82] tabular-nums whitespace-nowrap">
                  {formatSoles(totals.grand)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
