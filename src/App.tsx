import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView } from './components/DashboardView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PaymentsQueryView } from './components/PaymentsQueryView';
import { PendingStudentsView } from './components/PendingStudentsView';
import { RegisterPaymentView } from './components/RegisterPaymentView';
import { ReportsView } from './components/ReportsView';
import { SidebarLayout } from './components/SidebarLayout';
import { StudentsView } from './components/StudentsView';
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
import { resolveUserRole } from './lib/roles';
import { getSupabaseClient, initSupabase, isSupabaseConfigured } from './lib/supabase';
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
  const [userRole, setUserRole] = useState<UserRole>('administrador');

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
        setAuthChecked(true);
        return;
      }

      client.auth.getSession().then(({ data }) => {
        if (!mounted) return;
        const activeSession = data.session ?? null;
        setSession(activeSession);
        setUserRole(
          resolveUserRole(
            activeSession?.user?.app_metadata,
            activeSession?.user?.user_metadata
          )
        );
        setAuthChecked(true);
      });

      const { data: listener } = client.auth.onAuthStateChange((_event, nextSession) => {
        setSession(nextSession ?? null);
        setUserRole(
          resolveUserRole(
            nextSession?.user?.app_metadata,
            nextSession?.user?.user_metadata
          )
        );
        setAuthChecked(true);
      });

      unsubscribe = () => listener.subscription.unsubscribe();
    });

    return () => {
      mounted = false;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  const loadAllData = useCallback(async () => {
    setLoadingData(true);
    setDataError(null);
    try {
      const [seededGrades, loadedSections, loadedYears, loadedStudents, loadedObligations] =
        await Promise.all([
          ensureGradesSeeded(),
          fetchSections(),
          fetchSchoolYears(),
          fetchStudents(),
          fetchObligations(),
        ]);
      const loadedPayments = await fetchPayments(loadedYears);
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
  }, []);

  useEffect(() => {
    if (!authChecked) return;
    if (supabaseReady && !session) {
      setGrades([]);
      setSections([]);
      setSchoolYears([]);
      setStudents([]);
      setObligations([]);
      setPayments([]);
      return;
    }
    loadAllData();
  }, [authChecked, supabaseReady, session, loadAllData]);

  const handleSignOut = async () => {
    const client = getSupabaseClient();
    if (client) {
      await client.auth.signOut();
    }
  };

  const refreshFinancialData = useCallback(async () => {
    const [freshObligations, freshPayments] = await Promise.all([
      fetchObligations(),
      fetchPayments(schoolYears),
    ]);
    setObligations(freshObligations);
    setPayments(freshPayments);
  }, [schoolYears]);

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
    setStudents((prev) => prev.filter((s) => s.id !== id));
    setObligations((prev) => prev.filter((o) => o.student_id !== id));
    setPayments((prev) => prev.filter((p) => p.student_id !== id));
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

  // If Supabase is configured, require sign-in before showing protected data
  if (supabaseReady && !session) {
    return (
      <>
        <AuthScreen onOpenGuide={() => setGuideOpen(true)} />
        <SupabaseGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
        <OfflineIndicator />
      </>
    );
  }

  const previewMode = !isSupabaseConfigured();

  return (
    <>
      <SidebarLayout
        currentView={currentView}
        onNavigate={setCurrentView}
        userEmail={session?.user?.email ?? null}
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
            {currentView === 'dashboard' && (
              <DashboardView
                grades={grades}
                students={students}
                obligations={obligations}
                payments={payments}
                onNavigate={setCurrentView}
                isPreviewMode={previewMode}
                onLoadSampleData={handleLoadSampleData}
                onClearSampleData={handleClearSampleData}
              />
            )}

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
                grades={grades}
                students={students}
                payments={payments}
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
