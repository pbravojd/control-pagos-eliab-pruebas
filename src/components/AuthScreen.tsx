import React, { useState } from 'react';
import { Lock, Mail, Eye, EyeOff, BookOpen, KeyRound, GraduationCap, Users, ShieldCheck } from 'lucide-react';
import { getSupabaseClient } from '../lib/supabase';
import { ChristianWatermark } from './ChristianWatermark';
import { OfficialBadge } from './OfficialBadge';

interface AuthScreenProps {
  onOpenGuide: () => void;
}

type LoginRole = 'administrador' | 'docente' | 'padre_de_familia';


export const AuthScreen: React.FC<AuthScreenProps> = ({ onOpenGuide }) => {
  const [role, setRole] = useState<LoginRole>('administrador');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const codeLength = role === 'padre_de_familia' ? 6 : 8;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMsg('No hay conexión configurada con el sistema.');
      return;
    }

    setErrorMsg(null);
    setLoading(true);
    let codeClaimed = false;
    try {
      if (role === 'administrador') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setErrorMsg(
            error.message.toLowerCase().includes('invalid login credentials')
              ? 'Correo o contraseña incorrectos. Verifica tus datos e inténtalo nuevamente.'
              : error.message
          );
        }
        return;
      }

      if (code.length !== codeLength) {
        setErrorMsg(`Ingresa el código completo de ${codeLength} dígitos.`);
        return;
      }

      const { data: currentSessionData, error: currentSessionError } = await supabase.auth.getSession();
      if (currentSessionError) throw currentSessionError;

      if (!currentSessionData.session?.user.is_anonymous) {
        const { error: anonymousError } = await supabase.auth.signInAnonymously();
        if (anonymousError) {
          setErrorMsg(
            anonymousError.message.toLowerCase().includes('anonymous')
              ? 'El acceso por código aún no está habilitado en la configuración de Supabase.'
              : 'No se pudo iniciar el acceso por código. Inténtalo nuevamente.'
          );
          return;
        }
      }

      const { data, error } = await supabase.rpc('fn_claim_access_code', {
        p_code: code,
        p_expected_role: role,
      });

      const claimResult = data as { ok?: boolean; message?: string } | null;
      if (error || !claimResult?.ok) {
        // Keep the same anonymous session so the database's per-session attempt limit cannot be reset.
        setErrorMsg(claimResult?.message || 'No se pudo validar el código. Inténtalo nuevamente.');
        return;
      }

      codeClaimed = true;
      const { error: refreshError } = await supabase.auth.refreshSession();
      if (refreshError) throw refreshError;
    } catch {
      if (codeClaimed) {
        await supabase.auth.signOut();
        setErrorMsg('El código fue validado, pero no se pudo completar la sesión. Inténtalo nuevamente.');
      } else {
        setErrorMsg('No se pudo conectar con el sistema. Revisa tu conexión e inténtalo nuevamente.');
      }
    } finally {
      setLoading(false);
    }
  };

  const roleOptions: { value: LoginRole; label: string; description: string; icon: React.ReactNode }[] = [
    { value: 'administrador', label: 'Administrador', description: 'Correo y contraseña', icon: <ShieldCheck className="h-5 w-5" /> },
    { value: 'docente', label: 'Docente', description: 'Código de acceso', icon: <GraduationCap className="h-5 w-5" /> },
    { value: 'padre_de_familia', label: 'Padre de familia', description: 'Código familiar', icon: <Users className="h-5 w-5" /> },
  ];

  return (
    <div className="relative flex min-h-screen flex-col justify-center overflow-hidden bg-[#F5F7FA] px-4 py-10">
      <ChristianWatermark variant="auth" />

      <div className="relative z-10 mx-auto w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#003B82] via-[#0093B2] to-[#003B82]" />

        <div className="p-7 sm:p-9">
          <div className="flex flex-col items-center text-center">
            <OfficialBadge size="lg" />
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-[#003B82]">I.E.P. ELIAB</h1>
            <p className="mt-1 text-xs font-semibold tracking-wide text-[#007A94]">
              Colegio Cristiano · Control de Pagos
            </p>
            <p className="mt-2 text-sm text-slate-600">Selecciona tu tipo de acceso</p>
          </div>

          <div className="mt-6 grid grid-cols-3 gap-2">
            {roleOptions.map((option) => {
              const selected = role === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => { setRole(option.value); setCode(''); setErrorMsg(null); }}
                  aria-pressed={selected}
                  className={`flex min-h-[88px] flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-3 text-center transition-colors ${
                    selected
                      ? 'border-[#003B82] bg-[#EAF3FC] text-[#003B82] ring-1 ring-[#003B82]'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {option.icon}
                  <span className="text-xs font-bold leading-tight">{option.label}</span>
                  <span className="text-[10px] leading-tight text-slate-500">{option.description}</span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleLogin} className="mt-6 space-y-5">
            {role === 'administrador' ? (
              <>
                <div>
                  <label htmlFor="admin-email" className="block text-sm font-semibold text-slate-800">
                    Correo electrónico
                  </label>
                  <div className="relative mt-2">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                    <input
                      id="admin-email"
                      type="email"
                      required
                      autoComplete="username"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Correo del administrador"
                      className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white py-3 pl-11 pr-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#0093B2] focus:outline-none focus:ring-2 focus:ring-[#0093B2]/20"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="admin-password" className="block text-sm font-semibold text-slate-800">
                    Contraseña
                  </label>
                  <div className="relative mt-2">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                    <input
                      id="admin-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Ingresa tu contraseña"
                      className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white py-3 pl-11 pr-12 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#0093B2] focus:outline-none focus:ring-2 focus:ring-[#0093B2]/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    >
                      {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div>
                <label htmlFor="access-code" className="block text-sm font-semibold text-slate-800">
                  {role === 'docente' ? 'Código de docente' : 'Código familiar'}
                </label>
                <div className="relative mt-2">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                  <input
                    id="access-code"
                    type="password"
                    inputMode="numeric"
                    pattern={`[0-9]{${codeLength}}`}
                    maxLength={codeLength}
                    minLength={codeLength}
                    required
                    autoComplete="one-time-code"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, codeLength))}
                    placeholder={`Ingresa tu código de ${codeLength} dígitos`}
                    className="min-h-[52px] w-full rounded-xl border border-slate-300 bg-white py-3 pl-11 pr-4 text-center text-xl font-bold tracking-[0.35em] text-slate-900 placeholder:tracking-normal placeholder:text-sm placeholder:font-normal focus:border-[#0093B2] focus:outline-none focus:ring-2 focus:ring-[#0093B2]/20"
                  />
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  Solicita tu código al administrador de la institución.
                </p>
              </div>
            )}

            {errorMsg && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || (role !== 'administrador' && code.length !== codeLength)}
              className="min-h-[50px] w-full rounded-xl bg-[#003B82] px-5 py-3.5 text-base font-semibold text-white transition-colors hover:bg-[#002D66] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? 'Verificando acceso...' : 'Ingresar'}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-200 pt-5 text-center">
            <p className="text-xs text-slate-500">
              Acceso protegido. Cada usuario solo podrá consultar las funciones autorizadas para su perfil.
            </p>
            {role === 'administrador' && (
              <button
                type="button"
                onClick={onOpenGuide}
                className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#007A94] hover:text-[#003B82] hover:underline"
              >
                <BookOpen className="h-4 w-4" />
                <span>Guía de configuración</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
