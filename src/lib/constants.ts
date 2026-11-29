import type { EducationLevel, Grade, PaymentMethod } from '../types';

export interface GradeSeed {
  level: EducationLevel;
  name: string;
  sort_order: number;
}

export const INITIAL_GRADES: GradeSeed[] = [
  { level: 'Inicial', name: 'Inicial 3 años', sort_order: 1 },
  { level: 'Inicial', name: 'Inicial 4 años', sort_order: 2 },
  { level: 'Inicial', name: 'Inicial 5 años', sort_order: 3 },
  { level: 'Primaria', name: '1.º de primaria', sort_order: 4 },
  { level: 'Primaria', name: '2.º de primaria', sort_order: 5 },
  { level: 'Primaria', name: '3.º de primaria', sort_order: 6 },
  { level: 'Primaria', name: '4.º de primaria', sort_order: 7 },
  { level: 'Primaria', name: '5.º de primaria', sort_order: 8 },
  { level: 'Primaria', name: '6.º de primaria', sort_order: 9 },
  { level: 'Secundaria', name: '1.º de secundaria', sort_order: 10 },
  { level: 'Secundaria', name: '2.º de secundaria', sort_order: 11 },
  { level: 'Secundaria', name: '3.º de secundaria', sort_order: 12 },
  { level: 'Secundaria', name: '4.º de secundaria', sort_order: 13 },
  { level: 'Secundaria', name: '5.º de secundaria', sort_order: 14 },
];

export const EDUCATION_LEVELS: EducationLevel[] = ['Inicial', 'Primaria', 'Secundaria'];

export function getGradeLevelName(grade: Grade): string {
  return grade.levels?.name ?? '';
}

export function getOrderedLevels(grades: Grade[]): string[] {
  const seen = new Map<string, number>();
  for (const grade of grades) {
    const levelName = grade.levels?.name;
    if (levelName && !seen.has(levelName)) {
      seen.set(levelName, grade.levels?.sort_order ?? Number.MAX_SAFE_INTEGER);
    }
  }
  if (seen.size === 0) {
    return EDUCATION_LEVELS;
  }
  return Array.from(seen.entries())
    .sort((a, b) => a[1] - b[1])
    .map(([name]) => name);
}

export const MONTHS_ES: { value: number; label: string; short: string }[] = [
  { value: 1, label: 'Enero', short: 'Ene' },
  { value: 2, label: 'Febrero', short: 'Feb' },
  { value: 3, label: 'Marzo', short: 'Mar' },
  { value: 4, label: 'Abril', short: 'Abr' },
  { value: 5, label: 'Mayo', short: 'May' },
  { value: 6, label: 'Junio', short: 'Jun' },
  { value: 7, label: 'Julio', short: 'Jul' },
  { value: 8, label: 'Agosto', short: 'Ago' },
  { value: 9, label: 'Septiembre', short: 'Sep' },
  { value: 10, label: 'Octubre', short: 'Oct' },
  { value: 11, label: 'Noviembre', short: 'Nov' },
  { value: 12, label: 'Diciembre', short: 'Dic' },
];

export const PAYMENT_METHODS: PaymentMethod[] = ['Yape', 'Transferencia', 'Efectivo'];

export const OBLIGATION_CONCEPTS = ['Matrícula', 'Cuota pedagógica', 'Pensiones'] as const;

export const PENSION_MONTHS = MONTHS_ES.filter((m) => m.value >= 3 && m.value <= 12);

export const PERU_TIMEZONE = 'America/Lima';

export function normalizeTextKey(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function normalizeConceptLabel(concept: string | null | undefined): string {
  const key = normalizeTextKey(concept);
  if (key === 'matricula') return 'Matrícula';
  if (key === 'cuota pedagogica' || key === 'cuota_pedagogica') return 'Cuota pedagógica';
  if (key === 'pensiones' || key === 'pension') return 'Pensiones';
  return concept?.trim() || 'Pensiones';
}

export function isPensionConcept(concept: string | null | undefined): boolean {
  const key = normalizeTextKey(concept);
  return key === 'pensiones' || key === 'pension';
}

export function isPaymentAnnulled(status: string | null | undefined): boolean {
  const key = normalizeTextKey(status);
  return key === 'anulado' || key === 'anulada';
}

export function isObligationExonerated(status: string | null | undefined): boolean {
  const key = normalizeTextKey(status);
  return key === 'exonerado' || key === 'exonerada';
}

export function isObligationPaid(status: string | null | undefined, balanceDue?: number): boolean {
  const key = normalizeTextKey(status);
  if (key === 'pagado' || key === 'pagada') return true;
  if (typeof balanceDue === 'number' && balanceDue <= 0 && !isObligationExonerated(status)) {
    return true;
  }
  return false;
}

export function formatObligationPeriod(
  concept: string | null | undefined,
  periodMonth: number | null | undefined,
  year?: number | null
): string {
  const label = normalizeConceptLabel(concept);
  if (isPensionConcept(label) && periodMonth) {
    return `${label} · ${getMonthName(periodMonth)}${year ? ` ${year}` : ''}`;
  }
  return `${label}${year ? ` ${year}` : ''}`;
}

export function getMonthName(monthNumber: number): string {
  return MONTHS_ES.find((m) => m.value === monthNumber)?.label ?? `Mes ${monthNumber}`;
}

export function getDatePartsInPeru(isoOrDate: string | null | undefined): {
  month: number;
  year: number;
} {
  if (!isoOrDate) {
    return getCurrentPeruMonthYear();
  }
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoOrDate.trim());
  if (dateOnlyMatch) {
    return {
      year: Number(dateOnlyMatch[1]),
      month: Number(dateOnlyMatch[2]),
    };
  }
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) {
    return getCurrentPeruMonthYear();
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: PERU_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(parsed);
  return {
    year: Number(parts.find((p) => p.type === 'year')?.value ?? parsed.getFullYear()),
    month: Number(parts.find((p) => p.type === 'month')?.value ?? parsed.getMonth() + 1),
  };
}

export function getCurrentPeruMonthYear(): { month: number; year: number } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: PERU_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);

  const year = Number(parts.find((p) => p.type === 'year')?.value ?? now.getFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? now.getMonth() + 1);
  return { month, year };
}

/**
 * Returns current Peru (America/Lima) date and time formatted for <input type="datetime-local"> (YYYY-MM-DDTHH:mm)
 */
export function getPeruDateTimeLocalValue(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: PERU_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`;
}

/**
 * Converts a Peru local datetime string (YYYY-MM-DDTHH:mm) to an ISO UTC string (-05:00 offset)
 */
export function peruLocalToIso(localValue: string): string {
  if (!localValue) {
    return new Date().toISOString();
  }
  const normalized = localValue.length === 16 ? `${localValue}:00` : localValue;
  const parsed = new Date(`${normalized}-05:00`);
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toISOString();
  }
  return parsed.toISOString();
}

export function formatPeruDateTime(isoString: string): string {
  if (!isoString) return '';
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoString.trim());
  if (dateOnlyMatch) {
    return `${dateOnlyMatch[3]}/${dateOnlyMatch[2]}/${dateOnlyMatch[1]}`;
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: PERU_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatSoles(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  return `S/ ${safeAmount.toLocaleString('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
