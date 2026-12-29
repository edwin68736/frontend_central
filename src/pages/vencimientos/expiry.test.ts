import { describe, expect, it } from 'vitest'
import { daysBetween, rangeDates, reminderText } from './expiry'

describe('bandeja de vencimientos', () => {
  it('arma los rangos cruzando el cambio de año', () => {
    expect(rangeDates('today', '2026-12-29')).toEqual({ from: '2026-12-29', to: '2026-12-29' })
    expect(rangeDates('7', '2026-12-29')).toEqual({ from: '2026-12-29', to: '2027-01-05' })
    expect(rangeDates('overdue', '2027-01-01')).toEqual({ from: '2026-12-02', to: '2026-12-31' })
    expect(daysBetween('2026-12-29', '2027-01-05')).toBe(7)
  })

  it('redacta según si ya venció, vence hoy o más adelante', () => {
    const base = { contact: '', company: 'ACME', plan: 'PREMIUM', today: '2026-12-29', channel: '' }
    expect(reminderText({ ...base, day: '2026-12-29' })).toContain('PREMIUM de ACME vence hoy')
    expect(reminderText({ ...base, day: '2026-12-20' })).toContain('venció el 20/12/2026')
    expect(reminderText({ ...base, day: '2027-01-05', contact: 'Ana', channel: 'ZContable' }))
      .toMatch(/^Hola Ana, te escribimos de ZContable\..*vence el 05\/01\/2027/)
  })
})
