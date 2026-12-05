import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  Search,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import {
  OBLIGATION_CONCEPTS,
  PAYMENT_METHODS,
  formatObligationPeriod,
  formatPeruDateTime,
  formatSoles,
  getGradeLevelName,
  getMonthName,
  getOrderedLevels,
  getPeruDateTimeLocalValue,
  isObligationExonerated,
  isObligationPaid,
  isPaymentAnnulled,
  isPensionConcept,
  normalizeConceptLabel,
  peruLocalToIso,
} from '../lib/constants';
import { PaymentReceiptModal } from './PaymentReceiptModal';
import type {
  Grade,
  Payment,
  PaymentMethod,
  PaymentPrefill,
  SchoolYear,
  Student,
  StudentObligation,
} from '../types';

interface RegisterPaymentViewProps {
  grades: Grade[];
  students: Student[];
  obligations: StudentObligation[];
  payments: Payment[];
  schoolYears: SchoolYear[];
  prefill: PaymentPrefill | null;
  onClearPrefill: () => void;
  onCreatePayment: (input: {
    obligation_id: string;
    amount: number;
    payment_method: PaymentMethod;
    payment_date: string;
    reference_number?: string;
    notes?: string;
  }) => Promise<Payment>;
  onGoToStudents: () => void;
}

export const RegisterPaymentView: React.FC<RegisterPaymentViewProps> = ({
  grades,
  students,
  obligations,
  payments,
  schoolYears,
  prefill,
  onClearPrefill,
  onCreatePayment,
  onGoToStudents,
}) => {
  const [selectedGradeId, setSelectedGradeId] = useState<string>(
    prefill?.gradeId ?? grades[0]?.id ?? ''
  );
  const [selectedLevel, setSelectedLevel] = useState<string>(() => {
    const initialGrade = grades.find((grade) => grade.id === (prefill?.gradeId ?? grades[0]?.id));
    return (initialGrade ? getGradeLevelName(initialGrade) : '') || getOrderedLevels(grades)[0] || '';
  });
  const [selectedStudentId, setSelectedStudentId] = useState<string>(prefill?.studentId ?? '');
  const [selectedObligationId, setSelectedObligationId] = useState<string>(
    prefill?.obligationId ?? ''
  );
  const [studentSearch, setStudentSearch] = useState('');

  const [amount, setAmount] = useState<string>('');
  const [method, setMethod] = useState<PaymentMethod>('Yape');
  const [paidAtLocal, setPaidAtLocal] = useState<string>(() => getPeruDateTimeLocalValue());
  const [referenceNumber, setReferenceNumber] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [lastCreatedPayment, setLastCreatedPayment] = useState<Payment | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);

  const schoolYearMap = useMemo(
    () => new Map(schoolYears.map((y) => [y.id, y.year])),
    [schoolYears]
  );

  // Sync incoming prefill when navigating from Pending or Students view
  useEffect(() => {
    if (!prefill) return;
    if (prefill.gradeId) {
      setSelectedGradeId(prefill.gradeId);
      const prefilledGrade = grades.find((grade) => grade.id === prefill.gradeId);
      if (prefilledGrade) setSelectedLevel(getGradeLevelName(prefilledGrade));
    }
    if (prefill.studentId) {
      setSelectedStudentId(prefill.studentId);
      const studentObs = obligations.filter((o) => o.student_id === prefill.studentId);
      let targetOb: StudentObligation | undefined;
      if (prefill.obligationId) {
        targetOb = studentObs.find((o) => o.id === prefill.obligationId);
      } else if (prefill.month) {
        targetOb = studentObs.find(
          (o) => isPensionConcept(o.concept) && o.period_month === prefill.month
        );
      }
      if (!targetOb) {
        targetOb = studentObs.find(
          (o) => !isObligationExonerated(o.status) && o.balance_due > 0
        );
      }
      if (targetOb) {
        setSelectedObligationId(targetOb.id);
        setAmount(targetOb.balance_due > 0 ? String(targetOb.balance_due) : '');
      } else {
        setSelectedObligationId('');
      }
    }
    setPaidAtLocal(getPeruDateTimeLocalValue());
    setFeedback(null);
    onClearPrefill();
  }, [prefill, obligations, onClearPrefill]);

  const orderedLevels = useMemo(() => getOrderedLevels(grades), [grades]);
  const levelGrades = useMemo(
    () => grades.filter((grade) => getGradeLevelName(grade) === selectedLevel),
    [grades, selectedLevel]
  );

  useEffect(() => {
    const currentGrade = grades.find((grade) => grade.id === selectedGradeId);
    if (currentGrade) {
      const gradeLevel = getGradeLevelName(currentGrade);
      if (gradeLevel !== selectedLevel) setSelectedLevel(gradeLevel);
    } else if (!selectedLevel && orderedLevels.length > 0) {
      setSelectedLevel(orderedLevels[0]);
    }
  }, [grades, selectedGradeId, selectedLevel, orderedLevels]);

  const effectiveGradeId = levelGrades.some((grade) => grade.id === selectedGradeId)
    ? selectedGradeId
    : levelGrades[0]?.id ?? '';

  const gradeStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return students
      .filter((s) => s.active && s.grade_id === effectiveGradeId)
      .filter((s) => (!q ? true : s.full_name.toLowerCase().includes(q)));
  }, [students, effectiveGradeId, studentSearch]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) ?? null,
    [students, selectedStudentId]
  );

  const selectedGrade = useMemo(
    () => grades.find((g) => g.id === effectiveGradeId) ?? null,
    [grades, effectiveGradeId]
  );

  const studentObligations = useMemo(() => {
    if (!selectedStudent) return [];
    const conceptOrder = new Map<string, number>(
      OBLIGATION_CONCEPTS.map((c, idx) => [c, idx])
    );
    return obligations
      .filter((o) => o.student_id === selectedStudent.id)
      .sort((a, b) => {
        const ca = conceptOrder.get(normalizeConceptLabel(a.concept)) ?? 99;
        const cb = conceptOrder.get(normalizeConceptLabel(b.concept)) ?? 99;
        if (ca !== cb) return ca - cb;
        return (a.period_month ?? 0) - (b.period_month ?? 0);
      });
  }, [obligations, selectedStudent]);

  const nonPensionObligations = useMemo(
    () => studentObligations.filter((o) => !isPensionConcept(o.concept)),
    [studentObligations]
  );

  const pensionObligations = useMemo(
    () =>
      studentObligations
        .filter((o) => isPensionConcept(o.concept))
        .sort((a, b) => (a.period_month ?? 0) - (b.period_month ?? 0)),
    [studentObligations]
  );

  const selectedObligation = useMemo(
    () =>
      studentObligations.find((o) => o.id === selectedObligationId) ??
      studentObligations.find((o) => !isObligationExonerated(o.status) && o.balance_due > 0) ??
      studentObligations[0] ??
      null,
    [studentObligations, selectedObligationId]
  );

  const obligationPayments = useMemo(() => {
    if (!selectedObligation) return [];
    return payments.filter((p) => p.obligation_id === selectedObligation.id);
  }, [payments, selectedObligation]);

  const handleSelectLevel = (newLevel: string) => {
    setSelectedLevel(newLevel);
    const firstGrade = grades.find((grade) => getGradeLevelName(grade) === newLevel);
    handleSelectGrade(firstGrade?.id ?? '');
  };

  const handleSelectGrade = (newGradeId: string) => {
    setSelectedGradeId(newGradeId);
    const nextGrade = grades.find((grade) => grade.id === newGradeId);
    if (nextGrade) setSelectedLevel(getGradeLevelName(nextGrade));
    setSelectedStudentId('');
    setSelectedObligationId('');
    setAmount('');
    setStudentSearch('');
    setFeedback(null);
    setLastCreatedPayment(null);
  };

  const handleSelectStudent = (student: Student) => {
    setSelectedStudentId(student.id);
    const obs = obligations.filter((o) => o.student_id === student.id);
    const firstPayable =
      obs.find((o) => !isObligationExonerated(o.status) && o.balance_due > 0) ?? obs[0];
    if (firstPayable) {
      setSelectedObligationId(firstPayable.id);
      setAmount(firstPayable.balance_due > 0 ? String(firstPayable.balance_due) : '');
    } else {
      setSelectedObligationId('');
      setAmount('');
    }
    setPaidAtLocal(getPeruDateTimeLocalValue());
    setFeedback(null);
    setLastCreatedPayment(null);
  };

  const handleSelectObligation = (ob: StudentObligation) => {
    setSelectedObligationId(ob.id);
    setAmount(
      !isObligationExonerated(ob.status) && ob.balance_due > 0
        ? String(ob.balance_due)
        : ''
    );
    setFeedback(null);
    setLastCreatedPayment(null);
  };

  const handleSetCurrentPeruTime = () => {
    setPaidAtLocal(getPeruDateTimeLocalValue());
  };

  const isExonerated = selectedObligation
    ? isObligationExonerated(selectedObligation.status)
    : false;
  const isFullyPaid = selectedObligation
    ? isObligationPaid(selectedObligation.status, selectedObligation.balance_due) ||
      (!isExonerated && selectedObligation.balance_due <= 0)
    : false;
  const numericAmount = Number(amount);
  const isIncorrectAmount =
    selectedObligation !== null &&
    !Number.isNaN(numericAmount) &&
    Math.abs(numericAmount - selectedObligation.balance_due) > 0.0001;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!selectedStudent) {
      setFeedback({ type: 'error', text: 'Primero selecciona un alumno de la lista.' });
      return;
    }

    if (!selectedObligation) {
      setFeedback({
        type: 'error',
        text: 'El alumno no tiene obligaciones registradas (Matrícula, Cuota pedagógica o Pensiones).',
      });
      return;
    }

    if (isExonerated) {
      setFeedback({
        type: 'error',
        text: 'No se pueden registrar pagos sobre una obligación exonerada.',
      });
      return;
    }

    if (isFullyPaid || selectedObligation.balance_due <= 0) {
      setFeedback({
        type: 'error',
        text: 'Esta obligación ya fue pagada en su totalidad.',
      });
      return;
    }

    if (Number.isNaN(numericAmount) || numericAmount <= 0) {
      setFeedback({ type: 'error', text: 'Ingresa un monto válido en soles mayor a 0.' });
      return;
    }

    if (isIncorrectAmount) {
      setFeedback({
        type: 'error',
        text: `No se permiten pagos parciales ni pagos por exceso. Debes cancelar el saldo completo (${formatSoles(
          selectedObligation.balance_due
        )}).`,
      });
      return;
    }

    setSubmitting(true);
    setLastCreatedPayment(null);
    try {
      const createdPayment = await onCreatePayment({
        obligation_id: selectedObligation.id,
        amount: numericAmount,
        payment_method: method,
        payment_date: peruLocalToIso(paidAtLocal),
        reference_number: referenceNumber.trim() || undefined,
        notes: notes.trim() || undefined,
      });

      const periodLabel = formatObligationPeriod(
        selectedObligation.concept,
        selectedObligation.period_month,
        schoolYearMap.get(selectedObligation.school_year_id)
      );
      const remainingAfter = Math.max(selectedObligation.balance_due - numericAmount, 0);
      setAmount(remainingAfter > 0 ? remainingAfter.toFixed(2) : '');
      setReferenceNumber('');
      setNotes('');
      setPaidAtLocal(getPeruDateTimeLocalValue());
      setLastCreatedPayment(createdPayment);
      setFeedback({
        type: 'success',
        text: `Pago registrado: ${selectedStudent.full_name} · ${periodLabel} (${formatSoles(
          numericAmount
        )} · ${method}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo registrar el pago.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const methodIcon = (m: PaymentMethod) => {
    if (m === 'Yape') return <Smartphone className="h-5 w-5" />;
    if (m === 'Transferencia') return <Building2 className="h-5 w-5" />;
    return <Banknote className="h-5 w-5" />;
  };

  const obligationStatusBadge = (ob: StudentObligation) => {
    if (isObligationExonerated(ob.status)) {
      return { text: 'Exonerado', cls: 'text-slate-600' };
    }
    if (isObligationPaid(ob.status, ob.balance_due) || ob.balance_due <= 0) {
      return { text: 'Pagado', cls: 'text-emerald-700' };
    }
    if (ob.amount_paid > 0) {
      return { text: 'Parcial', cls: 'text-amber-700' };
    }
    return { text: 'Pendiente', cls: 'text-slate-500' };
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Registrar pago</h2>
        <p className="mt-1 text-sm text-slate-600">
          Paso 1: Elige el nivel. Paso 2: Elige el grado. Paso 3: Selecciona al alumno y registra el pago de su obligación.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Step 1 & 2: Grade + Student Selector */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-5">
          <div className="space-y-3">
            <label htmlFor="pay-level-select" className="block text-sm font-bold text-slate-900">
              1. Selecciona el nivel educativo
            </label>
            <select
              id="pay-level-select"
              value={selectedLevel}
              onChange={(e) => handleSelectLevel(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-medium text-slate-900 focus:border-[#0093B2] focus:outline-none focus:ring-2 focus:ring-[#0093B2]/20 min-h-[48px]"
            >
              {orderedLevels.map((level) => <option key={level} value={level}>{level}</option>)}
            </select>
            <label htmlFor="pay-grade-select" className="block text-sm font-bold text-slate-900">
              2. Selecciona el grado o año
            </label>
            <select
              id="pay-grade-select"
              value={effectiveGradeId}
              onChange={(e) => handleSelectGrade(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-medium text-slate-900 focus:border-[#0093B2] focus:outline-none focus:ring-2 focus:ring-[#0093B2]/20 min-h-[48px]"
            >
              {levelGrades.map((grade) => <option key={grade.id} value={grade.id}>{grade.name}</option>)}
            </select>
          </div>

          <div className="mt-6">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-slate-900">
                2. Alumnos en {selectedGrade?.name ?? 'este grado'} ({gradeStudents.length})
              </p>
            </div>

            <div className="relative mt-2.5">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Filtrar alumno..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 focus:border-[#0093B2] focus:bg-white focus:outline-none min-h-[44px]"
              />
            </div>

            {gradeStudents.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                <p className="text-sm font-medium text-slate-700">
                  No hay alumnos matriculados en {selectedGrade?.name ?? 'este grado'}.
                </p>
                <button
                  type="button"
                  onClick={onGoToStudents}
                  className="mt-3 rounded-xl bg-[#003B82] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#002D66] min-h-[44px]"
                >
                  Ir a registrar alumnos
                </button>
              </div>
            ) : (
              <ul className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pr-1">
                {gradeStudents.map((student) => {
                  const isSelected = selectedStudent?.id === student.id;
                  const studentPending = obligations
                    .filter(
                      (o) =>
                        o.student_id === student.id &&
                        !isObligationExonerated(o.status) &&
                        o.balance_due > 0
                    )
                    .reduce((sum, o) => sum + o.balance_due, 0);

                  return (
                    <li key={student.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectStudent(student)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors min-h-[56px] ${
                          isSelected
                            ? 'border-[#003B82] bg-[#EAF1FA] text-[#003B82]'
                            : 'border-slate-200 bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold">{student.full_name}</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            <span
                              className={
                                studentPending > 0
                                  ? 'font-medium text-amber-700 tabular-nums'
                                  : 'font-semibold text-emerald-700'
                              }
                            >
                              {studentPending > 0
                                ? `Saldo pendiente: ${formatSoles(studentPending)}`
                                : 'Sin deuda pendiente'}
                            </span>
                          </p>
                        </div>
                        {isSelected && <UserCheck className="h-5 w-5 shrink-0 text-[#003B82]" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Step 3: Obligation Selector & Payment Form */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-7">
          {!selectedStudent ? (
            <div className="py-14 text-center">
              <p className="text-base font-bold text-slate-800">
                Selecciona un alumno de la lista
              </p>
              <p className="mt-1.5 text-sm text-slate-500">
                Al tocar un alumno aparecerán aquí sus obligaciones (Matrícula, Cuota pedagógica y Pensiones) y el formulario de cobro.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="flex flex-col gap-1 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500">3. Registrando pago para</p>
                  <h3 className="text-xl font-bold text-slate-900">{selectedStudent.full_name}</h3>
                  <p className="text-sm text-slate-600">
                    {selectedGrade?.name}
                  </p>
                </div>
                {selectedObligation && (
                  <div className="text-left sm:text-right">
                    <p className="text-xs text-slate-500">Saldo pendiente seleccionado</p>
                    <p className="text-lg font-bold text-[#003B82] tabular-nums">
                      {formatSoles(selectedObligation.balance_due)}
                    </p>
                  </div>
                )}
              </div>

              {studentObligations.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                  <p className="text-sm font-semibold text-slate-700">
                    Este alumno no tiene obligaciones registradas aún.
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Verifica que el alumno cuente con una matrícula activa en el año escolar vigente.
                  </p>
                </div>
              ) : (
                <>
                  {/* Matrícula & Cuota pedagógica */}
                  {nonPensionObligations.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-slate-600">
                        Conceptos únicos de matrícula:
                      </p>
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {nonPensionObligations.map((ob) => {
                          const isCurrent = selectedObligation?.id === ob.id;
                          const badge = obligationStatusBadge(ob);
                          return (
                            <button
                              key={ob.id}
                              type="button"
                              onClick={() => handleSelectObligation(ob)}
                              className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors min-h-[52px] ${
                                isCurrent
                                  ? 'border-[#003B82] bg-[#003B82] text-white'
                                  : isObligationPaid(ob.status, ob.balance_due)
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950 hover:bg-emerald-100'
                                  : isObligationExonerated(ob.status)
                                  ? 'border-slate-200 bg-slate-100 text-slate-600'
                                  : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                              }`}
                            >
                              <div>
                                <span className="block text-sm font-bold">
                                  {normalizeConceptLabel(ob.concept)}
                                </span>
                                <span
                                  className={`block text-[11px] ${
                                    isCurrent ? 'text-sky-100' : badge.cls
                                  }`}
                                >
                                  {badge.text} · Total {formatSoles(ob.amount_total)}
                                </span>
                              </div>
                              <span className="text-xs font-bold tabular-nums">
                                {ob.balance_due > 0 ? `Saldo ${formatSoles(ob.balance_due)}` : 'S/ 0.00'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Pensiones mensuales */}
                  {pensionObligations.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-slate-600">
                        Pensiones mensuales (toca un mes para seleccionarlo):
                      </p>
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                        {pensionObligations.map((ob) => {
                          const isCurrent = selectedObligation?.id === ob.id;
                          const badge = obligationStatusBadge(ob);
                          const paid = isObligationPaid(ob.status, ob.balance_due);
                          const exonerated = isObligationExonerated(ob.status);
                          return (
                            <button
                              key={ob.id}
                              type="button"
                              onClick={() => handleSelectObligation(ob)}
                              className={`rounded-xl border px-2 py-2 text-center transition-colors min-h-[54px] ${
                                isCurrent
                                  ? 'border-[#003B82] bg-[#003B82] text-white'
                                  : paid
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                                  : exonerated
                                  ? 'border-slate-200 bg-slate-100 text-slate-500'
                                  : ob.amount_paid > 0
                                  ? 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span className="block text-xs font-bold">
                                {ob.period_month ? getMonthName(ob.period_month) : 'Pensión'}
                              </span>
                              <span
                                className={`block text-[10px] font-medium ${
                                  isCurrent ? 'text-sky-100' : badge.cls
                                }`}
                              >
                                {badge.text}
                              </span>
                              <span
                                className={`block text-[10px] tabular-nums ${
                                  isCurrent ? 'text-white' : 'text-slate-600'
                                }`}
                              >
                                {ob.balance_due > 0 ? formatSoles(ob.balance_due) : 'S/ 0.00'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Selected Obligation Summary */}
                  {selectedObligation && (
                    <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center">
                      <div>
                        <p className="text-[11px] font-medium text-slate-500">Total obligación</p>
                        <p className="text-sm font-bold text-slate-900 tabular-nums">
                          {formatSoles(selectedObligation.amount_total)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-slate-500">Ya pagado</p>
                        <p className="text-sm font-bold text-emerald-700 tabular-nums">
                          {formatSoles(selectedObligation.amount_paid)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-slate-500">Saldo pendiente</p>
                        <p className="text-sm font-bold text-amber-700 tabular-nums">
                          {formatSoles(selectedObligation.balance_due)}
                        </p>
                      </div>
                    </div>
                  )}

                  {isExonerated && selectedObligation && (
                    <div
                      role="alert"
                      className="flex items-start gap-3 rounded-xl border border-slate-300 bg-slate-100 p-4 text-sm text-slate-800"
                    >
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-slate-600" />
                      <div>
                        <p className="font-bold">Obligación exonerada</p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {selectedObligation.exoneration_reason
                            ? `Motivo: ${selectedObligation.exoneration_reason}. `
                            : ''}
                          No está permitido registrar pagos sobre obligaciones exoneradas.
                        </p>
                      </div>
                    </div>
                  )}

                  {isFullyPaid && !isExonerated && (
                    <div
                      role="status"
                      className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
                    >
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                      <div>
                        <p className="font-bold">Obligación pagada al 100%</p>
                        <p className="mt-0.5 text-xs text-emerald-800">
                          El saldo pendiente es S/ 0.00. Selecciona otra obligación con saldo para cobrar.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Amount + Overpayment Guard */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="pay-amount" className="block text-sm font-semibold text-slate-800">
                        Monto a pagar en soles (S/)
                      </label>
                      <input
                        id="pay-amount"
                        type="number"
                        min="0.01"
                        max={selectedObligation?.balance_due || undefined}
                        step="0.01"
                        required
                        disabled={isExonerated || isFullyPaid}
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-base font-bold text-slate-900 tabular-nums focus:border-[#0093B2] focus:outline-none disabled:bg-slate-100 min-h-[48px]"
                      />
                      <p className="mt-1 text-xs text-slate-500">
                        Debes cancelar el saldo pendiente completo en un solo pago.
                      </p>
                    </div>

                    <div>
                      <label htmlFor="pay-reference" className="block text-sm font-semibold text-slate-800">
                        N° de operación / referencia (opcional)
                      </label>
                      <input
                        id="pay-reference"
                        type="text"
                        disabled={isExonerated || isFullyPaid}
                        value={referenceNumber}
                        onChange={(e) => setReferenceNumber(e.target.value)}
                        placeholder="Ej. 482910"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-900 tabular-nums focus:border-[#0093B2] focus:outline-none disabled:bg-slate-100 min-h-[48px]"
                      />
                    </div>
                  </div>

                  {isIncorrectAmount && selectedObligation && (
                    <div
                      role="alert"
                      className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
                    >
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                      <div>
                        <p className="font-bold">
                          {numericAmount < selectedObligation.balance_due
                            ? 'Pago parcial no permitido'
                            : 'Sobrepago no permitido'}
                        </p>
                        <p className="mt-0.5 text-xs text-red-800">
                          {numericAmount < selectedObligation.balance_due
                            ? `El monto ingresado (${formatSoles(numericAmount)}) es menor que el saldo pendiente. Debes cancelar el saldo completo de ${formatSoles(selectedObligation.balance_due)} en un solo pago.`
                            : `El monto ingresado (${formatSoles(numericAmount)}) supera el saldo pendiente de ${formatSoles(selectedObligation.balance_due)}.`}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Payment Method Big Buttons */}
                  <div>
                    <span className="block text-sm font-semibold text-slate-800">
                      Método de pago
                    </span>
                    <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {PAYMENT_METHODS.map((m) => {
                        const active = method === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setMethod(m)}
                            className={`flex items-center justify-center gap-2.5 rounded-xl border px-4 py-3.5 text-sm font-bold transition-colors min-h-[52px] ${
                              active
                                ? 'border-[#003B82] bg-[#003B82] text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {methodIcon(m)}
                            <span>{m}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Peru Date & Time */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="pay-datetime" className="block text-sm font-semibold text-slate-800">
                        Fecha y hora del pago (Hora de Perú)
                      </label>
                      <button
                        type="button"
                        onClick={handleSetCurrentPeruTime}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#007A94] hover:underline min-h-[32px]"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        <span>Usar hora actual de Perú</span>
                      </button>
                    </div>
                    <input
                      id="pay-datetime"
                      type="datetime-local"
                      required
                      value={paidAtLocal}
                      onChange={(e) => setPaidAtLocal(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 tabular-nums focus:border-[#0093B2] focus:outline-none min-h-[48px]"
                    />
                  </div>

                  {/* Optional note */}
                  <div>
                    <label htmlFor="pay-notes" className="block text-sm font-semibold text-slate-800">
                      Observación (opcional)
                    </label>
                    <input
                      id="pay-notes"
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ej. Pago realizado por el apoderado"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 focus:border-[#0093B2] focus:outline-none min-h-[44px]"
                    />
                  </div>

                  {obligationPayments.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <p className="text-xs font-semibold text-slate-700">
                        Historial de pagos en esta obligación ({obligationPayments.length})
                      </p>
                      <ul className="mt-2 space-y-1.5 text-xs">
                        {obligationPayments.map((p) => {
                          const annulled = isPaymentAnnulled(p.status);
                          return (
                            <li
                              key={p.id}
                              className={`flex items-center justify-between gap-2 ${
                                annulled ? 'text-slate-400' : 'text-slate-700'
                              }`}
                            >
                              <span className={annulled ? 'line-through' : ''}>
                                {formatPeruDateTime(p.payment_date)} · {p.payment_method}
                                {p.reference_number ? ` · Op. ${p.reference_number}` : ''}
                                {annulled ? ' (Anulado)' : ''}
                              </span>
                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`font-semibold tabular-nums ${
                                    annulled ? 'line-through' : ''
                                  }`}
                                >
                                  {formatSoles(p.amount)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setReceiptPayment(p)}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#0093B2]/40 bg-white px-2 py-1 text-[11px] font-semibold text-[#003B82] hover:bg-[#E6F6FA]"
                                >
                                  <FileText className="h-3 w-3 text-[#007A94]" />
                                  <span>Boleta</span>
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {feedback && (
                    <div
                      role={feedback.type === 'error' ? 'alert' : 'status'}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium ${
                        feedback.type === 'error'
                          ? 'border-red-200 bg-red-50 text-red-800'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {feedback.type === 'success' && (
                          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                        )}
                        <span>{feedback.text}</span>
                      </div>
                      {feedback.type === 'success' && lastCreatedPayment && (
                        <button
                          type="button"
                          onClick={() => setReceiptPayment(lastCreatedPayment)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#003B82] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#002D66] whitespace-nowrap"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>Ver / Descargar boleta</span>
                        </button>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || isExonerated || isFullyPaid || isIncorrectAmount}
                    className="w-full rounded-xl bg-[#003B82] px-6 py-4 text-base font-bold text-white transition-colors hover:bg-[#002D66] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 min-h-[54px]"
                  >
                    {submitting ? 'Registrando pago...' : 'Confirmar y guardar pago'}
                  </button>
                </>
              )}
            </form>
          )}
        </section>
      </div>

      <PaymentReceiptModal
        payment={receiptPayment}
        student={receiptPayment?.obligation?.student ?? selectedStudent}
        grade={receiptPayment?.obligation?.grade ?? selectedGrade}
        section={
          receiptPayment?.obligation?.section ?? selectedStudent?.current_enrollment?.sections ?? null
        }
        onClose={() => setReceiptPayment(null)}
      />
    </div>
  );
};
