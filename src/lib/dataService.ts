import type { SupabaseClient } from '@supabase/supabase-js';
import {
  INITIAL_GRADES,
  PENSION_MONTHS,
  getCurrentPeruMonthYear,
  getDatePartsInPeru,
  isObligationExonerated,
  isObligationPaid,
  isPaymentAnnulled,
  normalizeConceptLabel,
} from './constants';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import type {
  Enrollment,
  Grade,
  Payment,
  PaymentMethod,
  SchoolYear,
  Section,
  Student,
  StudentObligation,
  StudentSummary,
} from '../types';

const PREVIEW_GRADES_KEY = 'cp_preview_grades_v1';
const PREVIEW_SECTIONS_KEY = 'cp_preview_sections_v1';
const PREVIEW_STUDENTS_KEY = 'cp_preview_students_v2';
const PREVIEW_OBLIGATIONS_KEY = 'cp_preview_obligations_v1';
const PREVIEW_PAYMENTS_KEY = 'cp_preview_payments_v2';

function generateLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

const PREVIEW_LEVEL_META: Record<string, { id: string; sort_order: number }> = {
  Inicial: { id: 'level-1', sort_order: 1 },
  Primaria: { id: 'level-2', sort_order: 2 },
  Secundaria: { id: 'level-3', sort_order: 3 },
};

function sortGradesByLevelAndOrder(grades: Grade[]): Grade[] {
  return [...grades].sort((a, b) => {
    const levelDiff = (a.levels?.sort_order ?? 99) - (b.levels?.sort_order ?? 99);
    if (levelDiff !== 0) return levelDiff;
    return a.sort_order - b.sort_order;
  });
}

function getPreviewGrades(): Grade[] {
  const raw = localStorage.getItem(PREVIEW_GRADES_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Grade[];
      if (
        Array.isArray(parsed) &&
        parsed.length === INITIAL_GRADES.length &&
        parsed.every((g) => Boolean(g.level_id) && Boolean(g.levels?.name))
      ) {
        return sortGradesByLevelAndOrder(parsed);
      }
    } catch {
      // ignore corrupted cache and re-seed
    }
  }
  const seeded: Grade[] = INITIAL_GRADES.map((g) => {
    const levelMeta = PREVIEW_LEVEL_META[g.level] ?? { id: 'level-other', sort_order: 99 };
    return {
      id: `grade-${g.sort_order}`,
      level_id: levelMeta.id,
      name: g.name,
      sort_order: g.sort_order,
      levels: {
        id: levelMeta.id,
        name: g.level,
        sort_order: levelMeta.sort_order,
      },
    };
  });
  localStorage.setItem(PREVIEW_GRADES_KEY, JSON.stringify(seeded));
  return sortGradesByLevelAndOrder(seeded);
}

function getPreviewSections(): Section[] {
  const raw = localStorage.getItem(PREVIEW_SECTIONS_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Section[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch {
      // ignore corrupted cache and re-seed
    }
  }
  const grades = getPreviewGrades();
  const seeded: Section[] = grades.map((grade) => ({
    id: `section-${grade.id}-a`,
    grade_id: grade.id,
    name: 'A',
    capacity: 30,
    active: true,
  }));
  localStorage.setItem(PREVIEW_SECTIONS_KEY, JSON.stringify(seeded));
  return seeded;
}

function getPreviewSchoolYears(): SchoolYear[] {
  const { year } = getCurrentPeruMonthYear();
  return [
    {
      id: 'preview-year-1',
      year,
      name: String(year),
      is_active: true,
    },
  ];
}

function splitFullName(
  fullName: string,
  explicitFirst?: string,
  explicitLast?: string
): { first_names: string; last_names: string; full_name: string } {
  const cleanFirst = explicitFirst?.trim() ?? '';
  const cleanLast = explicitLast?.trim() ?? '';
  if (cleanFirst || cleanLast) {
    const combined = [cleanFirst, cleanLast].filter(Boolean).join(' ').trim();
    return {
      first_names: cleanFirst || combined,
      last_names: cleanLast || '-',
      full_name: fullName.trim() || combined,
    };
  }
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) {
    return {
      first_names: parts[0] ?? '',
      last_names: '-',
      full_name: parts[0] ?? '',
    };
  }
  const splitIdx = parts.length >= 3 ? parts.length - 2 : parts.length - 1;
  return {
    first_names: parts.slice(0, splitIdx).join(' '),
    last_names: parts.slice(splitIdx).join(' '),
    full_name: parts.join(' '),
  };
}

function isInactiveEnrollmentStatus(status: string | null | undefined): boolean {
  const normalized = (status ?? '').trim().toLowerCase();
  return (
    normalized === 'trasladado' ||
    normalized === 'transferred' ||
    normalized === 'retirado' ||
    normalized === 'retirada' ||
    normalized === 'anulado' ||
    normalized === 'anulada' ||
    normalized === 'inactivo' ||
    normalized === 'inactiva' ||
    normalized === 'cancelado' ||
    normalized === 'cancelada'
  );
}

function pickCurrentEnrollment(enrollments: Enrollment[]): Enrollment | null {
  if (enrollments.length === 0) return null;
  const sorted = [...enrollments].sort((a, b) => {
    const dateA = a.enrollment_date ? new Date(a.enrollment_date).getTime() : 0;
    const dateB = b.enrollment_date ? new Date(b.enrollment_date).getTime() : 0;
    if (dateA !== dateB) return dateB - dateA;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
  return sorted.find((e) => !isInactiveEnrollmentStatus(e.status)) ?? sorted[0];
}

function buildPreviewEnrollment(
  studentId: string,
  gradeId: string,
  sectionId?: string | null,
  createdAt: string = new Date().toISOString()
): Enrollment {
  const grades = getPreviewGrades();
  const sections = getPreviewSections();
  const grade = grades.find((g) => g.id === gradeId) ?? null;
  const section =
    (sectionId ? sections.find((s) => s.id === sectionId) : null) ??
    sections.find((s) => s.grade_id === gradeId && s.active) ??
    null;

  return {
    id: generateLocalId(),
    student_id: studentId,
    school_year_id: 'preview-year-1',
    grade_id: gradeId,
    section_id: section?.id ?? '',
    enrollment_date: createdAt.slice(0, 10),
    status: 'activo',
    created_at: createdAt,
    grades: grade,
    sections: section,
  };
}

function getPreviewStudents(): Student[] {
  const raw = localStorage.getItem(PREVIEW_STUDENTS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Student[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((s) => {
      const enrollments = Array.isArray(s.enrollments) ? s.enrollments : [];
      const currentEnrollment = pickCurrentEnrollment(enrollments);
      return {
        ...s,
        enrollments,
        current_enrollment: currentEnrollment,
        grade_id: currentEnrollment?.grade_id ?? s.grade_id ?? '',
        section_id: currentEnrollment?.section_id ?? s.section_id ?? null,
        school_year_id: currentEnrollment?.school_year_id ?? s.school_year_id ?? null,
      };
    });
  } catch {
    return [];
  }
}

function savePreviewStudents(students: Student[]): void {
  localStorage.setItem(PREVIEW_STUDENTS_KEY, JSON.stringify(students));
}

function toStudentSummary(student: Student): StudentSummary {
  return {
    id: student.id,
    student_code: student.student_code,
    dni: student.dni,
    first_names: student.first_names,
    last_names: student.last_names,
    full_name: student.full_name,
    birth_date: student.birth_date,
    active: student.active,
    created_at: student.created_at,
  };
}

function createPreviewObligationsForStudent(
  student: Student,
  _legacyMonthlyFee?: number
): StudentObligation[] {
  const enrollment = student.current_enrollment;
  if (!enrollment) return [];
  const { year } = getCurrentPeruMonthYear();
  const nowIso = new Date().toISOString();
  const isSecondary = enrollment.grades?.levels?.name === 'Secundaria';
  const basePension = isSecondary ? 180 : 170;
  const pedagogicalFee = isSecondary ? 250 : 220;
  let pensionAmount = basePension;
  switch (student.pension_discount_type ?? 'none') {
    case 'half': pensionAmount = basePension / 2; break;
    case 'full': pensionAmount = 0; break;
    case 'special': pensionAmount = Number(student.pension_custom_amount ?? basePension); break;
    default: pensionAmount = basePension;
  }
  const studentSummary = toStudentSummary(student);
  const enrollmentWithStudent: Enrollment = {
    ...enrollment,
    students: studentSummary,
  };

  const list: StudentObligation[] = [
    {
      id: generateLocalId(),
      enrollment_id: enrollment.id,
      student_id: student.id,
      school_year_id: enrollment.school_year_id,
      grade_id: enrollment.grade_id,
      section_id: enrollment.section_id || null,
      concept: 'Matrícula',
      period_month: null,
      amount_total: 150,
      amount_paid: 0,
      balance_due: 150,
      status: 'pendiente',
      due_date: `${year}-03-01`,
      exoneration_reason: null,
      exonerated_by: null,
      exonerated_at: null,
      created_by: null,
      created_at: nowIso,
      enrollment: enrollmentWithStudent,
      student: studentSummary,
      grade: enrollment.grades,
      section: enrollment.sections,
    },
    {
      id: generateLocalId(),
      enrollment_id: enrollment.id,
      student_id: student.id,
      school_year_id: enrollment.school_year_id,
      grade_id: enrollment.grade_id,
      section_id: enrollment.section_id || null,
      concept: 'Cuota pedagógica',
      period_month: null,
      amount_total: pedagogicalFee,
      amount_paid: 0,
      balance_due: pedagogicalFee,
      status: 'pendiente',
      due_date: `${year}-03-15`,
      exoneration_reason: null,
      exonerated_by: null,
      exonerated_at: null,
      created_by: null,
      created_at: nowIso,
      enrollment: enrollmentWithStudent,
      student: studentSummary,
      grade: enrollment.grades,
      section: enrollment.sections,
    },
  ];

  for (const m of PENSION_MONTHS) {
    const monthStr = String(m.value).padStart(2, '0');
    list.push({
      id: generateLocalId(),
      enrollment_id: enrollment.id,
      student_id: student.id,
      school_year_id: enrollment.school_year_id,
      grade_id: enrollment.grade_id,
      section_id: enrollment.section_id || null,
      concept: 'Pensiones',
      period_month: m.value,
      amount_total: pensionAmount,
      amount_paid: 0,
      balance_due: pensionAmount,
      status: pensionAmount === 0 ? 'pagado' : 'pendiente',
      due_date: `${year}-${monthStr}-28`,
      exoneration_reason: null,
      exonerated_by: null,
      exonerated_at: null,
      created_by: null,
      created_at: nowIso,
      enrollment: enrollmentWithStudent,
      student: studentSummary,
      grade: enrollment.grades,
      section: enrollment.sections,
    });
  }

  return list;
}

function getPreviewObligations(): StudentObligation[] {
  const raw = localStorage.getItem(PREVIEW_OBLIGATIONS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as StudentObligation[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePreviewObligations(obligations: StudentObligation[]): void {
  localStorage.setItem(PREVIEW_OBLIGATIONS_KEY, JSON.stringify(obligations));
}

function getPreviewPayments(): Payment[] {
  const raw = localStorage.getItem(PREVIEW_PAYMENTS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Payment[];
    if (!Array.isArray(parsed)) return [];
    const obMap = new Map(getPreviewObligations().map((o) => [o.id, o]));
    return parsed.map((p) => {
      const ob = obMap.get(p.obligation_id) ?? p.obligation ?? null;
      return buildPaymentModel(p, ob, getPreviewSchoolYears());
    });
  } catch {
    return [];
  }
}

function savePreviewPayments(payments: Payment[]): void {
  localStorage.setItem(PREVIEW_PAYMENTS_KEY, JSON.stringify(payments));
}

function recalculatePreviewObligation(obligationId: string): void {
  const obligations = getPreviewObligations();
  const payments = getPreviewPayments();
  const updated = obligations.map((ob) => {
    if (ob.id !== obligationId) return ob;
    if (isObligationExonerated(ob.status)) {
      return { ...ob, balance_due: 0 };
    }
    const activePaid = payments
      .filter((p) => p.obligation_id === ob.id && !isPaymentAnnulled(p.status))
      .reduce((sum, p) => sum + Number(p.amount ?? 0), 0);
    const balance = Math.max(Number((ob.amount_total - activePaid).toFixed(2)), 0);
    const status =
      balance <= 0 ? 'pagado' : activePaid > 0 ? 'parcial' : 'pendiente';
    return {
      ...ob,
      amount_paid: Number(activePaid.toFixed(2)),
      balance_due: balance,
      status,
    };
  });
  savePreviewObligations(updated);
}

interface RawLevelRow {
  id: string;
  name: string;
  sort_order: number;
}

interface RawGradeRow {
  id: string;
  level_id: string;
  name: string;
  sort_order: number;
  levels: RawLevelRow | RawLevelRow[] | null;
}

interface RawSectionRow {
  id: string;
  grade_id: string;
  name: string;
  capacity: number | null;
  active: boolean;
}

interface RawEnrollmentRow {
  id: string;
  student_id: string;
  school_year_id: string;
  grade_id: string;
  section_id: string;
  enrollment_date: string | null;
  status: string;
  created_at: string;
  students?: RawStudentSummaryRow | RawStudentSummaryRow[] | null;
  grades: RawGradeRow | RawGradeRow[] | null;
  sections: RawSectionRow | RawSectionRow[] | null;
}

interface RawStudentSummaryRow {
  id: string;
  student_code: string | null;
  dni: string | null;
  first_names: string | null;
  last_names: string | null;
  full_name: string | null;
  birth_date: string | null;
  active: boolean;
  pension_discount_type?: 'none' | 'half' | 'full' | 'special' | null;
  pension_custom_amount?: number | string | null;
  created_at: string;
}

interface RawStudentRow extends RawStudentSummaryRow {
  enrollments: RawEnrollmentRow[] | null;
}

interface RawObligationRow {
  id: string;
  enrollment_id: string;
  student_id: string;
  school_year_id: string;
  grade_id: string;
  section_id: string | null;
  concept: string;
  period_month: number | null;
  amount_total: number | string;
  amount_paid: number | string;
  balance_due: number | string;
  status: string;
  due_date: string | null;
  exoneration_reason: string | null;
  exonerated_by: string | null;
  exonerated_at: string | null;
  created_by: string | null;
  created_at: string;
  enrollments?: RawEnrollmentRow | RawEnrollmentRow[] | null;
}

interface RawPaymentRow {
  id: string;
  obligation_id: string;
  amount: number | string;
  payment_date: string;
  payment_method: string;
  reference_number: string | null;
  notes: string | null;
  status: string;
  annulment_reason: string | null;
  annulled_by: string | null;
  annulled_at: string | null;
  created_by: string | null;
  created_at: string;
  student_obligations?: RawObligationRow | RawObligationRow[] | null;
}

function unwrapSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function normalizeGradeRow(row: RawGradeRow): Grade {
  const rawLevel = unwrapSingle(row.levels);
  return {
    id: row.id,
    level_id: row.level_id,
    name: row.name,
    sort_order: Number(row.sort_order ?? 0),
    levels: rawLevel
      ? {
          id: rawLevel.id,
          name: rawLevel.name,
          sort_order: Number(rawLevel.sort_order ?? 0),
        }
      : null,
  };
}

function normalizeSectionRow(row: RawSectionRow): Section {
  return {
    id: row.id,
    grade_id: row.grade_id,
    name: row.name,
    capacity: row.capacity !== null && row.capacity !== undefined ? Number(row.capacity) : null,
    active: Boolean(row.active),
  };
}

function normalizeStudentSummary(row: RawStudentSummaryRow): StudentSummary {
  const firstNames = (row.first_names ?? '').trim();
  const lastNames = (row.last_names ?? '').trim();
  const fullName =
    (row.full_name ?? '').trim() || [firstNames, lastNames].filter(Boolean).join(' ').trim();

  return {
    id: row.id,
    student_code: row.student_code ?? null,
    dni: row.dni ?? null,
    first_names: firstNames,
    last_names: lastNames,
    full_name: fullName,
    birth_date: row.birth_date ?? null,
    active: Boolean(row.active),
    pension_discount_type: row.pension_discount_type ?? 'none',
    pension_custom_amount: row.pension_custom_amount == null ? null : Number(row.pension_custom_amount),
    created_at: row.created_at,
  };
}

function normalizeEnrollmentRow(e: RawEnrollmentRow): Enrollment {
  const rawStudent = unwrapSingle(e.students);
  const rawGrade = unwrapSingle(e.grades);
  const rawSection = unwrapSingle(e.sections);
  return {
    id: e.id,
    student_id: e.student_id,
    school_year_id: e.school_year_id,
    grade_id: e.grade_id,
    section_id: e.section_id,
    enrollment_date: e.enrollment_date ?? null,
    status: e.status ?? '',
    created_at: e.created_at,
    students: rawStudent ? normalizeStudentSummary(rawStudent) : null,
    grades: rawGrade ? normalizeGradeRow(rawGrade) : null,
    sections: rawSection ? normalizeSectionRow(rawSection) : null,
  };
}

function normalizeStudentRow(row: RawStudentRow): Student {
  const enrollments: Enrollment[] = (Array.isArray(row.enrollments) ? row.enrollments : []).map(
    normalizeEnrollmentRow
  );

  const currentEnrollment = pickCurrentEnrollment(enrollments);
  const summary = normalizeStudentSummary(row);

  return {
    ...summary,
    enrollments,
    current_enrollment: currentEnrollment,
    grade_id: currentEnrollment?.grade_id ?? '',
    section_id: currentEnrollment?.section_id ?? null,
    school_year_id: currentEnrollment?.school_year_id ?? null,
  };
}

function normalizeObligationRow(
  row: RawObligationRow,
  enrollmentMap?: Map<string, Enrollment>
): StudentObligation {
  const rawNestedEnrollment = unwrapSingle(row.enrollments);
  const enrollment = rawNestedEnrollment
    ? normalizeEnrollmentRow(rawNestedEnrollment)
    : (enrollmentMap?.get(row.enrollment_id) ?? null);
  const amountTotal = Number(row.amount_total ?? 0);
  const amountPaid = Number(row.amount_paid ?? 0);
  const balanceDue =
    row.balance_due !== undefined && row.balance_due !== null
      ? Number(row.balance_due)
      : Math.max(amountTotal - amountPaid, 0);

  return {
    id: row.id,
    enrollment_id: row.enrollment_id,
    student_id: row.student_id,
    school_year_id: row.school_year_id,
    grade_id: row.grade_id,
    section_id: row.section_id ?? null,
    concept: normalizeConceptLabel(row.concept),
    period_month: row.period_month !== null && row.period_month !== undefined ? Number(row.period_month) : null,
    amount_total: amountTotal,
    amount_paid: amountPaid,
    balance_due: balanceDue,
    status: row.status ?? 'pendiente',
    due_date: row.due_date ?? null,
    exoneration_reason: row.exoneration_reason ?? null,
    exonerated_by: row.exonerated_by ?? null,
    exonerated_at: row.exonerated_at ?? null,
    created_by: row.created_by ?? null,
    created_at: row.created_at,
    enrollment,
    student: enrollment?.students ?? null,
    grade: enrollment?.grades ?? null,
    section: enrollment?.sections ?? null,
  };
}

function buildPaymentModel(
  base: {
    id: string;
    obligation_id: string;
    amount: number;
    payment_date: string;
    payment_method: PaymentMethod;
    reference_number: string | null;
    notes: string | null;
    status: string;
    annulment_reason: string | null;
    annulled_by: string | null;
    annulled_at: string | null;
    created_by: string | null;
    created_at: string;
  },
  obligation: StudentObligation | null,
  schoolYears: SchoolYear[]
): Payment {
  const dateParts = getDatePartsInPeru(base.payment_date || base.created_at);
  const matchedYear = obligation?.school_year_id
    ? schoolYears.find((y) => y.id === obligation.school_year_id)
    : undefined;
  const dueParts = obligation?.due_date ? getDatePartsInPeru(obligation.due_date) : null;

  return {
    ...base,
    obligation,
    student_id: obligation?.student_id ?? '',
    enrollment_id: obligation?.enrollment_id ?? '',
    school_year_id: obligation?.school_year_id ?? '',
    grade_id: obligation?.grade_id ?? '',
    section_id: obligation?.section_id ?? null,
    concept: obligation?.concept ?? 'Pensiones',
    period_month: obligation?.period_month ?? null,
    payment_month: obligation?.period_month ?? dateParts.month,
    payment_year: matchedYear?.year ?? dueParts?.year ?? dateParts.year,
  };
}

function normalizePaymentRow(
  row: RawPaymentRow,
  schoolYears: SchoolYear[],
  enrollmentMap?: Map<string, Enrollment>
): Payment {
  const rawObligation = unwrapSingle(row.student_obligations);
  const obligation = rawObligation
    ? normalizeObligationRow(rawObligation, enrollmentMap)
    : null;

  return buildPaymentModel(
    {
      id: row.id,
      obligation_id: row.obligation_id,
      amount: Number(row.amount ?? 0),
      payment_date: row.payment_date || row.created_at,
      payment_method: (row.payment_method || 'Efectivo') as PaymentMethod,
      reference_number: row.reference_number ?? null,
      notes: row.notes ?? null,
      status: row.status ?? 'activo',
      annulment_reason: row.annulment_reason ?? null,
      annulled_by: row.annulled_by ?? null,
      annulled_at: row.annulled_at ?? null,
      created_by: row.created_by ?? null,
      created_at: row.created_at,
    },
    obligation,
    schoolYears
  );
}

const STUDENT_WITH_ENROLLMENTS_SELECT = `
  id,
  student_code,
  dni,
  first_names,
  last_names,
  full_name,
  birth_date,
  active,
  pension_discount_type,
  pension_custom_amount,
  created_at,
  enrollments (
    id,
    student_id,
    school_year_id,
    grade_id,
    section_id,
    enrollment_date,
    status,
    created_at,
    grades (
      id,
      level_id,
      name,
      sort_order,
      levels (
        id,
        name,
        sort_order
      )
    ),
    sections (
      id,
      grade_id,
      name,
      capacity,
      active
    )
  )
`;

const OBLIGATION_COLUMNS = `
  id,
  enrollment_id,
  student_id,
  school_year_id,
  grade_id,
  section_id,
  concept,
  period_month,
  amount_total,
  amount_paid,
  balance_due,
  status,
  due_date,
  exoneration_reason,
  exonerated_by,
  exonerated_at,
  created_by,
  created_at
`;

const ENROLLMENT_WITH_CONTEXT_SELECT = `
  id,
  student_id,
  school_year_id,
  grade_id,
  section_id,
  enrollment_date,
  status,
  created_at,
  students (
    id,
    student_code,
    dni,
    first_names,
    last_names,
    full_name,
    birth_date,
    active,
    created_at
  ),
  grades (
    id,
    level_id,
    name,
    sort_order,
    levels (
      id,
      name,
      sort_order
    )
  ),
  sections (
    id,
    grade_id,
    name,
    capacity,
    active
  )
`;

const PAYMENT_WITH_OBLIGATION_SELECT = `
  id,
  obligation_id,
  amount,
  payment_date,
  payment_method,
  reference_number,
  notes,
  status,
  annulment_reason,
  annulled_by,
  annulled_at,
  created_by,
  created_at,
  student_obligations (
    ${OBLIGATION_COLUMNS}
  )
`;

async function fetchEnrollmentsMap(
  supabase: SupabaseClient,
  rawObligations: RawObligationRow[]
): Promise<Map<string, Enrollment>> {
  const enrollmentIds = Array.from(
    new Set(rawObligations.map((ob) => ob.enrollment_id).filter(Boolean))
  );
  const map = new Map<string, Enrollment>();
  if (enrollmentIds.length === 0) return map;

  const chunkSize = 150;
  for (let i = 0; i < enrollmentIds.length; i += chunkSize) {
    const chunk = enrollmentIds.slice(i, i + chunkSize);
    const { data, error } = await supabase
      .from('enrollments')
      .select(ENROLLMENT_WITH_CONTEXT_SELECT)
      .in('id', chunk);

    if (error) {
      throw new Error(
        `No se pudieron cargar las matrículas asociadas a las obligaciones: ${error.message}`
      );
    }

    ((data ?? []) as unknown as RawEnrollmentRow[]).forEach((row) => {
      const normalized = normalizeEnrollmentRow(row);
      map.set(normalized.id, normalized);
    });
  }

  return map;
}

export async function ensureGradesSeeded(): Promise<Grade[]> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured() || !supabase) {
    return getPreviewGrades();
  }

  const { data, error } = await supabase
    .from('grades')
    .select('id, level_id, name, sort_order, levels(id, name, sort_order)')
    .order('sort_order', { ascending: true });

  if (error) {
    throw new Error(`No se pudieron cargar los grados: ${error.message}`);
  }

  const normalized = ((data ?? []) as unknown as RawGradeRow[]).map(normalizeGradeRow);
  return sortGradesByLevelAndOrder(normalized);
}

export async function fetchSections(): Promise<Section[]> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured() || !supabase) {
    return getPreviewSections();
  }

  const { data, error } = await supabase
    .from('sections')
    .select('id, grade_id, name, capacity, active')
    .order('name', { ascending: true });

  if (error) {
    throw new Error(`No se pudieron cargar las secciones: ${error.message}`);
  }

  return ((data ?? []) as unknown as RawSectionRow[]).map(normalizeSectionRow);
}

export async function fetchSchoolYears(): Promise<SchoolYear[]> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured() || !supabase) {
    return getPreviewSchoolYears();
  }

  const { data, error } = await supabase.from('school_years').select('*').limit(30);

  if (error || !Array.isArray(data)) {
    return [];
  }

  return data
    .map((row: Record<string, unknown>) => {
      const parsedYear =
        Number(row.year ?? row.year_number ?? parseInt(String(row.name ?? ''), 10)) ||
        getCurrentPeruMonthYear().year;
      return {
        id: String(row.id ?? ''),
        year: parsedYear,
        name: String(row.name ?? row.year ?? parsedYear),
        is_active: Boolean(
          row.is_active === true ||
            row.active === true ||
            row.is_current === true ||
            String(row.status ?? '').toLowerCase() === 'activo'
        ),
      };
    })
    .filter((y) => Boolean(y.id))
    .sort((a, b) => b.year - a.year);
}

export async function fetchStudents(): Promise<Student[]> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured() || !supabase) {
    return getPreviewStudents().sort((a, b) => a.full_name.localeCompare(b.full_name, 'es'));
  }

  const { data, error } = await supabase
    .from('students')
    .select(STUDENT_WITH_ENROLLMENTS_SELECT)
    .order('full_name', { ascending: true });

  if (error) {
    throw new Error(`No se pudieron cargar los alumnos: ${error.message}`);
  }

  return ((data ?? []) as unknown as RawStudentRow[]).map(normalizeStudentRow);
}

export async function fetchObligations(): Promise<StudentObligation[]> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured() || !supabase) {
    return getPreviewObligations().sort(
      (a, b) => (a.period_month ?? 0) - (b.period_month ?? 0)
    );
  }

  const { data, error } = await supabase
    .from('student_obligations')
    .select(OBLIGATION_COLUMNS)
    .order('period_month', { ascending: true, nullsFirst: true })
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(`No se pudieron cargar las obligaciones de pago: ${error.message}`);
  }

  const rawRows = (data ?? []) as unknown as RawObligationRow[];
  const enrollmentMap = await fetchEnrollmentsMap(supabase, rawRows);
  return rawRows.map((row) => normalizeObligationRow(row, enrollmentMap));
}

async function resolveDefaultSectionId(
  supabase: SupabaseClient,
  gradeId: string
): Promise<string | null> {
  const { data, error } = await supabase
    .from('sections')
    .select('id')
    .eq('grade_id', gradeId)
    .eq('active', true)
    .order('name', { ascending: true });

  if (error || !data || data.length === 0) {
    return null;
  }

  return data[0].id as string;
}

async function resolveActiveSchoolYearId(supabase: SupabaseClient): Promise<string | null> {
  const years = await fetchSchoolYears();
  const activeYear = years.find((y) => y.is_active) ?? years[0];
  if (activeYear?.id) {
    return activeYear.id;
  }

  const { data: existingEnrollment } = await supabase
    .from('enrollments')
    .select('school_year_id')
    .limit(1);

  if (existingEnrollment && existingEnrollment[0]?.school_year_id) {
    return existingEnrollment[0].school_year_id as string;
  }

  return null;
}

export interface CreateStudentInput {
  full_name: string;
  first_names?: string;
  last_names?: string;
  dni?: string;
  student_code?: string;
  birth_date?: string;
  pension_discount_type?: 'none' | 'half' | 'full' | 'special';
  pension_custom_amount?: number;
  grade_id: string;
  section_id?: string;
  school_year_id?: string;
  parent_name?: string;
  parent_phone?: string;
  monthly_fee?: number;
}

export async function createStudent(input: CreateStudentInput): Promise<Student> {
  const cleanName = input.full_name.trim();
  if (!cleanName) {
    throw new Error('Ingresa el nombre completo del alumno.');
  }

  const { first_names, last_names, full_name } = splitFullName(
    cleanName,
    input.first_names,
    input.last_names
  );

  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured() || !supabase) {
    const current = getPreviewStudents();
    const id = generateLocalId();
    const nowIso = new Date().toISOString();
    const enrollment = input.grade_id
      ? buildPreviewEnrollment(id, input.grade_id, input.section_id, nowIso)
      : null;

    const created: Student = {
      id,
      student_code: input.student_code?.trim() || null,
      dni: input.dni?.trim() || null,
      first_names,
      last_names,
      full_name,
      birth_date: input.birth_date?.trim() || null,
      active: true,
      created_at: nowIso,
      enrollments: enrollment ? [enrollment] : [],
      current_enrollment: enrollment,
      grade_id: enrollment?.grade_id ?? '',
      section_id: enrollment?.section_id ?? null,
      school_year_id: enrollment?.school_year_id ?? null,
      parent_name: input.parent_name?.trim() || null,
      parent_phone: input.parent_phone?.trim() || null,
      monthly_fee: Number(input.monthly_fee) || 0,
      pension_discount_type: input.pension_discount_type ?? 'none',
      pension_custom_amount: input.pension_custom_amount ?? null,
    };
    savePreviewStudents([...current, created]);
    const newObligations = createPreviewObligationsForStudent(created, created.monthly_fee);
    if (newObligations.length > 0) {
      savePreviewObligations([...getPreviewObligations(), ...newObligations]);
    }
    return created;
  }

  // full_name is a generated column in Supabase; only its source columns may be inserted.
  const studentPayload: Record<string, unknown> = {
    first_names,
    last_names,
    active: true,
    pension_discount_type: input.pension_discount_type ?? 'none',
    pension_custom_amount: input.pension_discount_type === 'special' ? input.pension_custom_amount : null,
  };
  if (input.dni?.trim()) studentPayload.dni = input.dni.trim();
  if (input.student_code?.trim()) studentPayload.student_code = input.student_code.trim();
  if (input.birth_date?.trim()) studentPayload.birth_date = input.birth_date.trim();

  const { data: insertedStudent, error: insertError } = await supabase
    .from('students')
    .insert(studentPayload)
    .select('id')
    .single();

  if (insertError || !insertedStudent) {
    throw new Error(`No se pudo registrar al alumno: ${insertError?.message ?? 'Error desconocido'}`);
  }

  if (input.grade_id) {
    const sectionId = input.section_id || (await resolveDefaultSectionId(supabase, input.grade_id));
    const schoolYearId =
      input.school_year_id || (await resolveActiveSchoolYearId(supabase));

    const enrollmentPayload: Record<string, unknown> = {
      student_id: insertedStudent.id,
      grade_id: input.grade_id,
    };
    if (sectionId) enrollmentPayload.section_id = sectionId;
    if (schoolYearId) enrollmentPayload.school_year_id = schoolYearId;

    const { error: enrollmentError } = await supabase
      .from('enrollments')
      .insert(enrollmentPayload);

    if (enrollmentError) {
      await supabase.from('students').delete().eq('id', insertedStudent.id);
      throw new Error(`No se pudo matricular al alumno en el grado: ${enrollmentError.message}`);
    }
  }

  const { data: fullStudent, error: fetchError } = await supabase
    .from('students')
    .select(STUDENT_WITH_ENROLLMENTS_SELECT)
    .eq('id', insertedStudent.id)
    .single();

  if (fetchError || !fullStudent) {
    throw new Error(
      `Alumno creado, pero no se pudo recargar su ficha: ${fetchError?.message ?? 'Error'}`
    );
  }

  return normalizeStudentRow(fullStudent as unknown as RawStudentRow);
}

export async function updateStudent(
  id: string,
  updates: Partial<CreateStudentInput> & { active?: boolean }
): Promise<Student> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured() || !supabase) {
    const current = getPreviewStudents();
    const index = current.findIndex((s) => s.id === id);
    if (index === -1) throw new Error('Alumno no encontrado.');
    const existing = current[index];

    const split =
      updates.full_name !== undefined ||
      updates.first_names !== undefined ||
      updates.last_names !== undefined
        ? splitFullName(
            updates.full_name ?? existing.full_name,
            updates.first_names,
            updates.last_names
          )
        : {
            first_names: existing.first_names,
            last_names: existing.last_names,
            full_name: existing.full_name,
          };

    let nextEnrollments = existing.enrollments;
    if (updates.grade_id !== undefined || updates.section_id !== undefined) {
      const currentEnrollment = existing.current_enrollment;
      const targetGradeId = updates.grade_id ?? currentEnrollment?.grade_id ?? existing.grade_id;
      const targetSectionId = updates.section_id ?? currentEnrollment?.section_id ?? existing.section_id;
      if (targetGradeId) {
        const newEnrollment = buildPreviewEnrollment(id, targetGradeId, targetSectionId);
        if (
          currentEnrollment &&
          currentEnrollment.grade_id === targetGradeId &&
          currentEnrollment.section_id === newEnrollment.section_id
        ) {
          nextEnrollments = existing.enrollments;
        } else {
          const archivedEnrollments = currentEnrollment
            ? existing.enrollments.map((e) =>
                e.id === currentEnrollment.id ? { ...e, status: 'trasladado' } : e
              )
            : existing.enrollments;
          newEnrollment.school_year_id = currentEnrollment?.school_year_id ?? newEnrollment.school_year_id;
          nextEnrollments = [...archivedEnrollments, newEnrollment];
        }
      }
    }

    const currentEnrollment = pickCurrentEnrollment(nextEnrollments);
    const updated: Student = {
      ...existing,
      ...split,
      dni: updates.dni !== undefined ? updates.dni.trim() || null : existing.dni,
      student_code:
        updates.student_code !== undefined
          ? updates.student_code.trim() || null
          : existing.student_code,
      birth_date:
        updates.birth_date !== undefined
          ? updates.birth_date.trim() || null
          : existing.birth_date,
      active: updates.active !== undefined ? updates.active : existing.active,
      enrollments: nextEnrollments,
      current_enrollment: currentEnrollment,
      grade_id: currentEnrollment?.grade_id ?? '',
      section_id: currentEnrollment?.section_id ?? null,
      school_year_id: currentEnrollment?.school_year_id ?? null,
      parent_name:
        updates.parent_name !== undefined
          ? updates.parent_name.trim() || null
          : existing.parent_name,
      parent_phone:
        updates.parent_phone !== undefined
          ? updates.parent_phone.trim() || null
          : existing.parent_phone,
      monthly_fee: updates.monthly_fee !== undefined ? Number(updates.monthly_fee) || 0 : existing.monthly_fee,
      pension_discount_type: updates.pension_discount_type ?? existing.pension_discount_type ?? 'none',
      pension_custom_amount: updates.pension_discount_type === 'special'
        ? Number(updates.pension_custom_amount ?? existing.pension_custom_amount ?? 0)
        : updates.pension_discount_type !== undefined ? null : existing.pension_custom_amount ?? null,
    };
    current[index] = updated;
    savePreviewStudents(current);

    return updated;
  }

  const studentPayload: Record<string, unknown> = {};
  if (
    updates.full_name !== undefined ||
    updates.first_names !== undefined ||
    updates.last_names !== undefined
  ) {
    const split = splitFullName(
      updates.full_name ?? '',
      updates.first_names,
      updates.last_names
    );
    // full_name is generated from first_names + last_names; never update it directly.
    if (updates.first_names !== undefined || updates.full_name !== undefined) {
      studentPayload.first_names = split.first_names;
    }
    if (updates.last_names !== undefined || updates.full_name !== undefined) {
      studentPayload.last_names = split.last_names;
    }
  }
  if (updates.dni !== undefined) studentPayload.dni = updates.dni.trim() || null;
  if (updates.student_code !== undefined) {
    studentPayload.student_code = updates.student_code.trim() || null;
  }
  if (updates.birth_date !== undefined) {
    studentPayload.birth_date = updates.birth_date.trim() || null;
  }
  if (updates.active !== undefined) studentPayload.active = updates.active;
  if (updates.pension_discount_type !== undefined) {
    studentPayload.pension_discount_type = updates.pension_discount_type;
    studentPayload.pension_custom_amount = updates.pension_discount_type === 'special' ? updates.pension_custom_amount ?? null : null;
  }

  if (Object.keys(studentPayload).length > 0) {
    const { error: updateError } = await supabase
      .from('students')
      .update(studentPayload)
      .eq('id', id);

    if (updateError) {
      throw new Error(`No se pudo actualizar al alumno: ${updateError.message}`);
    }
  }

  if (updates.grade_id !== undefined || updates.section_id !== undefined) {
    const { data: existingRows, error: enrollFetchError } = await supabase
      .from('enrollments')
      .select('id, grade_id, section_id, school_year_id, enrollment_date, status, created_at')
      .eq('student_id', id);

    if (enrollFetchError) {
      throw new Error(`No se pudo consultar la matrícula del alumno: ${enrollFetchError.message}`);
    }

    const rows = existingRows ?? [];
    const schoolYearId =
      updates.school_year_id ||
      (await resolveActiveSchoolYearId(supabase)) ||
      rows.find((r) => r.status === 'activo')?.school_year_id ||
      rows[0]?.school_year_id;

    if (!schoolYearId) {
      throw new Error('No se encontró un año escolar para registrar la matrícula.');
    }

    const currentYearEnrollment = rows.find(
      (r) => r.school_year_id === schoolYearId && r.status === 'activo'
    );
    const targetGradeId =
      updates.grade_id ?? currentYearEnrollment?.grade_id ?? undefined;

    if (!targetGradeId) {
      throw new Error('Selecciona un grado para la nueva matrícula.');
    }

    let targetSectionId =
      updates.section_id !== undefined
        ? updates.section_id || null
        : currentYearEnrollment?.section_id ?? null;

    if (
      !targetSectionId ||
      (updates.grade_id !== undefined && updates.grade_id !== currentYearEnrollment?.grade_id)
    ) {
      targetSectionId =
        (await resolveDefaultSectionId(supabase, targetGradeId)) ?? targetSectionId;
    }

    const { error: enrollmentChangeError } = await supabase.rpc(
      'change_student_enrollment',
      {
        p_student_id: id,
        p_school_year_id: schoolYearId,
        p_grade_id: targetGradeId,
        p_section_id: targetSectionId,
      }
    );

    if (enrollmentChangeError) {
      throw new Error(`No se pudo cambiar la matrícula: ${enrollmentChangeError.message}`);
    }
  }

  const { data: refreshed, error: refreshError } = await supabase
    .from('students')
    .select(STUDENT_WITH_ENROLLMENTS_SELECT)
    .eq('id', id)
    .single();

  if (refreshError || !refreshed) {
    throw new Error(
      `No se pudo recargar al alumno actualizado: ${refreshError?.message ?? 'Error'}`
    );
  }

  return normalizeStudentRow(refreshed as unknown as RawStudentRow);
}

export async function deleteStudent(id: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured() || !supabase) {
    savePreviewStudents(
      getPreviewStudents().map((student) =>
        student.id === id ? { ...student, active: false } : student
      )
    );
    return;
  }

  const { error } = await supabase
    .from('students')
    .update({ active: false })
    .eq('id', id);

  if (error) {
    throw new Error(`No se pudo dar de baja al alumno: ${error.message}`);
  }
}

export async function fetchPayments(schoolYearsArg?: SchoolYear[]): Promise<Payment[]> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured() || !supabase) {
    return getPreviewPayments().sort(
      (a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime()
    );
  }

  const schoolYears = schoolYearsArg ?? (await fetchSchoolYears());

  const { data, error } = await supabase
    .from('payments')
    .select(PAYMENT_WITH_OBLIGATION_SELECT)
    .order('payment_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`No se pudieron cargar los pagos: ${error.message}`);
  }

  const rawPayments = (data ?? []) as unknown as RawPaymentRow[];
  const rawObligations = rawPayments
    .map((row) => unwrapSingle(row.student_obligations))
    .filter((ob): ob is RawObligationRow => ob !== null);
  const enrollmentMap = await fetchEnrollmentsMap(supabase, rawObligations);

  return rawPayments.map((row) => normalizePaymentRow(row, schoolYears, enrollmentMap));
}

export interface CreatePaymentInput {
  obligation_id: string;
  amount: number;
  payment_method: PaymentMethod;
  payment_date: string;
  reference_number?: string;
  notes?: string;
}

export async function createPayment(
  input: CreatePaymentInput,
  schoolYearsArg?: SchoolYear[]
): Promise<Payment> {
  if (!input.obligation_id) {
    throw new Error('Selecciona la obligación de pago (Matrícula, Cuota pedagógica o Pensión).');
  }
  if (!(input.amount > 0)) {
    throw new Error('El monto en soles debe ser mayor a 0.');
  }

  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured() || !supabase) {
    const obligations = getPreviewObligations();
    const obligation = obligations.find((o) => o.id === input.obligation_id);
    if (!obligation) {
      throw new Error('No se encontró la obligación seleccionada.');
    }
    if (isObligationExonerated(obligation.status)) {
      throw new Error('No se pueden registrar pagos sobre una obligación exonerada.');
    }
    if (isObligationPaid(obligation.status, obligation.balance_due) || obligation.balance_due <= 0) {
      throw new Error('Esta obligación ya se encuentra pagada en su totalidad.');
    }
    if (Math.abs(Number(input.amount) - Number(obligation.balance_due)) > 0.0001) {
      throw new Error(
        `No se permiten pagos parciales ni sobrepagos. Debes cancelar el saldo completo (S/ ${obligation.balance_due.toFixed(2)}).`
      );
    }

    const nowIso = new Date().toISOString();
    const existing = getPreviewPayments();
    const baseRecord = {
      id: generateLocalId(),
      obligation_id: input.obligation_id,
      amount: Number(input.amount),
      payment_date: input.payment_date || nowIso,
      payment_method: input.payment_method,
      reference_number: input.reference_number?.trim() || null,
      notes: input.notes?.trim() || null,
      status: 'activo',
      annulment_reason: null,
      annulled_by: null,
      annulled_at: null,
      created_by: null,
      created_at: nowIso,
    };

    const created = buildPaymentModel(baseRecord, obligation, getPreviewSchoolYears());
    savePreviewPayments([created, ...existing]);
    recalculatePreviewObligation(input.obligation_id);
    return created;
  }

  const { data: obligationCheck, error: obError } = await supabase
    .from('student_obligations')
    .select('id, status, balance_due')
    .eq('id', input.obligation_id)
    .single();

  if (obError || !obligationCheck) {
    throw new Error(
      `No se pudo verificar la obligación seleccionada: ${obError?.message ?? 'No encontrada'}`
    );
  }

  if (isObligationExonerated(obligationCheck.status as string)) {
    throw new Error('No se pueden registrar pagos sobre una obligación exonerada.');
  }

  const currentBalance = Number(obligationCheck.balance_due ?? 0);
  if (isObligationPaid(obligationCheck.status as string, currentBalance) || currentBalance <= 0) {
    throw new Error('Esta obligación ya se encuentra pagada en su totalidad.');
  }

  if (Math.abs(Number(input.amount) - currentBalance) > 0.0001) {
    throw new Error(
      `No se permiten pagos parciales ni sobrepagos. Debes cancelar el saldo completo (S/ ${currentBalance.toFixed(2)}).`
    );
  }

  // The database RPC is the authoritative payment guard: it locks the obligation,
  // validates the full outstanding balance, inserts the payment and writes the audit log.
  const { data: paymentId, error: rpcError } = await supabase.rpc('fn_register_payment', {
    p_obligation_id: input.obligation_id,
    p_amount: Number(input.amount),
    p_payment_method: input.payment_method,
    p_payment_date: input.payment_date,
    p_reference_number: input.reference_number?.trim() || null,
    p_notes: input.notes?.trim() || null,
  });

  if (rpcError || !paymentId) {
    throw new Error(`No se pudo registrar el pago: ${rpcError?.message ?? 'La base de datos no devolvió el identificador del pago.'}`);
  }

  const { data, error } = await supabase
    .from('payments')
    .select(PAYMENT_WITH_OBLIGATION_SELECT)
    .eq('id', paymentId)
    .single();

  if (error || !data) {
    throw new Error(`El pago se registró, pero no se pudo recuperar su detalle: ${error?.message ?? 'Error desconocido'}`);
  }

  const rawPayment = data as unknown as RawPaymentRow;
  const rawObligation = unwrapSingle(rawPayment.student_obligations);
  const enrollmentMap = rawObligation
    ? await fetchEnrollmentsMap(supabase, [rawObligation])
    : new Map<string, Enrollment>();
  const schoolYears = schoolYearsArg ?? (await fetchSchoolYears());
  return normalizePaymentRow(rawPayment, schoolYears, enrollmentMap);
}

export async function annulPayment(
  id: string,
  reason: string,
  schoolYearsArg?: SchoolYear[]
): Promise<Payment> {
  const cleanReason = reason.trim();
  if (!cleanReason) {
    throw new Error('Debes indicar el motivo de la anulación del pago.');
  }

  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured() || !supabase) {
    const payments = getPreviewPayments();
    const target = payments.find((p) => p.id === id);
    if (!target) {
      throw new Error('Pago no encontrado.');
    }
    if (isPaymentAnnulled(target.status)) {
      throw new Error('Este pago ya fue anulado anteriormente.');
    }
    const nowIso = new Date().toISOString();
    const updatedList = payments.map((p) =>
      p.id === id
        ? {
            ...p,
            status: 'anulado',
            annulment_reason: cleanReason,
            annulled_at: nowIso,
          }
        : p
    );
    savePreviewPayments(updatedList);
    recalculatePreviewObligation(target.obligation_id);
    return updatedList.find((p) => p.id === id)!;
  }

  // Annulments must also pass through the audited SECURITY DEFINER RPC.
  const { error: rpcError } = await supabase.rpc('fn_annul_payment', {
    p_payment_id: id,
    p_reason: cleanReason,
  });

  if (rpcError) {
    throw new Error(`No se pudo anular el pago: ${rpcError.message}`);
  }

  const { data, error } = await supabase
    .from('payments')
    .select(PAYMENT_WITH_OBLIGATION_SELECT)
    .eq('id', id)
    .single();

  if (error || !data) {
    throw new Error(`El pago fue anulado, pero no se pudo recuperar su detalle: ${error?.message ?? 'Error desconocido'}`);
  }

  const rawPayment = data as unknown as RawPaymentRow;
  const rawObligation = unwrapSingle(rawPayment.student_obligations);
  const enrollmentMap = rawObligation
    ? await fetchEnrollmentsMap(supabase, [rawObligation])
    : new Map<string, Enrollment>();
  const schoolYears = schoolYearsArg ?? (await fetchSchoolYears());
  return normalizePaymentRow(rawPayment, schoolYears, enrollmentMap);
}

export async function exonerateObligation(
  obligationId: string,
  reason: string
): Promise<StudentObligation> {
  const cleanReason = reason.trim();
  if (!cleanReason) {
    throw new Error('Debes indicar el motivo de la exoneración.');
  }

  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured() || !supabase) {
    const obligations = getPreviewObligations();
    const target = obligations.find((o) => o.id === obligationId);
    if (!target) {
      throw new Error('Obligación no encontrada.');
    }
    if (target.amount_paid > 0) {
      throw new Error('No se puede exonerar una obligación que ya tiene pagos activos.');
    }
    const nowIso = new Date().toISOString();
    const updated = obligations.map((o) =>
      o.id === obligationId
        ? {
            ...o,
            status: 'exonerado',
            balance_due: 0,
            exoneration_reason: cleanReason,
            exonerated_at: nowIso,
          }
        : o
    );
    savePreviewObligations(updated);
    return updated.find((o) => o.id === obligationId)!;
  }

  const { data, error } = await supabase
    .from('student_obligations')
    .update({
      status: 'exonerado',
      exoneration_reason: cleanReason,
      exonerated_at: new Date().toISOString(),
    })
    .eq('id', obligationId)
    .select(OBLIGATION_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(`No se pudo exonerar la obligación: ${error?.message ?? 'Error desconocido'}`);
  }

  const rawObligation = data as unknown as RawObligationRow;
  const enrollmentMap = await fetchEnrollmentsMap(supabase, [rawObligation]);
  return normalizeObligationRow(rawObligation, enrollmentMap);
}

/**
 * Loads clearly fictional test data ONLY in local preview mode when requested by user.
 * Never used when connected to real Supabase.
 */
export function loadFictionalPreviewData(): {
  students: Student[];
  obligations: StudentObligation[];
  payments: Payment[];
} {
  const grades = getPreviewGrades();
  const { month, year } = getCurrentPeruMonthYear();
  const findGradeId = (name: string) => grades.find((g) => g.name === name)?.id ?? grades[0].id;
  const nowIso = new Date().toISOString();

  const makePreviewStudent = (
    id: string,
    firstNames: string,
    lastNames: string,
    gradeName: string,
    parentName: string,
    parentPhone: string,
    monthlyFee: number
  ): Student => {
    const gradeId = findGradeId(gradeName);
    const enrollment = buildPreviewEnrollment(id, gradeId, undefined, nowIso);
    return {
      id,
      student_code: null,
      dni: null,
      first_names: firstNames,
      last_names: lastNames,
      full_name: `${firstNames} ${lastNames}`,
      birth_date: null,
      active: true,
      created_at: nowIso,
      enrollments: [enrollment],
      current_enrollment: enrollment,
      grade_id: enrollment.grade_id,
      section_id: enrollment.section_id,
      school_year_id: enrollment.school_year_id,
      parent_name: parentName,
      parent_phone: parentPhone,
      monthly_fee: monthlyFee,
    };
  };

  const sampleStudents: Student[] = [
    makePreviewStudent(
      'demo-st-1',
      'Alumno de Prueba 01',
      '(Inicial)',
      'Inicial 4 años',
      'Apoderado Demo A',
      '999000111',
      220
    ),
    makePreviewStudent(
      'demo-st-2',
      'Alumno de Prueba 02',
      '(Primaria)',
      '3.º de primaria',
      'Apoderado Demo B',
      '999000222',
      260
    ),
    makePreviewStudent(
      'demo-st-3',
      'Alumno de Prueba 03',
      '(Primaria)',
      '3.º de primaria',
      'Apoderado Demo C',
      '999000333',
      260
    ),
    makePreviewStudent(
      'demo-st-4',
      'Alumno de Prueba 04',
      '(Secundaria)',
      '2.º de secundaria',
      'Apoderado Demo D',
      '999000444',
      300
    ),
  ];

  const targetMonth = month >= 3 && month <= 12 ? month : 3;
  const sampleObligations: StudentObligation[] = sampleStudents.flatMap((st) =>
    createPreviewObligationsForStudent(st, st.monthly_fee ?? 250)
  );

  const st1Ob = sampleObligations.find(
    (o) => o.student_id === 'demo-st-1' && o.concept === 'Pensiones' && o.period_month === targetMonth
  );
  const st2Ob = sampleObligations.find(
    (o) => o.student_id === 'demo-st-2' && o.concept === 'Pensiones' && o.period_month === targetMonth
  );

  const samplePayments: Payment[] = [];
  const schoolYears = getPreviewSchoolYears();

  if (st1Ob) {
    samplePayments.push(
      buildPaymentModel(
        {
          id: 'demo-pay-1',
          obligation_id: st1Ob.id,
          amount: 220,
          payment_date: nowIso,
          payment_method: 'Yape',
          reference_number: 'OP-001122',
          notes: 'Pago ficticio de prueba',
          status: 'activo',
          annulment_reason: null,
          annulled_by: null,
          annulled_at: null,
          created_by: null,
          created_at: nowIso,
        },
        st1Ob,
        schoolYears
      )
    );
  }
  if (st2Ob) {
    samplePayments.push(
      buildPaymentModel(
        {
          id: 'demo-pay-2',
          obligation_id: st2Ob.id,
          amount: 130,
          payment_date: nowIso,
          payment_method: 'Efectivo',
          reference_number: null,
          notes: 'Pago parcial de prueba',
          status: 'activo',
          annulment_reason: null,
          annulled_by: null,
          annulled_at: null,
          created_by: null,
          created_at: nowIso,
        },
        st2Ob,
        schoolYears
      )
    );
  }

  savePreviewStudents(sampleStudents);
  savePreviewObligations(sampleObligations);
  savePreviewPayments(samplePayments);

  if (st1Ob) recalculatePreviewObligation(st1Ob.id);
  if (st2Ob) recalculatePreviewObligation(st2Ob.id);

  return {
    students: sampleStudents,
    obligations: getPreviewObligations(),
    payments: getPreviewPayments(),
  };
}

export function clearPreviewData(): void {
  savePreviewStudents([]);
  savePreviewObligations([]);
  savePreviewPayments([]);
}

export function getPreviewYearFallback(): number {
  return getCurrentPeruMonthYear().year;
}
