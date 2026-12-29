import { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, GraduationCap, ShieldCheck, BookOpen } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { AuthScreen } from './components/AuthScreen';
import { AttendanceView } from './components/AttendanceView';
import { ConductView } from './components/ConductView';
import { GradesView } from './components/GradesView';
import { CourseAssignmentsView } from './components/CourseAssignmentsView';
import { ParentAccessView } from './components/ParentAccessView';
import { DashboardView } from './components/DashboardView';
import { TeacherProfileView } from './components/TeacherProfileView';
import { ParentTeachersView } from './components/ParentTeachersView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PaymentsQueryView } from './components/PaymentsQueryView';
import { PendingStudentsView } from './components/PendingStudentsView';
import { RegisterPaymentView } from './components/RegisterPaymentView';
import { ReportsView } from './components/ReportsView';
import { SidebarLayout } from './components/SidebarLayout';
import { StudentsView } from './components/StudentsView';
import { StudentDirectoryView } from './components/StudentDirectoryView';
import { SupabaseGuideModal } from './components/SupabaseGuideModal';
import {
  annulPayment,
  clearPreviewData,
  createPayment,
  createStudent,
  deleteStudent,
  ensureGradesSeeded,
  exonerateObligation,
  fetchObligations,
  fetchPayments,
  fetchSchoolYears,
  fetchSections,
  fetchStudents,
  loadFictionalPreviewData,
  updateStudent,
} from './lib/dataService';
import { getSupabaseClient, initSupabase, isSupabaseConfigured } from './lib/supabase';
import { canAccessView, ROLE_LABELS } from './lib/roles';
import type {
  AppView,
  Grade,
  Payment,
  PaymentMethod,
  PaymentPrefill,
  SchoolYear,
  Section,
  Student,
  StudentObligation,
  UserRole,
} from './types';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [supabaseReady, setSupabaseReady] = useState<boolean>(false);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [userRole, setUserRole] = useState<UserRole | null>(null);

  const [currentView, setCurrentView] = useState<AppView>('dashboard');
  const [paymentPrefill, setPaymentPrefill] = useState<PaymentPrefill | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  const [grades, setGrades] = useState<Grade[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [schoolYears, setSchoolYears] = useState<SchoolYear[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [obligations, setObligations] = useState<StudentObligation[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  // Initialize Supabase public client from server config and listen to Auth session
  useEffect(() => {
    let mounted = true;
    let unsubscribe: (() => void) | null = null;

    initSupabase().then(({ configured, client }) => {
      if (!mounted) return;
      setSupabaseReady(configured);

      if (!configured || !client) {
        setSession(null);
        setUserRole(null); // Fail closed: never grant administrator access in local preview.
        setAuthChecked(true);
        return;
      }

      const resolveProfileRole = async (activeSession: Session | null): Promise<UserRole | null> => {
        if (!activeSession) return null;
        const { data, error } = await client
          .from('user_profiles')
          .select('role, active')
          .eq('id', activeSession.user.id)
          .maybeSingle();
        if (error || !data || data.active !== true) return null;
        const role = data.role;
        return role === 'administrador' || role === 'docente' || role === 'padre_de_familia' ? role : null;
      };

      client.auth.getSession().then(async ({ data }) => {
        if (!mounted) return;
        const activeSession = data.session ?? null;
        setSession(activeSession);
        setUserRole(await resolveProfileRole(activeSession));
        setAuthChecked(true);
      });

      const { data: listener } = client.auth.onAuthStateChange((_event, nextSession) => {
        if (!nextSession?.user.is_anonymous) setAuthChecked(false);
        setSession(nextSession ?? null);
        void resolveProfileRole(nextSession ?? null).then((role) => {
          if (!mounted) return;
          setUserRole(role);
          setAuthChecked(true);
        });
      });
      unsubscribe = () => listener.subscription.unsubscribe();
    });

    return () => {
      mounted = false;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!authChecked) return;
    if (!canAccessView(userRole, currentView)) {
      setCurrentView('dashboard');
    }
  }, [authChecked, userRole, currentView]);

  const loadAllData = useCallback(async () => {
    if (supabaseReady && userRole === null) return;
    setLoadingData(true);
    setDataError(null);
    try {
      const isAdmin = !supabaseReady || userRole === 'administrador';
      const canSeeFinance = isAdmin || userRole === 'padre_de_familia';
      const [seededGrades, loadedSections, loadedYears, loadedStudents] = await Promise.all([
        ensureGradesSeeded(),
        isAdmin ? fetchSections() : Promise.resolve<Section[]>([]),
        canSeeFinance ? fetchSchoolYears() : Promise.resolve<SchoolYear[]>([]),
        canSeeFinance ? fetchStudents() : Promise.resolve<Student[]>([]),
      ]);
      const loadedObligations = canSeeFinance ? await fetchObligations() : [];
      const loadedPayments = canSeeFinance ? await fetchPayments(loadedYears) : [];
      setGrades(seededGrades);
      setSections(loadedSections);
      setSchoolYears(loadedYears);
      setStudents(loadedStudents);
      setObligations(loadedObligations);
      setPayments(loadedPayments);
    } catch (err) {
      setDataError(
        err instanceof Error
          ? err.message
          : 'No se pudieron cargar los datos. Verifica la conexión con Supabase.'
      );
    } finally {
      setLoadingData(false);
    }
  }, [supabaseReady, userRole]);

  useEffect(() => {
    if (!authChecked) return;
    if (supabaseReady && (!session || (session.user.is_anonymous && userRole === null))) {
      setGrades([]);
      setSections([]);
      setSchoolYears([]);
      setStudents([]);
      setObligations([]);
      setPayments([]);
      return;
    }
    if (supabaseReady && userRole === null) {
      setGrades([]); setSections([]); setSchoolYears([]); setStudents([]); setObligations([]); setPayments([]);
      return;
    }
    loadAllData();
  }, [authChecked, supabaseReady, session, userRole, loadAllData]);

  const handleSignOut = async () => {
    const client = getSupabaseClient();
    if (client) {
      await client.auth.signOut();
    }
  };

  const refreshFinancialData = useCallback(async () => {
    if (supabaseReady && userRole !== 'administrador' && userRole !== 'padre_de_familia') return;
    const [freshObligations, freshPayments] = await Promise.all([
      fetchObligations(),
      fetchPayments(schoolYears),
    ]);
    setObligations(freshObligations);
    setPayments(freshPayments);
  }, [schoolYears, supabaseReady, userRole]);

  const handleCreateStudent = async (input: {
    full_name: string;
    first_names?: string;
    last_names?: string;
    dni?: string;
    grade_id: string;
    section_id?: string;
    parent_name?: string;
    parent_phone?: string;
    monthly_fee?: number;
  }) => {
    const created = await createStudent(input);
    setStudents((prev) =>
      [...prev, created].sort((a, b) => a.full_name.localeCompare(b.full_name, 'es'))
    );
    const freshObligations = await fetchObligations();
    setObligations(freshObligations);
  };

  const handleUpdateStudent = async (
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
  ) => {
    const updated = await updateStudent(id, updates);
    setStudents((prev) =>
      prev
        .map((s) => (s.id === id ? updated : s))
        .sort((a, b) => a.full_name.localeCompare(b.full_name, 'es'))
    );
    await refreshFinancialData();
  };

  const handleDeleteStudent = async (id: string) => {
    await deleteStudent(id);
    setStudents((prev) =>
      prev.map((student) =>
        student.id === id ? { ...student, active: false } : student
      )
    );
  };

  const handleCreatePayment = async (input: {
    obligation_id: string;
    amount: number;
    payment_method: PaymentMethod;
    payment_date: string;
    reference_number?: string;
    notes?: string;
  }): Promise<Payment> => {
    const created = await createPayment(input, schoolYears);
    await refreshFinancialData();
    return created;
  };

  const handleAnnulPayment = async (id: string, reason: string) => {
    await annulPayment(id, reason, schoolYears);
    await refreshFinancialData();
  };

  const handleExonerateObligation = async (obligationId: string, reason: string) => {
    await exonerateObligation(obligationId, reason);
    await refreshFinancialData();
  };

  const handleGoToPayStudent = (
    student: Student,
    options?: { obligationId?: string; concept?: string; month?: number; year?: number }
  ) => {
    setPaymentPrefill({
      gradeId: student.grade_id || undefined,
      studentId: student.id,
      obligationId: options?.obligationId,
      concept: options?.concept,
      month: options?.month,
      year: options?.year,
    });
    setCurrentView('register-payment');
  };

  const handleLoadSampleData = () => {
    const demo = loadFictionalPreviewData();
    setStudents(demo.students);
    setObligations(demo.obligations);
    setPayments(demo.payments);
  };

  const handleClearSampleData = () => {
    clearPreviewData();
    setStudents([]);
    setObligations([]);
    setPayments([]);
  };

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-medium text-slate-600">
        Cargando Control de Pagos...
      </div>
    );
  }

  if (!supabaseReady) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
        <section className="w-full max-w-lg rounded-2xl border border-amber-200 bg-white p-7 shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">Gestión Escolar no está conectada</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">Por seguridad, el sistema no habilita cuentas administrativas ni guarda pagos, alumnos o incidencias en modo local. Configura SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY en el servidor y vuelve a cargar la aplicación.</p>
          <p className="mt-3 text-xs text-slate-500">Los datos de demostración locales no se mostrarán como si fueran registros oficiales.</p>
        </section>
      </main>
    );
  }

  // If Supabase is configured, require sign-in before showing protected data
  if (supabaseReady && (!session || (session.user.is_anonymous && userRole === null))) {
    return (
      <>
        <AuthScreen onOpenGuide={() => setGuideOpen(true)} />
        <SupabaseGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
        <OfflineIndicator />
      </>
    );
  }

  if (supabaseReady && session && userRole === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">Acceso no habilitado</h1>
          <p className="mt-2 text-sm text-slate-600">
            Tu cuenta no tiene un perfil activo con un rol autorizado. Contacta al administrador de la institución.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-5 rounded-xl bg-[#003B82] px-4 py-2.5 text-sm font-semibold text-white"
          >
            Cerrar sesión
          </button>
        </div>
      </div>
    );
  }

  const previewMode = !isSupabaseConfigured();

  return (
    <>
      <SidebarLayout
        currentView={currentView}
        onNavigate={setCurrentView}
        userEmail={session?.user?.email ?? (userRole ? ROLE_LABELS[userRole] : null)}
        userRole={userRole}
        isPreviewMode={previewMode}
        onSignOut={handleSignOut}
        onOpenGuide={() => setGuideOpen(true)}
      >
        {dataError ? (
          <div className="rounded-2xl border border-red-200 bg-white p-6">
            <h2 className="text-lg font-bold text-red-900">
              No se pudo cargar la base de datos
            </h2>
            <p className="mt-2 text-sm text-red-700">{dataError}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={loadAllData}
                className="rounded-xl bg-[#003B82] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#002D66] min-h-[44px]"
              >
                Reintentar
              </button>
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 min-h-[44px]"
              >
                Ver guía SQL de Supabase
              </button>
            </div>
          </div>
        ) : loadingData && grades.length === 0 ? (
          <div className="space-y-4">
            <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-200" />
              ))}
            </div>
          </div>
        ) : (
          <>
            {currentView === 'attendance' && <AttendanceView isAdmin={userRole === 'administrador'} isParent={userRole === 'padre_de_familia'} />}
            {currentView === 'conduct' && <ConductView isAdmin={userRole === 'administrador'} isParent={userRole === 'padre_de_familia'} />}
            {currentView === 'grades' && userRole && <GradesView role={userRole} />}
            {currentView === 'course-assignments' && userRole === 'administrador' && <CourseAssignmentsView />}
            {currentView === 'parent-access' && userRole === 'administrador' && <ParentAccessView />}
            {currentView === 'teacher-profile' && userRole === 'docente' && <TeacherProfileView />}
            {currentView === 'parent-teachers' && userRole === 'padre_de_familia' && <ParentTeachersView />}

            {currentView === 'dashboard' && userRole === 'docente' ? (
              <div className="mx-auto max-w-5xl space-y-7">
                <header className="rounded-3xl bg-gradient-to-br from-[#0F766E] to-[#115E59] px-6 py-7 text-white shadow-sm sm:px-8">
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-100">Colegio Cristiano Eliab</p>
                  <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Panel del docente</h1>
                  <p className="mt-2 max-w-xl text-sm leading-6 text-teal-50">Accede rápidamente a tus herramientas de trabajo. Solo verás los salones y cursos que tienes asignados.</p>
                </header>
                <section>
                  <div className="mb-4">
                    <h2 className="text-lg font-bold text-slate-900">¿Qué deseas realizar?</h2>
                    <p className="mt-1 text-sm text-slate-500">Selecciona una opción para continuar.</p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {[
                      { view: 'attendance' as const, title: 'Asistencias', description: 'Registrar y consultar la asistencia diaria.', action: 'Ir a asistencias', icon: 'calendar', tone: 'emerald' },
                      { view: 'grades' as const, title: 'Calificaciones', description: 'Registrar evaluaciones y notas de tus cursos.', action: 'Ir a calificaciones', icon: 'book', tone: 'blue' },
                      { view: 'conduct' as const, title: 'Conducta', description: 'Registrar incidencias y consultar el historial.', action: 'Ir a conducta', icon: 'shield', tone: 'amber' },
                    ].map((item) => (
                      <button key={item.view} type="button" onClick={() => setCurrentView(item.view)}
                        className="group flex min-h-[190px] flex-col rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-100 sm:p-6">
                        <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${item.tone === 'emerald' ? 'bg-emerald-50 text-emerald-700' : item.tone === 'blue' ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-700'}`}>
                          {item.icon === 'calendar' ? <ClipboardCheck className="h-6 w-6" /> : item.icon === 'book' ? <GraduationCap className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
                        </span>
                        <span className="mt-4 text-lg font-bold text-slate-900">{item.title}</span>
                        <span className="mt-1 text-sm leading-5 text-slate-500">{item.description}</span>
                        <span className="mt-auto flex w-full items-center justify-between pt-5 text-sm font-bold text-teal-700">
                          {item.action}<span aria-hidden="true" className="text-lg transition-transform group-hover:translate-x-1">→</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
                <div className="flex items-start gap-3 rounded-2xl border border-teal-100 bg-teal-50/70 p-4">
                  <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
                  <div>
                    <p className="text-sm font-semibold text-teal-900">Tu espacio de trabajo</p>
                    <p className="mt-1 text-sm leading-5 text-teal-800">Los módulos muestran únicamente la información correspondiente a tus asignaciones. Si no aparece un salón o curso, solicita al administrador que revise tu asignación.</p>
                  </div>
                </div>
              </div>
            ) : currentView === 'dashboard' ? (
              <DashboardView
                userRole={userRole ?? 'administrador'}
                grades={grades}
                students={students}
                obligations={obligations}
                payments={payments}
                onCreatePayment={handleCreatePayment}
                onNavigate={setCurrentView}
                isPreviewMode={previewMode}
                onLoadSampleData={handleLoadSampleData}
                onClearSampleData={handleClearSampleData}
              />
            ) : null}

            {currentView === 'student-directory' && userRole === 'administrador' && <StudentDirectoryView grades={grades} students={students} />}

            {currentView === 'students' && (
              <StudentsView
                grades={grades}
                sections={sections}
                students={students}
                isPreviewMode={previewMode}
                onCreateStudent={handleCreateStudent}
                onUpdateStudent={handleUpdateStudent}
                onDeleteStudent={handleDeleteStudent}
                onGoToPayStudent={(student) => handleGoToPayStudent(student)}
              />
            )}

            {currentView === 'register-payment' && (
              <RegisterPaymentView
                grades={grades}
                students={students}
                obligations={obligations}
                payments={payments}
                schoolYears={schoolYears}
                prefill={paymentPrefill}
                onClearPrefill={() => setPaymentPrefill(null)}
                onCreatePayment={handleCreatePayment}
                onGoToStudents={() => setCurrentView('students')}
              />
            )}

            {currentView === 'payments' && (
              <PaymentsQueryView
                canManagePayments={userRole === 'administrador'}
                isParent={userRole === 'padre_de_familia'}
                grades={grades}
                students={students}
                payments={payments}
                obligations={obligations}
                schoolYears={schoolYears}
                onAnnulPayment={handleAnnulPayment}
              />
            )}

            {currentView === 'pending' && (
              <PendingStudentsView
                grades={grades}
                students={students}
                obligations={obligations}
                schoolYears={schoolYears}
                onPayPendingObligation={(student, obligation) =>
                  handleGoToPayStudent(student, {
                    obligationId: obligation.id,
                    concept: obligation.concept,
                    month: obligation.period_month ?? undefined,
                  })
                }
                onExonerateObligation={handleExonerateObligation}
              />
            )}

            {currentView === 'reports' && (
              <ReportsView
                grades={grades}
                students={students}
                obligations={obligations}
                payments={payments}
              />
            )}
          </>
        )}
      </SidebarLayout>

      <SupabaseGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      <OfflineIndicator />
    </>
  );
}
