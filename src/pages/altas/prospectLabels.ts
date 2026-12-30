import type { ProspectForm, ProspectPayment } from '@/services/prospects.service'

export const RUBRO_LABELS: Record<string, string> = { general: 'General', gastronomico: 'Restaurante' }

export const CYCLE_LABELS: Record<number, string> = { 1: 'Mensual', 3: 'Trimestral', 6: 'Semestral', 12: 'Anual' }

export const cycleName = (months?: number, bonus?: number) => {
  if (!months) return '—'
  const base = CYCLE_LABELS[months] ?? `${months} meses`
  return bonus ? `${base} + ${bonus} gratis` : base
}

export const PAYMENT_LABELS: Record<ProspectPayment, string> = {
  pending: 'Pendiente',
  received: 'Recibido',
  deposit: 'Adelanto',
  free: 'Gratis',
}

export const FORM_LABELS: Record<ProspectForm, string> = {
  pending: 'Pendiente',
  received: 'Recibido',
  no_response: 'Sin respuesta',
}

export const PAYMENT_COLORS: Record<ProspectPayment, string> = {
  pending: 'bg-amber-50 text-amber-700',
  received: 'bg-emerald-50 text-emerald-700',
  deposit: 'bg-blue-50 text-blue-700',
  free: 'bg-violet-50 text-violet-700',
}

export const FORM_COLORS: Record<ProspectForm, string> = {
  pending: 'bg-amber-50 text-amber-700',
  received: 'bg-emerald-50 text-emerald-700',
  no_response: 'bg-red-50 text-red-700',
}
