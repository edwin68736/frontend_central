/** Fechas y mensaje de la bandeja de vencimientos. Todo en días calendario de Lima. */

export const limaDay = (date: Date = new Date()) => date.toLocaleDateString('en-CA', { timeZone: 'America/Lima' })

export function addDays(day: string, offset: number): string {
  return new Date(Date.parse(day) + offset * 86_400_000).toISOString().slice(0, 10)
}

/** Días de `today` a `day`: negativo si ya pasó. */
export const daysBetween = (today: string, day: string) => Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000)

/** "2027-01-05" → "05/01/2027" */
export const formatDay = (day: string) => day.split('-').reverse().join('/')

export type ExpiryRange = 'overdue' | 'today' | '3' | '7' | '30'

export const RANGES: { key: ExpiryRange; label: string }[] = [
  { key: 'today', label: 'Vence hoy' },
  { key: '3', label: 'En 3 días' },
  { key: '7', label: 'En 7 días' },
  { key: '30', label: 'En 30 días' },
  { key: 'overdue', label: 'Vencidas (últimos 30 días)' },
]

export function rangeDates(range: ExpiryRange, today: string): { from: string; to: string } {
  if (range === 'overdue') return { from: addDays(today, -30), to: addDays(today, -1) }
  return { from: today, to: range === 'today' ? today : addDays(today, Number(range)) }
}

export function reminderText(c: { contact: string; company: string; plan: string; day: string; today: string; channel: string }): string {
  const brand = c.channel.trim().toLowerCase() === 'zcontable' ? 'ZContable' : 'Tukifac'
  const verb = c.day < c.today ? 'venció' : 'vence'
  const when = c.day === c.today ? 'hoy' : `el ${formatDay(c.day)}`
  const plan = c.plan ? `Tu plan ${c.plan}` : 'Tu plan'
  return `Hola ${c.contact || c.company}, te escribimos de ${brand}. ${plan} de ${c.company} ${verb} ${when}. ¿Deseas renovarlo?`
}
