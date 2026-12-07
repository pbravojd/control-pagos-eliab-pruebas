import React, { useEffect, useMemo, useState } from 'react';
import {
  annulConductIncident,
  fetchConductCatalog,
  fetchConductIncidents,
  fetchConductScores,
  getConductTotals,
  registerConductIncident,
  saveConductIncidentType,
  type ConductCategory,
  type ConductIncident,
  type ConductIncidentType,
  type ConductScore,
} from '../lib/conductService';
import {
  fetchActiveSchoolYear,
  fetchAcademicBimesters,
  fetchAttendanceRoster,
  fetchAcademicGrades,
  type AcademicBimester,
  type AttendanceRosterStudent,
} from '../lib/academicService';

interface ConductViewProps {
  isAdmin: boolean;
  isParent: boolean;
}

const CATEGORIES: ConductCategory[] = ['Leve', 'Moderada', 'Grave', 'Muy Grave'];

const emptyTypeForm = {
  id: null as string | null,
  code: '',
  category: 'Leve' as ConductCategory,
  title: '',
  description: '',
  pointsDeducted: '',
  active: true,
};

function peruToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function makeCode(title: string, category: ConductCategory): string {
  const slug = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24);
  return `${category.toUpperCase().replace(/[^A-Z]+/g, '')}_${slug || 'INCIDENCIA'}`;
}

export const ConductView: React.FC<ConductViewProps> = ({ isAdmin, isParent }) => {
  const [bimesters, setBimesters] = useState<AcademicBimester[]>([]);
  const [roster, setRoster] = useState<AttendanceRosterStudent[]>([]);
  const [academicGrades, setAcademicGrades] = useState<Array<{id:string;name:string;sort_order:number;level_order:number;level_name:string}>>([]);
  const [catalog, setCatalog] = useState<ConductIncidentType[]>([]);
  const [scores, setScores] = useState<ConductScore[]>([]);
  const [incidents, setIncidents] = useState<ConductIncident[]>([]);
  const [bimesterId, setBimesterId] = useState('');
  const [incidentDate, setIncidentDate] = useState(peruToday());
  const [enrollmentId, setEnrollmentId] = useState('');
  const [typeId, setTypeId] = useState('');
  const [description, setDescription] = useState('');
  const [classroomFilter, setClassroomFilter] = useState('');
  const [typeForm, setTypeForm] = useState(emptyTypeForm);
  const [editingType, setEditingType] = useState(false);
  const [annullingIncident, setAnnullingIncident] = useState<string | null>(null);
  const [annulmentReason, setAnnulmentReason] = useState('');
  const [showCatalog, setShowCatalog] = useState(false);
  const [showIncidentForm, setShowIncidentForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedBimester = bimesters.find((item) => item.id === bimesterId) ?? null;
  const dateIsInBimester = !!selectedBimester &&
    incidentDate >= selectedBimester.start_date &&
    incidentDate <= selectedBimester.end_date;

  async function refreshPeriod(periodId: string) {
    const [nextScores, nextIncidents] = await Promise.all([
      fetchConductScores(periodId),
      fetchConductIncidents(periodId),
    ]);
    setScores(nextScores);
    setIncidents(nextIncidents);
  }

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const year = await fetchActiveSchoolYear();
        const [periods, students, types, gradeCatalog] = await Promise.all([
          fetchAcademicBimesters(year.id),
          fetchAttendanceRoster(year.id),
          isParent ? Promise.resolve([]) : fetchConductCatalog(!isAdmin),
          fetchAcademicGrades(),
        ]);
        if (!active) return;
        setBimesters(periods);
        setRoster(students);
        const visibleGradeCatalog = isAdmin ? gradeCatalog : gradeCatalog.filter((grade) => students.some((student) => student.grade_id === grade.id));
        setAcademicGrades(visibleGradeCatalog);
        setClassroomFilter(students[0] ? `${students[0].grade_id}:${students[0].section_id}` : '');
        setCatalog(types);
        if (periods.length === 0) {
          setError('El año escolar activo todavía no tiene bimestres configurados.');
          return;
        }
        const today = peruToday();
        const preferred = periods.find(
          (period) => today >= period.start_date && today <= period.end_date
        ) ?? periods[0];
        const preferredDate = today >= preferred.start_date && today <= preferred.end_date
          ? today
          : preferred.start_date;
        setBimesterId(preferred.id);
        setIncidentDate(preferredDate);
        const [nextScores, nextIncidents] = await Promise.all([
          fetchConductScores(preferred.id),
          fetchConductIncidents(preferred.id),
        ]);
        if (!active) return;
        setScores(nextScores);
        setIncidents(nextIncidents);
        setEnrollmentId(students[0]?.enrollment_id ?? '');
        setTypeId(types.find((item) => item.active)?.id ?? '');
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'No se pudo cargar conducta.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [isAdmin]);

  useEffect(() => {
    let active = true;
    if (!bimesterId) return;
    Promise.all([fetchConductScores(bimesterId), fetchConductIncidents(bimesterId)])
      .then(([nextScores, nextIncidents]) => {
        if (!active) return;
        setScores(nextScores);
        setIncidents(nextIncidents);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'No se pudo actualizar el historial.');
      });
    return () => { active = false; };
  }, [bimesterId]);

  const classrooms = useMemo(() => {
    const unique = new Map<string, { id: string; label: string }>();
    roster.forEach((student) => {
      const grade = academicGrades.find((item) => item.id === student.grade_id);
      const id = `${student.grade_id}:${student.section_id}`;
      if (!unique.has(id)) unique.set(id, {
        id,
        label: `${grade?.level_name ? grade.level_name + ' · ' : ''}${student.grade_name} · ${student.section_name}`,
      });
    });
    return Array.from(unique.values()).sort((a,b) => a.label.localeCompare(b.label, 'es'));
  }, [roster, academicGrades]);
  const visibleRoster = useMemo(
    () => roster.filter((item) => isParent
      ? item.enrollment_id === enrollmentId
      : classroomFilter === '' || `${item.grade_id}:${item.section_id}` === classroomFilter)
      .sort((a,b) => a.student_name.localeCompare(b.student_name, 'es')),
    [roster, classroomFilter, isParent, enrollmentId]
  );
  const scoreMap = useMemo(
    () => new Map(scores.map((item) => [item.enrollment_id, item])),
    [scores]
  );
  const incidentsByEnrollment = useMemo(() => {
    const map = new Map<string, ConductIncident[]>();
    incidents.forEach((item) => {
      const list = map.get(item.enrollment_id) ?? [];
      list.push(item);
      map.set(item.enrollment_id, list);
    });
    return map;
  }, [incidents]);
  const activeTypes = catalog.filter((item) => item.active);

  async function handleRegister(event: React.FormEvent) {
    event.preventDefault();
    if (isParent || !selectedBimester || selectedBimester.is_closed || !dateIsInBimester) return;
    if (!enrollmentId || !typeId || !description.trim()) {
      setError('Selecciona al alumno, el tipo de incidencia e ingresa una descripción.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await registerConductIncident({
        enrollmentId,
        bimesterId,
        incidentDate,
        incidentTypeId: typeId,
        description,
      });
      setDescription('');
      await refreshPeriod(bimesterId);
      setNotice('La incidencia se registró correctamente y el puntaje fue actualizado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la incidencia.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveType(event: React.FormEvent) {
    event.preventDefault();
    if (!isAdmin) return;
    const points = Number(typeForm.pointsDeducted);
    if (!typeForm.title.trim() || !Number.isFinite(points) || points <= 0 || points > 20) {
      setError('Completa el título y un descuento mayor que 0 y máximo 20.');
      return;
    }
    const code = typeForm.id ? typeForm.code : makeCode(typeForm.title, typeForm.category);
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await saveConductIncidentType({
        id: typeForm.id,
        code,
        category: typeForm.category,
        title: typeForm.title,
        description: typeForm.description,
        pointsDeducted: points,
        active: typeForm.active,
      });
      const updated = await fetchConductCatalog(true);
      setCatalog(updated);
      setTypeForm(emptyTypeForm);
      setEditingType(false);
      setNotice('El catálogo de incidencias se actualizó correctamente.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el tipo de incidencia.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAnnul() {
    if (!isAdmin) return;
    if (!annullingIncident || !annulmentReason.trim()) {
      setError('Escribe el motivo de anulación.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await annulConductIncident(annullingIncident, annulmentReason);
      setAnnullingIncident(null);
      setAnnulmentReason('');
      await refreshPeriod(bimesterId);
      setNotice('La incidencia fue anulada. El puntaje se recalculó sin incluirla.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo anular la incidencia.');
    } finally {
      setSaving(false);
    }
  }

  async function exportStudentReport(student: AttendanceRosterStudent) {
    const studentIncidents = incidentsByEnrollment.get(student.enrollment_id) ?? [];
    const totals = getConductTotals(studentIncidents);
    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
      ]);
      const doc = new jsPDF();
      doc.setFontSize(16);
      doc.text('REPORTE DE CONDUCTA', 14, 18);
      doc.setFontSize(10);
      doc.text('I.E.P. ELIAB', 14, 25);
      doc.text(`Alumno: ${student.student_name}`, 14, 34);
      doc.text(`Grado: ${student.grade_name}`, 14, 40);
      doc.text(`Periodo: ${selectedBimester?.name ?? ''}`, 14, 46);
      doc.text(`Puntaje inicial: 20.00`, 14, 56);
      doc.text(`Puntos descontados: ${totals.discounted.toFixed(2)}`, 14, 62);
      doc.text(`Puntaje final: ${totals.finalPoints.toFixed(2)}`, 14, 68);

      const active = studentIncidents.filter((item) => item.status === 'activa');
      const annulled = studentIncidents.filter((item) => item.status === 'anulada');
      doc.setFontSize(11);
      doc.text('Incidencias vigentes', 14, 78);
      autoTable(doc, {
        startY: 82,
        head: [['Fecha', 'Categoría', 'Incidencia', 'Descripción', 'Descuento']],
        body: active.length
          ? active.map((item) => [
              item.incident_date,
              item.incident_category ?? 'Anterior',
              item.incident_type_title ?? 'Incidencia',
              item.description,
              Number(item.points_deducted).toFixed(2),
            ])
          : [['—', '—', 'Sin incidencias vigentes', '—', '0.00']],
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [0, 59, 130] },
      });
      const finalY = (doc as any).lastAutoTable?.finalY ?? 100;
      doc.text('Incidencias anuladas (no afectan el puntaje)', 14, finalY + 10);
      autoTable(doc, {
        startY: finalY + 14,
        head: [['Fecha', 'Categoría', 'Incidencia', 'Motivo de anulación', 'Descuento original']],
        body: annulled.length
          ? annulled.map((item) => [
              item.incident_date,
              item.incident_category ?? 'Anterior',
              item.incident_type_title ?? 'Incidencia',
              item.annulment_reason ?? '—',
              Number(item.points_deducted).toFixed(2),
            ])
          : [['—', '—', 'Sin incidencias anuladas', '—', '0.00']],
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [100, 116, 139] },
      });
      doc.save(`conducta_${student.student_name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_bimestre_${selectedBimester?.bimester_number ?? ''}.pdf`);
    } catch (err) {
      setError(err instanceof Error ? `No se pudo generar el PDF: ${err.message}` : 'No se pudo generar el PDF.');
    }
  }

  if (loading) {
    return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">Cargando conducta...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Conducta escolar</h1>
        <p className="mt-1 text-sm text-slate-600">Cada alumno inicia cada bimestre con 20 puntos. Las incidencias anuladas no descuentan.</p>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}

      <section className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
        {(isAdmin || isParent) && <label className="text-sm font-medium text-slate-700">
          Bimestre
          <select value={bimesterId} onChange={(event) => {
            const next = bimesters.find((item) => item.id === event.target.value);
            setBimesterId(event.target.value);
            if (next) setIncidentDate(next.start_date);
          }} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm">
            {bimesters.map((item) => <option key={item.id} value={item.id}>{item.name}{item.is_closed ? ' · Cerrado' : ''}</option>)}
          </select>
        </label>}
        {isParent ? (
          <label className="text-sm font-medium text-slate-700">
            Alumno
            <select value={enrollmentId} onChange={(event) => setEnrollmentId(event.target.value)}
              className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm">
              {roster.map((student) => <option key={student.enrollment_id} value={student.enrollment_id}>{student.student_name}</option>)}
            </select>
          </label>
        ) : (
          <div className="sm:col-span-2">
            <h2 className="mb-3 text-sm font-bold text-slate-800">Selecciona el salón</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {classrooms.map((classroom,index)=>{
                const tones=[
                  {bg:'bg-sky-50',border:'border-sky-200',active:'border-sky-500 ring-2 ring-sky-100',text:'text-sky-800'},
                  {bg:'bg-violet-50',border:'border-violet-200',active:'border-violet-500 ring-2 ring-violet-100',text:'text-violet-800'},
                  {bg:'bg-emerald-50',border:'border-emerald-200',active:'border-emerald-500 ring-2 ring-emerald-100',text:'text-emerald-800'},
                  {bg:'bg-amber-50',border:'border-amber-200',active:'border-amber-500 ring-2 ring-amber-100',text:'text-amber-800'},
                  {bg:'bg-rose-50',border:'border-rose-200',active:'border-rose-500 ring-2 ring-rose-100',text:'text-rose-800'},
                  {bg:'bg-teal-50',border:'border-teal-200',active:'border-teal-500 ring-2 ring-teal-100',text:'text-teal-800'}
                ];
                const tone=tones[index%tones.length], selected=classroomFilter===classroom.id;
                return <button key={classroom.id} type="button" aria-pressed={selected} onClick={()=>{
                  setClassroomFilter(classroom.id);
                  const first=roster.find((student)=>`${student.grade_id}:${student.section_id}`===classroom.id);
                  setEnrollmentId(first?.enrollment_id??'');
                }} className={`flex min-h-16 items-center justify-between gap-3 rounded-2xl border p-4 text-left shadow-sm transition-all hover:shadow-md ${tone.bg} ${selected?tone.active:tone.border}`}>
                  <span className={`font-bold ${tone.text}`}>{classroom.label}</span><span className={`text-lg font-bold ${tone.text}`}>{selected?'✓':'→'}</span>
                </button>;
              })}
            </div>
          </div>
        )}
        {!isAdmin && !isParent && <p className="self-end text-xs text-slate-500">Bimestre activo: {selectedBimester?.name || 'No disponible'}</p>}
      </section>

      {isAdmin && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-bold text-slate-900">Catálogo de incidencias</h2>
              <p className="text-sm text-slate-500">Configura las incidencias y sus descuentos. Los cambios no alteran los registros históricos.</p>
            </div>
            <button type="button" onClick={() => { setTypeForm(emptyTypeForm); setEditingType((value) => !value); }}
              className="min-h-10 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">
              {editingType ? 'Cerrar formulario' : 'Agregar incidencia'}
            </button>
          </div>

          {editingType && (
            <form onSubmit={handleSaveType} className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">Categoría
                <select value={typeForm.category} onChange={(event) => setTypeForm((prev) => ({ ...prev, category: event.target.value as ConductCategory }))}
                  className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3">
                  {CATEGORIES.map((category) => <option key={category}>{category}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">Título
                <input value={typeForm.title} onChange={(event) => setTypeForm((prev) => ({ ...prev, title: event.target.value }))}
                  className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3" required />
              </label>
              <label className="text-sm font-medium text-slate-700">Descuento (puntos)
                <input type="number" min="0.01" max="20" step="0.01" value={typeForm.pointsDeducted}
                  onChange={(event) => setTypeForm((prev) => ({ ...prev, pointsDeducted: event.target.value }))}
                  className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3" required />
              </label>
              <label className="text-sm font-medium text-slate-700">Descripción del catálogo
                <input value={typeForm.description} onChange={(event) => setTypeForm((prev) => ({ ...prev, description: event.target.value }))}
                  className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3" />
              </label>
              {typeForm.id && (
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={typeForm.active} onChange={(event) => setTypeForm((prev) => ({ ...prev, active: event.target.checked }))} />
                  Incidencia activa
                </label>
              )}
              <div className="flex items-center gap-2 sm:col-span-2">
                <button disabled={saving} className="min-h-10 rounded-xl bg-[#003B82] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {saving ? 'Guardando...' : 'Guardar tipo'}
                </button>
                <button type="button" onClick={() => { setEditingType(false); setTypeForm(emptyTypeForm); }}
                  className="min-h-10 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancelar</button>
              </div>
            </form>
          )}

          <button type="button" onClick={() => setShowCatalog((value) => !value)} className="mt-4 flex min-h-10 w-full items-center justify-between rounded-lg border border-slate-200 px-3 text-left text-sm font-medium text-slate-700">
            <span>{showCatalog ? 'Ocultar catálogo' : `Ver catálogo (${catalog.length})`}</span><span>{showCatalog ? 'Ocultar' : 'Mostrar'}</span>
          </button>
          {showCatalog && <div className="mt-2 divide-y divide-slate-100">
            {catalog.length === 0 ? (
              <p className="py-4 text-sm text-slate-500">El catálogo está vacío. Agrega las incidencias y define sus descuentos para habilitar el registro.</p>
            ) : catalog.map((item) => (
              <div key={item.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{item.title} <span className="font-normal text-slate-500">· {item.category}</span></p>
                  <p className="text-xs text-slate-500">{item.points_deducted} puntos · {item.active ? 'Activa' : 'Inactiva'}</p>
                </div>
                <button type="button" onClick={() => {
                  setTypeForm({
                    id: item.id, code: item.code, category: item.category, title: item.title,
                    description: item.description ?? '', pointsDeducted: String(item.points_deducted),
                    active: item.active,
                  });
                  setEditingType(true);
                  setShowCatalog(true);
                }} className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700">Editar</button>
              </div>
            ))}
          </div>}
        </section>
      )}

      {!isParent && (
      <section className="space-y-3">
        <button type="button" onClick={() => setShowIncidentForm((value) => !value)} className="flex min-h-11 w-full items-center justify-between rounded-xl bg-[#003B82] px-4 text-left text-sm font-semibold text-white">
          <span>Registrar incidencia</span><span>{showIncidentForm ? 'Cerrar' : '＋ Registrar'}</span>
        </button>
        {showIncidentForm && <div className="rounded-2xl border border-slate-200 bg-white p-5">
        {selectedBimester?.is_closed ? (
          <p className="mt-2 text-sm text-amber-800">El bimestre está cerrado. No se permiten nuevos registros.</p>
        ) : activeTypes.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No hay incidencias activas en el catálogo. El administrador debe configurarlas primero.</p>
        ) : (
          <form onSubmit={handleRegister} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <h3 className="mb-2 text-sm font-semibold text-slate-700">Selecciona al alumno</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {visibleRoster.map((item,index)=><button key={item.enrollment_id} type="button" aria-pressed={enrollmentId===item.enrollment_id}
                  onClick={()=>setEnrollmentId(item.enrollment_id)}
                  className={`flex min-h-12 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-sm font-semibold transition-colors ${enrollmentId===item.enrollment_id?'border-indigo-500 bg-indigo-50 text-indigo-800 ring-2 ring-indigo-100':'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50'}`}>
                  <span>{index+1}. {item.student_name}</span><span>{enrollmentId===item.enrollment_id?'✓':'›'}</span>
                </button>)}
              </div>
            </div>
            <label className="text-sm font-medium text-slate-700">Tipo de incidencia
              <select value={typeId} onChange={(event) => setTypeId(event.target.value)}
                className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm" required>
                <option value="">Seleccionar incidencia</option>
                {activeTypes.map((item) => <option key={item.id} value={item.id}>{item.category} · {item.title} (-{item.points_deducted})</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-slate-700">Fecha
              <input type="date" value={incidentDate} min={selectedBimester?.start_date} max={selectedBimester?.end_date}
                onChange={(event) => setIncidentDate(event.target.value)}
                className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm" required />
            </label>
            <label className="text-sm font-medium text-slate-700 sm:col-span-2">Descripción
              <textarea value={description} onChange={(event) => setDescription(event.target.value)}
                rows={3} placeholder="Describe brevemente lo ocurrido..." required
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm" />
            </label>
            {!dateIsInBimester && <p className="text-sm text-red-700 sm:col-span-2">La fecha debe estar dentro del bimestre seleccionado.</p>}
            <div className="sm:col-span-2">
              <button disabled={saving || !dateIsInBimester || !enrollmentId || !typeId}
                className="min-h-11 rounded-xl bg-[#003B82] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                {saving ? 'Guardando...' : 'Registrar incidencia'}
              </button>
            </div>
          </form>
        )}
        </div>}
      </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="font-bold text-slate-900">Puntajes e historial por alumno</h2>
          <p className="mt-1 text-xs text-slate-500">Los descuentos se reinician en cada bimestre. Los registros anulados se conservan en el historial.</p>
        </div>
        {visibleRoster.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500">No hay alumnos disponibles para este usuario o grado.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleRoster.map((student) => {
              const studentIncidents = incidentsByEnrollment.get(student.enrollment_id) ?? [];
              const totals = getConductTotals(studentIncidents);
              const score = scoreMap.get(student.enrollment_id);
              return (
                <details key={student.enrollment_id} className="group px-5 py-4">
                  <summary className="flex cursor-pointer list-none flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{student.student_name}</p>
                      <p className="text-xs text-slate-500">{student.grade_name} · {totals.activeCount} vigente(s), {totals.annulledCount} anulada(s)</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-bold tabular-nums text-[#003B82]">{Number(score?.current_points ?? totals.finalPoints).toFixed(2)} / 20</span>
                      <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); void exportStudentReport(student); }}
                        className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700">PDF</button>
                    </div>
                  </summary>
                  <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                    {studentIncidents.length === 0 ? (
                      <p className="text-sm text-slate-500">No hay incidencias registradas en este bimestre.</p>
                    ) : studentIncidents.map((item) => (
                      <div key={item.id} className="rounded-xl border border-slate-200 p-3">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <p className="text-sm font-semibold text-slate-800">{item.incident_type_title ?? 'Incidencia anterior'} <span className="font-normal text-slate-500">· {item.incident_category ?? 'Sin categoría'}</span></p>
                            <p className="mt-0.5 text-xs text-slate-500">{item.incident_date} · Descuento: {Number(item.points_deducted).toFixed(2)} puntos</p>
                            <p className="mt-2 text-sm text-slate-700">{item.description}</p>
                            {item.status === 'anulada' && <p className="mt-2 text-xs text-slate-600">ANULADA: {item.annulment_reason}</p>}
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className={item.status === 'activa' ? 'rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700' : 'rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600'}>
                              {item.status === 'activa' ? 'Vigente' : 'Anulada'}
                            </span>
                            {isAdmin && item.status === 'activa' && !selectedBimester?.is_closed && (
                              <button type="button" onClick={() => { setAnnullingIncident(item.id); setAnnulmentReason(''); }}
                                className="min-h-8 rounded-lg border border-red-200 px-2.5 text-xs font-semibold text-red-700">Anular</button>
                            )}
                          </div>
                        </div>
                        {annullingIncident === item.id && (
                          <div className="mt-3 rounded-lg bg-red-50 p-3">
                            <label className="block text-xs font-semibold text-red-900">Motivo obligatorio de anulación
                              <textarea value={annulmentReason} onChange={(event) => setAnnulmentReason(event.target.value)}
                                rows={2} className="mt-1 w-full rounded-lg border border-red-200 bg-white p-2 text-sm" />
                            </label>
                            <div className="mt-2 flex gap-2">
                              <button type="button" disabled={saving || !annulmentReason.trim()} onClick={() => void handleAnnul()}
                                className="min-h-9 rounded-lg bg-red-700 px-3 text-xs font-semibold text-white disabled:opacity-50">Confirmar anulación</button>
                              <button type="button" onClick={() => setAnnullingIncident(null)}
                                className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700">Cancelar</button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                    <div className="text-xs text-slate-600">Inicial: 20.00 · Descontado: {totals.discounted.toFixed(2)} · Final: {totals.finalPoints.toFixed(2)}</div>
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
