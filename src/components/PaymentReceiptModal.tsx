import React, { useState } from 'react';
import { Check, Download, Printer, X } from 'lucide-react';
import {
  formatObligationPeriod,
  formatPeruDateTime,
  formatSoles,
  isPaymentAnnulled,
  normalizeConceptLabel,
} from '../lib/constants';
import { downloadReceiptPng, formatReceiptNumber } from '../lib/receiptImage';
import { ChristianWatermark } from './ChristianWatermark';
import { OfficialBadge } from './OfficialBadge';
import type { Grade, Payment, Section, Student, StudentSummary } from '../types';

interface PaymentReceiptModalProps {
  payment: Payment | null;
  student: Student | StudentSummary | null;
  grade: Grade | null;
  section: Section | null;
  onClose: () => void;
}

export const PaymentReceiptModal: React.FC<PaymentReceiptModalProps> = ({
  payment,
  student,
  grade,
  section,
  onClose,
}) => {
  const [downloading, setDownloading] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  if (!payment) return null;

  const receiptNumber = formatReceiptNumber(payment);
  const annulled = isPaymentAnnulled(payment.status);
  const conceptLabel = normalizeConceptLabel(payment.concept);
  const periodLabel = formatObligationPeriod(
    payment.concept,
    payment.period_month,
    payment.payment_year
  );

  const handleDownloadImage = async () => {
    setDownloading(true);
    setDownloadError(null);
    try {
      await downloadReceiptPng({ payment, student, grade, section });
      setDownloaded(true);
      setTimeout(() => setDownloaded(false), 3000);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'No se pudo generar la imagen de la boleta.'
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
    >
      <div className="my-auto w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Institutional Header Banner */}
        <div className="relative bg-[#003B82] px-6 py-5 text-white border-b-4 border-[#0093B2]">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <OfficialBadge size="sm" />
              <div className="min-w-0">
                <h3 id="receipt-modal-title" className="text-lg font-bold tracking-tight text-white">
                  I.E.P. ELIAB
                </h3>
                <p className="text-xs font-medium text-sky-100">
                  Colegio Cristiano · Boleta de Pago
                </p>
                <p className="mt-1 text-xs font-mono-tabular text-white/95">
                  Comprobante: {receiptNumber}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="no-print flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/80 hover:bg-white/15 hover:text-white"
              aria-label="Cerrar boleta"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Receipt Body with soft Christian watermark */}
        <div className="relative px-6 py-5">
          <ChristianWatermark variant="receipt" />

          <dl className="relative z-10 space-y-2.5 text-sm">
            <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
              <dt className="text-slate-500">N° comprobante</dt>
              <dd className="font-mono-tabular font-bold text-[#003B82] text-right">
                {receiptNumber}
              </dd>
            </div>

            <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
              <dt className="text-slate-500">Alumno</dt>
              <dd className="font-bold text-slate-900 text-right">
                {student?.full_name ?? 'Alumno'}
              </dd>
            </div>

            {student?.dni && (
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="text-slate-500">DNI</dt>
                <dd className="font-medium text-slate-800 tabular-nums text-right">
                  {student.dni}
                </dd>
              </div>
            )}

            <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
              <dt className="text-slate-500">Grado y sección</dt>
              <dd className="font-medium text-slate-800 text-right">
                {grade?.name ?? 'Sin grado'}
                {section ? ` · Sección ${section.name}` : ''}
              </dd>
            </div>

            <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
              <dt className="text-slate-500">Concepto</dt>
              <dd className="font-semibold text-slate-900 text-right">{conceptLabel}</dd>
            </div>

            <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
              <dt className="text-slate-500">Periodo</dt>
              <dd className="font-medium text-slate-800 text-right">{periodLabel}</dd>
            </div>

            <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
              <dt className="text-slate-500">Método de pago</dt>
              <dd className="font-medium text-slate-800 text-right">{payment.payment_method}</dd>
            </div>

            {payment.reference_number && (
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="text-slate-500">N° de operación</dt>
                <dd className="font-medium text-slate-800 tabular-nums text-right">
                  {payment.reference_number}
                </dd>
              </div>
            )}

            <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
              <dt className="text-slate-500">Fecha (Perú)</dt>
              <dd className="font-medium text-slate-800 tabular-nums text-right">
                {formatPeruDateTime(payment.payment_date)}
              </dd>
            </div>

            <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
              <dt className="text-slate-500">Estado</dt>
              <dd
                className={`font-semibold text-right ${
                  annulled ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {annulled ? 'Anulado' : 'Activo'}
              </dd>
            </div>

            {annulled && payment.annulment_reason && (
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Motivo anulación</dt>
                <dd className="text-red-700 text-right">{payment.annulment_reason}</dd>
              </div>
            )}

            {payment.notes && (
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Observación</dt>
                <dd className="text-slate-700 text-right">{payment.notes}</dd>
              </div>
            )}

            <div
              className={`mt-3 flex items-center justify-between gap-4 rounded-xl border px-4 py-3.5 ${
                annulled
                  ? 'border-red-200 bg-red-50'
                  : 'border-[#0093B2]/35 bg-[#F2F8FC]'
              }`}
            >
              <dt className={`font-bold ${annulled ? 'text-red-900' : 'text-[#003B82]'}`}>
                {annulled ? 'Monto anulado' : 'Monto pagado'}
              </dt>
              <dd
                className={`text-xl font-bold font-mono-tabular ${
                  annulled ? 'text-red-700 line-through' : 'text-[#003B82]'
                }`}
              >
                {formatSoles(payment.amount)}
              </dd>
            </div>
          </dl>

          {downloadError && (
            <p role="alert" className="relative z-10 mt-3 text-xs font-medium text-red-700">
              {downloadError}
            </p>
          )}

          <p className="relative z-10 mt-4 text-center text-[11px] text-slate-500">
            Constancia institucional emitida por I.E.P. ELIAB · Control de Pagos
          </p>

          <div className="no-print relative z-10 mt-5 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleDownloadImage}
              disabled={downloading}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#003B82] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#002D66] disabled:opacity-60 whitespace-nowrap min-h-[44px]"
            >
              {downloaded ? <Check className="h-4 w-4" /> : <Download className="h-4 w-4" />}
              <span>
                {downloading
                  ? 'Generando PNG...'
                  : downloaded
                  ? 'Imagen descargada'
                  : 'Descargar imagen'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#0093B2] bg-white px-4 py-3 text-sm font-semibold text-[#007A94] transition-colors hover:bg-[#E6F6FA] whitespace-nowrap min-h-[44px]"
            >
              <Printer className="h-4 w-4" />
              <span>Imprimir</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 min-h-[44px]"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
