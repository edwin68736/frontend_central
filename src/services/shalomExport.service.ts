import { api } from './api'

const base = '/superadmin/equipos/shalom-export'

export interface ShalomRow {
  order_id: number
  order_number: number
  customer_name: string
  recipient_name: string
  recipient_doc: string
  phone: string
  origin: string
  destination: string
  /** No es un envío de Shalom por agencia (otro transportista, oficina…): nunca se exporta. */
  excluded: string
  /** Datos que faltan o no coinciden con las listas de Shalom. */
  problems: string[]
  /** El envío ya salió o ya tiene guía: solo se exporta si se marca. */
  sent: string
}

export interface ShalomPreview {
  rows: ShalomRow[]
  packages: { name: string; weight: number }[]
  declarations: string[]
  max_rows: number
}

export interface ShalomExportRow {
  order_id: number
  package: string
  quantity: number
  declaration: string
  include_sent: boolean
}

export const shalomExport = {
  preview: (orderIds: number[]) =>
    api.post<{ data: ShalomPreview }>(`${base}/preview`, { order_ids: orderIds }).then((r) => r.data.data),
  download: async (rows: ShalomExportRow[]): Promise<{ blob: Blob; filename: string }> => {
    try {
      const r = await api.post<Blob>(base, { rows }, { responseType: 'blob' })
      const match = /filename="([^"]+)"/.exec(String(r.headers['content-disposition'] ?? ''))
      return { blob: r.data, filename: match?.[1] ?? `Shalom-masivo-${new Date().toLocaleDateString('en-CA')}.xlsx` }
    } catch (e) {
      // Con responseType «blob» el error JSON del servidor también llega como blob.
      const data = (e as { response?: { data?: unknown } }).response?.data
      if (data instanceof Blob) {
        const body = await data.text().then((t) => JSON.parse(t) as { error?: string }).catch(() => null)
        if (body?.error) throw new Error(body.error)
      }
      throw e
    }
  },
}
