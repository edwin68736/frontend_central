import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ConfirmProvider } from './ConfirmProvider'
import OrderEditor from './OrderEditor'

const carrier = (id: number, name: string, origin: number) => ({
  id, code: name.toLowerCase(), name, agency_count: 2, is_default: id === 1, default_origin_agency_id: origin, guide_format: '',
})
const agency = (id: number, name: string) => ({ id, name, department: '', province: '', district: '', address: '' })

vi.mock('@/services/equipos.service', () => ({
  equiposService: {
    listProducts: () => Promise.resolve({ products: [] }),
    listCombos: () => Promise.resolve([]),
    listCarriers: () => Promise.resolve([carrier(1, 'SHALOM', 11), carrier(2, 'OLVA', 22)]),
    listAgencies: (id: number) => Promise.resolve(id === 1 ? [agency(10, 'JAEN'), agency(11, 'ZAMACOLA')] : [agency(21, 'LINCE'), agency(22, 'SURCO')]),
  },
}))
vi.mock('@/services/equiposOrders.service', async (original) => ({
  ...(await original<typeof import('@/services/equiposOrders.service')>()),
  equiposOrders: { listPlans: () => Promise.resolve([]), listCustomers: () => Promise.resolve([]) },
}))

describe('OrderEditor · agencia de origen', () => {
  it('sale la de por defecto, se puede cambiar y sigue al transportista', async () => {
    const user = userEvent.setup()
    render(<ConfirmProvider><OrderEditor open onClose={() => {}} onSaved={() => {}} /></ConfirmProvider>)
    const origin = () => screen.getByRole('button', { name: 'Agencia de origen' })

    await screen.findByText('ZAMACOLA')
    expect(origin()).toHaveTextContent('ZAMACOLA')

    await user.click(origin())
    await user.click(screen.getByRole('button', { name: 'JAEN' }))
    expect(origin()).toHaveTextContent('JAEN')

    await user.click(screen.getByRole('button', { name: /^SHALOM/ }))
    await user.click(screen.getByRole('button', { name: 'OLVA' }))
    await screen.findByText('SURCO')
    expect(origin()).toHaveTextContent('SURCO')
  })
})
