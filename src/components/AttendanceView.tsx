import React, { useEffect, useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  fetchActiveSchoolYear,
  fetchAcademicBimesters,
  fetchAttendanceForDate,
  fetchAttendanceForMonth,
  fetchAttendanceMonthClosure,
  setAttendanceMonthStatus,
  fetchAttendanceRoster,
  fetchAcademicGrades,
  saveAttendanceRecord,
  type AcademicBimester,
  type AcademicGrade,
  type AttendanceRosterStudent,
  type AttendanceStatus,
} from '../lib/academicService';

const STATUS_OPTIONS: { value: AttendanceStatus; label: string }[] = [
  { value: 'presente', label: 'Presente' },
  { value: 'tardanza', label: 'Tardanza' },
  { value: 'falta', label: 'Falta' },
  { value: 'falta_justificada', label: 'Falta justificada' },
];

function peruToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export const AttendanceView: React.FC<{ isAdmin: boolean; isParent?: boolean }> = ({ isAdmin, isParent = false }) => {
  const [bimesters, setBimesters] = useState<AcademicBimester[]>([]);
  const [roster, setRoster] = useState<AttendanceRosterStudent[]>([]);
  const [academicGrades, setAcademicGrades] = useState<AcademicGrade[]>([]);
  const [bimesterId, setBimesterId] = useState('');
  const [schoolYearId, setSchoolYearId] = useState('');
  const [monthClosed, setMonthClosed] = useState(false);
  const [attendanceDate, setAttendanceDate] = useState(peruToday());
  const [statuses, setStatuses] = useState<Record<string, AttendanceStatus | ''>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [classroomFilter, setClassroomFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [monthAction, setMonthAction] = useState<'close' | 'reopen' | null>(null);
  const [monthReason, setMonthReason] = useState('');
  const [selectedParentEnrollmentId, setSelectedParentEnrollmentId] = useState('');

  const selectedBimester = bimesters.find((item) => item.id === bimesterId) ?? null;
  const selectedParentStudent = roster.find((item) => item.enrollment_id === selectedParentEnrollmentId) ?? null;
  const selectedParentStatus = selectedParentEnrollmentId ? statuses[selectedParentEnrollmentId] : '';
  const dateIsInBimester = !!selectedBimester &&
    attendanceDate >= selectedBimester.start_date &&
    attendanceDate <= selectedBimester.end_date;

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const year = await fetchActiveSchoolYear();
        const [periods, students, gradeCatalog] = await Promise.all([
          fetchAcademicBimesters(year.id),
          fetchAttendanceRoster(year.id),
          fetchAcademicGrades(),
        ]);
        if (!active) return;
        setSchoolYearId(year.id);
        setBimesters(periods);
        setRoster(students);
        if (isParent && students[0]) setSelectedParentEnrollmentId(students[0].enrollment_id);
        setAcademicGrades(gradeCatalog);
        if (periods.length === 0) {
          setError('El año escolar activo todavía no tiene bimestres configurados.');
          return;
        }
        const today = peruToday();
        const preferred = periods.find(
          (period) => today >= period.start_date && today <= period.end_date
        ) ?? periods[0];
        setBimesterId(preferred.id);
        setAttendanceDate(
          today >= preferred.start_date && today <= preferred.end_date
            ? today
            : preferred.start_date
        );
        if (students[0]) setClassroomFilter(`${students[0].grade_id}:${students[0].section_id}`);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'No se pudo cargar asistencia.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadDay() {
      if (!bimesterId || !attendanceDate || !dateIsInBimester) {
        setStatuses({});
        setNotes({});
        return;
      }
      setError(null);
      try {
        const records = await fetchAttendanceForDate(bimesterId, attendanceDate);
        if (!active) return;
        const nextStatuses: Record<string, AttendanceStatus | ''> = {};
        const nextNotes: Record<string, string> = {};
        records.forEach((record) => {
          nextStatuses[record.enrollment_id] = record.status;
          nextNotes[record.enrollment_id] = record.notes ?? '';
        });
        setStatuses(nextStatuses);
        setNotes(nextNotes);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'No se pudo cargar el día.');
      }
    }
    void loadDay();
    return () => { active = false; };
  }, [bimesterId, attendanceDate, dateIsInBimester]);


  useEffect(() => {
    let active = true;
    async function loadMonthStatus() {
      if (!schoolYearId || !attendanceDate) return;
      setMonthClosed(false);
      try {
        const closed = await fetchAttendanceMonthClosure(schoolYearId, Number(attendanceDate.slice(5, 7)));
        if (active) setMonthClosed(closed);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'No se pudo consultar el cierre mensual.');
      }
    }
    void loadMonthStatus();
    return () => { active = false; };
  }, [schoolYearId, attendanceDate]);

  const gradeById = useMemo(() => new Map(academicGrades.map((grade) => [grade.id, grade])), [academicGrades]);
  const classrooms = useMemo(() => {
    const unique = new Map<string, { id: string; grade_id: string; section_id: string; label: string; grade_name: string; section_name: string }>();
    roster.forEach((student) => {
      const grade = gradeById.get(student.grade_id);
      const id = `${student.grade_id}:${student.section_id}`;
      if (!unique.has(id)) unique.set(id, {
        id, grade_id: student.grade_id, section_id: student.section_id,
        label: `${grade?.level_name ? grade.level_name + ' · ' : ''}${student.grade_name} · ${student.section_name}`,
        grade_name: student.grade_name, section_name: student.section_name,
      });
    });
    return Array.from(unique.values()).sort((a, b) =>
      (gradeById.get(a.grade_id)?.level_order ?? 99) - (gradeById.get(b.grade_id)?.level_order ?? 99) ||
      (gradeById.get(a.grade_id)?.sort_order ?? 99) - (gradeById.get(b.grade_id)?.sort_order ?? 99) ||
      a.grade_name.localeCompare(b.grade_name, 'es') || a.section_name.localeCompare(b.section_name, 'es')
    );
  }, [roster, gradeById]);
  const selectedClassroom = classrooms.find((item) => item.id === classroomFilter) ?? null;
  const visibleRoster = useMemo(
    () => roster.filter((item) => classroomFilter === 'all' || `${item.grade_id}:${item.section_id}` === classroomFilter)
      .sort((a, b) => a.student_name.localeCompare(b.student_name, 'es')),
    [roster, classroomFilter]
  );

  const counts = useMemo(() => ({
    present: visibleRoster.filter((item) => statuses[item.enrollment_id] === 'presente').length,
    late: visibleRoster.filter((item) => statuses[item.enrollment_id] === 'tardanza').length,
    absent: visibleRoster.filter((item) => statuses[item.enrollment_id] === 'falta').length,
    justified: visibleRoster.filter((item) => statuses[item.enrollment_id] === 'falta_justificada').length,
    unmarked: visibleRoster.filter((item) => !statuses[item.enrollment_id]).length,
  }), [visibleRoster, statuses]);

  async function downloadMonthlyReport() {
    if (!schoolYearId || !selectedClassroom || visibleRoster.length === 0) return;
    setSaving(true); setError(null); setNotice(null);
    try {
      const month = Number(attendanceDate.slice(5, 7));
      const year = Number(attendanceDate.slice(0, 4));
      const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      const endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      const records = await fetchAttendanceForMonth(schoolYearId, selectedClassroom.grade_id, selectedClassroom.section_id, startDate, endDate);
      const rows = visibleRoster.map((student, index) => {
        const mine = records.filter((record) => record.enrollment_id === student.enrollment_id);
        const present = mine.filter((record) => record.status === 'presente').length;
        const late = mine.filter((record) => record.status === 'tardanza').length;
        const absent = mine.filter((record) => record.status === 'falta').length;
        const justified = mine.filter((record) => record.status === 'falta_justificada').length;
        return [String(index + 1), student.student_name, String(present), String(late), String(absent), String(justified), String(mine.length)];
      });
      const classroomName = selectedClassroom.label;
      const doc = new jsPDF({ orientation: 'landscape' });
      doc.setFontSize(15);
      doc.text('I.E.P. ELIAB - REPORTE MENSUAL DE ASISTENCIA', 14, 16);
      doc.setFontSize(10);
      doc.text(`Salón: ${classroomName} · Mes: ${String(month).padStart(2, '0')}/${year}`, 14, 23);
      doc.text(`Alumnos: ${visibleRoster.length} · Registros: ${records.length}`, 14, 30);
      autoTable(doc, { startY: 36, head: [['N°', 'Alumno', 'Presente', 'Tardanza', 'Falta', 'Justificada', 'Días registrados']], body: rows, styles: { fontSize: 8, cellPadding: 2 }, headStyles: { fillColor: [0, 59, 130] } });
      doc.save(`Asistencia_Mensual_${classroomName.replace(/[^a-z0-9]+/gi, '_')}_${year}_${String(month).padStart(2, '0')}.pdf`);
      setNotice('Reporte mensual PDF generado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo generar el reporte mensual.');
    } finally { setSaving(false); }
  }

  function beginMonthStatus(action: 'close' | 'reopen') {
    if (!isAdmin || !schoolYearId || saving) return;
    setMonthReason('');
    setMonthAction(action);
  }

  async function confirmMonthStatus() {
    if (!monthAction || !isAdmin || !schoolYearId || !monthReason.trim()) return;
    const action = monthAction;
    const month = Number(attendanceDate.slice(5, 7));
    setSaving(true); setError(null); setNotice(null);
    try {
      await setAttendanceMonthStatus({ schoolYearId, month, action, reason: monthReason.trim() });
      setMonthClosed(action === 'close');
      setNotice(action === 'close' ? 'Mes cerrado. No se podrán registrar ni modificar asistencias.' : 'Mes reabierto. Se permite nuevamente registrar y modificar asistencias.');
      setMonthAction(null);
      setMonthReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el cierre mensual.');
    } finally {
      setSaving(false);
    }
  }

  function downloadDailyReport() {
    if (!selectedBimester || !dateIsInBimester || visibleRoster.length === 0) return;
    const doc = new jsPDF();
    doc.setFontSize(15);
    doc.text('I.E.P. ELIAB - REPORTE DE ASISTENCIA', 14, 16);
    doc.setFontSize(10);
    doc.text('Periodo: ' + selectedBimester.name + ' · Fecha: ' + attendanceDate, 14, 23);
    doc.text('Presentes: ' + counts.present + ' · Tardanzas: ' + counts.late + ' · Faltas: ' + counts.absent + ' · Justificadas: ' + counts.justified + ' · Sin registrar: ' + counts.unmarked, 14, 30);
    const rows = visibleRoster.map((student, index) => [
      String(index + 1), student.student_name, `${student.grade_name} · ${student.section_name}`,
      STATUS_OPTIONS.find((option) => option.value === statuses[student.enrollment_id])?.label ?? 'Sin registrar',
      notes[student.enrollment_id] ?? '',
    ]);
    autoTable(doc, { startY: 36, head: [['N°', 'Alumno', 'Grado', 'Estado', 'Observación']], body: rows, styles: { fontSize: 8, cellPadding: 2 }, headStyles: { fillColor: [0, 59, 130] } });
    doc.save('Asistencia_' + attendanceDate + '.pdf');
  }
  async function handleSave() {
    if (!selectedBimester || !dateIsInBimester || selectedBimester.is_closed || monthClosed) return;
    const unmarkedStudents = visibleRoster.filter((item) => !statuses[item.enrollment_id]);
    if (unmarkedStudents.length > 0) {
      setError(`Falta asignar el estado de asistencia a ${unmarkedStudents.length} alumno(s). No se guardó ningún registro.`);
      setNotice(null);
      return;
    }
    const selected = visibleRoster;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      for (const item of selected) {
        await saveAttendanceRecord({
          enrollmentId: item.enrollment_id,
          bimesterId,
          date: attendanceDate,
          status: statuses[item.enrollment_id] as AttendanceStatus,
          notes: notes[item.enrollment_id],
        });
      }
      setNotice(`Se guardó la asistencia de ${selected.length} alumno(s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar toda la asistencia.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">Cargando asistencia...</div>;
  }

  if (isParent) {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="rounded-3xl bg-gradient-to-br from-[#0F766E] to-[#115E59] p-6 text-white shadow-sm sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-100">Portal de familias · I.E.P. ELIAB</p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Asistencias</h1>
          <p className="mt-2 text-sm text-teal-50">Consulta las asistencias registradas de tus hijos.</p>
        </header>
        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
        {roster.length === 0 ? <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">No hay alumnos vinculados a esta cuenta familiar.</section> : <>
          {roster.length > 1 && <section className="grid gap-3 sm:grid-cols-2">
            {roster.map((student) => <button key={student.enrollment_id} type="button" onClick={() => setSelectedParentEnrollmentId(student.enrollment_id)} className={`rounded-xl border p-4 text-left transition-colors ${selectedParentEnrollmentId === student.enrollment_id ? 'border-teal-500 bg-teal-50 ring-2 ring-teal-100' : 'border-slate-200 bg-white hover:border-teal-300'}`}>
              <span className="block font-bold text-slate-900">{student.student_name}</span>
              <span className="mt-1 block text-sm text-slate-500">{student.grade_name} · {student.section_name}</span>
            </button>)}
          </section>}
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div><p className="text-xs font-semibold uppercase tracking-wide text-teal-700">Alumno seleccionado</p><h2 className="mt-1 text-lg font-bold text-slate-900">{selectedParentStudent?.student_name ?? 'Selecciona a tu hijo(a)'}</h2><p className="text-sm text-slate-500">{selectedParentStudent ? `${selectedParentStudent.grade_name} · ${selectedParentStudent.section_name}` : ''}</p></div>
              <label className="text-sm font-semibold text-slate-700">Fecha
                <input type="date" value={attendanceDate} min={selectedBimester?.start_date} max={selectedBimester?.end_date} onChange={(event) => setAttendanceDate(event.target.value)} className="mt-1 block min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm" />
              </label>
            </div>
            {!dateIsInBimester ? <p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Selecciona una fecha dentro del bimestre.</p> : !selectedParentStatus ? <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No hay una asistencia registrada para esta fecha.</p> : <div className="mt-5 rounded-xl border border-slate-200 p-5">
              <p className="text-sm text-slate-500">Estado de asistencia · {attendanceDate}</p>
              <p className={`mt-2 text-xl font-bold ${selectedParentStatus === 'presente' ? 'text-emerald-700' : selectedParentStatus === 'tardanza' ? 'text-amber-700' : 'text-red-700'}`}>{STATUS_OPTIONS.find((option) => option.value === selectedParentStatus)?.label ?? 'Sin registro'}</p>
            </div>}
          </section>
        </>}
        <p className="text-center text-xs text-slate-500">Esta sección es solo de consulta. Los registros de asistencia los realiza el colegio.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Control de asistencias</h1>
        <p className="mt-1 text-sm text-slate-600">Registra la asistencia diaria por alumno y bimestre.</p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>
      )}

      <section className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="sm:col-span-2 lg:col-span-3">
          <h2 className="mb-3 text-sm font-bold text-slate-800">Selecciona el salón</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {classrooms.map((classroom,index) => {
              const tones=[
                {bg:'bg-sky-50',border:'border-sky-200',active:'border-sky-500 ring-2 ring-sky-100',text:'text-sky-800'},
                {bg:'bg-violet-50',border:'border-violet-200',active:'border-violet-500 ring-2 ring-violet-100',text:'text-violet-800'},
                {bg:'bg-emerald-50',border:'border-emerald-200',active:'border-emerald-500 ring-2 ring-emerald-100',text:'text-emerald-800'},
                {bg:'bg-amber-50',border:'border-amber-200',active:'border-amber-500 ring-2 ring-amber-100',text:'text-amber-800'},
                {bg:'bg-rose-50',border:'border-rose-200',active:'border-rose-500 ring-2 ring-rose-100',text:'text-rose-800'},
                {bg:'bg-teal-50',border:'border-teal-200',active:'border-teal-500 ring-2 ring-teal-100',text:'text-teal-800'}
              ];
              const tone=tones[index%tones.length];
              const selected=classroomFilter===classroom.id;
              return <button key={classroom.id} type="button" aria-pressed={selected} onClick={()=>setClassroomFilter(classroom.id)}
                className={`flex min-h-16 items-center justify-between gap-3 rounded-2xl border p-4 text-left shadow-sm transition-all hover:shadow-md ${tone.bg} ${selected?tone.active:tone.border}`}>
                <span className={`font-bold ${tone.text}`}>{classroom.label}</span><span className={`text-lg font-bold ${tone.text}`}>{selected?'✓':'→'}</span>
              </button>;
            })}
          </div>
        </div>
        {isAdmin && <label className="text-sm font-medium text-slate-700">
          Bimestre
          <select value={bimesterId} onChange={(event) => {
            const next = bimesters.find((item) => item.id === event.target.value);
            setBimesterId(event.target.value);
            if (next) setAttendanceDate(next.start_date);
          }} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm">
            {bimesters.map((item) => <option key={item.id} value={item.id}>{item.name}{item.is_closed ? ' · Cerrado' : ''}</option>)}
          </select>
        </label>}
        <label className="text-sm font-medium text-slate-700">
          Fecha
          <input type="date" value={attendanceDate} min={selectedBimester?.start_date} max={selectedBimester?.end_date}
            onChange={(event) => setAttendanceDate(event.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm" />
        </label>
      </section>


      {monthClosed && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Este mes está cerrado por administración. No se permite registrar ni modificar asistencias.
        </div>
      )}
      {isAdmin && schoolYearId && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">Cierre mensual de asistencia</p>
            <p className="text-xs text-slate-500">El cierre bloquea nuevos registros y modificaciones sin alterar los datos guardados.</p>
          </div>
          <button type="button" disabled={saving} onClick={() => beginMonthStatus(monthClosed ? 'reopen' : 'close')}
            className="min-h-10 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50">
            {monthClosed ? 'Reabrir mes' : 'Cerrar mes'}
          </button>
        </div>
      )}
      {monthAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="attendance-month-dialog-title" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <h2 id="attendance-month-dialog-title" className="text-lg font-bold text-slate-900">
              {monthAction === 'close' ? 'Cerrar mes de asistencia' : 'Reabrir mes de asistencia'}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {monthAction === 'close' ? 'Al cerrar el mes, docentes y administradores no podrán registrar ni modificar asistencias de ese mes hasta que se reabra.' : 'Al reabrir el mes, se permitirá nuevamente registrar y modificar asistencias.'}
            </p>
            <label className="mt-4 block text-sm font-medium text-slate-700">
              Motivo obligatorio
              <textarea value={monthReason} onChange={(event) => setMonthReason(event.target.value)} rows={3} maxLength={500} placeholder="Escribe el motivo de esta acción" className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#003B82] focus:outline-none" />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={saving} onClick={() => setMonthAction(null)} className="min-h-10 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50">Cancelar</button>
              <button type="button" disabled={saving || !monthReason.trim()} onClick={() => void confirmMonthStatus()} className="min-h-10 rounded-xl bg-[#003B82] px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
                {saving ? 'Procesando...' : monthAction === 'close' ? 'Confirmar cierre' : 'Confirmar reapertura'}
              </button>
            </div>
          </section>
        </div>
      )}
      {selectedBimester?.is_closed && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Este bimestre está cerrado. La asistencia solo puede consultarse.
        </div>
      )}
      {!dateIsInBimester && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          La fecha seleccionada no pertenece al rango del bimestre.
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ['Presentes', counts.present],
          ['Tardanzas', counts.late],
          ['Faltas', counts.absent],
          ['Justificadas', counts.justified],
          ['Sin registrar', counts.unmarked],
        ].map(([label, value]) => (
          <div key={label} className={`rounded-xl border p-3 shadow-sm ${label === "Presentes" ? "border-emerald-200 bg-emerald-50/70" : label === "Tardanzas" ? "border-amber-200 bg-amber-50/70" : label === "Faltas" ? "border-red-200 bg-red-50/70" : label === "Justificadas" ? "border-teal-200 bg-teal-50/70" : "border-slate-200 bg-slate-50"}`}>
            <p className="text-xs text-slate-500">{label}</p>
            <p className={`mt-1 text-2xl font-bold tabular-nums ${label === "Presentes" ? "text-emerald-700" : label === "Tardanzas" ? "text-amber-700" : label === "Faltas" ? "text-red-700" : label === "Justificadas" ? "text-teal-700" : "text-slate-700"}`}>{value}</p>
          </div>
        ))}
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-2 border-b border-slate-200 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-bold text-slate-900">Lista de alumnos</h2>
            <p className="text-xs text-slate-500">{visibleRoster.length} alumno(s) en la selección</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={downloadDailyReport}
              disabled={!dateIsInBimester || visibleRoster.length === 0}
              className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50">
              PDF diario
            </button>
            <button type="button" onClick={() => void downloadMonthlyReport()}
              disabled={saving || !selectedClassroom || visibleRoster.length === 0}
              className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50">
              PDF mensual por salón
            </button>
            <button type="button" onClick={handleSave}
              disabled={saving || !dateIsInBimester || !!selectedBimester?.is_closed || monthClosed || counts.unmarked > 0 || visibleRoster.length === 0}
              className="min-h-11 rounded-xl bg-[#003B82] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#002D66] disabled:cursor-not-allowed disabled:opacity-50">
              {saving ? 'Guardando...' : 'Guardar asistencia'}
            </button>
          </div>
        </div>

        {visibleRoster.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="font-semibold text-slate-800">No hay alumnos disponibles</p>
            <p className="mt-1 text-sm text-slate-500">Verifica las matrículas activas o las asignaciones de cursos del docente.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleRoster.map((student, index) => (
              <div key={student.enrollment_id} className="grid grid-cols-1 gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_210px] sm:items-center">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{index + 1}</span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{student.student_name}</p>
                    <p className="text-xs text-slate-500">{student.grade_name} · {student.section_name}</p>
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-4 gap-1">
                    {STATUS_OPTIONS.map((option) => {
                      const selected=statuses[student.enrollment_id]===option.value;
                      const abbreviation=option.value==='presente'?'A':option.value==='tardanza'?'T':option.value==='falta'?'F':'FJ';
                      const tone=option.value==='presente'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : option.value==='tardanza'
                          ? 'border-amber-300 bg-amber-50 text-amber-800'
                          : option.value==='falta'
                            ? 'border-red-300 bg-red-50 text-red-800'
                            : 'border-teal-300 bg-teal-50 text-teal-800';
                      return <button key={option.value} type="button" aria-label={option.label} title={option.label} aria-pressed={selected}
                        disabled={!!selectedBimester?.is_closed || !dateIsInBimester || monthClosed}
                        onClick={()=>setStatuses((prev)=>({...prev,[student.enrollment_id]:option.value}))}
                        className={`min-h-8 min-w-0 rounded-md border px-1 py-1 text-xs font-bold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${selected?tone:'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
                        {abbreviation}
                      </button>;
                    })}
                    {statuses[student.enrollment_id] && <button type="button"
                      disabled={!!selectedBimester?.is_closed || !dateIsInBimester || monthClosed}
                      onClick={()=>setStatuses((prev)=>({...prev,[student.enrollment_id]:''}))}
                      className="col-span-4 min-h-6 text-[11px] font-medium text-slate-500 underline disabled:opacity-50">Quitar selección</button>}
                  </div>
                  <input value={notes[student.enrollment_id] ?? ''}
                    disabled={!!selectedBimester?.is_closed || !dateIsInBimester || monthClosed}
                    onChange={(event) => setNotes((prev) => ({ ...prev, [student.enrollment_id]: event.target.value }))}
                    placeholder="Observación (opcional)"
                    className="min-h-9 w-full rounded-lg border border-slate-200 px-3 text-xs" />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
