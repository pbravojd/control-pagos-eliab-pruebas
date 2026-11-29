import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#003B82] px-3.5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#002D66] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#003B82] whitespace-nowrap shrink-0 min-h-[44px]"
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>{compact ? 'Instalar' : 'Instalar app'}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#003B82] whitespace-nowrap shrink-0 min-h-[44px]"
      >
        <Smartphone className="h-4 w-4 shrink-0 text-[#007A94]" />
        <span>{compact ? 'Instalar' : 'Instalar en celular o PC'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="pwa-guide-title" className="text-lg font-bold text-slate-900">
                  Instalar Control de Pensiones
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Úsala como una aplicación en tu celular o computadora sin abrir el navegador cada vez.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Cerrar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-4 text-sm text-slate-700">
              {isIOS ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="font-semibold text-slate-900">En iPhone o iPad (Safari):</p>
                  <ol className="mt-2 list-decimal space-y-1.5 pl-5">
                    <li>Toca el botón <strong>Compartir</strong> (cuadro con flecha hacia arriba) en la barra inferior de Safari.</li>
                    <li>Desliza hacia abajo y elige <strong>Agregar a inicio</strong>.</li>
                    <li>Toca <strong>Agregar</strong> en la esquina superior derecha.</li>
                  </ol>
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="font-semibold text-slate-900">En celular Android (Chrome):</p>
                    <ol className="mt-2 list-decimal space-y-1.5 pl-5">
                      <li>Abre el menú de los 3 puntos arriba a la derecha.</li>
                      <li>Elige <strong>Instalar aplicación</strong> o <strong>Agregar a la pantalla principal</strong>.</li>
                    </ol>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="font-semibold text-slate-900">En computadora (Chrome o Edge):</p>
                    <p className="mt-1.5">
                      Haz clic en el ícono de instalar que aparece al lado derecho de la barra de direcciones web.
                    </p>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full rounded-xl bg-[#003B82] py-3 text-sm font-semibold text-white hover:bg-[#002D66] min-h-[44px]"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};
