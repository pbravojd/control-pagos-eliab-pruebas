import type { AppView, UserRole } from '../types';

export const ROLE_LABELS: Record<UserRole, string> = {
  administrador: 'Administrador',
  docente: 'Docente',
  padre_de_familia: 'Padre de familia',
};

const ROLE_ALLOWED_VIEWS: Record<UserRole, AppView[]> = {
  administrador: ['dashboard', 'students', 'student-directory', 'register-payment', 'payments', 'pending', 'reports', 'attendance', 'conduct', 'grades', 'course-assignments', 'parent-access'],
  docente: ['dashboard', 'attendance', 'conduct', 'grades', 'teacher-profile'],
  padre_de_familia: ['dashboard', 'payments', 'attendance', 'conduct', 'grades', 'parent-teachers'],
};

export function canAccessView(role: UserRole | null, view: AppView): boolean {
  return role !== null && ROLE_ALLOWED_VIEWS[role].includes(view);
}

export function resolveUserRole(
  appMetadata?: Record<string, unknown> | null,
  userMetadata?: Record<string, unknown> | null
): UserRole | null {
  const candidate =
    (typeof appMetadata?.role === 'string' ? appMetadata.role : null) ??
    (typeof userMetadata?.role === 'string' ? userMetadata.role : null);

  if (candidate === 'administrador' || candidate === 'docente' || candidate === 'padre_de_familia') {
    return candidate;
  }

  return null;
}
