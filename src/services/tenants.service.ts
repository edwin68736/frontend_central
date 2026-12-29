import { api } from './api'
import type { SaasSubscription } from './subscriptions.service'
import type { PaginatedResponse } from './pagination'

export interface TenantProfileInput {
  seller: string
  channel: string
  contact_name: string
  contact_phone: string
  /** AAAA-MM-DD */
  start_date: string
  /** '' | paid | free_1 | free_3 | free_6 */
  entry_type: string
  churn_date: string
  churn_reason: string
  form_received: boolean
  deposit_received: boolean
  whatsapp_group: boolean
  printer_delivered: boolean
  printer_model: string
  /** '' (pendiente) | scheduled | done | no_show */
  training_status: string
  /** AAAA-MM-DDTHH:MM, hora de Lima. */
  training_at: string
  trainer: string
  recording_sent: boolean
  /** '' | nrus | rer | mype | general */
  tax_regime: string
  /** '' | demo | sunat | pse */
  certificate: string
  jungle_zone: boolean
}

export interface TenantNote {
  id: number
  note: string
  next_contact: string
  /** Vencimiento avisado (AAAA-MM-DD), si la nota es un aviso. */
  notice_for: string
  author_email: string
  created_at: string
}

export interface TenantProfileOptions {
  sellers: string[]
  channels: string[]
}

export interface ReportCount {
  /** '' = sin dato */
  label: string
  count: number
}

export interface TenantReport {
  total_new: number
  total_churn: number
  months: { month: string; new: number; churn: number }[]
  new_by_seller: ReportCount[]
  new_by_channel: ReportCount[]
  churn_reasons: ReportCount[]
}

/** Columnas que el servidor sabe ordenar (lista blanca del backend). */
export type TenantSortKey = 'name' | 'ruc' | 'status' | 'created_at' | 'plan' | 'cycle' | 'end_date' | 'seller' | 'channel' | 'training'

export interface TenantListParams {
  q?: string
  status?: string
  region_id?: string
  provincia_id?: string
  /**
   * Filtro por fecha de activación (YYYY-MM-DD, inclusive): es `created_at` del tenant — al
   * registrarse, la empresa se suscribe a un plan obligatoriamente el mismo día, así que
   * created_at hace de "fecha de activación" sin necesidad de mirar la suscripción.
   */
  created_from?: string
  created_to?: string
  /** Filtros sobre la suscripción vigente. */
  plan_id?: number
  billed_months?: number
  end_from?: string
  end_to?: string
  rubro?: string
  sunat_env?: 'production' | 'demo' | ''
  /** '1' = solo empresas sin celular. */
  no_phone?: '1' | ''
  /** Filtros de la ficha comercial. */
  seller?: string
  channel?: string
  /** Altas con algún paso pendiente. */
  onboarding?: '' | 'any' | 'form' | 'training' | 'emission'
  /** Estado de capacitación. */
  training?: string
  sort?: TenantSortKey
  dir?: 'asc' | 'desc'
  page?: number
  per_page?: number
}

export interface Tenant {
  id: number
  name: string
  slug: string
  root_domain?: string
  tenant_host?: string
  tenant_url?: string
  email: string
  phone: string
  ruc: string
  address: string
  ubigeo: string
  /** Nombre del plan guardado en el tenant (texto). Para identificarlo use `plan_id`. */
  plan: string
  /**
   * Plan resuelto contra el catálogo SaaS, priorizando la suscripción vigente (fuente de
   * verdad). 0 o ausente = el plan guardado no existe en el catálogo (dato heredado).
   */
  plan_id?: number
  plan_name?: string
  status: string
  rubro?: string
  /** general | nrus — régimen tributario del contribuyente (Nuevo RUS no emite facturas) */
  taxpayer_regime?: 'general' | 'nrus'
  db_name: string
  admin_email: string
  sunat_env_mode?: string
  billing_enabled?: boolean
  /** Suscripción vigente; solo viene en el listado. */
  subscription?: SaasSubscription
  /** Ficha comercial; solo viene en el listado y si ya se guardó. */
  profile?: TenantProfileInput
  /** Último aviso de vencimiento registrado; solo viene en el listado. */
  last_notice?: TenantNote
  /** La central registra al menos un comprobante electrónico; solo viene en el listado. */
  has_emitted?: boolean
  created_at: string
  updated_at: string
}

export interface TenantModule {
  id: number
  tenant_id: number
  module_key: string
  enabled: boolean
  /** 'plan' = heredado del plan (se recalcula al reconciliar) | 'manual' = cortesía del superadmin. */
  source?: 'plan' | 'manual'
}

export interface CreateTenantInput {
  name: string
  email: string
  phone: string
  ruc: string
  plan: string
  slug: string
  address?: string
  ubigeo?: string
  admin_email: string
  admin_password: string
  /** general | gastronomico */
  rubro?: 'general' | 'gastronomico'
  /** general | nrus — régimen tributario del contribuyente */
  taxpayer_regime?: 'general' | 'nrus'
  /** Duración en meses de la suscripción al crear la empresa (0 = no crear suscripción). Por defecto 1. */
  subscription_months?: number
  /** Meses de cortesía (gratis) sumados a la vigencia: solo con 12 meses, máximo 6. No se cobran. */
  subscription_bonus_months?: number
  /** YYYY-MM-DD opcional: la suscripción/primer cobro arranca esta fecha en vez de hoy (debe ser
   * hoy o futura). Útil cuando se registra la empresa hoy pero recién va a operar/pagar más
   * adelante. Vacío = arranca hoy, como siempre. */
  start_date?: string
  // Sin campo de descuento: el cobro inicial lo calcula el backend a partir del ciclo
  // configurado en el plan para `subscription_months` (ver saas.PlanCycleDiscount) — ya no se
  // recibe del formulario, para que el descuento de una empresa nueva nunca dependa de lo que
  // el admin escriba a mano.
}

export interface UpdateTenantInput {
  name: string
  email: string
  phone: string
  ruc: string
  plan: string
  status: string
  address?: string
  ubigeo?: string
  /** general | nrus — régimen tributario del contribuyente */
  taxpayer_regime?: 'general' | 'nrus'
}

/**
 * Emoji cosmético por módulo para el panel central. NO es un catálogo de módulos (la lista real
 * viene del backend `/superadmin/saas-modules`); es solo decoración con fallback para keys nuevas.
 */
const MODULE_EMOJI: Record<string, string> = {
  sales: '🛒', purchases: '🚚', inventory: '📦', cashbank: '🏦', contacts: '📋',
  products: '🏷️', billing: '🧾', restaurant: '🍽️', ecommerce: '🛍️', hotel: '🏨',
  clinic: '⚕️', transport: '🚛', manufacturing: '🏭', memberships: '💳', hr: '👥',
  accounting: '📒', bi: '📊', fixedassets: '📚', documents: '📁', support: '🎫',
}

export function moduleEmoji(key: string): string {
  return MODULE_EMOJI[key] ?? '🧩'
}

export interface TenantConectadoFacturador {
  id: number
  name: string
  slug: string
  ruc: string
  sunat_connected_at: string | null
  en_lycet: boolean
  ambiente_lycet?: string
  send_mode?: string
  provider?: string
  conexion_tipo: 'SUNAT' | 'PSE'
  connection_status?: string
  pse_configured?: boolean
  enabled?: boolean
}

export interface SunatConfigResponse {
  sunat_enabled: boolean
  sunat_env_mode: string
  tax_rate: number
  igv_regime: string
  tax_benefit_zone: boolean
  ruc?: string
  business_name?: string
  send_mode?: 'sunat_direct' | 'pse' | string
  pse_provider?: string
  fiscal_provider?: string
  connection_type?: 'bearer' | 'basic_auth' | 'custom' | string
  connection_status?: string
  fiscal_last_sync_at?: string | null
  sunat_connected?: boolean
  pse_base_url_configured?: boolean
  pse_token_configured?: boolean
  sol_configured?: boolean
  certificate_configured?: boolean
  /** Usuario SOL registrado en facturador (no incluye clave). */
  sunat_sol_user?: string
  /** Usuario PSE registrado en facturador. */
  pse_user?: string
  /** Nombre del archivo PEM de certificado en facturador, ej. 20123456789-cert.pem */
  certificate_file?: string
  /** Nombre del logo en facturador, ej. 20123456789-logo.png */
  logo_file?: string
  logo_configured?: boolean
  pse_base_url?: string
  gre_client_configured?: boolean
  gre_client_id?: string
}

export const tenantsService = {
  async list(params: TenantListParams = {}): Promise<PaginatedResponse<Tenant>> {
    // Todo parámetro con valor viaja: los vacíos, 0 y undefined se omiten.
    const searchParams = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) {
      if (value) searchParams.set(key, String(value))
    }
    const { data } = await api.get<PaginatedResponse<Tenant>>(`/superadmin/tenants?${searchParams}`)
    return {
      data: data.data ?? [],
      page: data.page ?? 1,
      per_page: data.per_page ?? 25,
      total: data.total ?? 0,
      total_pages: data.total_pages ?? 0,
    }
  },

  async getReport(from: string, to: string): Promise<TenantReport> {
    const { data } = await api.get<TenantReport>(`/superadmin/tenants/report?from=${from}&to=${to}`)
    return data
  },

  async getProfileOptions(): Promise<TenantProfileOptions> {
    const { data } = await api.get<TenantProfileOptions>('/superadmin/tenants/profile-options')
    return { sellers: data.sellers ?? [], channels: data.channels ?? [] }
  },

  async getProfile(id: number): Promise<{ profile: TenantProfileInput; notes: TenantNote[] }> {
    const { data } = await api.get<{ profile: TenantProfileInput; notes: TenantNote[] }>(`/superadmin/tenants/${id}/profile`)
    return { profile: data.profile, notes: data.notes ?? [] }
  },

  /** Reemplaza la ficha completa: lo que no se envíe queda vacío (parcial solo en una empresa recién creada). */
  async saveProfile(id: number, input: Partial<TenantProfileInput>): Promise<void> {
    await api.put(`/superadmin/tenants/${id}/profile`, input)
  },

  async addNote(id: number, note: string, nextContact: string, noticeFor = ''): Promise<TenantNote> {
    const { data } = await api.post<{ note: TenantNote }>(`/superadmin/tenants/${id}/notes`, { note, next_contact: nextContact, notice_for: noticeFor })
    return data.note
  },

  async get(id: number): Promise<{ data: Tenant; modules: TenantModule[] }> {
    const { data } = await api.get<{ data: Tenant; modules: TenantModule[] }>(`/superadmin/tenants/${id}`)
    return data
  },

  /**
   * Crea la empresa y devuelve, además, el cobro que quedó emitido, para poder registrar el
   * pago en el mismo paso sin una consulta extra.
   */
  async create(input: CreateTenantInput): Promise<{ tenant: Tenant; billingCycleId: number | null }> {
    const { data } = await api.post<{ data: Tenant; billing_cycle?: { id: number } | null }>(
      '/superadmin/tenants',
      input,
    )
    return { tenant: data.data, billingCycleId: data.billing_cycle?.id ?? null }
  },

  async update(id: number, input: UpdateTenantInput): Promise<void> {
    await api.put(`/superadmin/tenants/${id}`, input)
  },

  async setStatus(id: number, status: string): Promise<void> {
    await api.patch(`/superadmin/tenants/${id}/status`, { status })
  },

  /** Acceso maestro al ERP web del tenant (solo superadmin). */
  async masterAccess(id: number): Promise<{ tenant_url: string; code?: string; token?: string }> {
    const { data } = await api.post<{ tenant_url: string; code?: string; token?: string }>(
      `/superadmin/tenants/${id}/master-access`,
    )
    return data
  },

  /** Insumos y recetas de Tukichef. available=false: la BD de la empresa aún no está migrada. */
  async getRestaurantRecipes(id: number): Promise<{ enabled: boolean; available: boolean }> {
    const { data } = await api.get<{ data: { enabled: boolean; available: boolean } }>(
      `/superadmin/tenants/${id}/restaurant-recipes`,
    )
    return data.data
  },

  async setRestaurantRecipes(id: number, enabled: boolean): Promise<void> {
    await api.put(`/superadmin/tenants/${id}/restaurant-recipes`, { enabled })
  },

  /** Vista previa (24 h) del aviso semanal de comprobantes aceptados para una empresa. */
  async getWeeklyNoticePreview(id: number): Promise<{ enabled: boolean; until: string | null }> {
    const { data } = await api.get<{ data: { enabled: boolean; until: string | null } }>(
      `/superadmin/tenants/${id}/weekly-notice-preview`,
    )
    return data.data
  },

  async setWeeklyNoticePreview(id: number, enabled: boolean): Promise<{ enabled: boolean; until: string | null }> {
    const { data } = await api.put<{ data: { enabled: boolean; until: string | null } }>(
      `/superadmin/tenants/${id}/weekly-notice-preview`,
      { enabled },
    )
    return data.data
  },

  async getModules(id: number): Promise<TenantModule[]> {
    const { data } = await api.get<{ data: TenantModule[] }>(`/superadmin/tenants/${id}/modules`)
    return data.data ?? []
  },

  async setModule(tenantId: number, module_key: string, enabled: boolean): Promise<void> {
    await api.post(`/superadmin/tenants/${tenantId}/modules`, { module_key, enabled })
  },

  /** Elimina por completo tenant, BD MySQL y archivos locales (no toca Lycet/SUNAT). */
  async destroyComplete(
    id: number,
    body: { operations_key: string; confirm_slug: string },
  ): Promise<{
    success: boolean
    message: string
    result: {
      tenant_id: number
      slug: string
      db_name: string
      db_dropped: boolean
      central_purged: boolean
      paths_removed: string[]
      file_errors?: string[]
    }
  }> {
    const { data } = await api.post(`/superadmin/tenants/${id}/destroy-complete`, body)
    return data
  },

  /** Empresas registradas en facturador (SUNAT + PSE). */
  async getSunatConfig(tenantId: number): Promise<SunatConfigResponse> {
    const { data } = await api.get<SunatConfigResponse>(`/superadmin/tenants/${tenantId}/sunat-config`)
    return data
  },

  async updateSunatConfig(tenantId: number, body: SunatConfigUpdate): Promise<void> {
    await api.put(`/superadmin/tenants/${tenantId}/sunat-config`, body)
  },

  async testFiscalConnection(tenantId: number) {
    const { data } = await api.post(`/superadmin/tenants/${tenantId}/fiscal-test-connection`)
    return data
  },

  async setSunatEnv(tenantId: number, sunat_env_mode: 'demo' | 'production'): Promise<void> {
    await api.patch(`/superadmin/tenants/${tenantId}/sunat-env`, { sunat_env_mode })
  },

  async syncFacturador(
    tenantId: number,
    body?: {
      certificate_base64?: string
      private_key_base64?: string
      pfx_base64?: string
      certificate_password?: string
      logo_base64?: string
      sol_user?: string
      sol_pass?: string
    }
  ): Promise<{ success: boolean; message?: string }> {
    const { data } = await api.post<{ success: boolean; message?: string }>(
      `/superadmin/tenants/${tenantId}/sync-facturador`,
      body ?? {}
    )
    return data
  },

  /** Empresas registradas en facturador (SUNAT + PSE). */
  async listConectadosFacturador(): Promise<TenantConectadoFacturador[]> {
    const { data } = await api.get<{ data: TenantConectadoFacturador[] }>(
      '/superadmin/tenants/conectados-facturador'
    )
    return data.data ?? []
  },

  /** Habilita/deshabilita en el facturador (Lycet) la empresa por RUC (campo enabled). */
  async setFacturadorEnabled(ruc: string, enabled: boolean): Promise<void> {
    await api.patch('/superadmin/tenants/facturador-enabled', { ruc, enabled })
  },
}

export interface SunatConfigUpdate {
  sunat_enabled: boolean
  sunat_sol_user?: string
  sunat_sol_pass?: string
  certificate?: string
  sunat_env_mode?: string
  tax_rate?: number
  igv_regime?: string
  tax_benefit_zone?: boolean
  send_mode?: 'sunat_direct' | 'pse' | string
  pse_provider?: string
  fiscal_provider?: string
  connection_type?: 'bearer' | 'basic_auth' | 'custom' | string
  pse_base_url?: string
  pse_token?: string
  pse_user?: string
  pse_password?: string
  gre_client_id?: string
  gre_client_secret?: string
}
