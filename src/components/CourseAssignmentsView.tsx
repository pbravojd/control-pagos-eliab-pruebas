import React, { useEffect, useMemo, useState } from 'react';
import { KeyRound, LockKeyhole, Eye, EyeOff, Pencil } from 'lucide-react';
import { getSupabaseClient } from '../lib/supabase';

type Grade = { id:string; name:string; sort_order:number; level_id:string; level_order:number };
type Section = { id:string; grade_id:string; name:string };
type Course = { id:string; grade_id:string; name:string; active:boolean };
type Teacher = { id:string; user_id:string|null; full_name:string; dni:string|null; specialty:string|null; phone:string|null; active:boolean };
type Assignment = { id:string; teacher_id:string; school_year_id:string; grade_id:string; section_id:string; course_id:string; active:boolean; teacher_name:string; grade_name:string; course_name:string };

function generateAccessCode(): string {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return String(10_000_000 + (values[0] % 90_000_000));
}

function displayGradeName(name: string, levelOrder?: number): string {
  return levelOrder === 3 ? name.replace(/\bgrado\b/gi, 'año') : name;
}

function getLoadErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === 'object') {
    const value = error as { message?: unknown; details?: unknown; hint?: unknown; code?: unknown };
    const parts = [value.message, value.details, value.hint].filter((part): part is string => typeof part === 'string' && part.length > 0);
    if (parts.length) return parts.join(' · ');
    if (typeof value.code === 'string') return `Error de Supabase (${value.code}).`;
  }
  return fallback;
}

export const CourseAssignmentsView: React.FC = () => {
  const db = getSupabaseClient();
  const [yearId,setYearId] = useState('');
  const [yearLabel,setYearLabel] = useState('');
  const [grades,setGrades] = useState<Grade[]>([]);
  const [sections,setSections] = useState<Section[]>([]);
  const [courses,setCourses] = useState<Course[]>([]);
  const [teachers,setTeachers] = useState<Teacher[]>([]);
  const [assignments,setAssignments] = useState<Assignment[]>([]);
  const [courseGrade,setCourseGrade] = useState('');
  const [courseName,setCourseName] = useState('');
  const [fullName,setFullName] = useState('');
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
  const [issuedCode,setIssuedCode] = useState('');
  const [issuedFor,setIssuedFor] = useState('');
  const [teacherCodes,setTeacherCodes] = useState<Record<string,{suffix:string;full:string;loading:boolean}>>({});
  const [courseSearch,setCourseSearch] = useState('');
  const [teacherSearch,setTeacherSearch] = useState('');
  const [assignmentSearch,setAssignmentSearch] = useState('');
  const [editingTeacherId,setEditingTeacherId] = useState('');
  const [teacherDraft,setTeacherDraft] = useState({full_name:'',dni:'',phone:'',specialty:''});

  const filteredCourses = useMemo(()=>courses.filter(c=>c.grade_id===assignmentGrade && c.active),[courses,assignmentGrade]);
  const selectedAssignment = assignments.find(a=>a.id===reassignId) || null;

  async function refresh() {
    if (!db) throw new Error('No hay conexión con Supabase.');
    const [yearRes,gradeRes,levelRes,sectionRes,courseRes,teacherRes] = await Promise.all([
      db.from('school_years').select('id,year').eq('active',true).eq('is_current',true).maybeSingle(),
      db.from('grades').select('id,name,sort_order,level_id'),
      db.from('levels').select('id,sort_order'),
      db.from('sections').select('id,grade_id,name').eq('active',true).order('name'),
      db.from('courses').select('id,grade_id,name,active').order('name'),
      db.from('teachers').select('id,user_id,full_name,dni,specialty,phone,active').order('full_name')
    ]);
    if (yearRes.error) throw yearRes.error;
    if (gradeRes.error) throw gradeRes.error;
    if (levelRes.error) throw levelRes.error;
    if (sectionRes.error) throw sectionRes.error;
    if (courseRes.error) throw courseRes.error;
    if (teacherRes.error) throw teacherRes.error;
    if (!yearRes.data) throw new Error('No hay un año escolar activo configurado.');
    setYearId(yearRes.data.id); setYearLabel(String(yearRes.data.year));
    const levelOrderById = new Map((levelRes.data||[]).map((level:any)=>[level.id,Number(level.sort_order)||0]));
    const orderedGrades = (gradeRes.data||[]).map((grade:any)=>({...grade,level_order:levelOrderById.get(grade.level_id)||0})).sort((a:any,b:any)=>a.level_order-b.level_order || (Number(a.sort_order)||0)-(Number(b.sort_order)||0) || a.name.localeCompare(b.name,'es'));
    setGrades(orderedGrades as Grade[]);
    setSections((sectionRes.data||[]) as Section[]);
    setCourses((courseRes.data||[]) as Course[]);
    setTeachers((teacherRes.data||[]) as Teacher[]);
    const {data:codeRows,error:codeError}=await db.from('access_codes').select('entity_id,code_suffix').eq('entity_type','docente').eq('active',true);
    if(codeError) throw codeError;
    setTeacherCodes(Object.fromEntries((codeRows||[]).map((row:any)=>[row.entity_id,{suffix:row.code_suffix||'••',full:'',loading:false}])));
    const {data:assigned,error:assignmentError} = await db.from('teacher_assignments')
      .select('id,teacher_id,school_year_id,grade_id,section_id,course_id,active,teachers(full_name),courses(name)')
      .eq('school_year_id',yearRes.data.id).eq('active',true);
    if (assignmentError) throw assignmentError;
    setAssignments((assigned||[]).map((a:any)=>({
      id:a.id,teacher_id:a.teacher_id,school_year_id:a.school_year_id,grade_id:a.grade_id,
      section_id:a.section_id,course_id:a.course_id,active:a.active,
      teacher_name:a.teachers?.full_name||'Docente',grade_name:orderedGrades.find((g:any)=>g.id===a.grade_id)?.name||'',
      course_name:a.courses?.name||''
    })));
  }

  useEffect(()=>{
    let alive=true;
    (async()=>{try{await refresh();}catch(e){if(alive)setError(getLoadErrorMessage(e,'No se pudo cargar la configuración.'));}finally{if(alive)setLoading(false);}})();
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

  async function createTeacher(e:React.FormEvent) {
    e.preventDefault();
    if(!db || !fullName.trim()) return;
    setSaving(true);setError('');setNotice('');setIssuedCode('');
    const newCode=generateAccessCode();
    try{
      const {data,error:err}=await db.rpc('fn_admin_create_teacher_with_code',{p_full_name:fullName.trim(),p_specialty:specialty.trim()||null,p_phone:phone.trim()||null,p_code:newCode});
      if(err)throw err;
      setIssuedCode(newCode);setIssuedFor(fullName.trim());setFullName('');setSpecialty('');setPhone('');
      await refresh();setNotice('Docente registrado. Entrega el código generado al profesor.');
    }catch(e){setError(e instanceof Error?e.message:'No se pudo registrar al docente. Si el código colisionó, vuelve a intentarlo.');}
    finally{setSaving(false);}
  }

  async function toggleTeacherCode(teacherId:string) {
    const current=teacherCodes[teacherId];
    if(current?.full){setTeacherCodes(prev=>({...prev,[teacherId]:{...prev[teacherId],full:''}}));return;}
    if(!db)return;
    setTeacherCodes(prev=>({...prev,[teacherId]:{suffix:current?.suffix||'••',full:'',loading:true}}));
    try{
      const {data,error:err}=await db.rpc('fn_admin_get_teacher_access_code',{p_teacher_id:teacherId});
      if(err)throw err;
      setTeacherCodes(prev=>({...prev,[teacherId]:{suffix:prev[teacherId]?.suffix||'••',full:data||'',loading:false}}));
    }catch(e){
      setTeacherCodes(prev=>({...prev,[teacherId]:{suffix:prev[teacherId]?.suffix||'••',full:'',loading:false}}));
      setError(e instanceof Error?e.message:'No se pudo consultar el código del docente.');
    }
  }

  function startEditTeacher(teacher:Teacher) {
    setEditingTeacherId(teacher.id);
    setTeacherDraft({full_name:teacher.full_name||'',dni:teacher.dni||'',phone:teacher.phone||'',specialty:teacher.specialty||''});
    setError('');setNotice('');
  }

  async function saveTeacherProfile(e:React.FormEvent) {
    e.preventDefault();
    if(!db||!editingTeacherId||!teacherDraft.full_name.trim())return;
    setSaving(true);setError('');setNotice('');
    try{
      const {error:err}=await db.rpc('fn_admin_update_teacher_profile',{p_teacher_id:editingTeacherId,p_full_name:teacherDraft.full_name.trim(),p_dni:teacherDraft.dni.trim()||null,p_phone:teacherDraft.phone.trim()||null,p_specialty:teacherDraft.specialty.trim()||null});
      if(err)throw err;
      setEditingTeacherId('');await refresh();setNotice('Datos del docente actualizados.');
    }catch(e){setError(e instanceof Error?e.message:'No se pudieron actualizar los datos del docente.');}
    finally{setSaving(false);}
  }
  async function addAssignment() {
    if(!db||!yearId||!teacherId||!assignmentGrade||!sectionId||!courseId)return;
    setSaving(true);setError('');setNotice('');
    try{
      const {error:err}=await db.from('teacher_assignments').insert({teacher_id:teacherId,school_year_id:yearId,grade_id:assignmentGrade,section_id:sectionId,course_id:courseId,active:true});
      if(err)throw err;
      setTeacherId('');setSectionId('');setCourseId('');await refresh();setNotice('Asignación docente registrada.');
    }catch(e){setError(e instanceof Error&&e.message.includes('uq_teacher_assignment_course_active')?'Ese curso ya tiene un docente asignado para ese grado y año escolar.':e instanceof Error?e.message:'No se pudo registrar la asignación.');}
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
        <label className="text-sm font-medium text-slate-700">Grado / año<select value={courseGrade} onChange={e=>setCourseGrade(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"><option value="">Seleccionar</option>{grades.map(g=><option key={g.id} value={g.id}>{displayGradeName(g.name,g.level_order)}</option>)}</select></label>
        <label className="text-sm font-medium text-slate-700">Nombre del curso<input value={courseName} onChange={e=>setCourseName(e.target.value)} placeholder="Ej. Matemática" className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
        <div className="flex items-end"><button type="button" disabled={saving||!courseGrade||!courseName.trim()} onClick={()=>void addCourse()} className="min-h-11 w-full rounded-xl bg-[#003B82] px-4 text-sm font-semibold text-white disabled:opacity-50">Agregar curso</button></div>
      </div>
      <details className="rounded-xl border border-slate-200">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-slate-700"><span>Ver cursos registrados</span><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold">{courses.length}</span></summary>
        <div className="border-t border-slate-100 p-3">
          <input value={courseSearch} onChange={e=>setCourseSearch(e.target.value)} placeholder="Buscar curso o grado..." aria-label="Buscar cursos" className="mb-3 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/>
          <div className="divide-y divide-slate-100">{courses.filter(c=>{const grade=grades.find(g=>g.id===c.grade_id);const haystack=`${c.name} ${grade?displayGradeName(grade.name,grade.level_order):''}`.toLocaleLowerCase();return haystack.includes(courseSearch.toLocaleLowerCase());}).map(c=><div key={c.id} className="flex items-center justify-between gap-3 py-3"><div><p className="text-sm font-semibold text-slate-900">{c.name}</p><p className="text-xs text-slate-500">{grades.find(g=>g.id===c.grade_id) ? displayGradeName(grades.find(g=>g.id===c.grade_id)!.name,grades.find(g=>g.id===c.grade_id)!.level_order) : 'Grado'} · {c.active?'Activo':'Inactivo'}</p></div><button type="button" disabled={saving} onClick={()=>void toggleCourse(c)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700">{c.active?'Desactivar':'Activar'}</button></div>)}</div>
          {courses.length===0&&<p className="py-3 text-sm text-slate-500">Todavía no hay cursos registrados.</p>}
        </div>
      </details>
    </section>

    <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <div><h2 className="font-bold text-slate-900">2. Registrar docentes y generar códigos fijos</h2><p className="text-sm text-slate-500">Cada docente recibe un código personal de 8 dígitos al registrarse. El código queda fijo y no se puede regenerar.</p></div>
      <form onSubmit={createTeacher} className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium text-slate-700 sm:col-span-2">Nombres y apellidos *<input required value={fullName} onChange={e=>setFullName(e.target.value)} placeholder="Nombre completo del docente" className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
        <label className="text-sm font-medium text-slate-700">Especialidad<input value={specialty} onChange={e=>setSpecialty(e.target.value)} placeholder="Ej. Matemática" className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
        <label className="text-sm font-medium text-slate-700">Teléfono<input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Opcional" className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
        <div className="sm:col-span-2"><button type="submit" disabled={saving||!fullName.trim()} className="min-h-11 rounded-xl bg-[#003B82] px-4 text-sm font-semibold text-white disabled:opacity-50">Registrar docente y generar código</button></div>
      </form>
      {issuedCode&&<div className="rounded-xl border border-[#9CC9E8] bg-[#F0F7FC] p-4"><div className="flex items-center gap-2 text-sm font-bold text-[#003B82]"><KeyRound className="h-4 w-4"/>Código de acceso de {issuedFor}</div><p className="mt-2 text-center font-mono text-3xl font-bold tracking-[0.35em] text-[#003B82]">{issuedCode}</p><p className="mt-2 text-center text-xs text-slate-600">Entrégalo al docente. Por seguridad, no volverá a mostrarse completo.</p></div>}
      <details className="rounded-xl border border-slate-200">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-slate-700"><span>Ver docentes registrados y sus códigos</span><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold">{teachers.length}</span></summary>
        <div className="border-t border-slate-100 p-3">
          <input value={teacherSearch} onChange={e=>setTeacherSearch(e.target.value)} placeholder="Buscar docente..." aria-label="Buscar docentes" className="mb-3 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/>
          <div className="divide-y divide-slate-100">
            {teachers.filter(t=>`${t.full_name} ${t.specialty||''} ${t.dni||''}`.toLocaleLowerCase().includes(teacherSearch.toLocaleLowerCase())).map(t=>{
              const code=teacherCodes[t.id];
              return <div key={t.id} className="py-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div><p className="text-sm font-semibold text-slate-900">{t.full_name}</p><p className="text-xs text-slate-500">{t.dni||'Sin DNI'} · {t.specialty||'Sin especialidad'} · {t.phone||'Sin teléfono'} · {t.active?'Activo':'Inactivo'}</p></div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm font-semibold tracking-wider text-slate-700">Código: {code?.full||('••••••'+(code?.suffix||'••'))}</span>
                    <button type="button" disabled={!t.active||code?.loading} onClick={()=>void toggleTeacherCode(t.id)} aria-label={code?.full?'Ocultar código':'Mostrar código'} title={code?.full?'Ocultar código':'Mostrar código'} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50">{code?.loading?'Consultando…':code?.full?<><EyeOff className="h-4 w-4"/>Ocultar</>:<><Eye className="h-4 w-4"/>Ver</>}</button>
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500"><LockKeyhole className="h-3.5 w-3.5"/>Fijo</span>
                    <button type="button" onClick={()=>startEditTeacher(t)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"><Pencil className="h-4 w-4"/>Editar datos</button>
                  </div>
                </div>
                {editingTeacherId===t.id&&<form onSubmit={saveTeacherProfile} className="mt-3 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-700 sm:col-span-2">Nombres y apellidos *<input required value={teacherDraft.full_name} onChange={e=>setTeacherDraft(d=>({...d,full_name:e.target.value}))} className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"/></label>
                  <label className="text-xs font-semibold text-slate-700">DNI<input value={teacherDraft.dni} onChange={e=>setTeacherDraft(d=>({...d,dni:e.target.value.replace(/\D/g,'').slice(0,8)}))} maxLength={8} inputMode="numeric" className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"/></label>
                  <label className="text-xs font-semibold text-slate-700">Celular<input value={teacherDraft.phone} onChange={e=>setTeacherDraft(d=>({...d,phone:e.target.value}))} className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"/></label>
                  <label className="text-xs font-semibold text-slate-700 sm:col-span-2">Especialidad<input value={teacherDraft.specialty} onChange={e=>setTeacherDraft(d=>({...d,specialty:e.target.value}))} className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"/></label>
                  <div className="flex flex-wrap gap-2 sm:col-span-2"><button type="submit" disabled={saving||!teacherDraft.full_name.trim()} className="min-h-10 rounded-lg bg-[#003B82] px-4 text-xs font-semibold text-white disabled:opacity-50">{saving?'Guardando…':'Guardar cambios'}</button><button type="button" onClick={()=>setEditingTeacherId('')} className="min-h-10 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700">Cancelar</button></div>
                </form>}
              </div>;
            })}
          </div>
        </div>
      </details>
    </section>

    <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <div><h2 className="font-bold text-slate-900">3. Asignar cursos a docentes</h2><p className="text-sm text-slate-500">Una asignación por curso y grado en el año escolar.</p></div>
      {teachers.filter(t=>t.active).length===0?<p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Primero registra al menos un docente.</p>:<>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">Docente<select value={teacherId} onChange={e=>setTeacherId(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"><option value="">Seleccionar</option>{teachers.filter(t=>t.active).map(t=><option key={t.id} value={t.id}>{t.full_name}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Grado / año<select value={assignmentGrade} onChange={e=>{const nextGrade=e.target.value;setAssignmentGrade(nextGrade);setSectionId(sections.find(s=>s.grade_id===nextGrade)?.id||'');setCourseId('');}} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"><option value="">Seleccionar</option>{grades.map(g=><option key={g.id} value={g.id}>{displayGradeName(g.name,g.level_order)}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Curso<select value={courseId} onChange={e=>setCourseId(e.target.value)} disabled={!assignmentGrade} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3"><option value="">Seleccionar</option>{filteredCourses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        </div>
        <button type="button" disabled={saving||!teacherId||!assignmentGrade||!sectionId||!courseId} onClick={()=>void addAssignment()} className="min-h-11 rounded-xl bg-[#003B82] px-4 text-sm font-semibold text-white disabled:opacity-50">Guardar asignación</button>
      </>}
      <details className="rounded-xl border border-slate-200">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-slate-700"><span>Ver asignaciones registradas</span><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold">{assignments.length}</span></summary>
        <div className="border-t border-slate-100 p-3">
          <input value={assignmentSearch} onChange={e=>setAssignmentSearch(e.target.value)} placeholder="Buscar docente, curso o grado..." aria-label="Buscar asignaciones" className="mb-3 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/>
          <div className="divide-y divide-slate-100">{assignments.filter(a=>`${a.teacher_name} ${a.course_name} ${a.grade_name}`.toLocaleLowerCase().includes(assignmentSearch.toLocaleLowerCase())).map(a=><div key={a.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold text-slate-900">{displayGradeName(a.grade_name,grades.find(g=>g.id===a.grade_id)?.level_order)} · {a.course_name}</p><p className="text-xs text-slate-500">Docente: {a.teacher_name}</p></div><button type="button" onClick={()=>{setReassignId(a.id);setNewTeacherId('');}} className="self-start rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700">Cambiar docente</button></div>)}</div>
          {assignments.length===0&&<p className="py-3 text-sm text-slate-500">Todavía no hay asignaciones para este año escolar.</p>}
        </div>
      </details>
      {selectedAssignment&&<div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"><p className="text-sm font-semibold text-slate-900">Cambiar docente de {selectedAssignment.course_name} · {displayGradeName(selectedAssignment.grade_name,grades.find(g=>g.id===selectedAssignment.grade_id)?.level_order)}</p><select value={newTeacherId} onChange={e=>setNewTeacherId(e.target.value)} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3"><option value="">Seleccionar nuevo docente</option>{teachers.filter(t=>t.active&&t.id!==selectedAssignment.teacher_id).map(t=><option key={t.id} value={t.id}>{t.full_name}</option>)}</select><div className="flex flex-wrap gap-2"><button type="button" disabled={saving||!newTeacherId} onClick={()=>void reassignTeacher()} className="min-h-10 rounded-xl bg-[#003B82] px-4 text-sm font-semibold text-white disabled:opacity-50">Confirmar cambio</button><button type="button" onClick={()=>setReassignId('')} className="min-h-10 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700">Cancelar</button></div><p className="text-xs text-slate-500">La asignación anterior se conserva para mantener el historial de evaluaciones.</p></div>}
    </section>
  </div>;
};
