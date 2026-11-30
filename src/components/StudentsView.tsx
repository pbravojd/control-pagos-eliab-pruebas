import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2, UserPlus, Wallet } from 'lucide-react';
import { formatSoles, getGradeLevelName, getOrderedLevels } from '../lib/constants';
import type { Grade, Section, Student } from '../types';

interface StudentsViewProps {
  grades: Grade[];
  sections: Section[];
  students: Student[];
  isPreviewMode: boolean;
  onCreateStudent: (input: {
    full_name: string;
    first_names?: string;
    last_names?: string;
    dni?: string;
    grade_id: string;
    section_id?: string;
    parent_name?: string;
    parent_phone?: string;
    monthly_fee?: number;
  }) => Promise<void>;
  onUpdateStudent: (
    id: string,
    updates: {
      full_name: string;
      first_names?: string;
      last_names?: string;
      dni?: string;
      grade_id: string;
      section_id?: string;
      parent_name?: string;
      parent_phone?: string;
      monthly_fee?: number;
      active?: boolean;
    }
  ) => Promise<void>;
  onDeleteStudent: (id: string) => Promise<void>;
  onGoToPayStudent: (student: Student) => void;
}

export const StudentsView: React.FC<StudentsViewProps> = ({
  grades,
  sections,
  students,
  isPreviewMode,
  onCreateStudent,
  onUpdateStudent,
  onDeleteStudent,
  onGoToPayStudent,
}) => {
  const [selectedGradeFilter, setSelectedGradeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [dni, setDni] = useState('');
  const [gradeId, setGradeId] = useState<string>(grades[0]?.id ?? '');
  const [sectionId, setSectionId] = useState<string>('');
  const [monthlyFee, setMonthlyFee] = useState<string>('250');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const effectiveGradeId = gradeId || grades[0]?.id || '';

  const gradeSections = useMemo(
    () => sections.filter((s) => s.active && s.grade_id === effectiveGradeId),
    [sections, effectiveGradeId]
  );

  const effectiveSectionId =
    gradeSections.some((s) => s.id === sectionId)
      ? sectionId
      : (gradeSections[0]?.id ?? '');

  const gradeMap = useMemo(() => new Map(grades.map((g) => [g.id, g])), [grades]);
  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const orderedLevels = useMemo(() => getOrderedLevels(grades), [grades]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (selectedGradeFilter !== 'all' && s.grade_id !== selectedGradeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.full_name.toLowerCase().includes(q) ||
        (s.dni?.toLowerCase().includes(q) ?? false) ||
        (s.student_code?.toLowerCase().includes(q) ?? false) ||
        (s.parent_name?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [students, selectedGradeFilter, searchQuery]);

  const resetForm = () => {
    setEditingId(null);
    setFullName('');
    setDni('');
    setParentName('');
    setParentPhone('');
    setMonthlyFee('250');
    const nextGradeId =
      selectedGradeFilter !== 'all' ? selectedGradeFilter : grades[0]?.id ?? '';
    setGradeId(nextGradeId);
    const defaultSection = sections.find((s) => s.active && s.grade_id === nextGradeId);
    setSectionId(defaultSection?.id ?? '');
  };

  const handleStartEdit = (student: Student) => {
    setEditingId(student.id);
    setFullName(student.full_name);
    setDni(student.dni ?? '');
    setGradeId(student.grade_id || (grades[0]?.id ?? ''));
    setSectionId(student.section_id ?? '');
    setMonthlyFee(String(student.monthly_fee ?? 0));
    setParentName(student.parent_name ?? '');
    setParentPhone(student.parent_phone ?? '');
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!fullName.trim()) {
      setFeedback({ type: 'error', text: 'Por favor escribe el nombre completo del alumno.' });
      return;
    }
    if (!effectiveGradeId) {
      setFeedback({ type: 'error', text: 'Selecciona un grado escolar.' });
      return;
    }

    const parsedFee = isPreviewMode ? Number(monthlyFee) : 0;
    if (isPreviewMode && (Number.isNaN(parsedFee) || parsedFee < 0)) {
      setFeedback({ type: 'error', text: 'El monto de pensión referencial debe ser 0 o mayor.' });
      return;
    }

    setSubmitting(true);
    try {
      if (editingId) {
        await onUpdateStudent(editingId, {
          full_name: fullName.trim(),
          dni: dni.trim() || undefined,
          grade_id: effectiveGradeId,
          section_id: effectiveSectionId || undefined,
          ...(isPreviewMode
            ? {
                parent_name: parentName.trim(),
                parent_phone: parentPhone.trim(),
                monthly_fee: parsedFee,
              }
            : {}),
        });
        setFeedback({ type: 'success', text: 'Datos del alumno actualizados correctamente.' });
      } else {
        await onCreateStudent({
          full_name: fullName.trim(),
          dni: dni.trim() || undefined,
          grade_id: effectiveGradeId,
          section_id: effectiveSectionId || undefined,
          ...(isPreviewMode
            ? {
                parent_name: parentName.trim(),
                parent_phone: parentPhone.trim(),
                monthly_fee: parsedFee,
              }
            : {}),
        });
        setFeedback({ type: 'success', text: 'Alumno registrado correctamente.' });
      }
      resetForm();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Ocurrió un error al guardar.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await onDeleteStudent(id);
      setConfirmDeleteId(null);
      setFeedback({ type: 'success', text: 'Alumno dado de baja. Su historial se conservó.' });
      if (editingId === id) resetForm();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo dar de baja al alumno.',
      });
    }
  };

  const handleReactivate = async (student: Student) => {
    try {
      await onUpdateStudent(student.id, {
        full_name: student.full_name,
        grade_id: student.grade_id,
        active: true,
      });
      setFeedback({ type: 'success', text: 'Alumno reactivado correctamente.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo reactivar al alumno.',
      });
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Registro de alumnos</h2>
        <p className="mt-1 text-sm text-slate-600">
          Agrega estudiantes a cualquiera de los grados escolares de Inicial, Primaria y Secundaria.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Form Card */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <UserPlus className="h-5 w-5 text-[#007A94]" />
            <h3 className="text-base font-bold text-slate-900">
              {editingId ? 'Editar alumno' : 'Nuevo alumno'}
            </h3>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="student-name" className="block text-sm font-semibold text-slate-800">
                Nombre completo del alumno *
              </label>
              <input
                id="student-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ej. Alumno de Prueba 01"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#0093B2] focus:outline-none focus:ring-2 focus:ring-[#0093B2]/20 min-h-[48px]"
              />
            </div>

            <div>
              <label htmlFor="student-grade" className="block text-sm font-semibold text-slate-800">
                Grado escolar *
              </label>
              <select
                id="student-grade"
                value={effectiveGradeId}
                onChange={(e) => {
                  const nextGrade = e.target.value;
                  setGradeId(nextGrade);
                  const firstSection = sections.find(
                    (s) => s.active && s.grade_id === nextGrade
                  );
                  setSectionId(firstSection?.id ?? '');
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 focus:border-[#0093B2] focus:outline-none focus:ring-2 focus:ring-[#0093B2]/20 min-h-[48px]"
              >
                {orderedLevels.map((level) => {
                  const levelGrades = grades.filter((g) => getGradeLevelName(g) === level);
                  if (levelGrades.length === 0) return null;
                  return (
                    <optgroup key={level} label={level}>
                      {levelGrades.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
                {grades
                  .filter((g) => !getGradeLevelName(g))
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
              </select>
            </div>

            {gradeSections.length > 0 && (
              <div>
                <label htmlFor="student-section" className="block text-sm font-semibold text-slate-800">
                  Sección
                </label>
                <select
                  id="student-section"
                  value={effectiveSectionId}
                  onChange={(e) => setSectionId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 focus:border-[#0093B2] focus:outline-none focus:ring-2 focus:ring-[#0093B2]/20 min-h-[48px]"
                >
                  {gradeSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      Sección {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="student-dni" className="block text-sm font-semibold text-slate-800">
                DNI (opcional)
              </label>
              <input
                id="student-dni"
                type="text"
                value={dni}
                onChange={(e) => setDni(e.target.value)}
                placeholder="Ej. 74829103"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-[#0093B2] focus:outline-none focus:ring-2 focus:ring-[#0093B2]/20 min-h-[48px]"
              />
            </div>

            {isPreviewMode && (
              <>
                <div>
                  <label htmlFor="student-fee" className="block text-sm font-semibold text-slate-800">
                    Pensión mensual sugerida (S/)
                  </label>
                  <input
                    id="student-fee"
                    type="number"
                    min="0"
                    step="0.01"
                    value={monthlyFee}
                    onChange={(e) => setMonthlyFee(e.target.value)}
                    placeholder="250.00"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 tabular-nums focus:border-[#0093B2] focus:outline-none focus:ring-2 focus:ring-[#0093B2]/20 min-h-[48px]"
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    Se completará automáticamente al cobrar, pero podrás cambiarla en cada pago.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="parent-name" className="block text-sm font-semibold text-slate-800">
                      Apoderado (opcional)
                    </label>
                    <input
                      id="parent-name"
                      type="text"
                      value={parentName}
                      onChange={(e) => setParentName(e.target.value)}
                      placeholder="Nombre del padre o madre"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0093B2] focus:outline-none min-h-[44px]"
                    />
                  </div>

                  <div>
                    <label htmlFor="parent-phone" className="block text-sm font-semibold text-slate-800">
                      Celular (opcional)
                    </label>
                    <input
                      id="parent-phone"
                      type="tel"
                      value={parentPhone}
                      onChange={(e) => setParentPhone(e.target.value)}
                      placeholder="999 000 000"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 tabular-nums focus:border-[#0093B2] focus:outline-none min-h-[44px]"
                    />
                  </div>
                </div>
              </>
            )}

            {feedback && (
              <div
                role={feedback.type === 'error' ? 'alert' : 'status'}
                className={`rounded-xl border px-4 py-3 text-sm font-medium ${
                  feedback.type === 'error'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#003B82] px-5 py-3 text-base font-semibold text-white transition-colors hover:bg-[#002D66] disabled:opacity-60 min-h-[48px]"
              >
                <Plus className="h-5 w-5" />
                <span>
                  {submitting
                    ? 'Guardando...'
                    : editingId
                    ? 'Guardar cambios'
                    : 'Registrar alumno'}
                </span>
              </button>

              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 min-h-[48px]"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>
        </section>

        {/* Student List Card */}
        <section className="rounded-2xl border border-slate-200 bg-white lg:col-span-7">
          <div className="space-y-4 border-b border-slate-200 p-5 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Lista de alumnos ({filteredStudents.length})
              </h3>
              <select
                aria-label="Filtrar por grado escolar"
                value={selectedGradeFilter}
                onChange={(e) => setSelectedGradeFilter(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-[#0093B2] focus:outline-none min-h-[44px]"
              >
                <option value="all">Todos los grados</option>
                {orderedLevels.map((level) => {
                  const levelGrades = grades.filter((g) => getGradeLevelName(g) === level);
                  if (levelGrades.length === 0) return null;
                  return (
                    <optgroup key={level} label={level}>
                      {levelGrades.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
                {grades
                  .filter((g) => !getGradeLevelName(g))
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar alumno o apoderado..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0093B2] focus:bg-white focus:outline-none min-h-[44px]"
              />
            </div>
          </div>

          {filteredStudents.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-semibold text-slate-700">
                No hay alumnos registrados en esta selección.
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Usa el formulario de al lado para registrar al primer alumno.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {filteredStudents.map((student) => {
                const grade =
                  student.current_enrollment?.grades ?? gradeMap.get(student.grade_id);
                const section =
                  student.current_enrollment?.sections ??
                  (student.section_id ? sectionMap.get(student.section_id) : undefined);
                const isConfirming = confirmDeleteId === student.id;

                return (
                  <li key={student.id} className="p-5 transition-colors hover:bg-slate-50/70">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate text-base font-bold text-slate-900">
                          {student.full_name}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          <span>{grade?.name ?? 'Sin matrícula'}</span>
                          {section && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>Sección {section.name}</span>
                            </>
                          )}
                          {student.dni && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="tabular-nums">DNI: {student.dni}</span>
                            </>
                          )}
                          {(student.monthly_fee ?? 0) > 0 && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="tabular-nums">
                                Pensión: {formatSoles(student.monthly_fee ?? 0)}
                              </span>
                            </>
                          )}
                          {student.parent_name && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>Apoderado: {student.parent_name}</span>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {student.active && (
                          <button
                            type="button"
                            onClick={() => onGoToPayStudent(student)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#003B82] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#002D66] whitespace-nowrap min-h-[40px]"
                          >
                            <Wallet className="h-4 w-4" />
                            <span>Registrar pago</span>
                          </button>
                        )}
                        {!student.active && (
                          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-600">
                            Inactivo
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => handleStartEdit(student)}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          aria-label={`Editar ${student.full_name}`}
                          title="Editar alumno"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>

                        {student.active ? (
                          !isConfirming ? (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(student.id)}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                              aria-label={`Dar de baja a ${student.full_name}`}
                              title="Dar de baja al alumno"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDelete(student.id)}
                                className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 min-h-[38px]"
                              >
                                Dar de baja
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 min-h-[38px]"
                              >
                                No
                              </button>
                            </div>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleReactivate(student)}
                            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 min-h-[38px]"
                          >
                            Reactivar
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
