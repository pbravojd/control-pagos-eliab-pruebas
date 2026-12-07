import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Phone, UserRound } from 'lucide-react';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';

type Child = { id: string; full_name: string };
type TeacherCourse = {
  teacher_id: string;
  teacher_name: string;
  phone: string | null;
  specialty: string | null;
  avatar_url: string | null;
  course_name: string;
  grade_name: string;
  section_name: string;
};

export const ParentTeachersView: React.FC = () => {
  const [children, setChildren] = useState<Child[]>([]);
  const [selectedChild, setSelectedChild] = useState('');
  const [rows, setRows] = useState<TeacherCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadChildren = async () => {
      const supabase = getSupabaseClient();
      if (!isSupabaseConfigured() || !supabase) {
        setError('El directorio requiere conexión con Supabase.');
        setLoading(false);
        return;
      }
      const { data, error: queryError } = await supabase
        .from('student_parents')
        .select('student_id, students:students(id, full_name)')
        .order('created_at', { ascending: true });
      if (!active) return;
      if (queryError) {
        setError(`No se pudieron cargar tus hijos: ${queryError.message}`);
      } else {
        const unique = new Map<string, Child>();
        for (const relation of (data ?? []) as any[]) {
          const student = Array.isArray(relation.students) ? relation.students[0] : relation.students;
          if (student?.id) unique.set(student.id, { id: student.id, full_name: student.full_name });
        }
        const list = [...unique.values()].sort((a, b) => a.full_name.localeCompare(b.full_name, 'es'));
        setChildren(list);
        setSelectedChild(list[0]?.id ?? '');
      }
      setLoading(false);
    };
    void loadChildren();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const loadTeachers = async () => {
      if (!selectedChild) { setRows([]); return; }
      const supabase = getSupabaseClient();
      if (!supabase) return;
      setLoading(true);
      setError('');
      const { data, error: rpcError } = await supabase.rpc('fn_parent_list_student_teachers', { p_student_id: selectedChild });
      if (!active) return;
      if (rpcError) {
        setError(`No se pudieron consultar los docentes: ${rpcError.message}`);
        setRows([]);
      } else {
        setRows((data ?? []) as TeacherCourse[]);
      }
      setLoading(false);
    };
    void loadTeachers();
    return () => { active = false; };
  }, [selectedChild]);

  const teachers = useMemo(() => {
    const grouped = new Map<string, { teacher: TeacherCourse; courses: string[] }>();
    for (const row of rows) {
      const current = grouped.get(row.teacher_id) ?? { teacher: row, courses: [] };
      if (!current.courses.includes(row.course_name)) current.courses.push(row.course_name);
      grouped.set(row.teacher_id, current);
    }
    return [...grouped.values()].sort((a, b) => a.teacher.teacher_name.localeCompare(b.teacher.teacher_name, 'es'));
  }, [rows]);

  if (loading && children.length === 0) return <p className="p-6 text-sm text-slate-500">Cargando directorio...</p>;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header><p className="text-xs font-bold uppercase tracking-wider text-teal-700">Mi familia</p><h1 className="mt-1 text-2xl font-bold text-slate-900">Mis docentes</h1><p className="mt-1 text-sm text-slate-500">Consulta quiénes enseñan a tus hijos y comunícate con ellos.</p></header>
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {children.length > 1 && <section className="space-y-2"><h2 className="text-sm font-bold text-slate-700">Selecciona a tu hijo</h2><div className="flex flex-wrap gap-2">{children.map(child => <button key={child.id} type="button" onClick={() => setSelectedChild(child.id)} className={`min-h-11 rounded-xl border px-4 py-2 text-sm font-semibold ${selectedChild === child.id ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-200 bg-white text-slate-700'}`}>{child.full_name}</button>)}</div></section>}
      {loading ? <p className="text-sm text-slate-500">Cargando docentes...</p> : teachers.length === 0 ? <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">Todavía no hay docentes asignados a este alumno en el año escolar activo.</div> :
        <div className="grid gap-4 sm:grid-cols-2">
          {teachers.map(({ teacher, courses }) => <article key={teacher.teacher_id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-teal-50 text-teal-700">{teacher.avatar_url ? <img src={teacher.avatar_url} alt={teacher.teacher_name} className="h-full w-full object-cover" /> : <UserRound className="h-8 w-8" />}</div>
              <div className="min-w-0"><h2 className="font-bold text-slate-900">{teacher.teacher_name}</h2><p className="text-sm text-slate-500">{teacher.specialty || 'Docente'}</p><p className="text-xs text-slate-500">{teacher.grade_name} · Sección {teacher.section_name}</p></div>
            </div>
            <div className="mt-4 flex items-start gap-2 text-sm text-slate-600"><BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" /><span>{courses.join(', ')}</span></div>
            {teacher.phone ? <a href={`tel:${teacher.phone.replace(/[^+\d]/g, '')}`} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-50 px-4 py-2.5 text-sm font-bold text-teal-800 hover:bg-teal-100"><Phone className="h-4 w-4" /> Llamar: {teacher.phone}</a> : <p className="mt-4 text-xs text-slate-500">El docente aún no ha registrado un número de contacto.</p>}
          </article>)}
        </div>}
    </div>
  );
};
