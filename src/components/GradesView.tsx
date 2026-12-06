import React, { useEffect, useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getSupabaseClient } from '../lib/supabase';

const CATEGORIES = ['Prácticas', 'Tareas', 'Participación', 'Exámenes', 'Exposición', 'Proyectos'];
type Props = { role: 'administrador' | 'docente' | 'padre_de_familia' };
type Assignment = { id: string; school_year_id: string; grade_id: string; section_id: string; course_id: string; grade_name: string; section_name: string; course_name: string };
type StudentRow = { enrollment_id: string; student_id: string; grade_id: string; section_id: string; student_name: string; grade_name: string; section_name: string };
type Evaluation = { id: string; title: string; category: string; evaluation_date: string; course_id: string; grade_id: string; section_id: string; teacher_assignment_id: string; competency_id: string };
type Competency = { id: string; course_id: string; name: string; active: boolean };
type CompetencyWeight = { competency_id: string; weight: number };
type Bimester = { id: string; name: string; start_date: string; end_date: string; is_closed: boolean };
type AnnualAverageRow = { enrollment_id: string; student_id: string; school_year_id: string; grade_id: string; section_id: string; course_id: string; annual_average: number | null; status: 'pendiente' | 'calculado'; result: 'pendiente' | 'aprobado' | 'desaprobado' };

export const GradesView: React.FC<Props> = ({ role }) => {
  const db = getSupabaseClient();
  const isAdmin = role === 'administrador';
  const isParent = role === 'padre_de_familia';
  const [yearId, setYearId] = useState('');
  const [year, setYear] = useState('');
  const [bimesters, setBimesters] = useState<Bimester[]>([]);
  const [bimesterId, setBimesterId] = useState('');
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [assignmentId, setAssignmentId] = useState('');
  const [courseFilter, setCourseFilter] = useState('');
  const [gradeFilter, setGradeFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [evaluations, setEvaluations] = useState<Evaluation[]>([]);
  const [evaluationId, setEvaluationId] = useState('');
  const [parentEnrollmentId, setParentEnrollmentId] = useState('');
  const [parentGradeRows, setParentGradeRows] = useState<Array<{ course_id:string; course_name:string; evaluation_id:string; category:string; title:string; evaluation_date:string; score:number|null; average:number|null; average_status:string }>>([]);
  const [competencies, setCompetencies] = useState<Competency[]>([]);
  const [competencyWeights, setCompetencyWeights] = useState<Record<string,string>>({});
  const [competencyName, setCompetencyName] = useState('');
  const [evaluationCompetencyId, setEvaluationCompetencyId] = useState('');
  const [scores, setScores] = useState<Record<string,string>>({});
  const [averages, setAverages] = useState<Record<string,{average:number|null;status:string}>>({});
  const [annualRows, setAnnualRows] = useState<AnnualAverageRow[]>([]);
  const [courseNames, setCourseNames] = useState<Record<string,string>>({});
  const [category, setCategory] = useState('Prácticas');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0,10));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showCompetencySettings, setShowCompetencySettings] = useState(false);
  const [showEvaluationForm, setShowEvaluationForm] = useState(false);
  const bimester = bimesters.find((b) => b.id === bimesterId) || null;
  const assignment = assignments.find((a) => a.id === assignmentId) || null;
  const courseOptions = Array.from(new Map(assignments.map((item) => [item.course_id, { id: item.course_id, name: item.course_name }] as const)).values()).sort((a,b) => a.name.localeCompare(b.name, 'es'));
  const gradeOptions = Array.from(new Map(assignments.filter((item) => !courseFilter || item.course_id === courseFilter).map((item) => [item.grade_id, { id: item.grade_id, name: item.grade_name }] as const)).values()).sort((a,b) => a.name.localeCompare(b.name, 'es'));
  const sectionOptions = assignments.filter((item) => item.course_id === courseFilter && item.grade_id === gradeFilter);
  const evaluation = evaluations.find((e) => e.id === evaluationId) || null;
  const competencyWeightTotal = competencies.filter((item) => item.active).reduce((sum,item) => sum + (Number(competencyWeights[item.id]) || 0), 0);

  useEffect(() => {
    let alive = true;
    async function load() {
      if (!db) { setError('No hay conexión con Supabase.'); setLoading(false); return; }
      try {
        const { data: schoolYear, error: yErr } = await db.from('school_years').select('id,year').eq('active',true).eq('is_current',true).maybeSingle();
        if (yErr) throw yErr;
        if (!schoolYear) throw new Error('No hay un año escolar activo configurado.');
        const { data: periods, error: bErr } = await db.from('bimesters').select('id,name,start_date,end_date,is_closed').eq('school_year_id',schoolYear.id).order('bimester_number');
        if (bErr) throw bErr;
        const { data: enrollments, error: eErr } = await db.from('enrollments').select('id,student_id,grade_id,section_id,students!inner(full_name,first_names,last_names),grades(name),sections(name)').eq('school_year_id',schoolYear.id).eq('status','activo');
        if (eErr) throw eErr;
        const roster = (enrollments || []).map((r:any) => ({ enrollment_id:r.id, student_id:r.student_id, grade_id:r.grade_id, section_id:r.section_id, student_name:r.students?.full_name || [r.students?.first_names,r.students?.last_names].filter(Boolean).join(' '), grade_name:r.grades?.name || '', section_name:r.sections?.name || '' }));
        let mapped: Assignment[] = [];
        if (!isParent) {
          const { data: assigned, error: aErr } = await db.from('teacher_assignments').select('id,school_year_id,grade_id,section_id,course_id,teachers(full_name),sections(name),courses(name)').eq('school_year_id',schoolYear.id).eq('active',true);
          const { data: gradeCatalog, error: gradeCatalogError } = await db.from('grades').select('id,name');
          if (gradeCatalogError) throw gradeCatalogError;
          if (aErr) throw aErr;
          mapped = (assigned || []).map((a:any) => ({ id:a.id, school_year_id:a.school_year_id, grade_id:a.grade_id, section_id:a.section_id, course_id:a.course_id, grade_name:gradeCatalog?.find((g:any)=>g.id===a.grade_id)?.name || '', section_name:a.sections?.name || '', course_name:a.courses?.name || '' }));
        }
        if (!alive) return;
        setYearId(schoolYear.id); setYear(String(schoolYear.year)); setBimesters(periods || []); setStudents(roster);
        setAssignments(mapped);
        if (mapped[0]) {
          setAssignmentId(mapped[0].id);
          setCourseFilter(mapped[0].course_id);
          setGradeFilter(mapped[0].grade_id);
          setSectionFilter(mapped[0].section_id);
        }
        if (periods?.length) {
          const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
          const currentPeriod = periods.find((item: any) => today >= item.start_date && today <= item.end_date)
            || periods.find((item: any) => !item.is_closed)
            || periods[0];
          setBimesterId(currentPeriod.id);
        }
      } catch (e) { if (alive) setError(e instanceof Error ? e.message : 'No se pudo cargar Calificaciones.'); }
      finally { if (alive) setLoading(false); }
    }
    void load();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!db || !yearId || !bimesterId) return;
    db.from('evaluations').select('id,title,category,evaluation_date,course_id,grade_id,section_id,teacher_assignment_id,competency_id')
      .eq('school_year_id',yearId).eq('bimester_id',bimesterId).eq('active',true).order('evaluation_date')
      .then(({data,error:err}) => {
        if (err) setError(err.message);
        else { setEvaluations((data || []) as Evaluation[]); setEvaluationId(''); }
      });
  }, [yearId,bimesterId]);

  useEffect(() => {
    if (!db || !assignment || !bimesterId) { setCompetencies([]); setCompetencyWeights({}); return; }
    const client = db;
    let alive = true;
    async function loadCompetencies() {
      const [{ data: competencyRows, error: competencyError }, { data: weightRows, error: weightError }] = await Promise.all([
        client.from('course_competencies').select('id,course_id,name,active').eq('course_id', assignment!.course_id).order('name'),
        client.from('course_competency_weights').select('competency_id,weight').eq('school_year_id', yearId).eq('bimester_id', bimesterId).eq('course_id', assignment!.course_id)
      ]);
      if (competencyError) throw competencyError;
      if (weightError) throw weightError;
      if (!alive) return;
      const next = (competencyRows || []) as Competency[];
      setCompetencies(next);
      setCompetencyWeights(Object.fromEntries((weightRows || []).map((row:any) => [row.competency_id, String(row.weight)])));
      if (!evaluationCompetencyId || !next.some((item) => item.id === evaluationCompetencyId && item.active)) {
        setEvaluationCompetencyId(next.find((item) => item.active)?.id || '');
      }
    }
    void loadCompetencies().catch((e) => setError(e instanceof Error ? e.message : 'No se pudieron cargar las competencias.'));
    return () => { alive = false; };
  }, [assignmentId, bimesterId, yearId]);

  useEffect(() => {
    if (!isParent) return;
    if (!students.length) {
      setParentEnrollmentId('');
      setParentGradeRows([]);
      return;
    }
    if (!students.some((student) => student.enrollment_id === parentEnrollmentId)) {
      setParentEnrollmentId(students[0].enrollment_id);
    }
  }, [isParent, students, parentEnrollmentId]);

  useEffect(() => {
    if (!isParent || !db || !bimesterId || !bimester?.is_closed || !parentEnrollmentId) {
      setParentGradeRows([]);
      return;
    }
    const selected = students.find((student) => student.enrollment_id === parentEnrollmentId);
    if (!selected) return;
    const client = db;
    if (!client) return;
    let alive = true;
    async function loadParentGrades() {
      setError('');
      const childEvaluations = evaluations.filter((item) =>
        item.grade_id === selected!.grade_id && item.section_id === selected!.section_id
      );
      if (!childEvaluations.length) {
        if (alive) setParentGradeRows([]);
        return;
      }
      const evaluationIds = childEvaluations.map((item) => item.id);
      const courseIds = Array.from(new Set(childEvaluations.map((item) => item.course_id)));
      const [{ data: gradeRows, error: gradeError }, { data: averageRows, error: averageError }, { data: courses, error: courseError }] = await Promise.all([
        client.from('student_grades').select('evaluation_id,score').eq('enrollment_id', selected!.enrollment_id).in('evaluation_id', evaluationIds),
        client.from('bimester_averages').select('course_id,average,status').eq('bimester_id', bimesterId).eq('enrollment_id', selected!.enrollment_id).in('course_id', courseIds),
        client.from('courses').select('id,name').in('id', courseIds)
      ]);
      if (gradeError) throw gradeError;
      if (averageError) throw averageError;
      if (courseError) throw courseError;
      if (!alive) return;
      const gradeMap = new Map((gradeRows || []).map((row:any) => [row.evaluation_id, Number(row.score)]));
      const averageMap = new Map((averageRows || []).map((row:any) => [row.course_id, row]));
      const courseNameMap = new Map((courses || []).map((row:any) => [row.id, row.name]));
      setParentGradeRows(childEvaluations.map((item) => {
        const average:any = averageMap.get(item.course_id);
        return {
          course_id: item.course_id,
          course_name: courseNameMap.get(item.course_id) || 'Curso',
          evaluation_id: item.id,
          category: item.category,
          title: item.title,
          evaluation_date: item.evaluation_date,
          score: gradeMap.has(item.id) ? gradeMap.get(item.id)! : null,
          average: average?.average === null || average?.average === undefined ? null : Number(average.average),
          average_status: average?.status || 'pendiente'
        };
      }).sort((a,b) => a.course_name.localeCompare(b.course_name,'es') || a.evaluation_date.localeCompare(b.evaluation_date)));
    }
    void loadParentGrades().catch((e) => { if (alive) setError(e instanceof Error ? e.message : 'No se pudieron cargar las notas del estudiante.'); });
    return () => { alive = false; };
  }, [isParent, db, bimesterId, bimester?.is_closed, parentEnrollmentId, students, evaluations]);

  const activeEvaluations = useMemo(() => evaluations.filter((e) => isParent
    ? students.some((s) => s.grade_id === e.grade_id && s.section_id === e.section_id)
    : !!assignment && e.teacher_assignment_id === assignment.id), [evaluations,assignment,isParent,students]);
  const reportEvaluations = useMemo(() => isParent
    ? evaluations.filter((e) => students.some((s) => s.grade_id === e.grade_id && s.section_id === e.section_id))
    : isAdmin ? evaluations : evaluations.filter((e) => assignments.some((a) => a.id === e.teacher_assignment_id)),
    [evaluations,students,isAdmin,isParent,assignments]);
  
  useEffect(() => {
    if (!activeEvaluations.length) {
      setEvaluationId('');
      return;
    }
    if (!activeEvaluations.some((item) => item.id === evaluationId)) {
      setEvaluationId(activeEvaluations[0].id);
    }
  }, [activeEvaluations, evaluationId]);

  const roster = useMemo(() => isParent ? students : students.filter((s) => assignment && s.grade_id === assignment.grade_id && s.section_id === assignment.section_id), [students,assignment,isParent]);

  // Annual results are refreshed after the database recalculates them on period closure.
  async function refreshAnnualAverages() {
    if (!db || !yearId) return;
    const { data, error: annualError } = await db
      .from('annual_averages')
      .select('enrollment_id,student_id,school_year_id,grade_id,section_id,course_id,annual_average,status,result')
      .eq('school_year_id', yearId);
    if (annualError) throw annualError;
    setAnnualRows((data || []) as AnnualAverageRow[]);
    if (!isParent) {
      const { data: courses } = await db.from('courses').select('id,name');
      if (courses) setCourseNames(Object.fromEntries(courses.map((course:any) => [course.id, course.name])));
    }
  }

  useEffect(() => {
    if (!yearId) return;
    void refreshAnnualAverages().catch((e) => setError(e instanceof Error ? e.message : 'No se pudieron cargar los promedios anuales.'));
  }, [yearId]);

  const visibleAnnualRows = useMemo(() => annualRows.filter((row) => {
    if (!students.some((student) => student.enrollment_id === row.enrollment_id)) return false;
    if (isParent || isAdmin) return true;
    return assignments.some((a) => a.course_id === row.course_id && a.grade_id === row.grade_id && a.section_id === row.section_id);
  }).sort((a,b) => {
    const aStudent = students.find((s) => s.enrollment_id === a.enrollment_id)?.student_name || '';
    const bStudent = students.find((s) => s.enrollment_id === b.enrollment_id)?.student_name || '';
    return aStudent.localeCompare(bStudent,'es') || (courseNames[a.course_id] || '').localeCompare(courseNames[b.course_id] || '', 'es');
  }), [annualRows,students,isParent,isAdmin,assignments,courseNames]);

  const meritRows = useMemo(() => {
    if (!isAdmin) return [];
    const candidates = students.map((student) => {
      const courseIds = Array.from(new Set(assignments.filter((a) => a.grade_id === student.grade_id && a.section_id === student.section_id).map((a) => a.course_id)));
      const rows = courseIds.map((courseId) => annualRows.find((row) => row.enrollment_id === student.enrollment_id && row.course_id === courseId));
      const complete = courseIds.length > 0 && rows.every((row) => !!row && row.status === 'calculado' && row.annual_average !== null);
      const average = complete ? rows.reduce((sum, row) => sum + Number(row!.annual_average), 0) / rows.length : null;
      return { ...student, average: average === null ? null : Number(average.toFixed(2)) };
    }).filter((student) => student.average !== null) as Array<StudentRow & {average:number}>;
    candidates.sort((a,b) => a.grade_name.localeCompare(b.grade_name,'es') || b.average-a.average || a.student_name.localeCompare(b.student_name,'es'));
    let group = '';
    let previousAverage: number | null = null;
    let rank = 0;
    return candidates.map((student) => {
      const nextGroup = student.grade_id + ':' + student.section_id;
      if (nextGroup !== group) { group = nextGroup; rank = 1; previousAverage = student.average; }
      else if (student.average !== previousAverage) { rank += 1; previousAverage = student.average; }
      return { ...student, rank };
    });
  }, [isAdmin,students,assignments,annualRows]);

  useEffect(() => {
    if (!db || !evaluationId) { setScores({}); return; }
    db.from('student_grades').select('enrollment_id,score').eq('evaluation_id',evaluationId)
      .then(({data,error:err}) => {
        if (err) setError(err.message);
        else { const next:Record<string,string> = {}; (data || []).forEach((r:any) => { next[r.enrollment_id] = String(r.score); }); setScores(next); }
      });
    if (evaluation) {
      db.from('bimester_averages').select('enrollment_id,average,status').eq('bimester_id',bimesterId).eq('course_id',evaluation.course_id)
        .then(({data,error:err}) => { if (err) setError(err.message); else { const next:Record<string,{average:number|null;status:string}> = {}; (data || []).forEach((r:any) => { next[r.enrollment_id] = {average:r.average,status:r.status}; }); setAverages(next); } });
    }
  }, [evaluationId]);

  async function addCompetency() {
    if (!db || !isAdmin || !assignment || !competencyName.trim()) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const { error: insertError } = await db.from('course_competencies').insert({ course_id: assignment.course_id, name: competencyName.trim(), active: true });
      if (insertError) throw insertError;
      const { data, error: loadError } = await db.from('course_competencies').select('id,course_id,name,active').eq('course_id', assignment.course_id).order('name');
      if (loadError) throw loadError;
      setCompetencies((data || []) as Competency[]);
      setCompetencyName('');
      setNotice('Competencia agregada. Ahora asigna sus porcentajes para este bimestre.');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo agregar la competencia.'); }
    finally { setSaving(false); }
  }

  async function assignSelectedEvaluationCompetency() {
    if (!db || !isAdmin || !evaluation || !evaluationCompetencyId || !bimester || bimester.is_closed) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const { error: updateError } = await db.from('evaluations').update({ competency_id: evaluationCompetencyId }).eq('id', evaluation.id);
      if (updateError) throw updateError;
      const { data, error: loadError } = await db.from('evaluations').select('id,title,category,evaluation_date,course_id,grade_id,section_id,teacher_assignment_id,competency_id').eq('school_year_id',yearId).eq('bimester_id',bimesterId).eq('active',true).order('evaluation_date');
      if (loadError) throw loadError;
      setEvaluations((data || []) as Evaluation[]);
      setNotice('La competencia de la evaluación fue actualizada.');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo asignar la competencia.'); }
    finally { setSaving(false); }
  }

  async function saveCompetencyWeights() {
    if (!db || !isAdmin || !assignment || !bimester || bimester.is_closed) return;
    const active = competencies.filter((item) => item.active);
    const total = active.reduce((sum,item) => sum + (Number(competencyWeights[item.id]) || 0), 0);
    if (!active.length || active.some((item) => !Number.isFinite(Number(competencyWeights[item.id])) || Number(competencyWeights[item.id]) <= 0) || Math.round(total * 100) !== 10000) {
      setError('Las ponderaciones de las competencias activas deben sumar exactamente 100 %. Todas deben tener un porcentaje mayor que 0.');
      return;
    }
    setSaving(true); setError(''); setNotice('');
    try {
      const rows = active.map((item) => ({ school_year_id: yearId, bimester_id: bimesterId, course_id: assignment.course_id, competency_id: item.id, weight: Number(competencyWeights[item.id]), updated_at: new Date().toISOString() }));
      const { error: saveError } = await db.from('course_competency_weights').upsert(rows, { onConflict: 'school_year_id,bimester_id,course_id,competency_id' });
      if (saveError) throw saveError;
      setNotice('Ponderaciones guardadas. Total: 100 %.');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudieron guardar las ponderaciones.'); }
    finally { setSaving(false); }
  }

  async function addEvaluation() {
    if (!db || !assignment || !bimester || bimester.is_closed || !title.trim() || !evaluationCompetencyId) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const { data: auth } = await db.auth.getUser();
      if (!auth.user) throw new Error('La sesión ha vencido.');
      const { data, error:err } = await db.from('evaluations').insert({
        teacher_assignment_id:assignment.id, school_year_id:yearId, grade_id:assignment.grade_id,
        section_id:assignment.section_id, course_id:assignment.course_id, bimester_id:bimesterId,
        title:title.trim(), category, competency_id:evaluationCompetencyId, weight:1, evaluation_date:date, active:true, created_by:auth.user.id
      }).select('id').single();
      if (err) throw err;
      setTitle(''); setEvaluationId(data.id); setNotice('Evaluación agregada.');
      const { data: fresh } = await db.from('evaluations').select('id,title,category,evaluation_date,course_id,grade_id,section_id,teacher_assignment_id,competency_id').eq('school_year_id',yearId).eq('bimester_id',bimesterId).eq('active',true).order('evaluation_date');
      setEvaluations((fresh || []) as Evaluation[]);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo agregar la evaluación.'); }
    finally { setSaving(false); }
  }

  async function saveScores() {
    if (!db || !evaluation || !bimester || bimester.is_closed || isParent) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const { data: auth } = await db.auth.getUser();
      if (!auth.user) throw new Error('La sesión ha vencido.');
      for (const student of roster) {
        const raw = scores[student.enrollment_id];
        if (raw === undefined || raw.trim() === '') continue;
        const score = Number(raw);
        if (!Number.isFinite(score) || score < 0 || score > 20) throw new Error('Todas las notas deben estar entre 0 y 20.');
        const { data: existingGrade, error: existingError } = await db
          .from('student_grades')
          .select('id')
          .eq('evaluation_id', evaluation.id)
          .eq('enrollment_id', student.enrollment_id)
          .maybeSingle();
        if (existingError) throw existingError;
        if (existingGrade) {
          const { error: updateError } = await db
            .from('student_grades')
            .update({ score })
            .eq('id', existingGrade.id);
          if (updateError) throw updateError;
        } else {
          const { error: insertError } = await db.from('student_grades').insert({
            evaluation_id:evaluation.id, enrollment_id:student.enrollment_id, school_year_id:yearId,
            grade_id:student.grade_id, section_id:student.section_id, course_id:evaluation.course_id,
            score, recorded_by:auth.user.id
          });
          if (insertError) throw insertError;
        }
      }
      const { data: avgRows, error: avgError } = await db.from('bimester_averages').select('enrollment_id,average,status').eq('bimester_id',bimesterId).eq('course_id',evaluation.course_id);
      if (avgError) throw avgError;
      const nextAverages:Record<string,{average:number|null;status:string}> = {};
      (avgRows || []).forEach((r:any) => { nextAverages[r.enrollment_id] = {average:r.average,status:r.status}; });
      setAverages(nextAverages);
      setNotice('Notas guardadas correctamente.');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudieron guardar las notas.'); }
    finally { setSaving(false); }
  }

  async function changeBimesterStatus(action: 'close' | 'reopen') {
    if (!db || !bimester || !isAdmin) return;
    if (action === 'close' && assignments.length === 0) {
      setError('Primero registra los cursos, docentes y asignaciones del año escolar.');
      return;
    }
    const verb = action === 'close' ? 'cerrar' : 'reabrir';
    const reason = window.prompt('Indica el motivo para ' + verb + ' el bimestre ' + bimester.name + ':');
    if (!reason?.trim()) return;
    const warning = action === 'close'
      ? 'No se podrán modificar notas ni asistencias hasta reabrirlo.'
      : 'Los docentes podrán volver a registrar y corregir información.';
    if (!window.confirm('¿Confirmas ' + verb + ' el bimestre ' + bimester.name + '? ' + warning)) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const { error: rpcError } = await db.rpc(
        action === 'close' ? 'fn_close_bimester' : 'fn_reopen_bimester',
        { p_bimester_id: bimester.id, p_reason: reason.trim() }
      );
      if (rpcError) throw rpcError;
      const { data, error: loadError } = await db
        .from('bimesters')
        .select('id,name,start_date,end_date,is_closed')
        .eq('school_year_id', yearId)
        .order('bimester_number');
      if (loadError) throw loadError;
      setBimesters((data || []) as Bimester[]);
      await refreshAnnualAverages();
      setNotice(action === 'close' ? 'Bimestre cerrado correctamente.' : 'Bimestre reabierto correctamente.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo ' + verb + ' el bimestre.');
    } finally {
      setSaving(false);
    }
  }
  async function downloadPdf() {
    if (!db || !bimester || reportEvaluations.length === 0) return;
    try {
      const ids = reportEvaluations.map((e) => e.id);
      const { data, error:err } = await db.from('student_grades').select('enrollment_id,evaluation_id,score').in('evaluation_id',ids);
      if (err) throw err;
      const { data: finalAverageRows, error: averageError } = await db.from('bimester_averages').select('enrollment_id,course_id,average,status').eq('bimester_id',bimester.id);
      if (averageError) throw averageError;
      const finalAverageMap = new Map((finalAverageRows || []).map((row:any) => [row.enrollment_id + ':' + row.course_id, row]));
      const reportRoster = isParent ? students : isAdmin ? students : students.filter((s) => assignments.some((a) => a.grade_id === s.grade_id && a.section_id === s.section_id));
      const doc = new jsPDF({ orientation:'landscape', unit:'mm', format:'a4' });
      doc.setFontSize(15); doc.text('I.E.P. ELIAB - REPORTE GENERAL DE CALIFICACIONES',14,14);
      doc.setFontSize(10); doc.text('Año escolar ' + year + ' · ' + bimester.name,14,21);
      const { data: courseRows } = await db.from('courses').select('id,name');
      const courseNames = new Map((courseRows || []).map((course:any) => [course.id, course.name]));
      const rows:any[] = [];
      for (const student of reportRoster) {
        const studentGrades = (data || []).filter((r:any) => r.enrollment_id === student.enrollment_id);
        const courseIds = Array.from(new Set(reportEvaluations.filter((ev) => student.grade_id === ev.grade_id && student.section_id === ev.section_id).map((ev) => ev.course_id)));
        for (const courseId of courseIds) {
          const courseEvals = reportEvaluations.filter((ev) => ev.course_id === courseId && ev.grade_id === student.grade_id && ev.section_id === student.section_id);
          const details = courseEvals.map((ev) => {
            const grade = studentGrades.find((g:any) => g.evaluation_id === ev.id);
            return ev.category + ' - ' + ev.title + ': ' + (grade ? Number(grade.score).toFixed(2) : '—');
          });
          const storedAverage:any = finalAverageMap.get(student.enrollment_id + ':' + courseId);
          const average = storedAverage?.status === 'calculado' && storedAverage.average !== null ? Number(storedAverage.average).toFixed(2) : 'Pendiente';
          const courseName = courseNames.get(courseId) || assignments.find((a) => a.course_id === courseId)?.course_name || 'Curso';
          rows.push([student.grade_name,student.student_name,courseName,details.join('\n'),average]);
        }
      }
      autoTable(doc,{startY:27,head:[['Grado','Alumno','Curso','Calificaciones','Promedio']],body:rows,styles:{fontSize:7,cellPadding:2,overflow:'linebreak'},headStyles:{fillColor:[0,59,130]},columnStyles:{3:{cellWidth:105}}});
      doc.save('Notas_' + year + '_' + bimester.name.replace(/\s+/g,'_') + '.pdf');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo generar el PDF.'); }
  }

  if (loading) return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">Cargando calificaciones...</div>;

  if (isParent) {
    const selectedStudent = students.find((student) => student.enrollment_id === parentEnrollmentId) || null;
    const selectedBimester = bimesters.find((item) => item.id === bimesterId) || null;
    const parentCourses = Array.from(new Set(parentGradeRows.map((row) => row.course_id))).map((courseId) => {
      const rows = parentGradeRows.filter((row) => row.course_id === courseId);
      const average = rows.find((row) => row.average_status === 'calculado')?.average ?? null;
      return { courseId, name: rows[0]?.course_name || 'Curso', rows, average };
    });

    return <div className="mx-auto max-w-4xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Notas de mi hijo(a)</h1>
        <p className="mt-1 text-sm text-slate-600">Consulta todas las calificaciones del bimestre en un solo lugar.</p>
      </header>
      <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
        {students.length > 1 && <label className="text-sm font-semibold text-slate-700">Selecciona a tu hijo(a)
          <select value={parentEnrollmentId} onChange={(event)=>setParentEnrollmentId(event.target.value)} className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base">
            {students.map((student)=><option key={student.enrollment_id} value={student.enrollment_id}>{student.student_name}</option>)}
          </select>
        </label>}
        <label className="text-sm font-semibold text-slate-700">Bimestre
          <select value={bimesterId} onChange={(event)=>setBimesterId(event.target.value)} className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base">
            {bimesters.map((item)=><option key={item.id} value={item.id}>{item.name}{item.is_closed ? ' · Publicado' : ' · En proceso'}</option>)}
          </select>
        </label>
      </section>
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {!selectedStudent ? <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">No hay estudiantes vinculados a esta cuenta. Comunícate con el colegio.</section> : <>
        <section className="rounded-2xl border border-[#B8DCE8] bg-[#F0F8FB] p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#007A94]">Estudiante</p>
          <h2 className="mt-1 text-xl font-bold text-[#003B82]">{selectedStudent.student_name}</h2>
          <p className="mt-1 text-sm text-slate-600">{selectedStudent.grade_name} · Sección {selectedStudent.section_name}</p>
        </section>
        {!selectedBimester?.is_closed ? <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="font-bold text-amber-900">Calificaciones aún no publicadas</h2>
          <p className="mt-1 text-sm text-amber-800">El colegio mostrará las notas cuando el bimestre haya sido cerrado por la administración.</p>
        </section> : parentCourses.length === 0 ? <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <h2 className="font-semibold text-slate-900">Todavía no hay calificaciones disponibles</h2>
          <p className="mt-1 text-sm text-slate-500">No se encontraron notas publicadas para este estudiante y bimestre.</p>
        </section> : <div className="space-y-4">
          {parentCourses.map((course)=><section key={course.courseId} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
              <h2 className="font-bold text-slate-900">{course.name}</h2>
              <div className="text-right"><p className="text-[11px] text-slate-500">Promedio</p><p className="text-lg font-bold tabular-nums text-[#003B82]">{course.average === null ? 'Pendiente' : course.average.toFixed(2)}</p></div>
            </div>
            <div className="divide-y divide-slate-100">
              {course.rows.map((row)=><div key={row.evaluation_id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0"><p className="font-medium text-slate-800">{row.title}</p><p className="mt-0.5 text-xs text-slate-500">{row.category} · {row.evaluation_date}</p></div>
                <p className="shrink-0 text-lg font-bold tabular-nums text-slate-900">{row.score === null ? '—' : row.score.toFixed(2)}</p>
              </div>)}
            </div>
          </section>)}
          <p className="text-xs text-slate-500">Escala de calificación: 0 a 20. Las notas se publican al cerrar el bimestre.</p>
        </div>}
      </>}
    </div>;
  }

  return <div className="space-y-6">
    <header><h1 className="text-2xl font-bold text-slate-900">Calificaciones</h1><p className="mt-1 text-sm text-slate-600">Registro por curso, competencia y bimestre · Escala de 0 a 20 · Promedio ponderado por competencia.</p></header>
    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
    {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
    <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
      {(isAdmin || isParent) && <label className="text-sm font-medium text-slate-700">Bimestre<select value={bimesterId} onChange={(e)=>setBimesterId(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3">{bimesters.map((b)=><option key={b.id} value={b.id}>{b.name}{b.is_closed?' · Cerrado':''}</option>)}</select></label>}
      {!isParent && <>
        <label className="text-sm font-medium text-slate-700">Curso<select value={courseFilter} onChange={(e)=>{const nextCourse=e.target.value;const first=assignments.find((item)=>item.course_id===nextCourse);setCourseFilter(nextCourse);setGradeFilter(first?.grade_id||'');setSectionFilter(first?.section_id||'');setAssignmentId(first?.id||'');setEvaluationId('');}} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3"><option value="">Seleccionar curso</option>{courseOptions.map((item)=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="text-sm font-medium text-slate-700">Grado<select value={gradeFilter} onChange={(e)=>{const nextGrade=e.target.value;const first=assignments.find((item)=>item.course_id===courseFilter&&item.grade_id===nextGrade);setGradeFilter(nextGrade);setSectionFilter(first?.section_id||'');setAssignmentId(first?.id||'');setEvaluationId('');}} disabled={!courseFilter} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 disabled:bg-slate-100"><option value="">Seleccionar grado</option>{gradeOptions.map((item)=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        {sectionOptions.length>1 && <label className="text-sm font-medium text-slate-700">Salón<select value={sectionFilter} onChange={(e)=>{setSectionFilter(e.target.value);const next=sectionOptions.find((item)=>item.section_id===e.target.value);setAssignmentId(next?.id||'');setEvaluationId('');}} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3">{sectionOptions.map((item)=><option key={item.id} value={item.section_id}>{item.section_name}</option>)}</select></label>}
      </>}
      <label className="text-sm font-medium text-slate-700">Evaluación<select value={evaluationId} onChange={(e)=>setEvaluationId(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3"><option value="">Seleccionar evaluación</option>{activeEvaluations.map((e)=><option key={e.id} value={e.id}>{e.category+' · '+e.title}</option>)}</select></label>
      {!isParent && !isAdmin && <p className="self-end text-xs text-slate-500">Bimestre activo: {bimester?.name || 'No disponible'}</p>}
    </section>
    {bimester?.is_closed && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Bimestre cerrado. Para corregir notas, el administrador debe reabrirlo.</div>}
    {isAdmin && bimester && <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div><h2 className="text-sm font-bold text-slate-900">Administración del bimestre</h2><p className="mt-1 text-xs text-slate-500">El cierre verifica que los cursos y alumnos tengan sus calificaciones registradas.</p></div>
      {bimester.is_closed
        ? <button type="button" disabled={saving} onClick={()=>void changeBimesterStatus('reopen')} className="min-h-10 rounded-xl border border-amber-300 bg-amber-50 px-4 text-sm font-semibold text-amber-900 disabled:opacity-50">Reabrir bimestre</button>
        : <button type="button" disabled={saving || assignments.length === 0} onClick={()=>void changeBimesterStatus('close')} className="min-h-10 rounded-xl bg-[#003B82] px-4 text-sm font-semibold text-white disabled:opacity-50">Cerrar bimestre</button>}
    </section>}
    {isAdmin && assignment && bimester && <div className="space-y-3">
      <button type="button" onClick={() => setShowCompetencySettings((value) => !value)} className="flex min-h-11 w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-4 text-left text-sm font-semibold text-slate-700">
        <span>Configuración de competencias y porcentajes</span><span>{showCompetencySettings ? 'Ocultar' : 'Configurar'}</span>
      </button>
      {showCompetencySettings && <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
      <div>
        <h2 className="font-bold text-slate-900">Competencias y ponderaciones</h2>
        <p className="mt-1 text-xs text-slate-500">Configura las competencias del curso y sus porcentajes para el bimestre seleccionado. El promedio del curso se calcula ponderando el promedio de cada competencia.</p>
      </div>
      {isAdmin && !bimester.is_closed && <form onSubmit={(event) => { event.preventDefault(); void addCompetency(); }} className="flex flex-col gap-2 sm:flex-row">
        <input value={competencyName} onChange={(event) => setCompetencyName(event.target.value)} placeholder="Nombre de la competencia" className="min-h-10 flex-1 rounded-lg border border-slate-300 px-3 text-sm" required />
        <button disabled={saving || !competencyName.trim()} className="min-h-10 rounded-lg bg-[#003B82] px-4 text-sm font-semibold text-white disabled:opacity-50">Agregar competencia</button>
      </form>}
      {competencies.filter((item) => item.active).length === 0
        ? <p className="text-sm text-amber-700">Este curso todavía no tiene competencias configuradas.</p>
        : <div className="space-y-3">
          {competencies.filter((item) => item.active).map((item) => <label key={item.id} className="grid grid-cols-[minmax(0,1fr)_110px] items-center gap-3 text-sm">
            <span className="font-medium text-slate-700">{item.name}</span>
            <span className="relative"><input type="number" min="0.01" max="100" step="0.01" value={competencyWeights[item.id] || ''} disabled={!isAdmin || bimester.is_closed} onChange={(event) => setCompetencyWeights((old) => ({ ...old, [item.id]: event.target.value }))} placeholder="%" className="min-h-10 w-full rounded-lg border border-slate-300 px-3 pr-7 text-right disabled:bg-slate-100" /><span className="pointer-events-none absolute right-3 top-2.5 text-slate-400">%</span></span>
          </label>)}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <p className={Math.round(competencyWeightTotal * 100) === 10000 ? 'text-sm font-semibold text-emerald-700' : 'text-sm font-semibold text-amber-700'}>Total: {competencyWeightTotal.toFixed(2)} %</p>
            {isAdmin && !bimester.is_closed && <button type="button" disabled={saving} onClick={() => void saveCompetencyWeights()} className="min-h-10 rounded-lg bg-[#003B82] px-4 text-sm font-semibold text-white disabled:opacity-50">Guardar ponderaciones</button>}
          </div>
        </div>}
      </section>}
    </div>}
    {!isParent && assignment && !bimester?.is_closed && <section className="space-y-3">
      <button type="button" onClick={() => setShowEvaluationForm((value) => !value)} className="flex min-h-11 w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-4 text-left text-sm font-semibold text-slate-700">
        <span>Agregar una evaluación</span><span>{showEvaluationForm ? 'Cancelar' : '＋ Agregar'}</span>
      </button>
      {showEvaluationForm && <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
      <label className="text-sm font-medium text-slate-700">Competencia<select value={evaluationCompetencyId} onChange={(e)=>setEvaluationCompetencyId(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"><option value="">Seleccionar</option>{competencies.filter((item)=>item.active).map((item)=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="text-sm font-medium text-slate-700">Categoría<select value={category} onChange={(e)=>setCategory(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3">{CATEGORIES.map((c)=><option key={c}>{c}</option>)}</select></label>
      <label className="text-sm font-medium text-slate-700 sm:col-span-2">Nombre<input value={title} onChange={(e)=>setTitle(e.target.value)} placeholder="Ej. Práctica 1" className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
      <label className="text-sm font-medium text-slate-700">Fecha<input type="date" min={bimester?.start_date} max={bimester?.end_date} value={date} onChange={(e)=>setDate(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
      <div className="sm:col-span-2"><button type="button" disabled={saving || !title.trim() || !evaluationCompetencyId} onClick={()=>void addEvaluation()} className="min-h-10 rounded-xl bg-[#003B82] px-4 text-sm font-semibold text-white disabled:opacity-50">Guardar evaluación</button></div>
      </div>}
    </section>}
    {evaluation && isAdmin && !bimester?.is_closed && <section className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
      <p className="text-sm font-semibold text-amber-900">Competencia asignada a la evaluación</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <select value={evaluationCompetencyId} onChange={(event)=>setEvaluationCompetencyId(event.target.value)} className="min-h-10 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm">
          <option value="">Seleccionar competencia</option>
          {competencies.filter((item)=>item.active).map((item)=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <button type="button" disabled={saving || !evaluationCompetencyId || evaluation.competency_id===evaluationCompetencyId} onClick={()=>void assignSelectedEvaluationCompetency()} className="min-h-10 rounded-lg border border-amber-300 bg-white px-4 text-sm font-semibold text-amber-900 disabled:opacity-50">Asignar / corregir</button>
      </div>
      {!evaluation.competency_id && <p className="text-xs text-amber-800">Esta evaluación es anterior al sistema de competencias. Asígnale una competencia antes de cerrar el bimestre.</p>}
    </section>}
    {evaluation && <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4"><div><h2 className="font-bold text-slate-900">{evaluation.category+' · '+evaluation.title}</h2><p className="text-xs text-slate-500">{roster.length} alumno(s)</p></div>{!isParent && !bimester?.is_closed && <button type="button" disabled={saving} onClick={()=>void saveScores()} className="min-h-10 rounded-xl bg-[#003B82] px-4 text-sm font-semibold text-white disabled:opacity-50">{saving?'Guardando...':'Guardar notas'}</button>}</div>
      <div className="divide-y divide-slate-100">{roster.map((s,i)=><div key={s.enrollment_id} className="grid grid-cols-[32px_minmax(0,1fr)_100px] items-center gap-3 px-4 py-3"><span className="text-xs text-slate-400">{i+1}</span><div><p className="text-sm font-semibold text-slate-900">{s.student_name}</p><p className="text-xs text-slate-500">{s.grade_name} · Promedio: {averages[s.enrollment_id]?.status === 'calculado' ? Number(averages[s.enrollment_id].average).toFixed(2) : 'Pendiente'}</p></div><input aria-label={'Nota de '+s.student_name} type="number" min="0" max="20" step="0.01" value={scores[s.enrollment_id]||''} disabled={isParent||!!bimester?.is_closed} onChange={(e)=>setScores((old)=>({...old,[s.enrollment_id]:e.target.value}))} className={`min-h-10 w-full rounded-lg border px-2 text-center text-sm font-semibold tabular-nums disabled:bg-slate-100 ${!scores[s.enrollment_id] ? "border-slate-300 bg-white text-slate-700" : Number(scores[s.enrollment_id]) >= 13.5 ? "border-emerald-200 bg-emerald-50 text-emerald-800" : Number(scores[s.enrollment_id]) >= 11 ? "border-amber-200 bg-amber-50 text-amber-800" : "border-red-200 bg-red-50 text-red-800"}`}/></div>)}</div>
    </section>}
    {!isParent && assignments.length===0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Aún no hay cursos ni asignaciones docentes. El administrador debe configurarlos antes de registrar notas.</div>}
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="border-b border-slate-200 p-4">
        <h2 className="font-bold text-slate-900">Promedios anuales</h2>
        <p className="mt-1 text-xs text-slate-500">Se calculan automáticamente cuando los cuatro bimestres están cerrados y las notas de cada curso están completas. Aprobación desde 13.5.</p>
      </div>
      {visibleAnnualRows.length === 0
        ? <p className="p-4 text-sm text-slate-500">Todavía no hay promedios anuales disponibles. Se mostrarán conforme se cierren los cuatro bimestres.</p>
        : <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Alumno</th><th className="px-4 py-3">Grado</th><th className="px-4 py-3">Curso</th><th className="px-4 py-3">Promedio anual</th><th className="px-4 py-3">Resultado</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{visibleAnnualRows.map((row) => {
            const student = students.find((s) => s.enrollment_id === row.enrollment_id);
            const courseName = courseNames[row.course_id] || assignments.find((a) => a.course_id === row.course_id)?.course_name || 'Curso';
            return <tr key={row.enrollment_id + ':' + row.course_id}>
              <td className="px-4 py-3 font-medium text-slate-900">{student?.student_name || 'Alumno'}</td>
              <td className="px-4 py-3 text-slate-600">{student?.grade_name}</td>
              <td className="px-4 py-3 text-slate-600">{courseName}</td>
              <td className="px-4 py-3 font-semibold tabular-nums">{row.status === 'calculado' && row.annual_average !== null ? Number(row.annual_average).toFixed(2) : 'Pendiente'}</td>
              <td className="px-4 py-3">{row.result === 'aprobado' ? <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">Aprobado</span> : row.result === 'desaprobado' ? <span className="inline-flex rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-800">Desaprobado</span> : <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">Pendiente</span>}</td>
            </tr>;
          })}</tbody>
        </table></div>}
    </section>
    {isAdmin && <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="border-b border-slate-200 p-4">
        <h2 className="font-bold text-slate-900">Cuadro de mérito preliminar</h2>
        <p className="mt-1 text-xs text-slate-500">Ordenado por promedio simple de los promedios anuales de todos los cursos asignados, dentro de cada grado. Solo aparecen alumnos con todos sus cursos calculados.</p>
      </div>
      {meritRows.length === 0
        ? <p className="p-4 text-sm text-slate-500">El cuadro se habilitará cuando estén calculados los promedios anuales de todos los cursos de cada alumno.</p>
        : <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Puesto</th><th className="px-4 py-3">Alumno</th><th className="px-4 py-3">Grado</th><th className="px-4 py-3">Promedio general</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{meritRows.map((student) => <tr key={student.enrollment_id}>
            <td className="px-4 py-3 font-bold tabular-nums">{student.rank}</td>
            <td className="px-4 py-3 font-medium text-slate-900">{student.student_name}</td>
            <td className="px-4 py-3 text-slate-600">{student.grade_name}</td>
            <td className="px-4 py-3 font-semibold tabular-nums">{student.average.toFixed(2)}</td>
          </tr>)}</tbody>
        </table></div>}
    </section>}
    <div className="flex justify-end"><button type="button" disabled={!reportEvaluations.length} onClick={()=>void downloadPdf()} className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 disabled:opacity-50">Descargar reporte general PDF</button></div>
  </div>;
};
