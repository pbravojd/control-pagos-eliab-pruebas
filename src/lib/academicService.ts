import { getSupabaseClient, isSupabaseConfigured } from './supabase';

export type AttendanceStatus =
  | 'presente'
  | 'tardanza'
  | 'falta'
  | 'falta_justificada';

export interface AcademicBimester {
  id: string;
  school_year_id: string;
  bimester_number: number;
  name: string;
  start_date: string;
  end_date: string;
  is_closed: boolean;
}

export interface AttendanceRosterStudent {
  enrollment_id: string;
  student_id: string;
  school_year_id: string;
  grade_id: string;
  section_id: string;
  student_name: string;
  grade_name: string;
  section_name: string;
}

export interface AttendanceRecord {
  id: string;
  enrollment_id: string;
  attendance_date: string;
  status: AttendanceStatus;
  notes: string | null;
  bimester_id: string;
}

export interface ActiveSchoolYear {
  id: string;
  year: number;
}

function requireSupabase() {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured() || !client) {
    throw new Error('La aplicación no está conectada a Supabase.');
  }
  return client;
}

export async function fetchActiveSchoolYear(): Promise<ActiveSchoolYear> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('school_years')
    .select('id, year')
    .eq('active', true)
    .eq('is_current', true)
    .maybeSingle();

  if (error) throw new Error(`No se pudo cargar el año escolar: ${error.message}`);
  if (!data) throw new Error('No hay un año escolar activo configurado.');
  return data as ActiveSchoolYear;
}

export async function fetchAcademicBimesters(
  schoolYearId: string
): Promise<AcademicBimester[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('bimesters')
    .select('id, school_year_id, bimester_number, name, start_date, end_date, is_closed')
    .eq('school_year_id', schoolYearId)
    .order('bimester_number', { ascending: true });

  if (error) throw new Error(`No se pudieron cargar los bimestres: ${error.message}`);
  return (data ?? []) as AcademicBimester[];
}

export interface AcademicGrade {
  id: string;
  name: string;
  sort_order: number;
  level_order: number;
  level_name: string;
}

export async function fetchAcademicGrades(): Promise<AcademicGrade[]> {
  const client = requireSupabase();
  const [gradesResult, levelsResult] = await Promise.all([
    client.from('grades').select('id, name, sort_order, level_id'),
    client.from('levels').select('id, name, sort_order'),
  ]);
  if (gradesResult.error) throw new Error(`No se pudieron cargar los grados: ${gradesResult.error.message}`);
  if (levelsResult.error) throw new Error(`No se pudieron cargar los niveles: ${levelsResult.error.message}`);
  const levelOrder = new Map((levelsResult.data ?? []).map((level: any) => [level.id, Number(level.sort_order) || 0]));
  const levelName = new Map((levelsResult.data ?? []).map((level: any) => [level.id, String(level.name ?? '')]));
  return (gradesResult.data ?? [])
    .map((grade: any) => ({
      id: grade.id,
      name: grade.name,
      sort_order: Number(grade.sort_order) || 0,
      level_order: levelOrder.get(grade.level_id) || 0,
      level_name: levelName.get(grade.level_id) || 'Sin nivel',
    }))
    .sort((a, b) => a.level_order - b.level_order || a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'es'));
}

export async function fetchAttendanceRoster(
  schoolYearId: string
): Promise<AttendanceRosterStudent[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('enrollments')
    .select(
      'id, student_id, school_year_id, grade_id, section_id, students!inner(full_name, first_names, last_names), grades(name), sections(name)'
    )
    .eq('school_year_id', schoolYearId)
    .eq('status', 'activo')
    .order('grade_id')
    .order('section_id');

  if (error) throw new Error(`No se pudo cargar la lista de alumnos: ${error.message}`);

  return (data ?? []).map((row: any) => {
    const student = Array.isArray(row.students) ? row.students[0] : row.students;
    const grade = Array.isArray(row.grades) ? row.grades[0] : row.grades;
    const section = Array.isArray(row.sections) ? row.sections[0] : row.sections;
    const name =
      student?.full_name ||
      [student?.first_names, student?.last_names].filter(Boolean).join(' ') ||
      'Alumno sin nombre';
    return {
      enrollment_id: row.id,
      student_id: row.student_id,
      school_year_id: row.school_year_id,
      grade_id: row.grade_id,
      section_id: row.section_id,
      student_name: name,
      grade_name: grade?.name ?? 'Sin grado',
      section_name: section?.name ?? 'Sin sección',
    };
  });
}

export async function fetchAttendanceForDate(
  bimesterId: string,
  date: string
): Promise<AttendanceRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('attendances')
    .select('id, enrollment_id, attendance_date, status, notes, bimester_id')
    .eq('bimester_id', bimesterId)
    .eq('attendance_date', date);

  if (error) throw new Error(`No se pudo cargar la asistencia: ${error.message}`);
  return (data ?? []) as AttendanceRecord[];
}


export async function fetchAttendanceForMonth(
  schoolYearId: string,
  gradeId: string,
  sectionId: string,
  startDate: string,
  endDate: string
): Promise<Array<{ enrollment_id: string; attendance_date: string; status: AttendanceStatus }>> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('attendances')
    .select('enrollment_id, attendance_date, status')
    .eq('school_year_id', schoolYearId)
    .eq('grade_id', gradeId)
    .eq('section_id', sectionId)
    .gte('attendance_date', startDate)
    .lte('attendance_date', endDate)
    .order('attendance_date');
  if (error) throw new Error(`No se pudo generar el reporte mensual: ${error.message}`);
  return (data ?? []) as Array<{ enrollment_id: string; attendance_date: string; status: AttendanceStatus }>;
}

export async function fetchAttendanceMonthClosure(
  schoolYearId: string,
  month: number
): Promise<boolean> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('attendance_month_closures')
    .select('is_closed')
    .eq('school_year_id', schoolYearId)
    .eq('month', month)
    .maybeSingle();
  if (error) throw new Error(`No se pudo consultar el cierre mensual: ${error.message}`);
  return data?.is_closed === true;
}

export async function setAttendanceMonthStatus(input: {
  schoolYearId: string;
  month: number;
  action: 'close' | 'reopen';
  reason: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('fn_set_attendance_month_status', {
    p_school_year_id: input.schoolYearId,
    p_month: input.month,
    p_action: input.action,
    p_reason: input.reason,
  });
  if (error) throw new Error(`No se pudo actualizar el cierre mensual: ${error.message}`);
}

export async function saveAttendanceRecord(input: {
  enrollmentId: string;
  bimesterId: string;
  date: string;
  status: AttendanceStatus;
  notes?: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('fn_register_attendance', {
    p_enrollment_id: input.enrollmentId,
    p_bimester_id: input.bimesterId,
    p_attendance_date: input.date,
    p_status: input.status,
    p_notes: input.notes?.trim() || null,
  });
  if (error) throw new Error(`No se pudo guardar la asistencia: ${error.message}`);
}
