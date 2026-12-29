import React, { useMemo, useState } from 'react';
import { Search, Users, GraduationCap } from 'lucide-react';
import type { Grade, Student } from '../types';
import { getGradeLevelName, getOrderedLevels } from '../lib/constants';

interface StudentDirectoryViewProps { grades: Grade[]; students: Student[]; }

export const StudentDirectoryView: React.FC<StudentDirectoryViewProps> = ({ grades, students }) => {
  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState('all');
  const [gradeFilter, setGradeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | 'all'>('active');
  const gradeMap = useMemo(() => new Map(grades.map((grade) => [grade.id, grade])), [grades]);
  const levels = useMemo(() => getOrderedLevels(grades), [grades]);
  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('es');
    return students.filter((student) => {
      const grade = gradeMap.get(student.grade_id);
      const level = grade ? getGradeLevelName(grade) : '';
      if (levelFilter !== 'all' && level !== levelFilter) return false;
      if (gradeFilter !== 'all' && student.grade_id !== gradeFilter) return false;
      if (statusFilter === 'active' && !student.active) return false;
      if (statusFilter === 'inactive' && student.active) return false;
      return !q || [student.full_name, student.dni ?? '', student.student_code ?? ''].some((value) => value.toLocaleLowerCase('es').includes(q));
    });
  }, [students, gradeMap, query, levelFilter, gradeFilter, statusFilter]);
  const grouped = useMemo(() => {
    const map = new Map<string, Student[]>();
    filtered.forEach((student) => { const key = student.grade_id || 'unassigned'; map.set(key, [...(map.get(key) ?? []), student]); });
    return [...map.entries()].sort(([a], [b]) => {
      const ga = gradeMap.get(a), gb = gradeMap.get(b);
      if (!ga) return 1; if (!gb) return -1;
      return ((ga.levels?.sort_order ?? 99) - (gb.levels?.sort_order ?? 99)) || ga.sort_order - gb.sort_order;
    });
  }, [filtered, gradeMap]);
  const activeCount = students.filter((student) => student.active).length;
  return <div className="space-y-6">
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-700">Gestión académica</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Directorio de alumnos</h1><p className="mt-1 text-sm text-slate-600">Consulta a los estudiantes agrupados por nivel y grado, sin alterar sus matrículas ni historial.</p></div>
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3"><p className="text-xs text-slate-500">Alumnos activos</p><p className="text-2xl font-bold tabular-nums text-slate-900">{activeCount}</p></div>
    </header>
    <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
      <label className="sm:col-span-2"><span className="mb-1.5 block text-xs font-semibold text-slate-600">Buscar alumno</span><span className="flex items-center gap-2 rounded-xl border border-slate-300 px-3"><Search className="h-4 w-4 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nombre, DNI o código" className="min-h-11 w-full bg-transparent text-sm outline-none" /></span></label>
      <label><span className="mb-1.5 block text-xs font-semibold text-slate-600">Nivel</span><select value={levelFilter} onChange={(event) => { setLevelFilter(event.target.value); setGradeFilter('all'); }} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"><option value="all">Todos los niveles</option>{levels.map((level) => <option key={level} value={level}>{level}</option>)}</select></label>
      <label><span className="mb-1.5 block text-xs font-semibold text-slate-600">Estado</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"><option value="active">Activos</option><option value="inactive">Inactivos</option><option value="all">Todos</option></select></label>
      <label className="sm:col-span-2 lg:col-span-4"><span className="mb-1.5 block text-xs font-semibold text-slate-600">Grado</span><select value={gradeFilter} onChange={(event) => setGradeFilter(event.target.value)} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"><option value="all">Todos los grados</option>{grades.filter((grade) => levelFilter === 'all' || getGradeLevelName(grade) === levelFilter).map((grade) => <option key={grade.id} value={grade.id}>{getGradeLevelName(grade)} · {grade.name}</option>)}</select></label>
    </section>
    <div className="flex items-center justify-between text-sm text-slate-600"><span>{filtered.length} alumno(s) encontrados</span><button type="button" onClick={() => { setQuery(''); setLevelFilter('all'); setGradeFilter('all'); setStatusFilter('active'); }} className="font-semibold text-teal-700 hover:underline">Limpiar filtros</button></div>
    {grouped.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center"><Users className="mx-auto h-8 w-8 text-slate-400" /><p className="mt-3 font-semibold text-slate-800">No se encontraron alumnos</p><p className="mt-1 text-sm text-slate-500">Prueba cambiando los filtros de búsqueda.</p></div> : grouped.map(([gradeId, gradeStudents]) => {
      const grade = gradeMap.get(gradeId);
      return <section key={gradeId} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700"><GraduationCap className="h-5 w-5" /></span><div><h2 className="font-bold text-slate-900">{grade?.name ?? 'Sin grado asignado'}</h2><p className="text-xs text-slate-500">{grade?.levels?.name ?? 'Nivel no especificado'}</p></div></div><span className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-slate-700 ring-1 ring-slate-200">{gradeStudents.length} alumno(s)</span></div>
        <div className="divide-y divide-slate-100">{[...gradeStudents].sort((a,b) => a.full_name.localeCompare(b.full_name, 'es')).map((student) => <div key={student.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{student.full_name}</p><p className="mt-1 text-xs text-slate-500">{student.student_code ? 'Código: '+student.student_code : 'Sin código'}{student.dni ? ' · DNI: '+student.dni : ''}{student.current_enrollment?.sections?.name ? ' · Sección '+student.current_enrollment.sections.name : ''}</p></div><span className={student.active ? 'w-fit rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700' : 'w-fit rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600'}>{student.active ? 'Activo' : 'Inactivo'}</span></div>)}</div>
      </section>;
    })}
  </div>;
};
