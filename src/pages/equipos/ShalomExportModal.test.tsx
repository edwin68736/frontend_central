import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ShalomExportModal from './ShalomExportModal'
import type { ShalomRow } from '@/services/shalomExport.service'

const preview = vi.fn()
const download = vi.fn()
vi.mock('@/services/shalomExport.service', () => ({
  shalomExport: { preview: (ids: number[]) => preview(ids), download: (rows: unknown) => download(rows) },
}))

const row = (n: number, patch: Partial<ShalomRow> = {}): ShalomRow => ({
  order_id: n, order_number: n, customer_name: `Cliente ${n}`, recipient_name: `Cliente ${n}`, recipient_doc: '12345678',
  phone: '987654321', origin: 'ZAMACOLA', destination: 'JAEN', excluded: '', problems: [], sent: '', ...patch,
})

describe('ShalomExportModal', () => {
  beforeEach(() => {
    preview.mockReset().mockResolvedValue({
      rows: [
        row(1),
        row(2, { problems: ['Falta el celular del cliente'], phone: '' }),
        row(3, { excluded: 'Va por OLVA, no por Shalom' }),
        row(4, { sent: 'Ya tiene guía 109-ABCD' }),
      ],
      packages: [{ name: 'SOBRE', weight: 0 }, { name: 'PAQUETE S', weight: 2 }],
      declarations: ['DOCUMENTOS (USO PERSONAL)'],
      max_rows: 498,
    })
    download.mockReset().mockResolvedValue({ blob: new Blob(['x']), filename: 'Shalom.xlsx' })
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    HTMLAnchorElement.prototype.click = vi.fn()
  })

  it('avisa qué pedido no se exporta y por qué, y exige el tamaño', async () => {
    const user = userEvent.setup()
    render(<ShalomExportModal ids={[1, 2, 3, 4]} onClose={() => {}} />)

    const item = async (n: number) => within(await screen.findByRole('listitem', { name: `Pedido ${n}` }))
    expect((await item(2)).getByText('Falta el celular del cliente')).toBeInTheDocument()
    expect((await item(3)).getByText('No se exporta: Va por OLVA, no por Shalom')).toBeInTheDocument()
    expect(screen.getByText(/3 de 4 pedido\(s\) no entrarán/)).toBeInTheDocument()

    const button = screen.getByRole('button', { name: /Descargar Excel \(1\)/ })
    expect(button).toBeDisabled()
    await user.selectOptions(screen.getByLabelText('Tamaño del pedido 1'), 'PAQUETE S')
    expect(button).toBeEnabled()
    await user.click(button)
    expect(download).toHaveBeenCalledWith([{ order_id: 1, package: 'PAQUETE S', quantity: 1, declaration: '', include_sent: false }])
  })

  it('incluye un envío ya registrado solo si se marca, y aplica el tamaño a todos', async () => {
    const user = userEvent.setup()
    render(<ShalomExportModal ids={[1, 2, 3, 4]} onClose={() => {}} />)

    await user.click(await screen.findByRole('checkbox', { name: /Ya tiene guía 109-ABCD/ }))
    await user.selectOptions(screen.getByLabelText('Tamaño para todos'), 'SOBRE')
    await user.click(screen.getByRole('button', { name: /Descargar Excel \(2\)/ }))
    expect(download).toHaveBeenCalledWith([
      { order_id: 1, package: 'SOBRE', quantity: 1, declaration: '', include_sent: false },
      { order_id: 4, package: 'SOBRE', quantity: 1, declaration: '', include_sent: true },
    ])
  })
})
