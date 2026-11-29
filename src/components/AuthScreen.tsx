import React, { useState } from 'react';
import { Lock, Mail, Eye, EyeOff, BookOpen } from 'lucide-react';
import { getSupabaseClient } from '../lib/supabase';
import { ChristianWatermark } from './ChristianWatermark';
import { OfficialBadge } from './OfficialBadge';

interface AuthScreenProps {
  onOpenGuide: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onOpenGuide }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setErrorMsg(null);
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        if (error.message.toLowerCase().includes('invalid login credentials')) {
          setErrorMsg('Correo o contraseña incorrectos. Verifica tus datos e inténtalo nuevamente.');
        } else {
          setErrorMsg(error.message);
        }
      }
    } catch {
      setErrorMsg('No se pudo conectar con Supabase. Revisa tu conexión a internet.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col justify-center overflow-hidden bg-[#F5F7FA] px-4 py-10">
      <ChristianWatermark variant="auth" />

      <div className="relative z-10 mx-auto w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#003B82] via-[#0093B2] to-[#003B82]" />

        <div className="p-7 sm:p-9">
          <div className="flex flex-col items-center text-center">
            <OfficialBadge size="lg" />
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-[#003B82]">
              I.E.P. ELIAB
            </h1>
            <p className="mt-1 text-xs font-semibold tracking-wide text-[#007A94]">
              Colegio Cristiano · Control de Pagos
            </p>
            <p className="mt-2 text-sm text-slate-600">Acceso exclusivo de administrador</p>
          </div>

          <form onSubmit={handleLogin} className="mt-7 space-y-5">
            <div>
              <label htmlFor="admin-email" className="block text-sm font-semibold text-slate-800">
                Correo electrónico del administrador
              </label>
              <div className="relative mt-2">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  id="admin-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="administracion@colegio.edu.pe"
                  className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-11 pr-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#0093B2] focus:outline-none focus:ring-2 focus:ring-[#0093B2]/20 min-h-[48px]"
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
                  className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-11 pr-12 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#0093B2] focus:outline-none focus:ring-2 focus:ring-[#0093B2]/20 min-h-[48px]"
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

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
              >
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#003B82] px-5 py-3.5 text-base font-semibold text-white transition-colors hover:bg-[#002D66] disabled:opacity-60 min-h-[50px]"
            >
              {loading ? 'Verificando acceso...' : 'Iniciar sesión'}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-200 pt-5 text-center">
            <p className="text-xs text-slate-500">
              Tus datos están protegidos con Supabase Auth y Row Level Security (RLS).
            </p>
            <button
              type="button"
              onClick={onOpenGuide}
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[#007A94] hover:text-[#003B82] hover:underline min-h-[44px]"
            >
              <BookOpen className="h-4 w-4" />
              <span>¿Primera vez? Ver guía paso a paso de Supabase</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
