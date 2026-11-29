import {
  formatObligationPeriod,
  formatPeruDateTime,
  formatSoles,
  isPaymentAnnulled,
  normalizeConceptLabel,
} from './constants';
import { OFFICIAL_BADGE_SRC } from '../components/OfficialBadge';
import type { Grade, Payment, Section, Student, StudentSummary } from '../types';

export interface ReceiptPayload {
  payment: Payment;
  student: Student | StudentSummary | null;
  grade: Grade | null;
  section: Section | null;
}

export function formatReceiptNumber(payment: Payment): string {
  const year = payment.payment_year || new Date().getFullYear();
  const compactId = payment.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase();
  return `BOL-${year}-${compactId || '00000001'}`;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawReceiptWatermarks(ctx: CanvasRenderingContext2D, width: number, height: number) {
  // Subtle open Bible watermark (bottom-left)
  ctx.save();
  ctx.translate(46, height - 158);
  ctx.scale(0.85, 0.85);
  ctx.strokeStyle = 'rgba(0, 59, 130, 0.05)';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(80, 28);
  ctx.quadraticCurveTo(50, 14, 18, 22);
  ctx.lineTo(18, 90);
  ctx.quadraticCurveTo(50, 82, 80, 96);
  ctx.quadraticCurveTo(110, 82, 142, 90);
  ctx.lineTo(142, 22);
  ctx.quadraticCurveTo(110, 14, 80, 28);
  ctx.moveTo(80, 28);
  ctx.lineTo(80, 96);
  ctx.stroke();
  ctx.restore();

  // Subtle white dove outline watermark (right-middle)
  ctx.save();
  ctx.translate(width - 190, 230);
  ctx.scale(0.95, 0.95);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.strokeStyle = 'rgba(0, 147, 178, 0.065)';
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(88, 73);
  ctx.bezierCurveTo(86, 52, 72, 30, 48, 16);
  ctx.bezierCurveTo(51, 35, 45, 53, 33, 66);
  ctx.bezierCurveTo(46, 66, 56, 70, 63, 77);
  ctx.bezierCurveTo(51, 82, 36, 92, 22, 108);
  ctx.bezierCurveTo(38, 106, 52, 101, 64, 93);
  ctx.bezierCurveTo(56, 108, 46, 122, 31, 134);
  ctx.bezierCurveTo(49, 131, 68, 122, 83, 108);
  ctx.bezierCurveTo(96, 97, 104, 83, 108, 71);
  ctx.bezierCurveTo(114, 68, 122, 68, 131, 72);
  ctx.bezierCurveTo(125, 63, 118, 57, 109, 55);
  ctx.bezierCurveTo(105, 46, 96, 42, 87, 44);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export async function generateReceiptPngDataUrl(payload: ReceiptPayload): Promise<string> {
  const { payment, student, grade, section } = payload;
  const annulled = isPaymentAnnulled(payment.status);
  const receiptNumber = formatReceiptNumber(payment);
  const conceptLabel = normalizeConceptLabel(payment.concept);
  const periodLabel = formatObligationPeriod(
    payment.concept,
    payment.period_month,
    payment.payment_year
  );

  const rows: { label: string; value: string; highlight?: boolean; danger?: boolean }[] = [
    { label: 'N° de comprobante', value: receiptNumber, highlight: true },
    { label: 'Alumno', value: student?.full_name ?? 'Alumno' },
  ];

  if (student?.dni) {
    rows.push({ label: 'DNI del alumno', value: student.dni });
  }

  rows.push({
    label: 'Grado y sección',
    value: `${grade?.name ?? 'Sin grado'}${section ? ` · Sección ${section.name}` : ''}`,
  });
  rows.push({ label: 'Concepto de pago', value: conceptLabel });
  rows.push({ label: 'Periodo correspondiente', value: periodLabel });
  rows.push({ label: 'Fecha y hora (Perú)', value: formatPeruDateTime(payment.payment_date) });
  rows.push({ label: 'Método de pago', value: String(payment.payment_method) });

  if (payment.reference_number) {
    rows.push({ label: 'N° de operación', value: payment.reference_number });
  }

  rows.push({
    label: 'Estado del comprobante',
    value: annulled ? 'ANULADO' : 'ACTIVO / VÁLIDO',
    danger: annulled,
  });

  if (annulled && payment.annulment_reason) {
    rows.push({ label: 'Motivo de anulación', value: payment.annulment_reason, danger: true });
  }

  if (payment.notes) {
    rows.push({ label: 'Observación', value: payment.notes });
  }

  const width = 920;
  const headerHeight = 190;
  const rowHeight = 48;
  const rowsHeight = rows.length * rowHeight;
  const amountBoxHeight = 112;
  const footerHeight = 90;
  const height = headerHeight + 36 + rowsHeight + 28 + amountBoxHeight + footerHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo para generar la boleta.');
  }

  // Outer light gray background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Subtle border around receipt
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, width - 24, height - 24);

  // Institutional header background (Azul institucional + turquoise accent strip)
  ctx.fillStyle = '#003B82';
  ctx.fillRect(12, 12, width - 24, headerHeight - 20);

  ctx.fillStyle = '#0093B2';
  ctx.fillRect(12, headerHeight - 8, width - 24, 8);

  // Watermarks inside body
  drawReceiptWatermarks(ctx, width, height);

  // Official badge preserving natural aspect ratio
  const badgeImg = await loadImage(OFFICIAL_BADGE_SRC);
  if (badgeImg && badgeImg.naturalWidth > 0 && badgeImg.naturalHeight > 0) {
    const boxX = 48;
    const boxY = 30;
    const maxBoxW = 110;
    const maxBoxH = 132;
    const ratio = Math.min(maxBoxW / badgeImg.naturalWidth, maxBoxH / badgeImg.naturalHeight);
    const drawW = badgeImg.naturalWidth * ratio;
    const drawH = badgeImg.naturalHeight * ratio;
    const drawX = boxX + (maxBoxW - drawW) / 2;
    const drawY = boxY + (maxBoxH - drawH) / 2;

    ctx.drawImage(badgeImg, drawX, drawY, drawW, drawH);
  }

  // School & receipt title
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('I.E.P. ELIAB', 186, 74);

  ctx.fillStyle = '#BAE6FD';
  ctx.font = '600 17px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('COLEGIO CRISTIANO · CONTROL DE PAGOS', 186, 104);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('BOLETA DE PAGO', 186, 144);

  // Receipt number pill-free block on right
  ctx.textAlign = 'right';
  ctx.fillStyle = '#BAE6FD';
  ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('COMPROBANTE N°', width - 52, 68);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(receiptNumber, width - 52, 100);
  ctx.textAlign = 'left';

  // Data rows
  let y = headerHeight + 36;
  const leftX = 52;
  const rightX = width - 52;

  rows.forEach((row, index) => {
    if (index > 0) {
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(leftX, y - 14);
      ctx.lineTo(rightX, y - 14);
      ctx.stroke();
    }

    ctx.fillStyle = '#64748B';
    ctx.font = '600 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(row.label, leftX, y + 18);

    ctx.textAlign = 'right';
    ctx.fillStyle = row.danger ? '#B91C1C' : row.highlight ? '#003B82' : '#0F172A';
    ctx.font = row.highlight
      ? '700 18px "JetBrains Mono", monospace'
      : '600 18px "Plus Jakarta Sans", system-ui, sans-serif';

    const maxTextWidth = 480;
    let displayValue = row.value;
    while (ctx.measureText(displayValue).width > maxTextWidth && displayValue.length > 4) {
      displayValue = `${displayValue.slice(0, -2)}…`;
    }
    ctx.fillText(displayValue, rightX, y + 18);
    ctx.textAlign = 'left';

    y += rowHeight;
  });

  // Total Paid highlight box
  const boxY = y + 14;
  drawRoundedRect(ctx, leftX, boxY, rightX - leftX, amountBoxHeight - 16, 14);
  ctx.fillStyle = annulled ? '#FEF2F2' : '#F1F7FC';
  ctx.fill();
  ctx.strokeStyle = annulled ? '#FECACA' : '#0093B2';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = annulled ? '#991B1B' : '#003B82';
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(annulled ? 'MONTO ANULADO' : 'MONTO PAGADO', leftX + 26, boxY + 56);

  ctx.textAlign = 'right';
  ctx.fillStyle = annulled ? '#B91C1C' : '#003B82';
  ctx.font = '700 36px "JetBrains Mono", monospace';
  ctx.fillText(formatSoles(payment.amount), rightX - 26, boxY + 60);
  ctx.textAlign = 'left';

  // Footer note
  const footerY = boxY + amountBoxHeight + 12;
  ctx.fillStyle = '#64748B';
  ctx.font = '500 14px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    'Documento emitido por Control de Pagos · I.E.P. ELIAB. Conserva esta boleta como constancia.',
    leftX,
    footerY + 14
  );

  return canvas.toDataURL('image/png');
}

export async function downloadReceiptPng(payload: ReceiptPayload): Promise<void> {
  const dataUrl = await generateReceiptPngDataUrl(payload);
  const receiptNumber = formatReceiptNumber(payload.payment);
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `boleta-eliab-${receiptNumber.toLowerCase()}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
