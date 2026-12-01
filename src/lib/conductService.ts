import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import type { AcademicBimester, AttendanceRosterStudent } from './academicService';

export type ConductCategory = 'Leve' | 'Moderada' | 'Grave' | 'Muy Grave';

export interface ConductIncidentType {
  id: string;
  code: string;
  category: ConductCategory;
  title: string;
  description: string | null;
  points_deducted: number;
  active: boolean;
}

export interface ConductScore {
  id: string;
  enrollment_id: string;
  student_id: string;
  bimester_id: string;
  initial_points: number;
  current_points: number;
}

export interface ConductIncident {
  id: string;
  enrollment_id: string;
  student_id: string;
  school_year_id: string;
  grade_id: string;
  section_id: string;
  bimester_id: string;
  incident_date: string;
  description: string;
  points_deducted: number;
  status: 'activa' | 'anulada';
  created_by: string;
  created_at: string;
  annulled_by: string | null;
  annulled_at: string | null;
  annulment_reason: string | null;
  incident_type_id: string | null;
  incident_type_code: string | null;
  incident_category: ConductCategory | null;
  incident_type_title: string | null;
  incident_type_description: string | null;
}

function requireSupabase() {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured() || !client) {
    throw new Error('La aplicación no está conectada a Supabase.');
  }
  return client;
}

export async function fetchConductCatalog(includeInactive = false): Promise<ConductIncidentType[]> {
  const client = requireSupabase();
  let query = client
    .from('conduct_incident_types')
    .select('id, code, category, title, description, points_deducted, active')
    .order('category')
    .order('title');
  if (!includeInactive) query = query.eq('active', true);
  const { data, error } = await query;
  if (error) throw new Error(`No se pudo cargar el catálogo de conducta: ${error.message}`);
  return (data ?? []) as ConductIncidentType[];
}

export async function fetchConductScores(bimesterId: string): Promise<ConductScore[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('conduct_scores')
    .select('id, enrollment_id, student_id, bimester_id, initial_points, current_points')
    .eq('bimester_id', bimesterId);
  if (error) throw new Error(`No se pudieron cargar los puntajes: ${error.message}`);
  return (data ?? []) as ConductScore[];
}

export async function fetchConductIncidents(bimesterId: string): Promise<ConductIncident[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('conduct_incidents')
    .select(
      'id, enrollment_id, student_id, school_year_id, grade_id, section_id, bimester_id, incident_date, description, points_deducted, status, created_by, created_at, annulled_by, annulled_at, annulment_reason, incident_type_id, incident_type_code, incident_category, incident_type_title, incident_type_description'
    )
    .eq('bimester_id', bimesterId)
    .order('incident_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw new Error(`No se pudo cargar el historial de incidencias: ${error.message}`);
  return (data ?? []) as ConductIncident[];
}

export async function registerConductIncident(input: {
  enrollmentId: string;
  bimesterId: string;
  incidentDate: string;
  incidentTypeId: string;
  description: string;
}): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('fn_register_conduct_incident_from_type', {
    p_enrollment_id: input.enrollmentId,
    p_bimester_id: input.bimesterId,
    p_incident_date: input.incidentDate,
    p_incident_type_id: input.incidentTypeId,
    p_description: input.description.trim(),
  });
  if (error) throw new Error(`No se pudo registrar la incidencia: ${error.message}`);
  return data as string;
}

export async function annulConductIncident(id: string, reason: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('fn_annul_conduct_incident', {
    p_incident_id: id,
    p_reason: reason.trim(),
  });
  if (error) throw new Error(`No se pudo anular la incidencia: ${error.message}`);
}

export async function saveConductIncidentType(input: {
  id: string | null;
  code: string;
  category: ConductCategory;
  title: string;
  description: string;
  pointsDeducted: number;
  active: boolean;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('fn_save_conduct_incident_type', {
    p_id: input.id,
    p_code: input.code.trim().toUpperCase(),
    p_category: input.category,
    p_title: input.title.trim(),
    p_description: input.description.trim() || null,
    p_points_deducted: input.pointsDeducted,
    p_active: input.active,
  });
  if (error) throw new Error(`No se pudo guardar el tipo de incidencia: ${error.message}`);
}

export function getConductTotals(incidents: ConductIncident[]) {
  const active = incidents.filter((item) => item.status === 'activa');
  const annulled = incidents.filter((item) => item.status === 'anulada');
  const discounted = active.reduce((sum, item) => sum + Number(item.points_deducted), 0);
  return {
    activeCount: active.length,
    annulledCount: annulled.length,
    discounted,
    finalPoints: Math.max(0, 20 - discounted),
  };
}

export type { AcademicBimester, AttendanceRosterStudent };
