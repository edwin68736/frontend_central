import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { prospectsService, type ProspectRow } from '@/services/prospects.service'
import AltasPage from './AltasPage'

const permissions = new Set<string>()

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'admin' }, hasPermission: (p: string) => permissions.has(p) }),
}))
vi.mock('@/services/prospects.service', () => ({
  prospectsService: { list: vi.fn(), options: vi.fn(), duplicates: vi.fn(), create: vi.fn() },
}))

const row: ProspectRow = {
  prospect: {
    id: 1, registered_on: '2026-12-30', seller_name: 'Vendedor Uno', business_name: 'Demo SAC', document: '', phone: '900000123',
    rubro: 'gastronomico', plan_id: 3, plan_name: 'PREMIUM', months: 6, notes: 'Pide ticketera', payment_status: 'deposit',
    deposit_amount: 30, form_status: 'no_response', status: 'pending', discard_reason: '', tenant_id: null,
    activated_at: null, activated_by: '',
  },
}

beforeEach(() => {
  permissions.clear()
  vi.mocked(prospectsService.list).mockResolvedValue({
    data: [row], counts: { pending: 1, activated: 0, discarded: 0 }, page: 1, per_page: 50, total: 1, total_pages: 1,
  })
  vi.mocked(prospectsService.options).mockResolvedValue({ sellers: ['Vendedor Uno'], plans: [{ id: 3, name: 'PREMIUM' }] })
  vi.mocked(prospectsService.duplicates).mockResolvedValue([])
  vi.mocked(prospectsService.create).mockResolvedValue(undefined)
})

const renderPage = () => render(<MemoryRouter><AltasPage /></MemoryRouter>)

describe('Altas: prospectos', () => {
  it('muestra lo captado y solo las acciones permitidas', async () => {
    permissions.add('prospectos.view')
    renderPage()
    expect(await screen.findByText('Demo SAC')).toBeInTheDocument()
    for (const text of ['Datos para activación', 'Conformidad', 'Adelanto S/ 30.00', 'Sin respuesta', 'Semestral', 'Restaurante']) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
    expect(screen.queryByRole('button', { name: 'Activar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nuevo prospecto/ })).not.toBeInTheDocument()
  })

  it('registra un prospecto y deja el vendedor al servidor', async () => {
    for (const p of ['prospectos.view', 'prospectos.manage', 'prospectos.activate', 'empresas.view']) permissions.add(p)
    renderPage()
    await screen.findByText('Demo SAC')
    expect(screen.getByRole('button', { name: 'Activar' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Nuevo prospecto/ }))
    expect(screen.getByLabelText('Pedido (vendedor)')).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Empresa / razón social *'), 'Sol EIRL')
    await userEvent.type(screen.getByLabelText('Contacto (celular) *'), '987274794')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(prospectsService.create).toHaveBeenCalledWith(
      expect.objectContaining({ business_name: 'Sol EIRL', phone: '987274794', seller_name: '', rubro: 'general', payment_status: 'pending', form_status: 'pending' }),
    ))
  })
})
