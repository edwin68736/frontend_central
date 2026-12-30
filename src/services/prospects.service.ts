import { api } from './api'
import type { CreateTenantInput, Tenant } from './tenants.service'
import type { PaginatedResponse } from './pagination'

export type ProspectRubro = 'general' | 'gastronomico'
export type ProspectPayment = 'pending' | 'received' | 'deposit' | 'free'
export type ProspectForm = 'pending' | 'received' | 'no_response'
export type ProspectStatus = 'pending' | 'activating' | 'activated' | 'discarded'

export interface ProspectInput {
  /** AAAA-MM-DD */
  registered_on: string
  seller_name: string
  business_name: string
  /** RUC o DNI, opcional. */
  document: string
  phone: string
  rubro: ProspectRubro
  /** 0 = sin definir. */
  plan_id: number
  /** 0 = sin definir. */
  months: number
  notes: string
  payment_status: ProspectPayment
  deposit_amount: number
  form_status: ProspectForm
}

export interface Prospect extends ProspectInput {
  id: number
  plan_name: string
  status: ProspectStatus
  discard_reason: string
  tenant_id: number | null
  activated_at: string | null
  activated_by: string
}

/** Lo que realmente tiene la empresa creada (puede diferir de lo captado). */
export interface ActivatedTenant {
  tenant_id: number
  name: string
  slug: string
  rubro: string
  plan_name: string
  months?: number
  bonus_months?: number
}

export interface ProspectRow {
  prospect: Prospect
  activated_tenant?: ActivatedTenant
}

export type ProspectCounts = Record<'pending' | 'activated' | 'discarded', number>

export interface ProspectList extends PaginatedResponse<ProspectRow> {
  counts: ProspectCounts
}

export interface ProspectOptions {
  sellers: string[]
  plans: { id: number; name: string }[]
}

export interface ProspectDuplicate {
  kind: 'prospect' | 'tenant'
  name: string
}

export interface ActivateProspectInput {
  tenant: CreateTenantInput
  channel: string
  contact_name: string
  contact_phone: string
}

export const prospectsService = {
  async list(params: { status?: string; q?: string; seller?: string; page?: number; per_page?: number }) {
    const { data } = await api.get<ProspectList>('/superadmin/prospects', { params })
    return data
  },
  async options() {
    const { data } = await api.get<ProspectOptions>('/superadmin/prospects/options')
    return data
  },
  async duplicates(document: string, phone: string, excludeId?: number) {
    const { data } = await api.get<{ data: ProspectDuplicate[] }>('/superadmin/prospects/duplicates', {
      params: { document, phone, exclude_id: excludeId },
    })
    return data.data
  },
  async create(input: ProspectInput) {
    await api.post('/superadmin/prospects', input)
  },
  async update(id: number, input: ProspectInput) {
    await api.put(`/superadmin/prospects/${id}`, input)
  },
  async discard(id: number, reason: string) {
    await api.post(`/superadmin/prospects/${id}/discard`, { reason })
  },
  async restore(id: number) {
    await api.post(`/superadmin/prospects/${id}/restore`)
  },
  /** Crea la empresa del prospecto; la respuesta es la misma que la del alta directa. */
  async activate(id: number, input: ActivateProspectInput) {
    const { data } = await api.post<{ data: Tenant; billing_cycle?: { id: number } | null }>(
      `/superadmin/prospects/${id}/activate`,
      input,
      // Crear la base de la empresa puede tardar más que una petición normal.
      { timeout: 120_000 },
    )
    return { tenant: data.data, billingCycleId: data.billing_cycle?.id }
  },
}
