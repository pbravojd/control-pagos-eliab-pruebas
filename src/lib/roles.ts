import type { AppView, UserRole } from '../types';

export const ROLE_LABELS: Record<UserRole, string> = {
  administrador: 'Administrador',
  docente: 'Docente',
  padre_de_familia: 'Padre de familia',
};

const ROLE_ALLOWED_VIEWS: Record<UserRole, AppView[]> = {
  administrador: ['dashboard', 'students', 'register-payment', 'payments', 'pending', 'reports'],
  docente: ['dashboard', 'students', 'pending'],
  padre_de_familia: ['dashboard', 'payments'],
};

export function canAccessView(role: UserRole, view: AppView): boolean {
  return ROLE_ALLOWED_VIEWS[role].includes(view);
}

export function resolveUserRole(
  appMetadata?: Record<string, unknown> | null,
  userMetadata?: Record<string, unknown> | null
): UserRole {
  const candidate =
    (typeof appMetadata?.role === 'string' ? appMetadata.role : null) ??
    (typeof userMetadata?.role === 'string' ? userMetadata.role : null);

  if (candidate === 'administrador' || candidate === 'docente' || candidate === 'padre_de_familia') {
    return candidate;
  }

  return 'administrador';
}
