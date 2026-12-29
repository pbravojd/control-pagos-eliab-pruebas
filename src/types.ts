export type EducationLevel = 'Inicial' | 'Primaria' | 'Secundaria';

export type PaymentMethod = 'Yape' | 'Transferencia' | 'Efectivo' | (string & {});

export type ObligationConcept = 'Matrícula' | 'Cuota pedagógica' | 'Pensiones';

export type ObligationStatus = 'pendiente' | 'parcial' | 'pagado' | 'exonerado';

export type PaymentStatus = 'activo' | 'anulado';

export type UserRole = 'administrador' | 'docente' | 'padre_de_familia';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
}

export type AppView =
  | 'dashboard'
  | 'students'
  | 'student-directory'
  | 'register-payment'
  | 'payments'
  | 'pending'
  | 'reports'
  | 'attendance'
  | 'conduct'
  | 'grades'
  | 'course-assignments'
  | 'parent-access'
  | 'teacher-profile'
  | 'parent-teachers';

export interface Level {
  id: string;
  name: string;
  sort_order: number;
}

export interface Grade {
  id: string;
  level_id: string;
  name: string;
  sort_order: number;
  levels: Level | null;
}

export interface Section {
  id: string;
  grade_id: string;
  name: string;
  capacity: number | null;
  active: boolean;
}

export interface SchoolYear {
  id: string;
  year: number;
  name: string;
  is_active: boolean;
}

export interface Enrollment {
  id: string;
  student_id: string;
  school_year_id: string;
  grade_id: string;
  section_id: string;
  enrollment_date: string | null;
  status: string;
  created_at: string;
  students?: StudentSummary | null;
  grades: Grade | null;
  sections: Section | null;
}

export interface StudentSummary {
  id: string;
  student_code: string | null;
  dni: string | null;
  first_names: string;
  last_names: string;
  full_name: string;
  birth_date: string | null;
  active: boolean;
  pension_discount_type?: 'none' | 'half' | 'full' | 'special';
  pension_custom_amount?: number | null;
  created_at: string;
}

export interface Student extends StudentSummary {
  enrollments: Enrollment[];
  current_enrollment: Enrollment | null;
  grade_id: string;
  section_id: string | null;
  school_year_id: string | null;
  parent_name?: string | null;
  parent_phone?: string | null;
  monthly_fee?: number;
  pension_discount_type?: 'none' | 'half' | 'full' | 'special';
  pension_custom_amount?: number | null;
}

export interface StudentObligation {
  id: string;
  enrollment_id: string;
  student_id: string;
  school_year_id: string;
  grade_id: string;
  section_id: string | null;
  concept: ObligationConcept | (string & {});
  period_month: number | null;
  amount_total: number;
  amount_paid: number;
  balance_due: number;
  status: ObligationStatus | (string & {});
  due_date: string | null;
  exoneration_reason: string | null;
  exonerated_by: string | null;
  exonerated_at: string | null;
  created_by: string | null;
  created_at: string;
  enrollment?: Enrollment | null;
  student: StudentSummary | null;
  grade: Grade | null;
  section: Section | null;
}

export interface Payment {
  id: string;
  obligation_id: string;
  amount: number;
  payment_date: string;
  payment_method: PaymentMethod;
  reference_number: string | null;
  notes: string | null;
  status: PaymentStatus | (string & {});
  annulment_reason: string | null;
  annulled_by: string | null;
  annulled_at: string | null;
  created_by: string | null;
  created_at: string;
  obligation: StudentObligation | null;
  // Derived from obligation (never queried from payments.*)
  student_id: string;
  enrollment_id: string;
  school_year_id: string;
  grade_id: string;
  section_id: string | null;
  concept: string;
  period_month: number | null;
  payment_month: number;
  payment_year: number;
}

export interface PaymentPrefill {
  gradeId?: string;
  studentId?: string;
  obligationId?: string;
  concept?: string;
  month?: number;
  year?: number;
}
