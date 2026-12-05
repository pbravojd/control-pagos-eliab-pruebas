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

export const AttendanceView: React.FC<{ isAdmin: boolean }> = ({ isAdmin }) => {
  const [bimesters, setBimesters] = useState<AcademicBimester[]>([]);
  const [roster, setRoster] = useState<AttendanceRosterStudent[]>([]);
  const [academicGrades, setAcademicGrades] = useState<AcademicGrade[]>([]);
  const [levelFilter, setLevelFilter] = useState('');
  const [gradeFilter, setGradeFilter] = useState('all');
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

  const selectedBimester = bimesters.find((item) => item.id === bimesterId) ?? null;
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
        setAcademicGrades(gradeCatalog);
        const firstAssignedGrade = gradeCatalog.find((grade) =>
          students.some((student) => student.grade_id === grade.id)
        );
        setLevelFilter(firstAssignedGrade?.level_name ?? gradeCatalog[0]?.level_name ?? '');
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
  const availableLevels = useMemo(() => {
    const seen = new Set<string>();
    return academicGrades.filter((grade) => {
      if (!grade.level_name || seen.has(grade.level_name)) return false;
      seen.add(grade.level_name);
      return true;
    });
  }, [academicGrades]);
  const availableGrades = useMemo(
    () => academicGrades.filter((grade) => !levelFilter || grade.level_name === levelFilter),
    [academicGrades, levelFilter]
  );
  const classrooms = useMemo(() => {
    const unique = new Map<string, { id: string; grade_id: string; section_id: string; label: string; grade_name: string; section_name: string }>();
    roster.forEach((student) => {
      const grade = gradeById.get(student.grade_id);
      if (levelFilter && grade?.level_name !== levelFilter) return;
      if (gradeFilter !== 'all' && student.grade_id !== gradeFilter) return;
      const id = `${student.grade_id}:${student.section_id}`;
      if (!unique.has(id)) unique.set(id, {
        id, grade_id: student.grade_id, section_id: student.section_id,
        label: `${student.grade_name} · ${student.section_name}`,
        grade_name: student.grade_name, section_name: student.section_name,
      });
    });
    return Array.from(unique.values()).sort((a, b) =>
      (gradeById.get(a.grade_id)?.sort_order ?? 99) - (gradeById.get(b.grade_id)?.sort_order ?? 99) ||
      a.grade_name.localeCompare(b.grade_name, 'es') || a.section_name.localeCompare(b.section_name, 'es')
    );
  }, [roster, gradeById, levelFilter, gradeFilter]);
  const selectedClassroom = classrooms.find((item) => item.id === classroomFilter) ?? null;
  const visibleRoster = useMemo(
    () => roster.filter((item) => {
      const grade = gradeById.get(item.grade_id);
      return (!levelFilter || grade?.level_name === levelFilter) &&
        (gradeFilter === 'all' || item.grade_id === gradeFilter) &&
        (classroomFilter === 'all' || `${item.grade_id}:${item.section_id}` === classroomFilter);
    }).sort((a, b) => a.student_name.localeCompare(b.student_name, 'es')),
    [roster, gradeById, levelFilter, gradeFilter, classroomFilter]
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

  async function handleMonthStatus(action: 'close' | 'reopen') {
    if (!isAdmin || !schoolYearId) return;
    const month = Number(attendanceDate.slice(5, 7));
    const monthLabel = new Intl.DateTimeFormat('es-PE', { month: 'long' }).format(new Date(Number(attendanceDate.slice(0,4)), month - 1, 1));
    const reason = window.prompt(`Indica el motivo para ${action === 'close' ? 'cerrar' : 'reabrir'} ${monthLabel}:`);
    if (!reason?.trim()) return;
    if (!window.confirm(`¿Confirmas ${action === 'close' ? 'cerrar' : 'reabrir'} el mes de ${monthLabel}?`)) return;
    setSaving(true); setError(null); setNotice(null);
    try {
      await setAttendanceMonthStatus({ schoolYearId, month, action, reason: reason.trim() });
      setMonthClosed(action === 'close');
      setNotice(action === 'close' ? 'Mes cerrado. No se podrán registrar ni modificar asistencias.' : 'Mes reabierto. Se permite nuevamente registrar y modificar asistencias.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el cierre mensual.');
    } finally { setSaving(false); }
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

      <section className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-4">
        <label className="text-sm font-medium text-slate-700">
          Nivel educativo
          <select value={levelFilter} onChange={(event) => {
            setLevelFilter(event.target.value);
            setGradeFilter('all');
            setClassroomFilter('all');
          }} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm">
            {availableLevels.map((grade) => <option key={grade.level_name} value={grade.level_name}>{grade.level_name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Grado / año
          <select value={gradeFilter} onChange={(event) => {
            setGradeFilter(event.target.value);
            setClassroomFilter('all');
          }} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm">
            <option value="all">Todos los grados del nivel</option>
            {availableGrades.map((grade) => <option key={grade.id} value={grade.id}>{grade.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Bimestre
          <select value={bimesterId} onChange={(event) => {
            const next = bimesters.find((item) => item.id === event.target.value);
            setBimesterId(event.target.value);
            if (next) setAttendanceDate(next.start_date);
          }} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm">
            {bimesters.map((item) => <option key={item.id} value={item.id}>{item.name}{item.is_closed ? ' · Cerrado' : ''}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Fecha
          <input type="date" value={attendanceDate}
            min={selectedBimester?.start_date} max={selectedBimester?.end_date}
            onChange={(event) => setAttendanceDate(event.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm" />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Salón / sección
          <select value={classroomFilter} onChange={(event) => setClassroomFilter(event.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm">
            <option value="all">Todos los grados del nivel</option>
            {classrooms.map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.label}</option>)}
          </select>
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
          <button type="button" disabled={saving} onClick={() => void handleMonthStatus(monthClosed ? 'reopen' : 'close')}
            className="min-h-10 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50">
            {monthClosed ? 'Reabrir mes' : 'Cerrar mes'}
          </button>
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
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{value}</p>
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
                  <select value={statuses[student.enrollment_id] ?? ''}
                    disabled={!!selectedBimester?.is_closed || !dateIsInBimester || monthClosed}
                    onChange={(event) => setStatuses((prev) => ({
                      ...prev,
                      [student.enrollment_id]: event.target.value as AttendanceStatus | '',
                    }))}
                    className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
                    <option value="">Sin registrar</option>
                    {STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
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
