import React, { useEffect, useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  fetchActiveSchoolYear,
  fetchAcademicBimesters,
  fetchAttendanceForDate,
  fetchAttendanceRoster,
  saveAttendanceRecord,
  type AcademicBimester,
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

export const AttendanceView: React.FC = () => {
  const [bimesters, setBimesters] = useState<AcademicBimester[]>([]);
  const [roster, setRoster] = useState<AttendanceRosterStudent[]>([]);
  const [bimesterId, setBimesterId] = useState('');
  const [attendanceDate, setAttendanceDate] = useState(peruToday());
  const [statuses, setStatuses] = useState<Record<string, AttendanceStatus | ''>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [gradeFilter, setGradeFilter] = useState('all');
  const [sectionFilter, setSectionFilter] = useState('all');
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
        const [periods, students] = await Promise.all([
          fetchAcademicBimesters(year.id),
          fetchAttendanceRoster(year.id),
        ]);
        if (!active) return;
        setBimesters(periods);
        setRoster(students);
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

  const grades = useMemo(
    () => Array.from(new Map(roster.map((item) => [item.grade_id, item.grade_name])).entries())
      .sort((a, b) => a[1].localeCompare(b[1], 'es')),
    [roster]
  );
  const sections = useMemo(
    () => Array.from(new Map(
      roster
        .filter((item) => gradeFilter === 'all' || item.grade_id === gradeFilter)
        .map((item) => [item.section_id, item.section_name])
    ).entries()).sort((a, b) => a[1].localeCompare(b[1], 'es')),
    [roster, gradeFilter]
  );
  const visibleRoster = useMemo(
    () => roster.filter((item) =>
      (gradeFilter === 'all' || item.grade_id === gradeFilter) &&
      (sectionFilter === 'all' || item.section_id === sectionFilter)
    ).sort((a, b) => a.student_name.localeCompare(b.student_name, 'es')),
    [roster, gradeFilter, sectionFilter]
  );

  const counts = useMemo(() => ({
    present: visibleRoster.filter((item) => statuses[item.enrollment_id] === 'presente').length,
    late: visibleRoster.filter((item) => statuses[item.enrollment_id] === 'tardanza').length,
    absent: visibleRoster.filter((item) => statuses[item.enrollment_id] === 'falta').length,
    justified: visibleRoster.filter((item) => statuses[item.enrollment_id] === 'falta_justificada').length,
    unmarked: visibleRoster.filter((item) => !statuses[item.enrollment_id]).length,
  }), [visibleRoster, statuses]);

  function downloadDailyReport() {
    if (!selectedBimester || !dateIsInBimester || visibleRoster.length === 0) return;
    const doc = new jsPDF();
    doc.setFontSize(15);
    doc.text('I.E.P. ELIAB - REPORTE DE ASISTENCIA', 14, 16);
    doc.setFontSize(10);
    doc.text('Periodo: ' + selectedBimester.name + ' · Fecha: ' + attendanceDate, 14, 23);
    doc.text('Presentes: ' + counts.present + ' · Tardanzas: ' + counts.late + ' · Faltas: ' + counts.absent + ' · Justificadas: ' + counts.justified + ' · Sin registrar: ' + counts.unmarked, 14, 30);
    const rows = visibleRoster.map((student, index) => [
      String(index + 1), student.student_name, student.grade_name, student.section_name,
      STATUS_OPTIONS.find((option) => option.value === statuses[student.enrollment_id])?.label ?? 'Sin registrar',
      notes[student.enrollment_id] ?? '',
    ]);
    autoTable(doc, { startY: 36, head: [['N°', 'Alumno', 'Grado', 'Sección', 'Estado', 'Observación']], body: rows, styles: { fontSize: 8, cellPadding: 2 }, headStyles: { fillColor: [0, 59, 130] } });
    doc.save('Asistencia_' + attendanceDate + '.pdf');
  }
  async function handleSave() {
    if (!selectedBimester || !dateIsInBimester || selectedBimester.is_closed) return;
    const selected = visibleRoster.filter((item) => statuses[item.enrollment_id]);
    if (selected.length === 0) {
      setNotice('Selecciona al menos un estado de asistencia.');
      return;
    }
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

      <section className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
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
          Grado
          <select value={gradeFilter} onChange={(event) => { setGradeFilter(event.target.value); setSectionFilter('all'); }}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm">
            <option value="all">Todos los grados</option>
            {grades.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Sección
          <select value={sectionFilter} onChange={(event) => setSectionFilter(event.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm">
            <option value="all">Todas las secciones</option>
            {sections.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      </section>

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
              Descargar PDF
            </button>
            <button type="button" onClick={handleSave}
              disabled={saving || !dateIsInBimester || !!selectedBimester?.is_closed || counts.unmarked === visibleRoster.length}
              className="min-h-11 rounded-xl bg-[#003B82] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#002D66] disabled:cursor-not-allowed disabled:opacity-50">
              {saving ? 'Guardando...' : 'Guardar asistencia'}
            </button>
          </div>
        </div>

        {visibleRoster.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="font-semibold text-slate-800">No hay alumnos disponibles</p>
            <p className="mt-1 text-sm text-slate-500">Verifica las matrículas activas o las asignaciones de sección del docente.</p>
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
                    disabled={!!selectedBimester?.is_closed || !dateIsInBimester}
                    onChange={(event) => setStatuses((prev) => ({
                      ...prev,
                      [student.enrollment_id]: event.target.value as AttendanceStatus | '',
                    }))}
                    className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
                    <option value="">Sin registrar</option>
                    {STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                  <input value={notes[student.enrollment_id] ?? ''}
                    disabled={!!selectedBimester?.is_closed || !dateIsInBimester}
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
