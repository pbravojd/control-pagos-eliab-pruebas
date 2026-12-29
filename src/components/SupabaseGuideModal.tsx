import React, { useState } from 'react';
import { Database, RefreshCw, X } from 'lucide-react';
import {
  checkSupabaseConnection,
  isSupabaseConfigured,
  type SupabaseHealthStatus,
} from '../lib/supabase';

interface SupabaseGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export const SupabaseGuideModal: React.FC<SupabaseGuideModalProps> = ({ open, onClose }) => {
  const [testing, setTesting] = useState(false);
  const [healthResult, setHealthResult] = useState<SupabaseHealthStatus | null>(null);

  if (!open) return null;

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      setHealthResult(await checkSupabaseConnection());
    } catch {
      setHealthResult({
        configured: isSupabaseConfigured(),
        connected: false,
        authStatus: null,
        restStatus: null,
        message: 'No se pudo consultar el estado de conexión del servidor.',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs" role="dialog" aria-modal="true" aria-labelledby="supabase-guide-title">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E6F6FA] text-[#007A94]"><Database className="h-5 w-5" /></div>
            <div>
              <h2 id="supabase-guide-title" className="text-lg font-bold text-slate-900">Conexión con la base de datos</h2>
              <p className="text-xs text-slate-500">{isSupabaseConfigured() ? 'Cliente Supabase inicializado' : 'Cliente Supabase no configurado'}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Cerrar"><X className="h-5 w-5" /></button>
        </div>

        <div className="space-y-4 p-6 text-sm text-slate-700">
          <p>La aplicación I.E.P. ELIAB utiliza la base de datos institucional ya conectada. No crees otro proyecto de Supabase ni ejecutes scripts SQL antiguos desde esta ventana.</p>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="font-semibold text-slate-900">Actualizaciones seguras</p>
            <p className="mt-1">Los cambios de estructura se aplican mediante migraciones versionadas. Los registros existentes de alumnos, pagos, asistencias y calificaciones se conservan.</p>
          </div>
          {!isSupabaseConfigured() && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
            Configura SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY en las variables de entorno del servidor. Nunca uses una Secret Key ni una service_role key en el navegador.
          </div>}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4">
            <span className="font-semibold text-slate-900">Verificar conexión</span>
            <button type="button" onClick={handleTestConnection} disabled={testing} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 disabled:opacity-60">
              <RefreshCw className={`h-3.5 w-3.5 ${testing ? 'animate-spin' : ''}`} />
              {testing ? 'Probando...' : 'Probar conexión'}
            </button>
          </div>
          {healthResult && <p role="status" className={`text-xs font-medium ${healthResult.connected ? 'text-emerald-700' : 'text-amber-800'}`}>{healthResult.message}</p>}
        </div>

        <div className="flex justify-end border-t border-slate-200 px-6 py-4">
          <button type="button" onClick={onClose} className="min-h-11 rounded-xl bg-[#003B82] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#002D66]">Cerrar</button>
        </div>
      </div>
    </div>
  );
};
