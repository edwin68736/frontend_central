import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TenantProfileModal } from './TenantProfileModal'
import { tenantsService, type Tenant, type TenantProfileInput } from '@/services/tenants.service'

let permissions: string[] = []

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ hasPermission: (p: string) => permissions.includes(p) }),
}))

vi.mock('@/services/tenants.service', () => ({
  tenantsService: { getProfile: vi.fn(), saveProfile: vi.fn(), addNote: vi.fn() },
}))

const tenant = { id: 1, name: 'ACME' } as Tenant
const open = () =>
  render(<TenantProfileModal tenant={tenant} options={{ sellers: [], channels: [] }} onClose={() => {}} onSaved={() => {}} />)

describe('ficha de empresa', () => {
  beforeEach(() => {
    vi.mocked(tenantsService.getProfile).mockResolvedValue({ profile: { seller: 'Ana' } as TenantProfileInput, notes: [] })
  })

  it('con solo lectura no deja guardar ni anotar', async () => {
    permissions = ['empresas.view']
    open()
    expect(await screen.findByDisplayValue('Ana')).toBeDisabled()
    expect(screen.queryByText('Guardar ficha')).not.toBeInTheDocument()
    expect(screen.queryByText('Agregar nota')).not.toBeInTheDocument()
  })

  it('con permiso de edición muestra ambos botones', async () => {
    permissions = ['empresas.view', 'empresas.update']
    open()
    expect(await screen.findByDisplayValue('Ana')).toBeEnabled()
    expect(screen.getByText('Guardar ficha')).toBeInTheDocument()
    expect(screen.getByText('Agregar nota')).toBeInTheDocument()
  })

  it('si la ficha no carga no muestra un formulario vacío que la pise', async () => {
    permissions = ['empresas.update']
    vi.mocked(tenantsService.getProfile).mockRejectedValue(new Error('x'))
    open()
    expect(await screen.findByText(/No se pudo cargar la ficha/)).toBeInTheDocument()
    expect(screen.queryByText('Guardar ficha')).not.toBeInTheDocument()
  })
})
