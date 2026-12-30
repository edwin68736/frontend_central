import { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { useLocation, useNavigate, Link } from 'react-router-dom'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import {
  Plus, Search, RefreshCw, Edit, Power, Layers, ChevronDown, Shield, SearchCheck, Trash2, AlertTriangle, LogIn, Loader2,
  Upload, FileSpreadsheet, ArrowUp, ArrowDown, ArrowUpDown, NotebookPen, Building2, CreditCard, KeyRound, Users, Send, FileKey,
} from 'lucide-react'
import {
  tenantsService,
  Tenant,
  TenantModule,
  CreateTenantInput,
  UpdateTenantInput,
  moduleEmoji,
  type SunatConfigResponse,
  type SunatConfigUpdate,
  type TenantConectadoFacturador,
  type TenantListParams,
  type TenantSortKey,
  type TenantProfileOptions,
} from '@/services/tenants.service'
import { consultaService } from '@/services/consulta.service'
import { plansService, type SaasPlan, type SaasModule } from '@/services/plans.service'
import { paymentsService } from '@/services/payments.service'
import { saasSettingsService, type PaymentMethodConfig } from '@/services/saasSettings.service'
import { type SaasSubscription } from '@/services/subscriptions.service'
import { getRootDomain, resolveTenantUrl, buildMasterAccessUrl } from '@/utils/tenantUrl'
import { fileToBase64Binary, fileToBase64Text } from '@/utils/fileBase64'
import { exportTableToExcel, type ExportColumn } from '@/utils/exportExcel'
import { cycleLabelWithBonus } from '@/utils/billingCycle'
import { ubigeoService } from '@/services/ubigeo.service'
import { UbigeoSelects, ubigeoToIds } from '@/components/UbigeoSelects'
import { Card, CardHeader, CardBody } from '@/components/ui/Card'
import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import ActionMenu from '@/components/ui/ActionMenu'
import Spinner from '@/components/ui/Spinner'
import PaginationBar from '@/components/ui/PaginationBar'
import type { PerPageOption } from '@/services/pagination'
import { TenantProfileModal } from './TenantProfileModal'
import { prospectsService, type Prospect } from '@/services/prospects.service'
import { cycleName, FORM_LABELS, PAYMENT_LABELS, RUBRO_LABELS } from '@/pages/altas/prospectLabels'
import { CERTIFICATE_LABELS, DEFAULT_CHANNELS, ENTRY_TYPE_LABELS, TAX_REGIME_LABELS, TRAINING_LABELS } from './entryTypes'
import { RecipesToggle } from './RecipesToggle'
import { WeeklyNoticePreviewToggle } from './WeeklyNoticePreviewToggle'

/* ─── helpers ─────────────────────────────────────────────── */
// 'inactive' (apagado a mano por un admin, botón Activar/Desactivar de esta página) y
// 'suspended' (motor de facturación: mora, ChargeReconnectionFee lo usa) son estados
// DISTINTOS — no deben compartir la palabra "Suspendido" en pantalla, se confundían entre sí.
const statusVariant = (s: string) =>
  s === 'active' ? 'green' : s === 'suspended' ? 'red' : s === 'inactive' ? 'gray' : 'yellow'
const statusLabel = (s: string) =>
  s === 'active' ? 'Activo' : s === 'suspended' ? 'Suspendido' : s === 'inactive' ? 'Inactivo' : s

/** "2026-09-02T..." → "02 sep 2026". Vacío/inválido → '—'. */
const formatDateOnly = (iso?: string | null) => {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' })
}

/** Columnas de la tabla; las que traen `sort` se ordenan al hacer clic en el encabezado. */
const COLUMNS: { label: string; sort?: TenantSortKey }[] = [
  { label: 'Empresa', sort: 'name' },
  { label: 'Vencimiento', sort: 'end_date' },
  { label: 'Rubro' },
  { label: 'Contacto' },
  { label: 'RUC', sort: 'ruc' },
  { label: 'Vendedor', sort: 'seller' },
  { label: 'Canal', sort: 'channel' },
  { label: 'Plan', sort: 'plan' },
  { label: 'Ciclo', sort: 'cycle' },
  { label: 'Activación', sort: 'created_at' },
  { label: 'Suscripción' },
  { label: 'Modo SUNAT' },
  { label: 'Facturador' },
  { label: 'Estado', sort: 'status' },
  { label: 'Acciones' },
]

/** Dirección del primer clic (la misma que usa el backend cuando no se indica `dir`). */
const NATURAL_DIR: Record<TenantSortKey, 'asc' | 'desc'> = {
  name: 'asc', ruc: 'asc', seller: 'asc', channel: 'asc', training: 'asc', status: 'asc', plan: 'asc', end_date: 'asc', created_at: 'desc', cycle: 'desc',
}

const CYCLE_OPTIONS = [1, 3, 6, 12]

const EMPTY_CREATE_FICHA = { seller: '', channel: '', contact_name: '', contact_phone: '' }

/** Día calendario de Lima (YYYY-MM-DD) con un desplazamiento en días. */
const limaDay = (offset = 0) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Lima' })

/** Fecha de vencimiento y cuánto falta (o hace cuánto venció). */
function ExpiryCell({ sub }: { sub?: SaasSubscription }) {
  if (!sub) return <span className="text-slate-400 text-xs">—</span>
  const end = new Date(sub.end_date)
  const endDay = end.toLocaleDateString('en-CA', { timeZone: 'America/Lima' })
  const days = Math.round((Date.parse(endDay) - Date.parse(limaDay())) / 86_400_000)
  const plural = Math.abs(days) === 1 ? 'día' : 'días'
  return (
    <div className="whitespace-nowrap">
      <div className="text-slate-600">
        {end.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'America/Lima' })}
      </div>
      <div className={`text-xs ${days < 0 ? 'text-red-600' : days <= 7 ? 'text-amber-600' : 'text-slate-400'}`}>
        {days === 0 ? 'Vence hoy' : days > 0 ? `en ${days} ${plural}` : `venció hace ${-days} ${plural}`}
      </div>
    </div>
  )
}

const subscriptionStatusVariant = (status?: string, daysOverdue?: number) => {
  if (daysOverdue && daysOverdue > 0) return 'red'
  switch (status) {
    case 'active': return 'green'
    case 'grace_period': return 'yellow'
    case 'overdue': return 'red'
    case 'suspended': return 'red'
    default: return 'gray'
  }
}

function SubscriptionStatusCell({ sub }: { sub?: SaasSubscription }) {
  if (!sub) {
    return <span className="text-slate-400 text-xs">—</span>
  }
  const label = sub.status_label || sub.status
  const isOverdue = (sub.days_overdue ?? 0) > 0
  const moraDays = isOverdue ? ` (${sub.days_overdue}d mora)` : ''
  return (
    <div className="flex flex-col gap-1">
      <Badge variant={subscriptionStatusVariant(sub.status, sub.days_overdue)}>
        {label}
      </Badge>
      {moraDays && (
        <span className="text-xs text-red-600 font-medium">{moraDays}</span>
      )}
      {(sub.days_in_grace ?? 0) > 0 && (
        <span className="text-xs text-amber-600">
          ({sub.days_in_grace}d gracia)
        </span>
      )}
    </div>
  )
}

const filterClass =
  'px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white'

/** Fuerza minúsculas y solo caracteres válidos para subdominio (a-z, 0-9). */
function normalizeSlugInput(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '')
}

const isProduction = (mode?: string) =>
  (mode ?? '').toLowerCase() === 'production'

function normalizeSunatEnvMode(mode?: string): 'demo' | 'production' {
  return isProduction(mode) ? 'production' : 'demo'
}

function SunatEnvCell({ tenant, onUpdated }: { tenant: Tenant; onUpdated: () => void }) {
  const [updating, setUpdating] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const mode = normalizeSunatEnvMode(tenant.sunat_env_mode)
  const prod = mode === 'production'

  const switchToProduction = async () => {
    setUpdating(true)
    setShowConfirm(false)
    try {
      await tenantsService.setSunatEnv(tenant.id, 'production')
      toast.success('Ambiente cambiado a Producción')
      onUpdated()
    } catch (e: unknown) {
      const errMsg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(errMsg ?? 'Error al cambiar modo')
    } finally {
      setUpdating(false)
    }
  }

  if (!tenant.billing_enabled) {
    return <span className="text-slate-400 text-xs">—</span>
  }
  if (!tenant.sunat_env_mode || tenant.sunat_env_mode === '') {
    return <span className="text-slate-400 text-xs">—</span>
  }

  return (
    <>
      <div className="flex items-center gap-2">
        <span className={`text-xs font-medium ${prod ? 'text-emerald-600' : 'text-amber-600'}`}>
          {prod ? 'Producción' : 'Pruebas'}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={prod}
          aria-label={prod ? 'Ambiente producción (bloqueado)' : 'Pasar a producción'}
          disabled={updating || prod}
          onClick={() => setShowConfirm(true)}
          title={prod ? 'En producción no se puede volver a pruebas' : 'Pasar a producción'}
          className={`relative inline-flex rounded-full transition-colors flex-shrink-0 ${
            prod ? 'bg-emerald-600 cursor-not-allowed opacity-90' : 'bg-amber-400 hover:bg-amber-500'
          } disabled:opacity-60`}
          style={{ height: '20px', width: '36px' }}
        >
          <span
            className={`absolute top-0.5 bg-white rounded-full shadow transition-transform ${
              prod ? 'translate-x-[17px]' : 'translate-x-0.5'
            }`}
            style={{ width: '16px', height: '16px' }}
          />
        </button>
      </div>
      <Modal
        open={showConfirm}
        onClose={() => !updating && setShowConfirm(false)}
        title="Pasar a Producción SUNAT"
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900">
            <AlertTriangle className="shrink-0 mt-0.5" size={18} />
            <p>
              Los comprobantes se enviarán al <strong>SUNAT real</strong> de <strong>{tenant.name}</strong>.
              Este cambio es <strong>irreversible</strong>: no podrá volver a pruebas desde el panel.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowConfirm(false)}
              disabled={updating}
              className="px-4 py-2 border border-slate-200 rounded-lg text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={switchToProduction}
              disabled={updating}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium disabled:opacity-50"
            >
              {updating ? 'Cambiando...' : 'Sí, pasar a Producción'}
            </button>
          </div>
        </div>
      </Modal>
    </>
  )
}


/* ─── schemas ─────────────────────────────────────────────── */
const createSchema = z.object({
  name: z.string().min(2, 'Mínimo 2 caracteres'),
  slug: z
    .string()
    .transform((s) => s.toLowerCase().trim())
    .pipe(
      z
        .string()
        .min(2, 'Mínimo 2 caracteres')
        .max(63, 'Máximo 63 caracteres')
        .regex(/^[a-z0-9]+$/, 'Solo letras minúsculas y números, sin guiones ni espacios')
    ),
  email: z.string().email('Email inválido'),
  phone: z.string().optional(),
  ruc: z.string().optional(),
  plan: z.string().min(1, 'Seleccione un plan'),
  rubro: z.enum(['general', 'gastronomico']),
  taxpayer_regime: z.enum(['general', 'nrus']),
  admin_email: z.string().email('Email inválido'),
  admin_password: z.string().min(6, 'Mínimo 6 caracteres'),
  // Obligatorios: si quedan vacíos, el backend caía en un default "Arequipa" pensado solo para
  // tenants de prueba — terminaba impreso como domicilio fiscal real en el comprobante de
  // empresas de otras regiones. El departamento/provincia/distrito (createUbigeo, fuera de este
  // schema porque UbigeoSelects no es un input de react-hook-form) se valida aparte en
  // onCreateSubmit.
  address: z.string().min(1, 'La dirección es obligatoria'),
  ubigeo: z.string().optional(),
  // Toda empresa nace con suscripción (las gratuitas, con el plan gratis). Restringido a los
  // mismos 4 ciclos fijos del plan (1/3/6/12 meses, ver saas.FixedPlanCycleMonths) — son los
  // únicos que pueden traer descuento configurado; fuera de estos no hay nada que aplicar.
  subscription_months: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]).optional(),
  // Meses de cortesía: solo se ofrecen con la suscripción de 12 meses (el backend lo vuelve a validar).
  subscription_bonus_months: z.number().int().min(0).max(6).optional(),
  // Vacío = arranca hoy (default de siempre). Si se elige, no puede ser una fecha pasada — el
  // backend vuelve a validar esto igual, nunca confiar solo en el frontend.
  start_date: z
    .string()
    .optional()
    .refine((v) => {
      if (!v) return true
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      return new Date(`${v}T00:00:00`) >= today
    }, 'No puede ser una fecha pasada'),
  // Sin campos de descuento: el backend lo calcula solo desde el ciclo configurado en el plan
  // para `subscription_months` (ver createChargePreview, que muestra ese mismo cálculo).
})

const editSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().optional(),
  ruc: z.string().optional(),
  // Abierto como en createSchema: el catálogo de planes lo define el superadmin en /plans,
  // no puede estar clavado a trial/basic/pro.
  plan: z.string().min(1, 'Seleccione un plan'),
  status: z.enum(['active', 'inactive', 'trial']),
  taxpayer_regime: z.enum(['general', 'nrus']),
  address: z.string().optional(),
  ubigeo: z.string().optional(),
})

/**
 * Valor que debe quedar seleccionado en el `<select>` de plan para un tenant.
 *
 * Se resuelve contra el catálogo (primero por `plan_id`, que viene de la suscripción
 * vigente; si no, por nombre sin distinguir mayúsculas) y se devuelve el nombre canónico
 * del plan. Si no hay coincidencia devuelve '' para que el select quede vacío en lugar de
 * caer al primer option: antes eso mostraba "Trial" y al guardar pisaba el plan real.
 */
function resolveTenantPlanValue(t: Tenant, plans: SaasPlan[]): string {
  if (t.plan_id) {
    const byId = plans.find(p => p.id === t.plan_id)
    if (byId) return byId.name
  }
  const raw = String(t.plan_name ?? t.plan ?? '').trim().toLowerCase()
  if (!raw) return ''
  return plans.find(p => p.name.trim().toLowerCase() === raw)?.name ?? ''
}

type CreateForm = z.infer<typeof createSchema>

/** Meses de cortesía que se sugieren al elegir la suscripción de 12 meses. */
const DEFAULT_BONUS_MONTHS_12 = 2
type EditForm = z.infer<typeof editSchema>

/* ─── component ────────────────────────────────────────────── */
export default function TenantsPage() {
  const { hasPermission } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [tenants, setTenants] = useState<Tenant[]>([])
  const [loading, setLoading] = useState(true)
  /** Valor tal cual lo tipea el usuario; controla el input, no dispara fetch directamente. */
  const [searchInput, setSearchInput] = useState('')
  /** Valor debounced (300ms): es el que usa fetchTenants. Antes cada tecla disparaba un fetch,
   * y tipear rápido llegaba a chocar con el rate limit global del backend (300 req/min por IP,
   * compartido con el resto de la API) — "demasiadas solicitudes, intente de nuevo en un
   * momento". */
  const [search, setSearch] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 300)
    return () => clearTimeout(t)
  }, [searchInput])
  const [statusFilter, setStatusFilter] = useState('')
  const [regionFilter, setRegionFilter] = useState('')
  const [provinciaFilter, setProvinciaFilter] = useState('')
  /**
   * Filtro por fecha de activación (YYYY-MM-DD): es created_at del tenant — al registrarse, la
   * empresa se suscribe a un plan obligatoriamente el mismo día, así que created_at hace de
   * "fecha de activación" sin necesidad de mirar la suscripción.
   */
  const [createdFromFilter, setCreatedFromFilter] = useState('')
  const [createdToFilter, setCreatedToFilter] = useState('')
  const [exportingExcel, setExportingExcel] = useState(false)
  const [planFilter, setPlanFilter] = useState(0)
  const [cycleFilter, setCycleFilter] = useState(0)
  const [rubroFilter, setRubroFilter] = useState('')
  const [envFilter, setEnvFilter] = useState<'' | 'production' | 'demo'>('')
  const [endFromFilter, setEndFromFilter] = useState('')
  const [endToFilter, setEndToFilter] = useState('')
  const [noPhoneFilter, setNoPhoneFilter] = useState(false)
  const [sellerFilter, setSellerFilter] = useState('')
  const [channelFilter, setChannelFilter] = useState('')
  const [trainingFilter, setTrainingFilter] = useState('')
  const [profileTenant, setProfileTenant] = useState<Tenant | null>(null)
  const [profileOptions, setProfileOptions] = useState<TenantProfileOptions>({ sellers: [], channels: [] })
  const fetchProfileOptions = useCallback(() => {
    tenantsService.getProfileOptions().then(setProfileOptions).catch(() => {})
  }, [])
  useEffect(() => { fetchProfileOptions() }, [fetchProfileOptions])
  const [sort, setSort] = useState<TenantSortKey>('created_at')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const sortBy = (key: TenantSortKey) => {
    setSortDir(key === sort ? (sortDir === 'asc' ? 'desc' : 'asc') : NATURAL_DIR[key])
    setSort(key)
  }
  const [regionesFilter, setRegionesFilter] = useState<{ id: string; nombre: string }[]>([])
  const [provinciasFilter, setProvinciasFilter] = useState<{ id: string; nombre: string }[]>([])

  // Modals
  const [showCreate, setShowCreate] = useState(false)
  // Datos comerciales del alta: van a la ficha, no al registro de la empresa.
  const [createFicha, setCreateFicha] = useState(EMPTY_CREATE_FICHA)
  const [editTenant, setEditTenant] = useState<Tenant | null>(null)
  const [destroyTenant, setDestroyTenant] = useState<Tenant | null>(null)
  const [destroyOpsKey, setDestroyOpsKey] = useState('')
  const [destroyConfirmSlug, setDestroyConfirmSlug] = useState('')
  const [destroying, setDestroying] = useState(false)
  const [moduleTenant, setModuleTenant] = useState<{ tenant: Tenant; modules: TenantModule[] } | null>(null)
  const [loadingModules, setLoadingModules] = useState(false)
  const [sunatTenant, setSunatTenant] = useState<{ tenant: Tenant; config: SunatConfigResponse } | null>(null)
  const [loadingSunat, setLoadingSunat] = useState(false)
  const [savingSunat, setSavingSunat] = useState(false)
  const [sunatForm, setSunatForm] = useState<SunatConfigUpdate & { sunat_sol_pass?: string }>({ sunat_enabled: false })
  const [psePasswordInput, setPsePasswordInput] = useState('')
  const [greClientSecretInput, setGreClientSecretInput] = useState('')
  const [testingConnection, setTestingConnection] = useState(false)
  const [masterAccessTenant, setMasterAccessTenant] = useState<Tenant | null>(null)
  const [masterAccessLoading, setMasterAccessLoading] = useState(false)

  const sendMode = (cfg?: { send_mode?: string }) => cfg?.send_mode ?? 'sunat_direct'
  const [syncCertBase64, setSyncCertBase64] = useState<string>('')
  const [syncPrivateKeyBase64, setSyncPrivateKeyBase64] = useState<string>('')
  const [syncPfxBase64, setSyncPfxBase64] = useState<string>('')
  const [certPasswordInput, setCertPasswordInput] = useState('')
  const [certInputMode, setCertInputMode] = useState<'pfx' | 'pem'>('pfx')
  const [syncLogoBase64, setSyncLogoBase64] = useState<string>('')
  const [consultandoRuc, setConsultandoRuc] = useState<'create' | 'edit' | null>(null)
  const [saasPlans, setSaasPlans] = useState<SaasPlan[]>([])
  const [moduleCatalog, setModuleCatalog] = useState<SaasModule[]>([])
  /** ¿El plan del tenant en edición existe en el catálogo? Si no, se pide elegir uno. */
  const editPlanMatched = Boolean(editTenant && resolveTenantPlanValue(editTenant, saasPlans))
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState<PerPageOption>(25)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  // Estado "enabled" de cada empresa en el facturador (Lycet), indexado por RUC.
  const [facturadorByRuc, setFacturadorByRuc] = useState<Record<string, TenantConectadoFacturador>>({})
  const [togglingRuc, setTogglingRuc] = useState<string | null>(null)

  const fetchFacturadorEmpresas = useCallback(async () => {
    try {
      const data = await tenantsService.listConectadosFacturador()
      const map: Record<string, TenantConectadoFacturador> = {}
      for (const e of data) {
        if (e.ruc) map[e.ruc.trim()] = e
      }
      setFacturadorByRuc(map)
    } catch {
      setFacturadorByRuc({})
    }
  }, [])

  useEffect(() => {
    fetchFacturadorEmpresas()
  }, [fetchFacturadorEmpresas])

  const handleToggleFacturador = async (t: Tenant) => {
    const ruc = (t.ruc || '').trim()
    if (ruc.length !== 11) {
      toast.error('El tenant no tiene RUC válido.')
      return
    }
    const entry = facturadorByRuc[ruc]
    if (!entry) {
      toast.error('Empresa no registrada en el facturador. Usa "SUNAT" → Sincronizar primero.')
      return
    }
    const currentlyEnabled = entry.enabled !== false
    const next = !currentlyEnabled
    if (!next && !window.confirm(`¿Deshabilitar la empresa ${ruc} en el facturador? Dejará de poder emitir comprobantes.`)) {
      return
    }
    setTogglingRuc(ruc)
    try {
      await tenantsService.setFacturadorEnabled(ruc, next)
      setFacturadorByRuc((prev) => ({ ...prev, [ruc]: { ...prev[ruc], enabled: next } }))
      toast.success(next ? 'Empresa habilitada en el facturador' : 'Empresa deshabilitada en el facturador')
    } catch (e) {
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(msg || 'No se pudo cambiar el estado en el facturador.')
    } finally {
      setTogglingRuc(null)
    }
  }

  /** Filtros y orden activos: los usan por igual la tabla y la exportación. */
  const listParams = useMemo<TenantListParams>(
    () => ({
      q: search,
      status: statusFilter,
      region_id: regionFilter,
      provincia_id: provinciaFilter,
      created_from: createdFromFilter,
      created_to: createdToFilter,
      plan_id: planFilter || undefined,
      billed_months: cycleFilter || undefined,
      rubro: rubroFilter,
      sunat_env: envFilter,
      end_from: endFromFilter,
      end_to: endToFilter,
      no_phone: noPhoneFilter ? '1' : '',
      seller: sellerFilter,
      channel: channelFilter,
      training: trainingFilter,
      sort,
      dir: sortDir,
    }),
    [search, statusFilter, regionFilter, provinciaFilter, createdFromFilter, createdToFilter, planFilter,
      cycleFilter, rubroFilter, envFilter, endFromFilter, endToFilter, noPhoneFilter, sellerFilter, channelFilter,
      trainingFilter, sort, sortDir],
  )

  const fetchTenants = useCallback(async () => {
    setLoading(true)
    try {
      const res = await tenantsService.list({ ...listParams, page, per_page: perPage })
      setTenants(res.data)
      setTotal(res.total)
      setTotalPages(res.total_pages)
    } catch {
      toast.error('Error cargando empresas')
    } finally {
      setLoading(false)
    }
  }, [listParams, page, perPage])

  useEffect(() => {
    setPage(1)
  }, [listParams, perPage])

  useEffect(() => {
    fetchTenants()
  }, [fetchTenants])

  /**
   * Exporta TODAS las empresas que matchean los filtros activos (no solo la página visible):
   * pagina el mismo endpoint con per_page=100 hasta agotar total_pages, en el mismo orden;
   * cada fila ya trae su suscripción vigente.
   */
  const exportExcel = async () => {
    setExportingExcel(true)
    try {
      const allTenants: Tenant[] = []
      const perPageExport = 100
      let p = 1
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const res = await tenantsService.list({ ...listParams, page: p, per_page: perPageExport })
        allTenants.push(...res.data)
        if (res.data.length === 0 || p >= res.total_pages) break
        p += 1
      }
      if (allTenants.length === 0) {
        toast.error('No hay empresas para exportar con estos filtros')
        return
      }
      const columns: ExportColumn<Tenant>[] = [
        { key: 'name', label: 'Empresa' },
        { key: 'slug', label: 'Slug' },
        { key: 'rubro', label: 'Rubro', format: (v) => (v === 'gastronomico' ? 'Gastronómico' : 'General') },
        { key: 'email', label: 'Email' },
        { key: 'ruc', label: 'RUC' },
        { key: 'phone', label: 'Celular' },
        { key: 'address', label: 'Vendedor', format: (_v, row) => row.profile?.seller ?? '' },
        { key: 'ubigeo', label: 'Canal', format: (_v, row) => row.profile?.channel ?? '' },
        { key: 'root_domain', label: 'Contacto', format: (_v, row) => row.profile?.contact_name ?? '' },
        { key: 'tenant_host', label: 'Celular de contacto', format: (_v, row) => row.profile?.contact_phone ?? '' },
        { key: 'tenant_url', label: 'Inicio real', format: (_v, row) => row.profile?.start_date ?? '' },
        { key: 'admin_email', label: 'Cómo entró', format: (_v, row) => (row.profile?.entry_type ? ENTRY_TYPE_LABELS[row.profile.entry_type] : '') },
        { key: 'updated_at', label: 'Motivo de baja', format: (_v, row) => row.profile?.churn_reason ?? '' },
        { key: 'region_id', label: 'Régimen', format: (_v, row) => (row.profile?.tax_regime ? TAX_REGIME_LABELS[row.profile.tax_regime] : '') },
        { key: 'provincia_id', label: 'Certificado', format: (_v, row) => (row.profile?.certificate ? CERTIFICATE_LABELS[row.profile.certificate] : '') },
        { key: 'distrito_id', label: 'Región selva', format: (_v, row) => (row.profile?.jungle_zone ? 'Sí' : '') },
        { key: 'trial_ends_at', label: 'Capacitación', format: (_v, row) => TRAINING_LABELS[row.profile?.training_status ?? ''] },
        { key: 'deleted_at', label: 'Fecha de capacitación', format: (_v, row) => row.profile?.training_at?.replace('T', ' ') ?? '' },
        { key: 'plan_name', label: 'Plan', format: (v, row) => (v as string) || row.plan || '' },
        { key: 'id', label: 'Ciclo', format: (_v, row) => cycleLabelWithBonus(row.subscription?.billed_months, row.subscription?.bonus_months) },
        { key: 'db_name', label: 'Vencimiento', format: (_v, row) => (row.subscription ? formatDateOnly(row.subscription.end_date) : '') },
        { key: 'billing_enabled', label: 'Suscripción', format: (_v, row) => row.subscription?.status_label ?? '' },
        { key: 'sunat_env_mode', label: 'Modo SUNAT', format: (v) => (isProduction(v as string) ? 'Producción' : 'Pruebas') },
        { key: 'status', label: 'Estado', format: (v) => statusLabel(v as string) },
        { key: 'created_at', label: 'Fecha de activación', format: (v) => formatDateOnly(v as string) },
      ]
      await exportTableToExcel(
        'Empresas',
        columns,
        allTenants,
        `empresas-tukifac-${new Date().toISOString().slice(0, 10)}.xlsx`,
      )
      toast.success(`${allTenants.length} empresa(s) exportadas`)
    } catch {
      toast.error('Error al exportar')
    } finally {
      setExportingExcel(false)
    }
  }

  useEffect(() => {
    ubigeoService.getRegiones().then(setRegionesFilter)
  }, [])
  useEffect(() => {
    plansService
      .list()
      .then(plans => setSaasPlans(plans.filter(p => p.active)))
      .catch(() => {})
  }, [])
  // Catálogo dinámico de módulos (fuente única, backend). Reemplaza al antiguo ALL_MODULES.
  useEffect(() => {
    plansService
      .listModules()
      .then(mods => setModuleCatalog(mods.filter(m => m.active)))
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!regionFilter) {
      setProvinciasFilter([])
      setProvinciaFilter('')
      return
    }
    ubigeoService.getProvincias(regionFilter).then(setProvinciasFilter)
  }, [regionFilter])

  // Abrir modal SUNAT si se navegó desde Empresas SUNAT con openSunatId
  const openSunatId = (location.state as { openSunatId?: number })?.openSunatId
  useEffect(() => {
    if (!openSunatId) return
    const tenant = tenants.find((t) => t.id === openSunatId)
    if (tenant) {
      openSunat(tenant)
      navigate('/tenants', { replace: true, state: {} })
      return
    }
    tenantsService
      .get(openSunatId)
      .then(({ data }) => {
        openSunat(data)
        navigate('/tenants', { replace: true, state: {} })
      })
      .catch(() => {})
  }, [openSunatId, tenants])

  /* ── Create form ─────────────── */
  const [createUbigeo, setCreateUbigeo] = useState({ regionId: '', provinciaId: '', distritoId: '' })
  const createForm = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: {
      plan: '',
      subscription_months: 1,
      subscription_bonus_months: 0,
      rubro: 'general',
      taxpayer_regime: 'general',
    },
  })

  // Cobro en el mismo paso del alta. Opcional: apagado, la empresa se crea igual.
  const [payNow, setPayNow] = useState(false)
  const [payAmount, setPayAmount] = useState(0)
  const [payMethod, setPayMethod] = useState('')
  // Métodos de pago tal como los configuró el superadmin (los mismos que ve el tenant al subir
  // su comprobante en su panel, ver PaymentMethodsPanel) — nada de opciones hardcodeadas que
  // puedan no coincidir con lo que realmente está habilitado.
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodConfig[]>([])
  useEffect(() => {
    saasSettingsService
      .get()
      .then(cfg => {
        const enabled = cfg.payment_methods.filter(m => m.enabled)
        setPaymentMethods(enabled)
        setPayMethod(prev => prev || enabled[0]?.key || '')
      })
      .catch(() => {})
  }, [])
  const [payReference, setPayReference] = useState('')
  const [payReceipt, setPayReceipt] = useState<File | null>(null)

  const payReceiptRef = useRef<HTMLInputElement>(null)

  const resetPaymentFields = () => {
    setPayNow(false)
    setPayAmount(0)
    setPayMethod('transfer')
    setPayReference('')
    setPayReceipt(null)
  }

  const createPlanValue = createForm.watch('plan')
  const createMonths = createForm.watch('subscription_months')
  const createBonusRaw = createForm.watch('subscription_bonus_months')
  // Los meses de cortesía solo existen con 12 meses; con otra duración valen 0.
  const createBonus = Number(createMonths) === 12 ? Math.max(0, Number(createBonusRaw) || 0) : 0
  useEffect(() => {
    // Al elegir 12 meses se sugiere +2 de cortesía (política habitual); el admin puede cambiarlo o quitarlo.
    // Con otra duración vuelve a 0.
    createForm.setValue('subscription_bonus_months', Number(createMonths) === 12 ? DEFAULT_BONUS_MONTHS_12 : 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createMonths])
  const createStartDate = createForm.watch('start_date')

  /** Preview de vigencia: mismo cálculo que el backend (inicio + meses), solo para mostrar. */
  const createDatesPreview = useMemo(() => {
    const months = Math.max(1, Number(createMonths) || 1)
    const start = createStartDate ? new Date(`${createStartDate}T00:00:00`) : new Date()
    start.setHours(0, 0, 0, 0)
    const end = new Date(start)
    end.setMonth(end.getMonth() + months + createBonus)
    const fmt = (d: Date) => d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' })
    return { startLabel: fmt(start), endLabel: fmt(end) }
  }, [createMonths, createStartDate, createBonus])

  /**
   * Desglose del cobro inicial. Ya no se calcula a mano: se lee directo del ciclo que el plan
   * tiene configurado para `months` (saasPlans[].cycles, los mismos 4 fijos — 1/3/6/12 — que ya
   * usa el autoservicio del tenant) — es EXACTAMENTE lo que el backend va a cobrar
   * (PlanCycleDiscount), no una aproximación. Si el plan no tiene ese ciclo habilitado, se cobra
   * el precio pleno sin descuento.
   */
  const createChargePreview = useMemo(() => {
    const plan = saasPlans.find(p => p.name.toLowerCase() === (createPlanValue ?? '').toLowerCase())
    const months = Math.max(1, Number(createMonths) || 1)
    const cycle = plan?.cycles.find(c => c.months === months && c.enabled)
    if (plan && cycle) {
      return {
        gross: cycle.gross_amount,
        discount: +(cycle.gross_amount - cycle.net_amount).toFixed(2),
        net: cycle.net_amount,
        discountType: cycle.discount_type,
        discountValue: cycle.discount_value,
        hasConfiguredCycle: true,
      }
    }
    const gross = plan ? +(plan.price * months).toFixed(2) : 0
    return { gross, discount: 0, net: gross, discountType: '' as const, discountValue: 0, hasConfiguredCycle: false }
  }, [saasPlans, createPlanValue, createMonths])
  // El monto de "Registrar el pago ahora" sigue al cobro real del plan+meses elegidos — si el
  // admin cambia la duración (o el plan) con el pago ya marcado, el monto se recalcula solo en
  // vez de quedarse con el de la duración anterior (que el backend rechazaría por no cubrir la
  // deuda). Solo se dispara cuando el cobro CAMBIA, así que si el admin lo edita a mano por
  // alguna razón, no se lo pisa en cada render — solo al cambiar meses/plan de nuevo.
  useEffect(() => {
    if (payNow) setPayAmount(createChargePreview.net)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payNow, createChargePreview.net])

  const createRubroValue = createForm.watch('rubro')

  const createPlanPreview = useMemo(() => {
    const planKey = (createPlanValue ?? '').toLowerCase()
    const matched = saasPlans.find(p => p.name.toLowerCase() === planKey)
    const moduleKeys = new Set(matched?.modules ?? [])
    const restaurantFromRubro = createRubroValue === 'gastronomico'
    if (restaurantFromRubro) moduleKeys.add('restaurant')
    const modules = moduleCatalog.filter(m => moduleKeys.has(m.key))
    const restaurantExtra =
      restaurantFromRubro && matched && !matched.modules.includes('restaurant')
    return { matched, modules, moduleKeys, restaurantExtra }
  }, [saasPlans, moduleCatalog, createPlanValue, createRubroValue])

  /** Prospecto que se está activando desde Altas: usa este mismo formulario. */
  const [activating, setActivating] = useState<Prospect | null>(null)
  const prospectToActivate = (location.state as { activateProspect?: Prospect })?.activateProspect
  useEffect(() => {
    if (!prospectToActivate) return
    const p = prospectToActivate
    createForm.reset({
      name: p.business_name,
      ruc: /^\d{11}$/.test(p.document) ? p.document : '',
      phone: p.phone,
      plan: p.plan_name.toLowerCase(),
      rubro: p.rubro,
      taxpayer_regime: 'general',
      subscription_months: (p.months || 1) as 1 | 3 | 6 | 12,
      subscription_bonus_months: 0,
    })
    setCreateFicha({ ...EMPTY_CREATE_FICHA, seller: p.seller_name, contact_phone: p.phone })
    setActivating(p)
    setShowCreate(true)
    navigate('/tenants', { replace: true, state: {} })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prospectToActivate])

  // Los planes cargan después que el formulario: sin esto el contrato captado queda sin elegir.
  useEffect(() => {
    if (activating?.plan_name && saasPlans.length > 0) createForm.setValue('plan', activating.plan_name.toLowerCase())
  }, [saasPlans, activating, createForm])

  const closeCreate = () => {
    setShowCreate(false)
    if (!activating) return
    // Lo precargado no debe quedar para la siguiente «Nueva empresa».
    setActivating(null)
    createForm.reset({ plan: '', subscription_months: 1, subscription_bonus_months: 0, rubro: 'general', taxpayer_regime: 'general', name: '', ruc: '', phone: '' })
    setCreateFicha(EMPTY_CREATE_FICHA)
    setCreateUbigeo({ regionId: '', provinciaId: '', distritoId: '' })
    resetPaymentFields()
  }

  const canSeeProspects = hasPermission('prospectos.view')
  const [pendingProspects, setPendingProspects] = useState(0)
  useEffect(() => {
    if (!canSeeProspects) return
    prospectsService
      .list({ status: 'pending', per_page: 10 })
      .then((r) => setPendingProspects(r.counts.pending))
      .catch(() => {})
  }, [canSeeProspects])

  const onCreateSubmit = async (data: CreateForm) => {
    // createUbigeo vive fuera de react-hook-form (UbigeoSelects no es un input estándar), así
    // que no lo valida el resolver de Zod — se valida acá antes de enviar. Sin esto, un tenant
    // podía quedar con el default "Arequipa" del backend como domicilio fiscal aunque estuviera
    // en otra región, porque nada obligaba a completar el departamento/provincia/distrito.
    if (!createUbigeo.distritoId) {
      toast.error('Seleccione departamento, provincia y distrito')
      return
    }
    try {
      const months = (() => {
        const m = Number((data as CreateForm & { subscription_months?: number }).subscription_months)
        return Number.isFinite(m) && m >= 1 ? m : 1
      })()
      const tenantInput: CreateTenantInput = {
        ...(data as CreateTenantInput),
        address: data.address ?? '',
        ubigeo: createUbigeo.distritoId || undefined,
        subscription_months: months,
        subscription_bonus_months: months === 12 ? createBonus : 0,
      }
      const { tenant, billingCycleId } = activating
        ? await prospectsService.activate(activating.id, {
            tenant: tenantInput,
            channel: createFicha.channel,
            contact_name: createFicha.contact_name,
            contact_phone: createFicha.contact_phone,
          })
        : await tenantsService.create(tenantInput)
      toast.success(activating ? 'Empresa activada' : 'Empresa creada correctamente')

      // Como el pago, la ficha va después del alta y su fallo no la deshace.
      // Al activar, el servidor ya guardó la ficha.
      if (!activating && Object.values(createFicha).some((v) => v.trim())) {
        try {
          await tenantsService.saveProfile(tenant.id, createFicha)
          fetchProfileOptions()
        } catch {
          toast.error('La empresa se creó, pero no se guardó vendedor/contacto: complétalo en su ficha')
        }
      }

      // El pago es opcional y va DESPUÉS del alta: si falla, la empresa ya quedó creada con su
      // cobro pendiente. Nunca debe impedir dar de alta al cliente.
      if (payNow) {
        try {
          const fd = new FormData()
          fd.append('tenant_id', String(tenant.id))
          fd.append('amount', String(payAmount))
          fd.append('period_months', String(months))
          fd.append('payment_method', payMethod)
          fd.append('notes', payReference ? `Pago del alta · ${payReference}` : 'Pago del alta')
          if (billingCycleId) fd.append('billing_cycle_id', String(billingCycleId))
          if (payReceipt) fd.append('receipt', payReceipt)
          await paymentsService.create(fd)
          toast.success('Pago registrado y aplicado')
        } catch (e: unknown) {
          const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
          toast.error(
            `${msg ?? 'No se pudo registrar el pago'} — la empresa quedó creada con el cobro pendiente`,
          )
        }
      }

      setShowCreate(false)
      createForm.reset()
      resetPaymentFields()
      setCreateFicha(EMPTY_CREATE_FICHA)
      setCreateUbigeo({ regionId: '', provinciaId: '', distritoId: '' })
      if (activating) {
        setActivating(null)
        navigate('/altas')
        return
      }
      fetchTenants()
    } catch (err: unknown) {
      toast.error(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Error al crear'
      )
    }
  }

  /* ── Edit form ───────────────── */
  const editForm = useForm<EditForm>({ resolver: zodResolver(editSchema) })

  // El catálogo se carga async: si el modal de edición se abrió antes de que llegara, la
  // preselección se recalcula aquí en lugar de quedarse vacía.
  useEffect(() => {
    if (!editTenant || saasPlans.length === 0) return
    const value = resolveTenantPlanValue(editTenant, saasPlans)
    if (value) editForm.setValue('plan', value)
  }, [saasPlans, editTenant, editForm])
  const [editUbigeo, setEditUbigeo] = useState({ regionId: '', provinciaId: '', distritoId: '' })

  const openEdit = (t: Tenant) => {
    setEditTenant(t)
    const ids = ubigeoToIds(t.ubigeo ?? '')
    editForm.reset({
      name: t.name,
      email: t.email,
      phone: t.phone,
      ruc: t.ruc,
      plan: resolveTenantPlanValue(t, saasPlans),
      status: t.status as EditForm['status'],
      taxpayer_regime: (t.taxpayer_regime as EditForm['taxpayer_regime']) ?? 'general',
      address: t.address ?? '',
      ubigeo: t.ubigeo ?? '',
    })
    setEditUbigeo({ regionId: ids.regionId, provinciaId: ids.provinciaId, distritoId: ids.distritoId })
  }

  const onEditSubmit = async (data: EditForm) => {
    if (!editTenant) return
    try {
      await tenantsService.update(editTenant.id, {
        ...(data as UpdateTenantInput),
        address: data.address ?? '',
        ubigeo: editUbigeo.distritoId || undefined,
      })
      toast.success('Empresa actualizada')
      setEditTenant(null)
      fetchTenants()
    } catch (err: unknown) {
      toast.error(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Error al actualizar'
      )
    }
  }

  /** Consulta RUC en SUNAT (apiperu.dev) y rellena nombre, dirección y ubigeo. */
  const handleConsultaRucCreate = async () => {
    const ruc = createForm.getValues('ruc')?.trim()
    if (!ruc || ruc.length !== 11) {
      toast.error('Ingrese un RUC de 11 dígitos')
      return
    }
    setConsultandoRuc('create')
    try {
      const res = await consultaService.ruc(ruc)
      if (!res.success || !res.razon_social) {
        toast.error('No se encontró el RUC o el servicio no está disponible')
        return
      }
      createForm.setValue('name', res.razon_social)
      createForm.setValue('address', res.direccion ?? '')
      if (res.ubigeo && res.ubigeo.length >= 6) {
        setCreateUbigeo({
          regionId: res.ubigeo.slice(0, 2),
          provinciaId: res.ubigeo.slice(0, 4),
          distritoId: res.ubigeo,
        })
      }
      toast.success('Datos obtenidos de SUNAT')
    } catch (e) {
      toast.error((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Error al consultar RUC')
    } finally {
      setConsultandoRuc(null)
    }
  }

  const handleConsultaRucEdit = async () => {
    const ruc = editForm.getValues('ruc')?.trim()
    if (!ruc || ruc.length !== 11) {
      toast.error('Ingrese un RUC de 11 dígitos')
      return
    }
    setConsultandoRuc('edit')
    try {
      const res = await consultaService.ruc(ruc)
      if (!res.success || !res.razon_social) {
        toast.error('No se encontró el RUC o el servicio no está disponible')
        return
      }
      editForm.setValue('name', res.razon_social)
      editForm.setValue('address', res.direccion ?? '')
      if (res.ubigeo && res.ubigeo.length >= 6) {
        setEditUbigeo({
          regionId: res.ubigeo.slice(0, 2),
          provinciaId: res.ubigeo.slice(0, 4),
          distritoId: res.ubigeo,
        })
      }
      toast.success('Datos obtenidos de SUNAT')
    } catch (e) {
      toast.error((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Error al consultar RUC')
    } finally {
      setConsultandoRuc(null)
    }
  }

  /* ── Toggle status ───────────── */
  const handleToggle = async (t: Tenant) => {
    const newStatus = t.status === 'active' ? 'inactive' : 'active'
    try {
      await tenantsService.setStatus(t.id, newStatus)
      toast.success(`Empresa ${newStatus === 'active' ? 'activada' : 'desactivada'}`)
      fetchTenants()
    } catch {
      toast.error('Error cambiando estado')
    }
  }

  /* ── Acceso maestro ──────────── */
  const confirmMasterAccess = async () => {
    if (!masterAccessTenant) return
    setMasterAccessLoading(true)
    try {
      const access = await tenantsService.masterAccess(masterAccessTenant.id)
      const url = buildMasterAccessUrl(masterAccessTenant, access)
      window.open(url, '_blank', 'noopener,noreferrer')
      toast.success(`Acceso maestro abierto para ${masterAccessTenant.name}`)
      setMasterAccessTenant(null)
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'response' in err
          ? (err as { response?: { data?: { error?: string } } }).response?.data?.error
          : undefined
      toast.error(msg || 'No se pudo generar el acceso maestro')
    } finally {
      setMasterAccessLoading(false)
    }
  }

  /* ── Modules ─────────────────── */
  const openModules = async (t: Tenant) => {
    setLoadingModules(true)
    try {
      const mods = await tenantsService.getModules(t.id)
      // Completar con todo el catálogo dinámico (los que no existen en BD = disabled).
      const existing = new Map(mods.map(m => [m.module_key, m]))
      const full: TenantModule[] = moduleCatalog.map(m =>
        existing.get(m.key) ?? { id: 0, tenant_id: t.id, module_key: m.key, enabled: false }
      )
      setModuleTenant({ tenant: t, modules: full })
    } catch {
      toast.error('Error cargando módulos')
    } finally {
      setLoadingModules(false)
    }
  }

  const handleToggleModule = async (moduleKey: string, enabled: boolean) => {
    if (!moduleTenant) return
    try {
      await tenantsService.setModule(moduleTenant.tenant.id, moduleKey, enabled)
      setModuleTenant((prev) =>
        prev
          ? {
              ...prev,
              modules: prev.modules.map((m) =>
                m.module_key === moduleKey ? { ...m, enabled } : m
              ),
            }
          : prev
      )
      toast.success(`Módulo ${enabled ? 'activado' : 'desactivado'}`)
    } catch (err: unknown) {
      const errMsg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(errMsg ?? 'Error actualizando módulo')
    }
  }


  const isModuleEnabled = (key: string) =>
    moduleTenant?.modules.some((m) => m.module_key === key && m.enabled) ?? false

  // Origen del módulo habilitado: 'manual' (cortesía) o 'plan'. undefined si no está habilitado.
  const moduleSource = (key: string): 'plan' | 'manual' | undefined => {
    const m = moduleTenant?.modules.find((x) => x.module_key === key && x.enabled)
    return m?.source
  }

  const clearCertUploads = () => {
    setSyncCertBase64('')
    setSyncPrivateKeyBase64('')
    setSyncPfxBase64('')
    setCertPasswordInput('')
  }

  const switchCertInputMode = (mode: 'pfx' | 'pem') => {
    setCertInputMode(mode)
    clearCertUploads()
  }

  /* ── SUNAT / Facturador ───────────────────────────── */
  const openSunat = async (t: Tenant) => {
    setLoadingSunat(true)
    setSyncCertBase64('')
    setSyncPrivateKeyBase64('')
    setSyncPfxBase64('')
    setCertPasswordInput('')
    setSyncLogoBase64('')
    setPsePasswordInput('')
    setGreClientSecretInput('')
    setCertInputMode('pfx')
    clearCertUploads()
    try {
      const config = await tenantsService.getSunatConfig(t.id)
      const mode = sendMode(config)
      setSunatTenant({ tenant: t, config })
      setSunatForm({
        sunat_enabled: config.sunat_enabled,
        sunat_sol_user: config.sunat_sol_user ?? '',
        sunat_env_mode: normalizeSunatEnvMode(config.sunat_env_mode),
        tax_rate: config.tax_rate ?? 18,
        igv_regime: config.igv_regime ?? 'standard',
        tax_benefit_zone: config.tax_benefit_zone ?? false,
        send_mode: mode,
        pse_provider: mode === 'pse' ? (config.pse_provider ?? config.fiscal_provider ?? 'validapse') : undefined,
        fiscal_provider:
          mode === 'pse'
            ? (config.fiscal_provider ?? config.pse_provider ?? 'validapse')
            : 'sunat',
        pse_user: config.pse_user ?? '',
        gre_client_id: config.gre_client_id ?? '',
      })
    } catch {
      toast.error('Error cargando configuración SUNAT')
    } finally {
      setLoadingSunat(false)
    }
  }

  const handleSaveSunat = async () => {
    if (!sunatTenant) return
    setSavingSunat(true)
    try {
      const mode = sunatForm.send_mode ?? 'sunat_direct'
      if (mode === 'pse') {
        const tokenConfigured = !!sunatTenant.config.pse_token_configured
        const provider = sunatForm.fiscal_provider ?? sunatForm.pse_provider ?? 'validapse'
        // "Nuestro PSE" (pse.tukifac.com) autentica solo con el token — no usa un campo de
        // usuario separado (a diferencia de ValidaPSE), así que no lo exigimos acá.
        if (provider !== 'pseapp' && !sunatForm.pse_user?.trim() && !tokenConfigured) {
          toast.error('Ingrese el usuario PSE')
          setSavingSunat(false)
          return
        }
        if (!psePasswordInput.trim() && !tokenConfigured) {
          toast.error('Ingrese la contraseña / token de acceso PSE')
          setSavingSunat(false)
          return
        }
      }
      if (mode === 'sunat_direct') {
        const solConfigured = !!sunatTenant.config.sol_configured
        const certConfigured = !!sunatTenant.config.certificate_configured
        const hasNewPfx = certInputMode === 'pfx' && !!syncPfxBase64
        const hasNewPem = certInputMode === 'pem' && !!(syncCertBase64 || syncPrivateKeyBase64)
        const hasNewCert = hasNewPfx || hasNewPem
        if (!sunatForm.sunat_sol_user?.trim() && !solConfigured && !sunatForm.sunat_sol_pass?.trim()) {
          toast.error('Ingrese usuario SOL (ej. RUCMODDATOS) y clave SOL')
          setSavingSunat(false)
          return
        }
        if (!certConfigured && !hasNewCert && !syncLogoBase64) {
          toast.error(
            certInputMode === 'pfx'
              ? 'Suba el certificado PFX y la contraseña'
              : 'Suba el certificado PEM (archivo único combinado o clave privada + certificado)'
          )
          setSavingSunat(false)
          return
        }
        if (hasNewPfx && !certPasswordInput.trim()) {
          toast.error('Ingrese la contraseña del certificado PFX')
          setSavingSunat(false)
          return
        }
      }
      const isProduction = normalizeSunatEnvMode(sunatForm.sunat_env_mode) === 'production'
      if (isProduction) {
        const apiConfigured = !!sunatTenant.config.gre_client_configured
        if (!sunatForm.gre_client_id?.trim() && !apiConfigured) {
          toast.error('Ingrese Client ID SUNAT API (requerido en producción)')
          setSavingSunat(false)
          return
        }
        if (!greClientSecretInput.trim() && !apiConfigured) {
          toast.error('Ingrese Client Secret SUNAT API (requerido en producción)')
          setSavingSunat(false)
          return
        }
      }
      const needsCertSync =
        mode === 'sunat_direct' &&
        ((certInputMode === 'pfx' && !!syncPfxBase64) ||
          (certInputMode === 'pem' && !!(syncCertBase64 || syncPrivateKeyBase64)))
      if (needsCertSync || syncLogoBase64) {
        const syncBody: {
          certificate_base64?: string
          private_key_base64?: string
          pfx_base64?: string
          certificate_password?: string
          logo_base64?: string
          sol_user?: string
          sol_pass?: string
        } = {
          sol_user: sunatForm.sunat_sol_user,
          sol_pass: sunatForm.sunat_sol_pass,
        }
        if (mode === 'sunat_direct') {
          if (certInputMode === 'pfx' && syncPfxBase64) {
            syncBody.pfx_base64 = syncPfxBase64
            syncBody.certificate_password = certPasswordInput.trim()
          } else if (certInputMode === 'pem') {
            if (syncCertBase64) syncBody.certificate_base64 = syncCertBase64
            if (syncPrivateKeyBase64) syncBody.private_key_base64 = syncPrivateKeyBase64
          }
        }
        if (syncLogoBase64) syncBody.logo_base64 = syncLogoBase64
        await tenantsService.syncFacturador(sunatTenant.tenant.id, syncBody)
      }
      await tenantsService.updateSunatConfig(sunatTenant.tenant.id, {
        sunat_enabled: sunatForm.sunat_enabled,
        sunat_sol_user: sunatForm.sunat_sol_user,
        sunat_sol_pass: sunatForm.sunat_sol_pass?.trim() || undefined,
        sunat_env_mode: normalizeSunatEnvMode(sunatForm.sunat_env_mode),
        tax_rate: sunatForm.tax_rate,
        igv_regime: sunatForm.igv_regime,
        tax_benefit_zone: sunatForm.tax_benefit_zone,
        send_mode: mode,
        fiscal_provider: mode === 'pse' ? (sunatForm.fiscal_provider ?? sunatForm.pse_provider ?? 'validapse') : 'sunat',
        pse_provider:
          mode === 'pse'
            ? (sunatForm.pse_provider ?? sunatForm.fiscal_provider ?? 'validapse')
            : undefined,
        pse_user: sunatForm.pse_user,
        pse_password: psePasswordInput.trim() || undefined,
        ...(isProduction
          ? {
              gre_client_id: sunatForm.gre_client_id?.trim() || undefined,
              gre_client_secret: greClientSecretInput.trim() || undefined,
            }
          : {}),
      })
      toast.success('Configuración fiscal guardada y sincronizada')
      fetchTenants()
      openSunat(sunatTenant.tenant)
    } catch (err: unknown) {
      const errMsg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(errMsg ?? 'Error al guardar')
    } finally {
      setSavingSunat(false)
    }
  }

  const handleTestFiscalConnection = async () => {
    if (!sunatTenant) return
    setTestingConnection(true)
    try {
      const result = await tenantsService.testFiscalConnection(sunatTenant.tenant.id)
      if (result?.success || result?.connection_status === 'connected') {
        toast.success(result?.message ?? 'Conexión fiscal OK')
      } else {
        toast.error(result?.message ?? 'Conexión fiscal fallida')
      }
      const config = await tenantsService.getSunatConfig(sunatTenant.tenant.id)
      setSunatTenant({ tenant: sunatTenant.tenant, config })
    } catch (err: unknown) {
      const errMsg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(errMsg ?? 'Error probando conexión')
    } finally {
      setTestingConnection(false)
    }
  }

  /* ─── render ────────────────────────────────────── */
  return (
    <div className="space-y-6">
      {pendingProspects > 0 && (
        <Link
          to="/altas"
          className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800 hover:bg-amber-100"
        >
          <span>
            Hay <strong>{pendingProspects}</strong> {pendingProspects === 1 ? 'prospecto' : 'prospectos'} por activar.
          </span>
          <span className="font-medium whitespace-nowrap">Ver en Altas →</span>
        </Link>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Empresas</h1>
          <p className="text-slate-500 text-sm mt-1">Gestión de tenants del sistema</p>
        </div>
        <div className="flex items-center gap-2">
          {hasPermission('empresas.create') && (
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition-colors"
            >
              <Plus size={16} />
              Nueva empresa
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardBody className="flex flex-col sm:flex-row sm:flex-wrap gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar por nombre, email, RUC, celular..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="relative">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="appearance-none pl-3 pr-8 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            >
              <option value="">Todos los estados</option>
              <option value="active">Activos</option>
              <option value="suspended">Suspendidos</option>
              <option value="inactive">Inactivos</option>
            </select>
            <ChevronDown size={14} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>
          <div className="relative">
            <select
              value={regionFilter}
              onChange={(e) => { setRegionFilter(e.target.value); setProvinciaFilter('') }}
              className="appearance-none pl-3 pr-8 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white min-w-[140px]"
            >
              <option value="">Todos los deptos.</option>
              {regionesFilter.map((r) => (
                <option key={r.id} value={r.id}>{r.nombre}</option>
              ))}
            </select>
            <ChevronDown size={14} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>
          <div className="relative">
            <select
              value={provinciaFilter}
              onChange={(e) => setProvinciaFilter(e.target.value)}
              className="appearance-none pl-3 pr-8 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white min-w-[140px]"
              disabled={!regionFilter}
            >
              <option value="">Todas las prov.</option>
              {provinciasFilter.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
            <ChevronDown size={14} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-xs text-slate-500 whitespace-nowrap" htmlFor="tenants-created-from">
              Activación
            </label>
            <input
              id="tenants-created-from"
              type="date"
              value={createdFromFilter}
              onChange={(e) => setCreatedFromFilter(e.target.value)}
              max={createdToFilter || undefined}
              className="px-2 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            />
            <span className="text-xs text-slate-400">a</span>
            <input
              type="date"
              value={createdToFilter}
              onChange={(e) => setCreatedToFilter(e.target.value)}
              min={createdFromFilter || undefined}
              className="px-2 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            />
            {(createdFromFilter || createdToFilter) && (
              <button
                type="button"
                onClick={() => { setCreatedFromFilter(''); setCreatedToFilter('') }}
                className="text-xs text-slate-400 hover:text-slate-600 underline"
                title="Quitar filtro de fecha"
              >
                Limpiar
              </button>
            )}
          </div>
          <select aria-label="Plan" value={planFilter} onChange={(e) => setPlanFilter(Number(e.target.value))} className={filterClass}>
            <option value={0}>Todos los planes</option>
            {saasPlans.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <select aria-label="Ciclo" value={cycleFilter} onChange={(e) => setCycleFilter(Number(e.target.value))} className={filterClass}>
            <option value={0}>Todos los ciclos</option>
            {CYCLE_OPTIONS.map((m) => (
              <option key={m} value={m}>{cycleLabelWithBonus(m, 0)}</option>
            ))}
          </select>
          <select aria-label="Rubro" value={rubroFilter} onChange={(e) => setRubroFilter(e.target.value)} className={filterClass}>
            <option value="">Todos los rubros</option>
            <option value="general">General</option>
            <option value="gastronomico">Gastronómico</option>
          </select>
          <select aria-label="Modo SUNAT" value={envFilter} onChange={(e) => setEnvFilter(e.target.value as typeof envFilter)} className={filterClass}>
            <option value="">Todo modo SUNAT</option>
            <option value="production">Producción</option>
            <option value="demo">Pruebas</option>
          </select>
          <select aria-label="Vendedor" value={sellerFilter} onChange={(e) => setSellerFilter(e.target.value)} className={filterClass}>
            <option value="">Todos los vendedores</option>
            {profileOptions.sellers.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select aria-label="Canal" value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)} className={filterClass}>
            <option value="">Todos los canales</option>
            {profileOptions.channels.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select aria-label="Capacitación" value={trainingFilter} onChange={(e) => setTrainingFilter(e.target.value)} className={filterClass}>
            <option value="">Toda capacitación</option>
            <option value="pending">Capacitación pendiente</option>
            <option value="scheduled">Programada</option>
            <option value="done">Realizada</option>
            <option value="no_show">No ingresó</option>
          </select>
          <div className="flex items-center gap-1.5">
            <label className="text-xs text-slate-500 whitespace-nowrap" htmlFor="tenants-end-from">
              Vence
            </label>
            <input id="tenants-end-from" type="date" value={endFromFilter} max={endToFilter || undefined}
              onChange={(e) => setEndFromFilter(e.target.value)} className={filterClass} />
            <span className="text-xs text-slate-400">a</span>
            <input aria-label="Vence hasta" type="date" value={endToFilter} min={endFromFilter || undefined}
              onChange={(e) => setEndToFilter(e.target.value)} className={filterClass} />
          </div>
          <button
            type="button"
            onClick={() => { setEndFromFilter(limaDay()); setEndToFilter(limaDay(7)); setSort('end_date'); setSortDir('asc') }}
            className={`${filterClass} text-slate-600 hover:bg-slate-50`}
          >
            Vence en 7 días
          </button>
          <button
            type="button"
            onClick={() => { setEndFromFilter(''); setEndToFilter(limaDay(-1)); setSort('end_date'); setSortDir('desc') }}
            className={`${filterClass} text-slate-600 hover:bg-slate-50`}
          >
            Vencidas
          </button>
          <label className="flex items-center gap-1.5 text-sm text-slate-600 whitespace-nowrap">
            <input type="checkbox" checked={noPhoneFilter} onChange={(e) => setNoPhoneFilter(e.target.checked)} />
            Sin celular
          </label>
          {(planFilter || cycleFilter || rubroFilter || envFilter || endFromFilter || endToFilter || noPhoneFilter || sellerFilter || channelFilter || trainingFilter) ? (
            <button
              type="button"
              onClick={() => {
                setPlanFilter(0); setCycleFilter(0); setRubroFilter(''); setEnvFilter('')
                setEndFromFilter(''); setEndToFilter(''); setNoPhoneFilter(false); setSellerFilter(''); setChannelFilter(''); setTrainingFilter('')
              }}
              className="text-xs text-slate-400 hover:text-slate-600 underline"
            >
              Limpiar filtros
            </button>
          ) : null}
          <button
            onClick={fetchTenants}
            className="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-lg text-sm text-slate-600 hover:bg-slate-50 transition-colors"
          >
            <RefreshCw size={14} />
            Actualizar
          </button>
          <button
            onClick={() => void exportExcel()}
            disabled={exportingExcel || loading}
            className="flex items-center gap-2 px-3 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
            title="Exportar a Excel las empresas que matchean los filtros actuales"
          >
            {exportingExcel ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
            Exportar Excel
          </button>
        </CardBody>
      </Card>

      {/* Table */}
      <Card>
        <CardHeader>
          <p className="text-sm text-slate-500">
            {loading ? 'Cargando...' : `${total} empresa(s) encontrada(s)`}
          </p>
        </CardHeader>
        {loading ? (
          <CardBody className="flex justify-center py-12">
            <Spinner size={32} />
          </CardBody>
        ) : (
          <>
            {tenants.length === 0 ? (
              <CardBody>
                <p className="text-slate-400 text-sm text-center py-8">No se encontraron empresas</p>
              </CardBody>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
              <thead className="bg-slate-50 border-y border-slate-100">
                <tr>
                  {COLUMNS.map((col) => (
                    <th
                      key={col.label}
                      aria-sort={col.sort === sort ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                      className={`text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide ${
                        col.label === 'Empresa' ? 'sticky left-0 z-10 bg-slate-50' : col.label === 'Acciones' ? 'sticky right-0 bg-slate-50' : ''
                      }`}
                    >
                      {col.sort ? (
                        <button
                          type="button"
                          onClick={() => sortBy(col.sort!)}
                          className="inline-flex items-center gap-1 uppercase tracking-wide hover:text-slate-800"
                        >
                          {col.label}
                          {col.sort !== sort ? (
                            <ArrowUpDown size={12} className="text-slate-300" />
                          ) : sortDir === 'asc' ? (
                            <ArrowUp size={12} />
                          ) : (
                            <ArrowDown size={12} />
                          )}
                        </button>
                      ) : (
                        col.label
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {tenants.map((t) => (
                  <tr key={t.id} className="group hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 sticky left-0 z-10 bg-white group-hover:bg-slate-50">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center font-bold text-sm flex-shrink-0">
                          {t.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-medium text-slate-800">{t.name}</div>
                          <a
                            href={resolveTenantUrl(t)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-xs text-blue-600 hover:text-blue-800 hover:underline"
                            title={resolveTenantUrl(t)}
                          >
                            {t.slug}
                          </a>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <ExpiryCell sub={t.subscription} />
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={t.rubro === 'gastronomico' ? 'blue' : 'gray'}>
                        {t.rubro === 'gastronomico' ? 'Gastronómico' : 'General'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <div>{t.email}</div>
                      {t.phone && <div className="text-xs text-slate-400 whitespace-nowrap">{t.phone}</div>}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{t.ruc || '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{t.profile?.seller || '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{t.profile?.channel || '—'}</td>
                    <td className="px-4 py-3">
                      {/* plan_name viene resuelto de la suscripción vigente; t.plan es el
                          texto suelto y solo sirve de respaldo. */}
                      <Badge variant="blue">{t.plan_name || t.plan}</Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {cycleLabelWithBonus(t.subscription?.billed_months, t.subscription?.bonus_months)}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {formatDateOnly(t.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <SubscriptionStatusCell sub={t.subscription} />
                    </td>
                    <td className="px-4 py-3">
                      <SunatEnvCell tenant={t} onUpdated={() => fetchTenants()} />
                    </td>
                    <td className="px-4 py-3">
                      {(() => {
                        const ruc = (t.ruc || '').trim()
                        const entry = ruc ? facturadorByRuc[ruc] : undefined
                        if (!entry) {
                          return <span className="text-slate-400 text-xs">No registrada</span>
                        }
                        const enabled = entry.enabled !== false
                        return (
                          <button
                            type="button"
                            disabled={togglingRuc === ruc}
                            onClick={() => handleToggleFacturador(t)}
                            title={enabled ? 'Habilitada en el facturador — clic para deshabilitar' : 'Deshabilitada en el facturador — clic para habilitar'}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 ${
                              enabled ? 'bg-green-100 text-green-700 hover:bg-green-200' : 'bg-red-100 text-red-700 hover:bg-red-200'
                            }`}
                          >
                            {togglingRuc === ruc ? <Loader2 size={13} className="animate-spin" /> : <Power size={13} />}
                            {enabled ? 'Habilitada' : 'Deshabilitada'}
                          </button>
                        )
                      })()}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusVariant(t.status)}>{statusLabel(t.status)}</Badge>
                    </td>
                    <td className="px-4 py-3 sticky right-0 bg-white group-hover:bg-slate-50">
                      <ActionMenu
                        items={[
                          {
                            key: 'profile',
                            label: 'Ficha y seguimiento',
                            icon: <NotebookPen size={15} className="text-teal-600" />,
                            onClick: () => setProfileTenant(t),
                          },
                          {
                            key: 'edit',
                            label: 'Editar',
                            icon: <Edit size={15} className="text-amber-600" />,
                            onClick: () => openEdit(t),
                          },
                          {
                            key: 'master',
                            label: 'Acceso maestro',
                            icon: <LogIn size={15} className="text-indigo-600" />,
                            onClick: () => setMasterAccessTenant(t),
                          },
                          {
                            key: 'toggle',
                            label: t.status === 'active' ? 'Desactivar' : 'Activar',
                            icon: (
                              <Power
                                size={15}
                                className={t.status === 'active' ? 'text-red-500' : 'text-emerald-600'}
                              />
                            ),
                            onClick: () => handleToggle(t),
                            tone: t.status === 'active' ? 'danger' : 'success',
                          },
                          {
                            key: 'modules',
                            label: 'Módulos',
                            icon: <Layers size={15} className="text-violet-600" />,
                            onClick: () => openModules(t),
                            disabled: loadingModules,
                          },
                          {
                            key: 'sunat',
                            label: 'SUNAT / Facturador',
                            icon: <Shield size={15} className="text-sky-600" />,
                            onClick: () => openSunat(t),
                            disabled: loadingSunat,
                            hidden: !t.billing_enabled,
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
              </div>
            )}
            <PaginationBar
              page={page}
              perPage={perPage}
              total={total}
              totalPages={totalPages}
              onPageChange={setPage}
              onPerPageChange={setPerPage}
              itemLabel="empresas"
            />
          </>
        )}
      </Card>

      {profileTenant && (
        <TenantProfileModal
          key={profileTenant.id}
          tenant={profileTenant}
          options={profileOptions}
          onClose={() => setProfileTenant(null)}
          onSaved={() => { fetchProfileOptions(); fetchTenants() }}
        />
      )}

      {/* ── Modal: Create ─────────────────────────────────── */}
      <Modal open={showCreate} onClose={closeCreate} title={activating ? `Activar empresa — ${activating.business_name}` : 'Nueva empresa'} maxWidth="max-w-6xl">
        {/* Etiquetas y campos con el mismo tamaño en las tres columnas (incluido el ubigeo). */}
        <form
          onSubmit={createForm.handleSubmit(onCreateSubmit)}
          className="-mx-6 -my-4 bg-slate-50 [&_label]:text-xs [&_label]:font-medium [&_label]:text-slate-600 [&_select]:h-[38px] [&_input:not([type=checkbox]):not([type=file])]:h-[38px]"
        >
          {activating && (
            <div className="mx-3 mt-3 rounded-lg border border-blue-100 bg-blue-50 px-4 py-2 text-xs text-slate-700">
              <p>
                <strong>Captado en Altas:</strong> contrato {activating.plan_name || 'sin definir'} · plan {cycleName(activating.months)} ·{' '}
                {RUBRO_LABELS[activating.rubro]} · pago {PAYMENT_LABELS[activating.payment_status].toLowerCase()} · formulario{' '}
                {FORM_LABELS[activating.form_status].toLowerCase()}. Puedes cambiar plan y rubro aquí: ese registro no se modifica.
              </p>
              {(activating.payment_status === 'pending' || activating.form_status !== 'received') && (
                <p className="text-amber-700 mt-1">Tiene conformidad pendiente. Puedes activarla igual.</p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 p-3">
            <CreateSection icon={<Building2 size={16} />} title="Empresa">
            <FormField label="RUC" error={createForm.formState.errors.ruc?.message}>
              <div className="flex border border-slate-200 rounded-lg overflow-hidden bg-white focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-blue-500">
                <input
                  {...createForm.register('ruc')}
                  placeholder="20123456789"
                  className="flex-1 min-w-0 px-3 py-2 border-0 text-sm focus:outline-none focus:ring-0"
                />
                <button
                  type="button"
                  onClick={handleConsultaRucCreate}
                  disabled={consultandoRuc === 'create'}
                  className="flex items-center gap-1.5 px-3 py-2 border-l border-slate-200 text-sm text-slate-600 hover:bg-slate-50 bg-slate-50/50 whitespace-nowrap disabled:opacity-60"
                  title="Consultar RUC en SUNAT"
                >
                  <SearchCheck size={16} className={consultandoRuc === 'create' ? 'animate-pulse' : ''} />
                  {consultandoRuc === 'create' ? '...' : 'Consultar'}
                </button>
              </div>
            </FormField>
            <FormField label="Nombre *" error={createForm.formState.errors.name?.message}>
              <input {...createForm.register('name')} placeholder="Mi Empresa S.A.C." className={inputClass} />
            </FormField>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Email *" error={createForm.formState.errors.email?.message}>
              <input {...createForm.register('email')} type="email" placeholder="empresa@email.com" className={inputClass} />
            </FormField>
            <FormField label="Teléfono" error={createForm.formState.errors.phone?.message}>
              <input {...createForm.register('phone')} placeholder="+51 999 000 000" className={inputClass} />
            </FormField>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Rubro *" error={createForm.formState.errors.rubro?.message}>
              <select {...createForm.register('rubro')} className={inputClass}>
                <option value="general">General</option>
                <option value="gastronomico">Gastronómico</option>
              </select>
              {createRubroValue === 'gastronomico' && (
                <p className="text-xs text-slate-500 mt-1">Activa restaurante, mesas y delivery.</p>
              )}
            </FormField>
            <FormField label="Régimen *" error={createForm.formState.errors.taxpayer_regime?.message}>
              <select {...createForm.register('taxpayer_regime')} className={inputClass}>
                <option value="general">General / MYPE</option>
                <option value="nrus">Nuevo RUS</option>
              </select>
              {createForm.watch('taxpayer_regime') === 'nrus' && (
                <p className="text-xs text-amber-600 mt-1">Solo boletas y notas de venta.</p>
              )}
            </FormField>
              </div>
              <UbigeoSelects
                regionId={createUbigeo.regionId}
                provinciaId={createUbigeo.provinciaId}
                distritoId={createUbigeo.distritoId}
                onChange={(regionId, provinciaId, distritoId) => setCreateUbigeo({ regionId, provinciaId, distritoId })}
                selectClassName={inputClass}
                className="grid grid-cols-2 gap-2 [&>div:last-child]:col-span-2"
              />
            <FormField label="Dirección *" error={createForm.formState.errors.address?.message}>
              <input {...createForm.register('address')} placeholder="Calle, nro, ref." className={inputClass} />
            </FormField>
            </CreateSection>

            <CreateSection icon={<CreditCard size={16} />} title="Plan y cobro">
            <FormField label="Plan *" error={createForm.formState.errors.plan?.message}>
              <select {...createForm.register('plan')} className={inputClass}>
                <option value="">Seleccione un plan…</option>
                {saasPlans.map(p => (
                  <option key={p.id} value={p.name.toLowerCase()}>
                    {p.name} — S/ {p.price.toFixed(2)} / {p.billing_cycle === 'yearly' ? 'año' : p.billing_cycle === 'lifetime' ? 'vitalicio' : 'mes'}
                  </option>
                ))}
              </select>
              {saasPlans.length === 0 && (
                <p className="text-xs text-amber-600 mt-1">
                  No hay planes activos: crea uno en Planes.
                </p>
              )}
              {createPlanPreview.matched && (createPlanPreview.matched.is_unlimited_documents || createPlanPreview.matched.monthly_documents_limit) ? (
                <p className="text-xs text-slate-500 mt-1">
                  {createPlanPreview.matched.is_unlimited_documents
                    ? 'Documentos ilimitados'
                    : `${createPlanPreview.matched.monthly_documents_limit} docs/mes`}
                </p>
              ) : null}
            </FormField>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Duración" error={createForm.formState.errors.subscription_months?.message}>
              <select {...createForm.register('subscription_months', { valueAsNumber: true })} className={inputClass}>
                {[1, 3, 6, 12].map(m => {
                  const plan = saasPlans.find(p => p.name.toLowerCase() === (createPlanValue ?? '').toLowerCase())
                  const cycle = plan?.cycles.find(c => c.months === m && c.enabled)
                  const discountLabel = cycle
                    ? cycle.discount_type === 'percent'
                      ? ` — ${cycle.discount_value}% dto.`
                      : cycle.discount_value > 0
                        ? ` — S/ ${cycle.discount_value.toFixed(2)} dto.`
                        : ''
                    : ''
                  return (
                    <option key={m} value={m}>
                      {m === 1 ? '1 mes' : `${m} meses`}
                      {discountLabel}
                    </option>
                  )
                })}
              </select>
            </FormField>
            <FormField
              label="Inicio (vacío = hoy)"
              error={createForm.formState.errors.start_date?.message}
            >
              <input
                type="date"
                min={new Date().toISOString().slice(0, 10)}
                {...createForm.register('start_date')}
                className={inputClass}
              />
            </FormField>
              </div>
            {Number(createMonths) === 12 && (
              <FormField label="Meses de cortesía" error={createForm.formState.errors.subscription_bonus_months?.message}>
                <select {...createForm.register('subscription_bonus_months', { valueAsNumber: true })} className={inputClass}>
                  <option value={0}>Sin meses de cortesía</option>
                  {[1, 2, 3, 4, 5, 6].map(m => (
                    <option key={m} value={m}>
                      +{m} {m === 1 ? 'mes' : 'meses'} gratis
                    </option>
                  ))}
                </select>
                {createBonus > 0 && <p className="text-xs text-slate-500 mt-1">Vigencia total: {12 + createBonus} meses.</p>}
              </FormField>
            )}
              <div
                className={`rounded-xl border px-4 py-3 text-sm ${
                  createChargePreview.discount > 0 ? 'border-emerald-200 bg-emerald-50' : 'border-blue-100 bg-blue-50'
                }`}
              >
                <p className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">{payNow ? 'Total a cobrar' : 'Total (queda pendiente)'}</span>
                  <strong className="text-2xl font-bold text-slate-800 tabular-nums">S/ {createChargePreview.net.toFixed(2)}</strong>
                </p>
                {createChargePreview.discount > 0 && (
                  <p className="text-xs text-emerald-700">
                    S/ {createChargePreview.gross.toFixed(2)} − S/ {createChargePreview.discount.toFixed(2)} de descuento del plan
                  </p>
                )}
                <p className="text-xs text-slate-500">
                  Vigencia: {createDatesPreview.startLabel} → {createDatesPreview.endLabel}
                </p>
              </div>
            {/* Cobro en el mismo paso. Opcional a propósito: el alta no depende de esto. */}
            <div className="rounded-lg border border-slate-200 p-3 space-y-3">
              {hasPermission('pagos.approve') ? (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" className="shrink-0" checked={payNow} onChange={e => setPayNow(e.target.checked)} />
                  <span className="text-sm font-medium text-slate-700">Registrar el pago ahora</span>
                </label>
              ) : (
                <p className="text-xs text-slate-500">El pago lo registra después quien tenga permiso de Pagos; el cobro queda pendiente.</p>
              )}

              {payNow && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Monto (S/) *</label>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        className={inputClass}
                        value={payAmount}
                        onChange={e => setPayAmount(parseFloat(e.target.value) || 0)}
                      />
                      {createChargePreview.net > 0 &&
                        Math.abs(payAmount - createChargePreview.net) > 0.009 && (
                          <p className="text-[11px] text-amber-700 mt-1">
                            Mínimo S/ {createChargePreview.net.toFixed(2)}.
                          </p>
                        )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Método</label>
                      <select
                        className={inputClass}
                        value={payMethod}
                        onChange={e => setPayMethod(e.target.value)}
                        disabled={paymentMethods.length === 0}
                      >
                        {paymentMethods.length === 0 ? (
                          <option value="">Sin métodos configurados</option>
                        ) : (
                          paymentMethods.map(m => (
                            <option key={m.key} value={m.key}>
                              {m.label}
                            </option>
                          ))
                        )}
                      </select>
                      {paymentMethods.length === 0 && (
                        <p className="text-[11px] text-amber-700 mt-1">
                          Configura los métodos en Configuración.
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Referencia (opcional)
                      </label>
                      <input
                        className={inputClass}
                        placeholder="N.° de operación"
                        value={payReference}
                        onChange={e => setPayReference(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Voucher (opcional)
                      </label>
                      <div
                        onClick={() => payReceiptRef.current?.click()}
                        className="border-2 border-dashed border-slate-200 rounded-lg p-3 text-center cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/30 transition-colors"
                      >
                        <input
                          ref={payReceiptRef}
                          type="file"
                          accept=".jpg,.jpeg,.png,.pdf,.webp"
                          className="hidden"
                          onChange={e => setPayReceipt(e.target.files?.[0] ?? null)}
                        />
                        {payReceipt ? (
                          <div className="flex items-center justify-center gap-2 text-indigo-600 text-xs font-medium">
                            <Upload size={13} /> {payReceipt.name}
                          </div>
                        ) : (
                          <div className="text-slate-500 text-xs flex items-center justify-center gap-1.5">
                            <Upload size={13} /> Subir voucher
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400">Luego adjunta la boleta o factura desde <strong>Pagos</strong>.</p>
                </div>
              )}
            </div>
              {createPlanPreview.modules.length > 0 && (
                <p className="text-xs leading-relaxed text-slate-500">
                  <span className="font-medium text-slate-600">Incluye: </span>
                  {createPlanPreview.modules.map(m => m.name).join(' · ')}
                </p>
              )}
              {createPlanPreview.matched && createPlanPreview.modules.length === 0 && (
                <p className="text-xs text-amber-600">El plan no tiene módulos asignados.</p>
              )}
            </CreateSection>

            <CreateSection icon={<KeyRound size={16} />} title="Acceso al sistema">
            <FormField
              label="Subdominio *"
              error={createForm.formState.errors.slug?.message}
            >
              <div className="flex border border-slate-200 rounded-lg overflow-hidden bg-white focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-blue-500">
                <input
                  {...createForm.register('slug', {
                    onChange: e => {
                      const normalized = normalizeSlugInput(e.target.value)
                      if (normalized !== e.target.value) e.target.value = normalized
                      createForm.setValue('slug', normalized, { shouldValidate: true, shouldDirty: true })
                    },
                  })}
                  placeholder="miempresa"
                  className="flex-1 min-w-0 px-3 py-2 border-0 text-sm focus:outline-none focus:ring-0 lowercase"
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                />
                <span className="flex items-center px-3 py-2 text-sm text-slate-500 font-mono bg-slate-50/80 border-l border-slate-200 whitespace-nowrap">
                  .{getRootDomain()}
                </span>
              </div>
            </FormField>
            <FormField label="Email admin *" error={createForm.formState.errors.admin_email?.message}>
              <input {...createForm.register('admin_email')} type="email" placeholder="admin@miempresa.com" className={inputClass} />
            </FormField>
            <FormField label="Contraseña *" error={createForm.formState.errors.admin_password?.message}>
              <input {...createForm.register('admin_password')} type="password" placeholder="••••••••" className={inputClass} />
            </FormField>
              {(activating || hasPermission('empresas.update')) && (
                <>
                  <SectionTitle icon={<Users size={16} />} title="Datos comerciales" hint="Opcional" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {([
                      { key: 'seller', label: 'Vendedor', max: 80, list: 'create-sellers' },
                      { key: 'channel', label: 'Canal', max: 40, list: 'create-channels' },
                      { key: 'contact_name', label: 'Contacto', max: 120 },
                      { key: 'contact_phone', label: 'Celular de contacto', max: 30 },
                    ] as const).map((f) => (
                      <FormField key={f.key} label={f.label}>
                        <input
                          aria-label={f.label}
                          className={inputClass}
                          maxLength={f.max}
                          list={'list' in f ? f.list : undefined}
                          value={createFicha[f.key]}
                          // El vendedor de un prospecto ya está definido.
                          disabled={!!activating && f.key === 'seller'}
                          onChange={(e) => setCreateFicha((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        />
                      </FormField>
                    ))}
                  </div>
                  <datalist id="create-sellers">
                    {profileOptions.sellers.map((v) => <option key={v} value={v} />)}
                  </datalist>
                  <datalist id="create-channels">
                    {[...new Set([...DEFAULT_CHANNELS, ...profileOptions.channels])].map((v) => <option key={v} value={v} />)}
                  </datalist>
                </>
              )}
            </CreateSection>
          </div>

          <div className="sticky -bottom-4 flex justify-end gap-3 border-t border-slate-200 bg-white px-6 py-3">
            <button type="button" onClick={closeCreate} className={btnSecondary}>Cancelar</button>
            <button type="submit" disabled={createForm.formState.isSubmitting} className={btnPrimary}>
              {createForm.formState.isSubmitting ? 'Creando...' : activating ? 'Activar empresa' : 'Crear empresa'}
            </button>
          </div>
        </form>
      </Modal>

      {/* ── Modal: Edit ──────────────────────────────────── */}
      <Modal
        open={!!editTenant}
        onClose={() => setEditTenant(null)}
        title={`Editar: ${editTenant?.name ?? ''}`}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={editForm.handleSubmit(onEditSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="RUC" error={editForm.formState.errors.ruc?.message}>
              <div className="flex border border-slate-200 rounded-lg overflow-hidden bg-white focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-blue-500">
                <input
                  {...editForm.register('ruc')}
                  className="flex-1 min-w-0 px-3 py-2 border-0 text-sm focus:outline-none focus:ring-0"
                />
                <button
                  type="button"
                  onClick={handleConsultaRucEdit}
                  disabled={consultandoRuc === 'edit'}
                  className="flex items-center gap-1.5 px-3 py-2 border-l border-slate-200 text-sm text-slate-600 hover:bg-slate-50 bg-slate-50/50 whitespace-nowrap disabled:opacity-60"
                  title="Consultar RUC en SUNAT"
                >
                  <SearchCheck size={16} className={consultandoRuc === 'edit' ? 'animate-pulse' : ''} />
                  {consultandoRuc === 'edit' ? '...' : 'Consultar'}
                </button>
              </div>
            </FormField>
            <FormField label="Nombre *" error={editForm.formState.errors.name?.message}>
              <input {...editForm.register('name')} className={inputClass} />
            </FormField>
            <FormField label="Email *" error={editForm.formState.errors.email?.message}>
              <input {...editForm.register('email')} type="email" className={inputClass} />
            </FormField>
            <FormField label="Teléfono" error={editForm.formState.errors.phone?.message}>
              <input {...editForm.register('phone')} className={inputClass} />
            </FormField>
            <FormField label="Plan *" error={editForm.formState.errors.plan?.message}>
              <select {...editForm.register('plan')} className={inputClass}>
                {/* Vacío solo si el plan guardado no está en el catálogo: obliga a elegir
                    uno válido en vez de guardar en silencio el primero de la lista. */}
                {!editPlanMatched && <option value="">— Seleccione un plan —</option>}
                {saasPlans.map(p => (
                  <option key={p.id} value={p.name}>
                    {p.name} — S/ {p.price.toFixed(2)} /{' '}
                    {p.billing_cycle === 'yearly' ? 'año' : p.billing_cycle === 'lifetime' ? 'vitalicio' : 'mes'}
                  </option>
                ))}
              </select>
              {!editPlanMatched && editTenant && (
                <p className="mt-1 text-xs text-amber-600">
                  El plan guardado ({editTenant.plan || 'sin plan'}) no existe en el catálogo. Seleccione uno.
                </p>
              )}
            </FormField>
            <FormField label="Estado *" error={editForm.formState.errors.status?.message}>
              <select {...editForm.register('status')} className={inputClass}>
                <option value="active">Activo</option>
                <option value="inactive">Inactivo</option>
              </select>
            </FormField>
            <FormField label="Régimen tributario *" error={editForm.formState.errors.taxpayer_regime?.message}>
              <select {...editForm.register('taxpayer_regime')} className={inputClass}>
                <option value="general">Régimen General / MYPE (Facturas y Boletas)</option>
                <option value="nrus">Nuevo RUS (solo Boletas)</option>
              </select>
              <p className="text-xs text-slate-500 mt-1">
                Al cambiar a Nuevo RUS, la empresa dejará de poder emitir Facturas.
              </p>
            </FormField>
          </div>
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mt-2">Ubicación</p>
          <UbigeoSelects
            regionId={editUbigeo.regionId}
            provinciaId={editUbigeo.provinciaId}
            distritoId={editUbigeo.distritoId}
            onChange={(regionId, provinciaId, distritoId) => setEditUbigeo({ regionId, provinciaId, distritoId })}
            selectClassName={inputClass}
          />
          <FormField label="Dirección" error={editForm.formState.errors.address?.message}>
            <input {...editForm.register('address')} placeholder="Calle, nro, ref." className={inputClass} />
          </FormField>
          <div className="mt-6 pt-4 border-t border-red-100">
            <p className="text-xs font-semibold text-red-800 uppercase tracking-wide mb-2">Zona peligrosa</p>
            <p className="text-xs text-slate-600 mb-3">
              Elimina la empresa, su base de datos MySQL y archivos en este servidor. No modifica el facturador Lycet/SUNAT.
            </p>
            <button
              type="button"
              onClick={() => {
                setDestroyTenant(editTenant)
                setDestroyOpsKey('')
                setDestroyConfirmSlug('')
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-300 text-red-800 text-sm font-medium hover:bg-red-50"
            >
              <Trash2 size={16} />
              Eliminar empresa por completo…
            </button>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setEditTenant(null)} className={btnSecondary}>Cancelar</button>
            <button type="submit" disabled={editForm.formState.isSubmitting} className={btnPrimary}>
              {editForm.formState.isSubmitting ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      </Modal>

      {/* ── Modal: Destroy tenant ─────────────────────────── */}
      <Modal
        open={!!destroyTenant}
        onClose={() => !destroying && setDestroyTenant(null)}
        title="Eliminar empresa por completo"
        maxWidth="max-w-lg"
      >
        {destroyTenant && (
          <div className="space-y-4">
            <div className="flex gap-3 p-3 rounded-lg bg-red-50 border border-red-200 text-red-900 text-sm">
              <AlertTriangle className="shrink-0 mt-0.5" size={20} />
              <div>
                <p className="font-semibold">Esta acción no se puede deshacer</p>
                <ul className="mt-2 list-disc list-inside text-xs space-y-1">
                  <li>Registro en BD central: <strong>{destroyTenant.name}</strong></li>
                  <li>Base de datos: <strong>{destroyTenant.db_name}</strong></li>
                  <li>Archivos en <code>uploads/tenants/{destroyTenant.ruc || '…'}</code></li>
                  <li>Comprobantes en almacenamiento local del ERP</li>
                  <li>Suscripciones, pagos y cupos de documentos</li>
                </ul>
                <p className="mt-2 text-xs font-medium">El facturador SUNAT/Lycet externo no se modifica.</p>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-600">Clave de operaciones</label>
              <input
                type="password"
                className={inputClass}
                value={destroyOpsKey}
                onChange={e => setDestroyOpsKey(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div>
              <label className="text-xs text-slate-600">
                Escriba el slug para confirmar: <strong>{destroyTenant.slug}</strong>
              </label>
              <input
                className={inputClass}
                value={destroyConfirmSlug}
                onChange={e => setDestroyConfirmSlug(e.target.value)}
                placeholder={destroyTenant.slug}
                autoComplete="off"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={destroying}
                onClick={() => setDestroyTenant(null)}
                className={btnSecondary}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  destroying ||
                  !destroyOpsKey ||
                  destroyConfirmSlug.trim().toLowerCase() !== destroyTenant.slug.toLowerCase()
                }
                onClick={async () => {
                  setDestroying(true)
                  try {
                    const res = await tenantsService.destroyComplete(destroyTenant.id, {
                      operations_key: destroyOpsKey,
                      confirm_slug: destroyConfirmSlug.trim(),
                    })
                    const warn =
                      res.result?.file_errors?.length
                        ? ` (${res.result.file_errors.length} advertencia(s) en archivos)`
                        : ''
                    toast.success((res.message ?? 'Empresa eliminada por completo') + warn)
                    setDestroyTenant(null)
                    setDestroyOpsKey('')
                    setDestroyConfirmSlug('')
                    setEditTenant(null)
                    await fetchTenants()
                  } catch (e: unknown) {
                    const err = e as { response?: { data?: { error?: string }; message?: string } }
                    toast.error(
                      err.response?.data?.error ??
                        (e instanceof Error ? e.message : undefined) ??
                        'No se pudo eliminar',
                    )
                  } finally {
                    setDestroying(false)
                  }
                }}
                className="px-4 py-2 bg-red-700 text-white rounded-lg text-sm font-medium disabled:opacity-50"
              >
                {destroying ? 'Eliminando…' : 'Eliminar definitivamente'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Modal: Modules ───────────────────────────────── */}
      <Modal
        open={!!moduleTenant}
        onClose={() => setModuleTenant(null)}
        title={`Módulos: ${moduleTenant?.tenant.name ?? ''}`}
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
            <p className="text-xs text-blue-700">
              Plan actual: <strong className="font-semibold">{moduleTenant?.tenant.plan}</strong>
              {' · '}Los interruptores habilitan <strong>módulos dentro del ERP</strong> del cliente (próximo login).
              {' '}El cobro del <strong>plan Tukifac</strong> del tenant se gestiona en Suscripciones y Pagos, no aquí.
            </p>
            <button
              onClick={() => moduleTenant && openModules(moduleTenant.tenant)}
              className="text-xs text-blue-600 hover:text-blue-800 font-medium whitespace-nowrap ml-2"
            >
              Recargar
            </button>
          </div>
          {moduleTenant && <RecipesToggle tenantId={moduleTenant.tenant.id} />}
          {moduleTenant && <WeeklyNoticePreviewToggle tenantId={moduleTenant.tenant.id} />}
          <div className="space-y-1.5">
            {moduleCatalog.map((m) => {
              const enabled = isModuleEnabled(m.key)
              const source = moduleSource(m.key)
              return (
                <div
                  key={m.key}
                  className="flex items-center justify-between p-3 rounded-lg border border-slate-100 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-xl">{moduleEmoji(m.key)}</span>
                    <div>
                      <p className="text-sm font-medium text-slate-700 flex items-center gap-1.5">
                        {m.name}
                        {enabled && source === 'manual' && (
                          <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">Cortesía</span>
                        )}
                        {enabled && source === 'plan' && (
                          <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-blue-50 text-blue-600">Del plan</span>
                        )}
                        {!m.implemented && (
                          <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">No implementado</span>
                        )}
                      </p>
                      <p className="text-xs text-slate-400 font-mono">{m.key}</p>
                      {m.description ? (
                        <p className="text-[11px] text-slate-500 mt-1 leading-snug">{m.description}</p>
                      ) : null}
                    </div>
                  </div>
                  <button
                    onClick={() => handleToggleModule(m.key, !enabled)}
                    className={`relative inline-flex rounded-full transition-colors flex-shrink-0 ${
                      enabled ? 'bg-blue-600' : 'bg-slate-200'
                    }`}
                    style={{ height: '22px', width: '40px' }}
                  >
                    <span
                      className={`absolute top-0.5 bg-white rounded-full shadow transition-transform ${
                        enabled ? 'translate-x-[19px]' : 'translate-x-0.5'
                      }`}
                      style={{ width: '18px', height: '18px' }}
                    />
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      </Modal>

      {/* ── Modal: Configuración Fiscal ───────────────────────── */}
      <Modal
        open={!!sunatTenant}
        onClose={() => setSunatTenant(null)}
        title="Conexión con SUNAT"
        maxWidth="max-w-5xl"
      >
        {loadingSunat ? (
          <div className="flex justify-center py-8">
            <Spinner size={28} />
          </div>
        ) : sunatTenant ? (
          <div className="-mx-6 -my-4 bg-slate-50 [&_label]:text-xs [&_label]:font-medium [&_label]:text-slate-600 [&_select]:h-[38px] [&_input:not([type=radio]):not([type=file])]:h-[38px]">
            <div className="space-y-3 p-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-800">{sunatTenant.tenant.name}</p>
                  <p className="text-xs text-slate-500">
                    RUC <span className="font-mono">{sunatTenant.config.ruc ?? '—'}</span>
                    {sunatTenant.config.business_name && sunatTenant.config.business_name !== sunatTenant.tenant.name
                      ? ` · ${sunatTenant.config.business_name}`
                      : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {sunatTenant.config.connection_status ? (
                    <Badge variant={sunatTenant.config.connection_status === 'connected' ? 'green' : 'yellow'}>
                      {sunatTenant.config.connection_status === 'connected' ? 'Conectado' : sunatTenant.config.connection_status}
                    </Badge>
                  ) : null}
                  {sunatForm.send_mode !== 'pse' ? (
                    <>
                      <Badge variant={sunatTenant.config.sol_configured ? 'green' : 'yellow'}>
                        {sunatTenant.config.sol_configured ? 'SOL OK' : 'SOL pendiente'}
                      </Badge>
                      <Badge variant={sunatTenant.config.certificate_configured ? 'green' : 'yellow'}>
                        {sunatTenant.config.certificate_configured ? 'Certificado OK' : 'Certificado pendiente'}
                      </Badge>
                      {sunatTenant.config.logo_configured ? <Badge variant="green">Logo OK</Badge> : null}
                    </>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                <CreateSection icon={<Send size={16} />} title="Emisión">
                  <Switch
                    label="Facturación electrónica"
                    checked={!!sunatForm.sunat_enabled}
                    onToggle={() => setSunatForm((f) => ({ ...f, sunat_enabled: !f.sunat_enabled }))}
                  />
            {(() => {
              const ruc = (sunatTenant.config.ruc || sunatTenant.tenant.ruc || '').trim()
              const entry = ruc ? facturadorByRuc[ruc] : undefined
              const enabled = entry ? entry.enabled !== false : null
              return (
                <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5">
                  <div className="min-w-0 pr-3">
                    <p className="text-sm font-medium text-slate-700">Facturador (Lycet)</p>
                    <p className="text-xs text-slate-500">
                      {entry
                        ? enabled
                          ? 'Puede emitir a SUNAT/PSE.'
                          : 'Los envíos se rechazan. Habilítala para emitir.'
                        : 'Aún no está registrada en el facturador.'}
                    </p>
                  </div>
                  {entry ? (
                    <button
                      type="button"
                      disabled={togglingRuc === ruc}
                      onClick={() => handleToggleFacturador(sunatTenant.tenant)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 flex-shrink-0 ${
                        enabled ? 'bg-green-100 text-green-700 hover:bg-green-200' : 'bg-red-100 text-red-700 hover:bg-red-200'
                      }`}
                    >
                      {togglingRuc === ruc ? <Loader2 size={13} className="animate-spin" /> : <Power size={13} />}
                      {enabled ? 'Habilitada' : 'Deshabilitada'}
                    </button>
                  ) : (
                    <Badge variant="gray">No registrada</Badge>
                  )}
                </div>
              )
            })()}
              <FormField label="Modo de emisión">
                <select
                  value={sunatForm.send_mode ?? 'sunat_direct'}
                  onChange={(e) => {
                    const v = e.target.value as 'sunat_direct' | 'pse'
                    setSunatForm((f) => ({
                      ...f,
                      send_mode: v,
                      fiscal_provider: v === 'pse' ? 'validapse' : 'sunat',
                      pse_provider: v === 'pse' ? 'validapse' : undefined,
                    }))
                  }}
                  className={inputClass}
                >
                  <option value="sunat_direct">SUNAT Directa</option>
                  <option value="pse">PSE</option>
                </select>
              </FormField>
              <FormField label="Ambiente SUNAT">
                {normalizeSunatEnvMode(sunatTenant.config.sunat_env_mode) === 'production' ? (
                  <div className={`${inputClass} bg-slate-50 text-emerald-700 font-medium`}>Producción (bloqueado)</div>
                ) : (
                  <select
                    value={normalizeSunatEnvMode(sunatForm.sunat_env_mode)}
                    onChange={(e) =>
                      setSunatForm((f) => ({
                        ...f,
                        sunat_env_mode: e.target.value as 'demo' | 'production',
                      }))
                    }
                    className={inputClass}
                  >
                    <option value="demo">Pruebas</option>
                    <option value="production">Producción</option>
                  </select>
                )}
              </FormField>
                  <div className="grid grid-cols-2 gap-3">
              <FormField label="Tasa IGV (%)">
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={sunatForm.tax_rate ?? 18}
                  onChange={(e) => setSunatForm((f) => ({ ...f, tax_rate: Number(e.target.value) }))}
                  className={inputClass}
                />
              </FormField>
              <FormField label="Régimen IGV">
                <select
                  value={sunatForm.igv_regime ?? 'standard'}
                  onChange={(e) => setSunatForm((f) => ({ ...f, igv_regime: e.target.value }))}
                  className={inputClass}
                >
                  <option value="standard">General</option>
                  <option value="simplified">Simplificado</option>
                  <option value="exempt">Exonerado</option>
                </select>
              </FormField>
                  </div>
                  <Switch
                    label="Zona de beneficio tributario"
                    checked={!!sunatForm.tax_benefit_zone}
                    onToggle={() => setSunatForm((f) => ({ ...f, tax_benefit_zone: !f.tax_benefit_zone }))}
                  />
                </CreateSection>

                <CreateSection icon={<KeyRound size={16} />} title="Credenciales">
              {sunatForm.send_mode === 'pse' ? (
                <>
                  <FormField label="Proveedor PSE">
                    <select
                      value={sunatForm.fiscal_provider ?? sunatForm.pse_provider ?? 'validapse'}
                      onChange={(e) =>
                        setSunatForm((f) => ({
                          ...f,
                          fiscal_provider: e.target.value,
                          pse_provider: e.target.value,
                        }))
                      }
                      className={inputClass}
                    >
                      <option value="validapse">ValidaPSE</option>
                      <option value="pseapp">Nuestro PSE</option>
                    </select>
                  </FormField>
                  {(sunatForm.fiscal_provider ?? sunatForm.pse_provider ?? 'validapse') !== 'pseapp' ? (
                    <FormField label="Usuario PSE">
                      <input
                        value={sunatForm.pse_user ?? ''}
                      autoComplete="off"
                        onChange={(e) => setSunatForm((f) => ({ ...f, pse_user: e.target.value }))}
                        placeholder="Usuario de credenciales ValidaPSE"
                        className={inputClass}
                      />
                    </FormField>
                  ) : null}
                  <FormField label="Contraseña / Token de acceso">
                    <input
                      type="password"
                      value={psePasswordInput}
                      autoComplete="new-password"
                      onChange={(e) => setPsePasswordInput(e.target.value)}
                      placeholder={
                        sunatTenant.config.pse_token_configured
                          ? 'Guardado (vacío = no cambiar)'
                          : 'Token de acceso del PSE'
                      }
                      className={inputClass}
                    />
                  </FormField>
                  <p className="text-xs text-slate-500">
                    La URL del API se configura sola (
                    <span className="font-mono">
                      {(sunatForm.fiscal_provider ?? sunatForm.pse_provider ?? 'validapse') === 'pseapp' ? 'pse.tukifac.com' : 'app.validapse.com'}
                    </span>
                    ).
                  </p>
                  <p className="border-t border-slate-100 pt-2 text-xs font-medium text-slate-500">
                    SOL (opcional): valida en SUNAT si el PSE no responde.
                  </p>
                </>
              ) : null}
              <FormField label="Usuario SOL">
                <input
                  value={sunatForm.sunat_sol_user ?? ''}
                  autoComplete="off"
                  onChange={(e) => setSunatForm((f) => ({ ...f, sunat_sol_user: e.target.value }))}
                  placeholder={sunatTenant.config.ruc ? `${sunatTenant.config.ruc}MODDATOS` : 'RUCMODDATOS'}
                  className={inputClass}
                />
              </FormField>
              <FormField label="Clave SOL">
                <input
                  type="password"
                  autoComplete="new-password"
                  value={sunatForm.sunat_sol_pass ?? ''}
                  onChange={(e) => setSunatForm((f) => ({ ...f, sunat_sol_pass: e.target.value }))}
                  placeholder={
                    sunatTenant.config.sol_configured
                      ? 'Guardada (vacío = no cambiar)'
                      : sunatForm.send_mode === 'pse' ? 'Solo para validar en SUNAT' : '••••••••'
                  }
                  className={inputClass}
                />
              </FormField>
              {normalizeSunatEnvMode(sunatForm.sunat_env_mode) === 'production' ? (
                <>
                  <FormField label="Client ID SUNAT API">
                    <input
                      value={sunatForm.gre_client_id ?? ''}
                      autoComplete="off"
                      onChange={(e) => setSunatForm((f) => ({ ...f, gre_client_id: e.target.value }))}
                      placeholder={
                        sunatTenant.config.gre_client_configured
                          ? sunatTenant.config.gre_client_id ?? 'Configurado en facturador'
                          : 'OAuth Client ID SUNAT API'
                      }
                      className={inputClass}
                    />
                  </FormField>
                  <FormField label="Client Secret SUNAT API">
                    <input
                      type="password"
                      value={greClientSecretInput}
                      autoComplete="new-password"
                      onChange={(e) => setGreClientSecretInput(e.target.value)}
                      placeholder={
                        sunatTenant.config.gre_client_configured
                          ? 'Guardado (vacío = no cambiar)'
                          : 'OAuth Client Secret SUNAT API'
                      }
                      className={inputClass}
                    />
                  </FormField>
                </>
              ) : null}
                </CreateSection>

                <CreateSection icon={<FileKey size={16} />} title={sunatForm.send_mode !== 'pse' ? 'Certificado y logo' : 'Logo'}>
            {sunatForm.send_mode !== 'pse' ? (
              <>
                {sunatTenant.config.certificate_file ? (
                  <p className="break-all rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    Certificado actual: <span className="font-mono">{sunatTenant.config.certificate_file}</span>
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-4 text-sm">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="cert-input-mode"
                      checked={certInputMode === 'pfx'}
                      onChange={() => switchCertInputMode('pfx')}
                      className="text-blue-600"
                    />
                    Certificado PFX
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="cert-input-mode"
                      checked={certInputMode === 'pem'}
                      onChange={() => switchCertInputMode('pem')}
                      className="text-blue-600"
                    />
                    Archivos PEM
                  </label>
                </div>
                {certInputMode === 'pfx' ? (
                  <>
                      <FormField label="Certificado .pfx / .p12">
                    <input
                      type="file"
                      accept=".pfx,.p12"
                      className="block w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-sm file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200"
                      onChange={async (e) => {
                        const f = e.target.files?.[0]
                        if (!f) return
                        try {
                          setSyncPfxBase64(await fileToBase64Binary(f))
                        } catch {
                          toast.error('No se pudo leer el archivo PFX')
                        }
                      }}
                    />
                    {syncPfxBase64 && <span className="text-xs text-emerald-600 ml-1">✓</span>}
                  </FormField>
                  <FormField label="Contraseña del PFX">
                    <input
                      type="password"
                      value={certPasswordInput}
                      autoComplete="new-password"
                      onChange={(e) => setCertPasswordInput(e.target.value)}
                      placeholder={
                        sunatTenant.config.certificate_configured
                          ? 'Vacío = no cambiar certificado'
                          : 'Contraseña del archivo PFX'
                      }
                      className={inputClass}
                    />
                  </FormField>
                  </>
                ) : (
                  <>
                  <FormField label="Clave privada .pem (opcional)">
                    <input
                      type="file"
                      accept=".pem"
                      className="block w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-sm file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200"
                      onChange={async (e) => {
                        const f = e.target.files?.[0]
                        if (!f) return
                        try {
                          setSyncPrivateKeyBase64(await fileToBase64Text(f))
                        } catch {
                          toast.error('No se pudo leer la clave privada')
                        }
                      }}
                    />
                    {syncPrivateKeyBase64 && <span className="text-xs text-emerald-600 ml-1">✓</span>}
                  </FormField>
                  <FormField label="Certificado .pem">
                    <input
                      type="file"
                      accept=".pem"
                      className="block w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-sm file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200"
                      onChange={async (e) => {
                        const f = e.target.files?.[0]
                        if (!f) return
                        try {
                          setSyncCertBase64(await fileToBase64Text(f))
                        } catch {
                          toast.error('No se pudo leer el certificado PEM')
                        }
                      }}
                    />
                    {syncCertBase64 && <span className="text-xs text-emerald-600 ml-1">✓</span>}
                  </FormField>
                  </>
                )}
                <div className="border-t border-slate-100" />
              </>
            ) : null}
              <FormField label="Logo .png para el PDF">
                <input
                  type="file"
                  accept=".png,image/png"
                  className="block w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-sm file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (!f) return
                    const r = new FileReader()
                    r.onload = () => {
                      const s = (r.result as string) || ''
                      if (s.includes(',')) setSyncLogoBase64(s.split(',')[1])
                    }
                    r.readAsDataURL(f)
                  }}
                />
                {syncLogoBase64 && <span className="text-xs text-emerald-600 ml-1">✓ Listo</span>}
                {sunatTenant.config.logo_file ? (
                  <p className="text-xs text-slate-500 mt-1">
                    Actual: <span className="font-mono">{sunatTenant.config.logo_file}</span>
                  </p>
                ) : null}
              </FormField>
                </CreateSection>
              </div>
            </div>

            <div className="sticky -bottom-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-6 py-3">
              <button
                type="button"
                onClick={handleTestFiscalConnection}
                disabled={testingConnection || savingSunat}
                className={btnSecondary}
              >
                {testingConnection ? 'Probando...' : 'Probar conexión'}
              </button>
              <div className="flex gap-3">
                <button type="button" onClick={() => setSunatTenant(null)} className={btnSecondary}>Cancelar</button>
                <button type="button" onClick={handleSaveSunat} disabled={savingSunat} className={btnPrimary}>
                  {savingSunat ? 'Guardando...' : 'Guardar configuración'}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* ── Modal: Acceso maestro ─────────────────────────── */}
      <Modal
        open={!!masterAccessTenant}
        onClose={() => !masterAccessLoading && setMasterAccessTenant(null)}
        title="Acceso maestro"
        maxWidth="max-w-md"
      >
        {masterAccessTenant && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 leading-relaxed">
              Ingresarás como el administrador principal del tenant{' '}
              <strong className="text-slate-800">{masterAccessTenant.name}</strong>.
            </p>
            <p className="text-sm text-slate-600 leading-relaxed">
              Todas las acciones quedarán registradas.
            </p>
            <p className="text-sm font-medium text-slate-700">¿Deseas continuar?</p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMasterAccessTenant(null)}
                disabled={masterAccessLoading}
                className={btnSecondary}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmMasterAccess}
                disabled={masterAccessLoading}
                className={btnPrimary}
              >
                {masterAccessLoading ? 'Generando acceso...' : 'Continuar'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

/* ─── sub-components ─────────────────────────────────── */
function SectionTitle({ icon, title, hint }: { icon: React.ReactNode; title: string; hint?: string }) {
  return (
    <h3 className="flex items-center gap-2 border-b border-slate-100 pb-2 text-sm font-semibold text-slate-800">
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600">{icon}</span>
      {title}
      {hint && <span className="ml-auto text-xs font-normal text-slate-400">{hint}</span>}
    </h3>
  )
}

function Switch({ label, checked, onToggle }: { label: string; checked: boolean; onToggle: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onToggle}
        className={`relative inline-flex h-[22px] w-10 flex-shrink-0 rounded-full transition-colors ${checked ? 'bg-blue-600' : 'bg-slate-200'}`}
      >
        <span
          className={`absolute top-0.5 h-[18px] w-[18px] rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-[19px]' : 'translate-x-0.5'}`}
        />
      </button>
    </div>
  )
}

/** Tarjeta de una sección del alta de empresa. */
function CreateSection({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3">
      <SectionTitle icon={icon} title={title} />
      {children}
    </section>
  )
}

function FormField({
  label,
  error,
  children,
}: {
  label: string
  error?: string
  children: React.ReactNode
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-slate-700 mb-1">{label}</label>
      {children}
      {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
    </div>
  )
}

const inputClass =
  'w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white'
const btnPrimary =
  'px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-sm font-medium transition-colors'
const btnSecondary =
  'px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg text-sm font-medium transition-colors'
