import React, { useState } from 'react';
import { Check, Copy, Database, RefreshCw, X } from 'lucide-react';
import {
  SUPABASE_SETUP_SQL,
  checkSupabaseConnection,
  isSupabaseConfigured,
  type SupabaseHealthStatus,
} from '../lib/supabase';

interface SupabaseGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export const SupabaseGuideModal: React.FC<SupabaseGuideModalProps> = ({ open, onClose }) => {
  const [copied, setCopied] = useState(false);
  const [testing, setTesting] = useState(false);
  const [healthResult, setHealthResult] = useState<SupabaseHealthStatus | null>(null);

  if (!open) return null;

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      const result = await checkSupabaseConnection();
      setHealthResult(result);
    } catch {
      setHealthResult({
        configured: isSupabaseConfigured(),
        connected: false,
        authStatus: null,
        restStatus: null,
        message: 'No se pudo consultar el endpoint de verificación del servidor.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // fallback ignored
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="supabase-guide-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E6F6FA] text-[#007A94]">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 id="supabase-guide-title" className="text-lg font-bold text-slate-900">
                Conectar Supabase paso a paso
              </h2>
              <p className="text-xs text-slate-500">
                Estado actual:{' '}
                {isSupabaseConfigured()
                  ? 'Conectado a Supabase con seguridad RLS'
                  : 'Vista previa local (sin base de datos conectada aún)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Cerrar guía"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-sm text-slate-700">
          <div className="space-y-3">
            <h3 className="font-bold text-slate-900">1. Crea tu base de datos en Supabase</h3>
            <p>
              Ingresa a <strong>supabase.com</strong>, crea una cuenta gratuita y haz clic en{' '}
              <strong>New project</strong> (ponle nombre como <em>control-pensiones</em> y guarda tu contraseña de base de datos).
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-slate-900">
                2. Pega este script en el SQL Editor de Supabase
              </h3>
              <button
                type="button"
                onClick={handleCopySql}
                className="inline-flex items-center gap-2 rounded-lg bg-[#003B82] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#002D66] min-h-[38px]"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? 'Script copiado' : 'Copiar script SQL'}</span>
              </button>
            </div>
            <p>
              En el menú izquierdo de Supabase, entra a <strong>SQL Editor</strong> &rarr;{' '}
              <strong>New query</strong>, pega el código copiado y presiona <strong>Run</strong>. Esto crea las tablas, los grados escolares sin duplicados, el bloqueo de pagos duplicados y la seguridad RLS.
            </p>
            <pre className="max-h-44 overflow-auto rounded-xl border border-slate-200 bg-slate-900 p-3.5 text-xs text-slate-100 font-mono">
              {SUPABASE_SETUP_SQL}
            </pre>
          </div>

          <div className="space-y-2">
            <h3 className="font-bold text-slate-900">3. Crea tu usuario administrador</h3>
            <p>
              En Supabase ve a <strong>Authentication</strong> &rarr; <strong>Users</strong> &rarr;{' '}
              <strong>Add user</strong> &rarr; <strong>Create new user</strong>. Escribe tu correo y contraseña de administrador (marca <em>Auto Confirm User</em>).
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="font-bold text-slate-900">
              4. Agrega tus dos claves públicas en Google AI Studio
            </h3>
            <p>
              En Supabase entra a <strong>Project Settings</strong> &rarr; <strong>API</strong> y copia:
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>Project URL</strong> &rarr; guárdala en Secrets como{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">
                  SUPABASE_URL
                </code>
              </li>
              <li>
                <strong>Publishable / anon key</strong> &rarr; guárdala en Secrets como{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">
                  SUPABASE_PUBLISHABLE_KEY
                </code>
              </li>
            </ul>
            <p className="text-xs text-slate-500">
              Importante: Nunca copies la clave <em>Secret Key</em> ni <em>service_role</em>.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">
                Verificar conexión con el servidor
              </span>
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testing}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60 min-h-[38px]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${testing ? 'animate-spin' : ''}`} />
                <span>{testing ? 'Probando...' : 'Probar conexión'}</span>
              </button>
            </div>
            {healthResult && (
              <p
                className={`text-xs font-medium ${
                  healthResult.connected ? 'text-emerald-700' : 'text-amber-800'
                }`}
              >
                {healthResult.message}
              </p>
            )}
          </div>
        </div>

        <div className="border-t border-slate-200 px-6 py-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 min-h-[44px]"
          >
            Cerrar guía
          </button>
        </div>
      </div>
    </div>
  );
};
