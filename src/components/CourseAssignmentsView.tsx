import React, { useEffect, useMemo, useState } from 'react';
import { getSupabaseClient } from '../lib/supabase';

type Grade = { id:string; name:string };
type Section = { id:string; grade_id:string; name:string };
type Course = { id:string; grade_id:string; name:string; active:boolean };
type Teacher = { id:string; user_id:string; full_name:string; specialty:string|null; phone:string|null; active:boolean };
type Profile = { id:string; email:string; full_name:string; role:string; active:boolean };
type Assignment = { id:string; teacher_id:string; school_year_id:string; grade_id:string; section_id:string; course_id:string; active:boolean; teacher_name:string; grade_name:string; section_name:string; course_name:string };

export const CourseAssignmentsView: React.FC = () => {
  const db = getSupabaseClient();
  const [yearId,setYearId] = useState('');
  const [yearLabel,setYearLabel] = useState('');
  const [grades,setGrades] = useState<Grade[]>([]);
  const [sections,setSections] = useState<Section[]>([]);
  const [courses,setCourses] = useState<Course[]>([]);
  const [teachers,setTeachers] = useState<Teacher[]>([]);
  const [profiles,setProfiles] = useState<Profile[]>([]);
  const [assignments,setAssignments] = useState<Assignment[]>([]);
  const [courseGrade,setCourseGrade] = useState('');
  const [courseName,setCourseName] = useState('');
  const [profileId,setProfileId] = useState('');
  const [specialty,setSpecialty] = useState('');
  const [phone,setPhone] = useState('');
  const [teacherId,setTeacherId] = useState('');
  const [assignmentGrade,setAssignmentGrade] = useState('');
  const [sectionId,setSectionId] = useState('');
  const [courseId,setCourseId] = useState('');
  const [reassignId,setReassignId] = useState('');
  const [newTeacherId,setNewTeacherId] = useState('');
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');

  const filteredSections = useMemo(()=>sections.filter(s=>s.grade_id===assignmentGrade),[sections,assignmentGrade]);
  const filteredCourses = useMemo(()=>courses.filter(c=>c.grade_id===assignmentGrade && c.active),[courses,assignmentGrade]);
  const unlinkedProfiles = useMemo(()=>profiles.filter(p=>p.role==='docente' && !teachers.some(t=>t.user_id===p.id)),[profiles,teachers]);
  const selectedAssignment = assignments.find(a=>a.id===reassignId) || null;

  async function refresh() {
    if (!db) throw new Error('No hay conexión con Supabase.');
    const [yearRes,gradeRes,sectionRes,courseRes,teacherRes,profileRes] = await Promise.all([
      db.from('school_years').select('id,year').eq('active',true).eq('is_current',true).maybeSingle(),
      db.from('grades').select('id,name').order('sort_order'),
      db.from('sections').select('id,grade_id,name').eq('active',true).order('name'),
      db.from('courses').select('id,grade_id,name,active').order('name'),
      db.from('teachers').select('id,user_id,full_name,specialty,phone,active').order('full_name'),
      db.from('user_profiles').select('id,email,full_name,role,active').eq('role','docente').eq('active',true).order('full_name')
    ]);
    if (yearRes.error) throw yearRes.error;
    if (gradeRes.error) throw gradeRes.error;
    if (sectionRes.error) throw sectionRes.error;
    if (courseRes.error) throw courseRes.error;
    if (teacherRes.error) throw teacherRes.error;
    if (profileRes.error) throw profileRes.error;
    if (!yearRes.data) throw new Error('No hay un año escolar activo configurado.');
    setYearId(yearRes.data.id); setYearLabel(String(yearRes.data.year));
    setGrades((gradeRes.data||[]) as Grade[]);
    setSections((sectionRes.data||[]) as Section[]);
    setCourses((courseRes.data||[]) as Course[]);
    setTeachers((teacherRes.data||[]) as Teacher[]);
    setProfiles((profileRes.data||[]) as Profile[]);
    const {data:assigned,error:assignmentError} = await db.from('teacher_assignments')
      .select('id,teacher_id,school_year_id,grade_id,section_id,course_id,active,teachers(full_name),grades(name),sections(name),courses(name)')
      .eq('school_year_id',yearRes.data.id).eq('active',true);
    if (assignmentError) throw assignmentError;
    setAssignments((assigned||[]).map((a:any)=>({
      id:a.id,teacher_id:a.teacher_id,school_year_id:a.school_year_id,grade_id:a.grade_id,
      section_id:a.section_id,course_id:a.course_id,active:a.active,
      teacher_name:a.teachers?.full_name||'Docente',grade_name:a.grades?.name||'',
      section_name:a.sections?.name||'',course_name:a.courses?.name||''
    })));
  }

  useEffect(()=>{
    let alive=true;
    (async()=>{try{await refresh();}catch(e){if(alive)setError(e instanceof Error?e.message:'No se pudo cargar la configuración.');}finally{if(alive)setLoading(false);}})();
    return ()=>{alive=false;};
  },[]);

  async function addCourse() {
    if (!db || !courseGrade || !courseName.trim()) return;
    setSaving(true);setError('');setNotice('');
    try {
      const {error:err}=await db.from('courses').insert({grade_id:courseGrade,name:courseName.trim(),active:true});
      if(err) throw err;
      setCourseName('');await refresh();setNotice('Curso registrado.');
    } catch(e) {setError(e instanceof Error && e.message.includes('uq_course_grade_name')?'Ese curso ya está registrado para el grado seleccionado.':e instanceof Error?e.message:'No se pudo registrar el curso.');}
    finally{setSaving(false);}
  }

  async function toggleCourse(course:Course) {
    if(!db)return;setSaving(true);setError('');setNotice('');
    try{
      const {error:err}=await db.from('courses').update({active:!course.active}).eq('id',course.id);
      if(err)throw err;await refresh();setNotice(course.active?'Curso desactivado.':'Curso activado.');
    }catch(e){setError(e instanceof Error?e.message:'No se pudo actualizar el curso.');}
    finally{setSaving(false);}
  }

  async function linkTeacher() {
    if(!db || !profileId)return;setSaving(true);setError('');setNotice('');
    try{
      const profile=profiles.find(p=>p.id===profileId);if(!profile)throw new Error('Selecciona una cuenta docente válida.');
      const {error:err}=await db.from('teachers').insert({user_id:profile.id,full_name:profile.full_name,specialty:specialty.trim()||null,phone:phone.trim()||null,active:true});
      if(err)throw err;
      setProfileId('');setSpecialty('');setPhone('');await refresh();setNotice('Cuenta vinculada al registro de docentes.');
    }catch(e){setError(e instanceof Error?e.message:'No se pudo vincular la cuenta docente.');}
    finally{setSaving(false);}
  }

  async function addAssignment() {
    if(!db||!yearId||!teacherId||!assignmentGrade||!sectionId||!courseId)return;
    setSaving(true);setError('');setNotice('');
    try{
      const {error:err}=await db.from('teacher_assignments').insert({teacher_id:teacherId,school_year_id:yearId,grade_id:assignmentGrade,section_id:sectionId,course_id:courseId,active:true});
      if(err)throw err;
      setTeacherId('');setSectionId('');setCourseId('');await refresh();setNotice('Asignación docente registrada.');
    }catch(e){setError(e instanceof Error&&e.message.includes('uq_teacher_assignment_course_active')?'Ese curso ya tiene un docente asignado en esa sección y año escolar.':e instanceof Error?e.message:'No se pudo registrar la asignación.');}
    finally{setSaving(false);}
  }

  async function reassignTeacher() {
    if(!db||!reassignId||!newTeacherId)return;setSaving(true);setError('');setNotice('');
    try{
      const {error:err}=await db.rpc('fn_reassign_teacher_assignment',{p_old_assignment_id:reassignId,p_new_teacher_id:newTeacherId});
      if(err)throw err;
      setReassignId('');setNewTeacherId('');await refresh();setNotice('Docente cambiado. La asignación anterior se conservó en el historial.');
    }catch(e){setError(e instanceof Error?e.message:'No se pudo cambiar el docente.');}
    finally{setSaving(false);}
  }

  if(loading)return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">Cargando cursos y docentes...</div>;
  return <div className="space-y-6">
    <header><h1 className="text-2xl font-bold text-slate-900">Cursos y docentes</h1><p className="mt-1 text-sm text-slate-600">Configuración académica del año escolar {yearLabel}.</p></header>
    {error&&<div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
    {notice&&<div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

    <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <div><h2 className="font-bold text-slate-900">1. Registrar cursos</h2><p className="text-sm text-slate-500">Cada curso pertenece a un grado.</p></div>
      <div className="grid gap-3 sm:grid-cols-[1fr_1.5fr_auto]">
        <label className="text-sm font-medium text-slate-700">Grado<select value={courseGrade} onChange={e=>setCourseGrade(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"><option value="">Seleccionar</option>{grades.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
        <label className="text-sm font-medium text-slate-700">Nombre del curso<input value={courseName} onChange={e=>setCourseName(e.target.value)} placeholder="Ej. Matemática" className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
        <div className="flex items-end"><button type="button" disabled={saving||!courseGrade||!courseName.trim()} onClick={()=>void addCourse()} className="min-h-11 w-full rounded-xl bg-[#003B82] px-4 text-sm font-semibold text-white disabled:opacity-50">Agregar curso</button></div>
      </div>
      <div className="divide-y divide-slate-100">{courses.map(c=><div key={c.id} className="flex items-center justify-between gap-3 py-3"><div><p className="text-sm font-semibold text-slate-900">{c.name}</p><p className="text-xs text-slate-500">{grades.find(g=>g.id===c.grade_id)?.name||'Grado'} · {c.active?'Activo':'Inactivo'}</p></div><button type="button" disabled={saving} onClick={()=>void toggleCourse(c)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700">{c.active?'Desactivar':'Activar'}</button></div>)}
      {courses.length===0&&<p className="py-3 text-sm text-slate-500">Todavía no hay cursos registrados.</p>}</div>
    </section>

    <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <div><h2 className="font-bold text-slate-900">2. Vincular cuentas docentes</h2><p className="text-sm text-slate-500">Solo aparecerán cuentas activas cuyo rol sea Docente.</p></div>
      {unlinkedProfiles.length===0?<div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">No hay cuentas docentes disponibles para vincular. Primero crea la cuenta del profesor en Supabase Authentication y registra su perfil con rol <strong>docente</strong> en la tabla user_profiles. Después aparecerá aquí.</div>:<>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700 sm:col-span-2">Cuenta docente<select value={profileId} onChange={e=>setProfileId(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"><option value="">Seleccionar cuenta</option>{unlinkedProfiles.map(p=><option key={p.id} value={p.id}>{p.full_name} · {p.email}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Especialidad<input value={specialty} onChange={e=>setSpecialty(e.target.value)} placeholder="Ej. Matemática" className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
          <label className="text-sm font-medium text-slate-700">Teléfono<input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Opcional" className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
        </div>
        <button type="button" disabled={saving||!profileId} onClick={()=>void linkTeacher()} className="min-h-11 rounded-xl bg-[#003B82] px-4 text-sm font-semibold text-white disabled:opacity-50">Vincular docente</button>
      </>}
      <div className="divide-y divide-slate-100">{teachers.map(t=><div key={t.id} className="py-3"><p className="text-sm font-semibold text-slate-900">{t.full_name}</p><p className="text-xs text-slate-500">{t.specialty||'Sin especialidad'} · {t.active?'Activo':'Inactivo'}</p></div>)}</div>
    </section>

    <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <div><h2 className="font-bold text-slate-900">3. Asignar cursos a docentes</h2><p className="text-sm text-slate-500">Una asignación por curso, sección y año escolar.</p></div>
      {teachers.filter(t=>t.active).length===0?<p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Primero vincula al menos una cuenta docente.</p>:<>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">Docente<select value={teacherId} onChange={e=>setTeacherId(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"><option value="">Seleccionar</option>{teachers.filter(t=>t.active).map(t=><option key={t.id} value={t.id}>{t.full_name}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Grado<select value={assignmentGrade} onChange={e=>{setAssignmentGrade(e.target.value);setSectionId('');setCourseId('');}} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"><option value="">Seleccionar</option>{grades.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Sección<select value={sectionId} onChange={e=>setSectionId(e.target.value)} disabled={!assignmentGrade} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"><option value="">Seleccionar</option>{filteredSections.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Curso<select value={courseId} onChange={e=>setCourseId(e.target.value)} disabled={!assignmentGrade} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"><option value="">Seleccionar</option>{filteredCourses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        </div>
        <button type="button" disabled={saving||!teacherId||!assignmentGrade||!sectionId||!courseId} onClick={()=>void addAssignment()} className="min-h-11 rounded-xl bg-[#003B82] px-4 text-sm font-semibold text-white disabled:opacity-50">Guardar asignación</button>
      </>}
      <div className="divide-y divide-slate-100">{assignments.map(a=><div key={a.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold text-slate-900">{a.grade_name} · {a.section_name} · {a.course_name}</p><p className="text-xs text-slate-500">Docente: {a.teacher_name}</p></div><button type="button" onClick={()=>{setReassignId(a.id);setNewTeacherId('');}} className="self-start rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700">Cambiar docente</button></div>)}
      {assignments.length===0&&<p className="py-3 text-sm text-slate-500">Todavía no hay asignaciones para este año escolar.</p>}</div>
      {selectedAssignment&&<div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"><p className="text-sm font-semibold text-slate-900">Cambiar docente de {selectedAssignment.course_name} · {selectedAssignment.grade_name} · {selectedAssignment.section_name}</p><select value={newTeacherId} onChange={e=>setNewTeacherId(e.target.value)} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3"><option value="">Seleccionar nuevo docente</option>{teachers.filter(t=>t.active&&t.id!==selectedAssignment.teacher_id).map(t=><option key={t.id} value={t.id}>{t.full_name}</option>)}</select><div className="flex flex-wrap gap-2"><button type="button" disabled={saving||!newTeacherId} onClick={()=>void reassignTeacher()} className="min-h-10 rounded-xl bg-[#003B82] px-4 text-sm font-semibold text-white disabled:opacity-50">Confirmar cambio</button><button type="button" onClick={()=>setReassignId('')} className="min-h-10 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700">Cancelar</button></div><p className="text-xs text-slate-500">La asignación anterior se conserva para mantener el historial de evaluaciones.</p></div>}
    </section>
  </div>;
};
