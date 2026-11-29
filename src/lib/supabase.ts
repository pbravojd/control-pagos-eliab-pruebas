import { createClient, type SupabaseClient } from '@supabase/supabase-js';

interface PublicSupabaseConfigResponse {
  configured: boolean;
  url: string | null;
  publishableKey: string | null;
}

export interface SupabaseHealthStatus {
  configured: boolean;
  connected: boolean;
  authStatus: number | null;
  restStatus: number | null;
  message: string;
}

let supabaseClient: SupabaseClient | null = null;
let supabaseConfigured = false;
let initPromise: Promise<{ configured: boolean; client: SupabaseClient | null }> | null = null;

export async function initSupabase(): Promise<{
  configured: boolean;
  client: SupabaseClient | null;
}> {
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    try {
      const response = await fetch('/api/supabase/config', {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        supabaseConfigured = false;
        supabaseClient = null;
        return { configured: false, client: null };
      }

      const data = (await response.json()) as PublicSupabaseConfigResponse;
      if (!data.configured || !data.url || !data.publishableKey) {
        supabaseConfigured = false;
        supabaseClient = null;
        return { configured: false, client: null };
      }

      supabaseClient = createClient(data.url, data.publishableKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
        },
      });
      supabaseConfigured = true;
      return { configured: true, client: supabaseClient };
    } catch {
      supabaseConfigured = false;
      supabaseClient = null;
      return { configured: false, client: null };
    }
  })();

  return initPromise;
}

export function getSupabaseClient(): SupabaseClient | null {
  return supabaseClient;
}

export function isSupabaseConfigured(): boolean {
  return supabaseConfigured && supabaseClient !== null;
}

export async function checkSupabaseConnection(): Promise<SupabaseHealthStatus> {
  const response = await fetch('/api/supabase/health', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  return (await response.json()) as SupabaseHealthStatus;
}

export const SUPABASE_SETUP_SQL = `-- ============================================================================
-- CONTROL DE PENSIONES - CONFIGURACIÓN DE BASE DE DATOS Y SEGURIDAD (RLS)
-- Copia y pega este script en el "SQL Editor" de Supabase cuando decidas crear tus tablas.
-- ============================================================================

-- 1. Tabla de perfiles y roles (administrador, docente, padre_de_familia)
create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text,
  role text not null default 'administrador' check (role in ('administrador', 'docente', 'padre_de_familia')),
  created_at timestamptz not null default now()
);

-- 2. Tabla de grados escolares (sin duplicados por nombre)
create table if not exists public.grades (
  id uuid primary key default gen_random_uuid(),
  level text not null check (level in ('Inicial', 'Primaria', 'Secundaria')),
  name text not null unique,
  sort_order integer not null,
  created_at timestamptz not null default now()
);

-- 3. Tabla de alumnos
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  grade_id uuid not null references public.grades(id) on delete restrict,
  parent_name text,
  parent_phone text,
  parent_user_id uuid references auth.users(id) on delete set null,
  monthly_fee numeric(10, 2) not null default 0 check (monthly_fee >= 0),
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- 4. Tabla de pagos de pensiones (evita pagar dos veces el mismo mes y año por alumno)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  grade_id uuid not null references public.grades(id) on delete restrict,
  payment_month integer not null check (payment_month between 1 and 12),
  payment_year integer not null check (payment_year between 2020 and 2100),
  amount numeric(10, 2) not null check (amount > 0),
  method text not null check (method in ('Yape', 'Transferencia', 'Efectivo')),
  paid_at timestamptz not null default now(),
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint unique_student_month_year unique (student_id, payment_month, payment_year)
);

-- Índices para consultas rápidas
create index if not exists idx_students_grade_id on public.students(grade_id);
create index if not exists idx_payments_student_id on public.payments(student_id);
create index if not exists idx_payments_period on public.payments(payment_year, payment_month);
create index if not exists idx_payments_grade_period on public.payments(grade_id, payment_year, payment_month);

-- 5. Insertar los grados escolares automáticamente sin duplicar si ya existen
insert into public.grades (level, name, sort_order) values
  ('Inicial', 'Inicial 3 años', 1),
  ('Inicial', 'Inicial 4 años', 2),
  ('Inicial', 'Inicial 5 años', 3),
  ('Primaria', '1.º de primaria', 4),
  ('Primaria', '2.º de primaria', 5),
  ('Primaria', '3.º de primaria', 6),
  ('Primaria', '4.º de primaria', 7),
  ('Primaria', '5.º de primaria', 8),
  ('Primaria', '6.º de primaria', 9),
  ('Secundaria', '1.º de secundaria', 10),
  ('Secundaria', '2.º de secundaria', 11),
  ('Secundaria', '3.º de secundaria', 12),
  ('Secundaria', '4.º de secundaria', 13),
  ('Secundaria', '5.º de secundaria', 14)
on conflict (name) do nothing;

-- 6. Activar Row Level Security (RLS) en todas las tablas
alter table public.user_profiles enable row level security;
alter table public.grades enable row level security;
alter table public.students enable row level security;
alter table public.payments enable row level security;

-- Función auxiliar para validar rol actual
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
as $$
  select coalesce(
    (select role from public.user_profiles where id = auth.uid()),
    'administrador'
  );
$$;

-- 7. Políticas de seguridad RLS por rol
drop policy if exists "Usuarios leen su propio perfil" on public.user_profiles;
create policy "Usuarios leen su propio perfil"
  on public.user_profiles for select
  to authenticated
  using (id = auth.uid() or public.current_user_role() = 'administrador');

drop policy if exists "Usuarios autenticados leen grados" on public.grades;
create policy "Usuarios autenticados leen grados"
  on public.grades for select
  to authenticated
  using (auth.uid() is not null);

drop policy if exists "Administradores insertan grados" on public.grades;
create policy "Administradores insertan grados"
  on public.grades for insert
  to authenticated
  with check (public.current_user_role() = 'administrador');

drop policy if exists "Lectura de alumnos según rol" on public.students;
create policy "Lectura de alumnos según rol"
  on public.students for select
  to authenticated
  using (
    public.current_user_role() in ('administrador', 'docente')
    or parent_user_id = auth.uid()
  );

drop policy if exists "Administradores gestionan alumnos" on public.students;
create policy "Administradores gestionan alumnos"
  on public.students for all
  to authenticated
  using (public.current_user_role() = 'administrador')
  with check (public.current_user_role() = 'administrador');

drop policy if exists "Lectura de pagos según rol" on public.payments;
create policy "Lectura de pagos según rol"
  on public.payments for select
  to authenticated
  using (
    public.current_user_role() = 'administrador'
    or exists (
      select 1 from public.students s
      where s.id = payments.student_id and s.parent_user_id = auth.uid()
    )
  );

drop policy if exists "Administradores gestionan pagos" on public.payments;
create policy "Administradores gestionan pagos"
  on public.payments for all
  to authenticated
  using (public.current_user_role() = 'administrador')
  with check (public.current_user_role() = 'administrador');
`;
