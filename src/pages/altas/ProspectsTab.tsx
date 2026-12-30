import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Ban, MessageCircle, Pencil, Plus, Rocket, RotateCcw, Search } from 'lucide-react'
import { Card, CardBody } from '@/components/ui/Card'
import Modal from '@/components/ui/Modal'
import Spinner from '@/components/ui/Spinner'
import PaginationBar from '@/components/ui/PaginationBar'
import { useAuth } from '@/contexts/AuthContext'
import type { PerPageOption } from '@/services/pagination'
import {
  prospectsService,
  type Prospect,
  type ProspectCounts,
  type ProspectOptions,
  type ProspectRow,
} from '@/services/prospects.service'
import { waNumber } from '@/pages/equipos/whatsapp'
import { formatDay } from '@/pages/vencimientos/expiry'
import { ProspectFormModal } from './ProspectFormModal'
import { cycleName, FORM_COLORS, FORM_LABELS, PAYMENT_COLORS, PAYMENT_LABELS, RUBRO_LABELS } from './prospectLabels'

type View = keyof ProspectCounts

const VIEWS: { key: View; label: string }[] = [
  { key: 'pending', label: 'Por activar' },
  { key: 'activated', label: 'Activados' },
  { key: 'discarded', label: 'Descartados' },
]

const iconButton = 'inline-flex items-center justify-center w-7 h-7 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50'

const errorMessage = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback

function Badge({ color, children }: { color: string; children: React.ReactNode }) {
  return <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${color}`}>{children}</span>
}

/** Marca en ámbar lo que se activó distinto de lo captado. */
function Real({ value, captured }: { value: string; captured: string }) {
  const differs = captured !== '—' && value !== '—' && !value.toLowerCase().startsWith(captured.toLowerCase())
  return (
    <span className={differs ? 'text-amber-700 font-medium' : ''} title={differs ? `Captado: ${captured}` : undefined}>
      {value}
    </span>
  )
}

export default function ProspectsTab() {
  const { hasPermission } = useAuth()
  const navigate = useNavigate()
  const canManage = hasPermission('prospectos.manage')
  // Activar abre el formulario de empresa, que vive en Empresas.
  const canActivate = hasPermission('prospectos.activate') && hasPermission('empresas.view')

  const [view, setView] = useState<View>('pending')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [seller, setSeller] = useState('')
  const [rows, setRows] = useState<ProspectRow[]>([])
  const [counts, setCounts] = useState<ProspectCounts>({ pending: 0, activated: 0, discarded: 0 })
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState<PerPageOption>(50)
  const [loading, setLoading] = useState(true)
  const [options, setOptions] = useState<ProspectOptions>({ sellers: [], plans: [] })
  const [editing, setEditing] = useState<Prospect | 'new' | null>(null)
  const [discarding, setDiscarding] = useState<Prospect | null>(null)
  const [reason, setReason] = useState('')
  // Solo se pinta la respuesta del último pedido.
  const request = useRef(0)

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput)
      setPage(1)
    }, 300)
    return () => clearTimeout(timer)
  }, [searchInput])

  const load = useCallback(async () => {
    const id = ++request.current
    setLoading(true)
    try {
      const res = await prospectsService.list({ status: view, q: search, seller, page, per_page: perPage })
      if (id !== request.current) return
      setRows(res.data)
      setCounts(res.counts)
      setTotal(res.total)
      setTotalPages(res.total_pages)
    } catch (e) {
      if (id !== request.current) return
      setRows([])
      setTotal(0)
      toast.error(errorMessage(e, 'No se pudieron cargar los prospectos'))
    } finally {
      if (id === request.current) setLoading(false)
    }
  }, [view, search, seller, page, perPage])

  const loadOptions = useCallback(() => {
    prospectsService.options().then(setOptions).catch(() => {})
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => { loadOptions() }, [loadOptions])

  const discard = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!discarding) return
    try {
      await prospectsService.discard(discarding.id, reason)
      toast.success('Prospecto descartado')
      setDiscarding(null)
      setReason('')
      load()
    } catch (err) {
      toast.error(errorMessage(err, 'No se pudo descartar'))
    }
  }

  const restore = async (p: Prospect) => {
    try {
      await prospectsService.restore(p.id)
      toast.success('Prospecto recuperado')
      load()
    } catch (err) {
      toast.error(errorMessage(err, 'No se pudo recuperar'))
    }
  }

  const activated = view === 'activated'
  const th = 'px-1.5 py-2 text-left font-semibold whitespace-nowrap'
  const group = 'px-1.5 py-1.5 text-center font-semibold border-l border-white/40'

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            aria-pressed={view === v.key}
            onClick={() => { setView(v.key); setPage(1) }}
            className={`px-3 py-2 rounded-lg border text-sm font-medium ${
              view === v.key ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {v.label} ({counts[v.key]})
          </button>
        ))}
        <div className="relative flex-1 min-w-[180px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            aria-label="Buscar prospecto"
            placeholder="Empresa, celular o RUC"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
          />
        </div>
        <select
          aria-label="Vendedor"
          value={seller}
          onChange={(e) => { setSeller(e.target.value); setPage(1) }}
          className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
        >
          <option value="">Todos los vendedores</option>
          {options.sellers.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        {canManage && (
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium"
          >
            <Plus size={16} /> Nuevo prospecto
          </button>
        )}
      </div>

      <Card>
        {loading ? (
          <CardBody><div className="flex justify-center py-10"><Spinner size={28} /></div></CardBody>
        ) : rows.length === 0 ? (
          <CardBody>
            <p className="text-center text-sm text-slate-400 py-8">
              {view === 'pending' ? 'No hay prospectos por activar.' : view === 'activated' ? 'Todavía no se ha activado ninguno.' : 'No hay prospectos descartados.'}
            </p>
          </CardBody>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-[11px] uppercase text-slate-600">
                  <tr className="text-white">
                    <th colSpan={8} className={`${group} bg-emerald-800`}>Datos para activación</th>
                    <th colSpan={2} className={`${group} bg-blue-900`}>Conformidad</th>
                    {activated && <th colSpan={3} className={`${group} bg-slate-600`}>Activación real</th>}
                    {!activated && <th className="bg-slate-50" />}
                  </tr>
                  <tr className="bg-slate-50">
                    {['Fecha', 'Pedido', 'Empresa', 'Contacto', 'Contrato', 'Plan', 'Rubro', 'Obs', 'Pago', 'Formulario'].map((h) => (
                      <th key={h} className={th}>{h}</th>
                    ))}
                    {activated && ['Contrato', 'Plan', 'Rubro'].map((h) => <th key={`real-${h}`} className={th}>{h}</th>)}
                    {!activated && <th className={`${th} sticky right-0 bg-slate-50 text-right`}>Acciones</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map(({ prospect: p, activated_tenant: real }) => {
                    const wa = waNumber(p.phone)
                    const contract = p.plan_name || '—'
                    const cycle = cycleName(p.months)
                    const rubro = RUBRO_LABELS[p.rubro] ?? p.rubro
                    return (
                      <tr key={p.id}>
                        <td className="px-1.5 py-2 whitespace-nowrap text-slate-600">{formatDay(p.registered_on)}</td>
                        <td className="px-1.5 py-2 text-slate-600">{p.seller_name || '—'}</td>
                        <td className="px-1.5 py-2 min-w-[104px]">
                          <div className="font-medium text-slate-700">{p.business_name}</div>
                          {p.document && <div className="text-xs text-slate-400">{p.document}</div>}
                          {p.status === 'discarded' && <div className="text-xs text-red-600">Motivo: {p.discard_reason}</div>}
                        </td>
                        <td className="px-1.5 py-2 whitespace-nowrap">
                          {wa ? (
                            <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" title="Escribir por WhatsApp" className="inline-flex items-center gap-1 text-emerald-700 hover:underline">
                              <MessageCircle size={13} /> {p.phone}
                            </a>
                          ) : (
                            <span className="text-slate-600">{p.phone}</span>
                          )}
                        </td>
                        <td className="px-1.5 py-2 text-slate-600">{contract}</td>
                        <td className="px-1.5 py-2 text-slate-600">{cycle}</td>
                        <td className="px-1.5 py-2 text-slate-600">{rubro}</td>
                        <td className="px-1.5 py-2 text-slate-600">
                          <div className={`truncate ${activated ? 'max-w-[64px]' : 'max-w-[120px]'}`} title={p.notes}>{p.notes || '—'}</div>
                        </td>
                        <td className="px-1.5 py-2">
                          <Badge color={PAYMENT_COLORS[p.payment_status]}>
                            {PAYMENT_LABELS[p.payment_status]}
                            {p.payment_status === 'deposit' && p.deposit_amount > 0 && ` S/ ${p.deposit_amount.toFixed(2)}`}
                          </Badge>
                        </td>
                        <td className="px-1.5 py-2">
                          <Badge color={FORM_COLORS[p.form_status]}>{FORM_LABELS[p.form_status]}</Badge>
                        </td>
                        {activated && (
                          <>
                            <td className="px-1.5 py-2"><Real value={real?.plan_name || '—'} captured={contract} /></td>
                            <td className="px-1.5 py-2"><Real value={cycleName(real?.months, real?.bonus_months)} captured={cycle} /></td>
                            <td className="px-1.5 py-2"><Real value={real ? (RUBRO_LABELS[real.rubro] ?? real.rubro) : '—'} captured={rubro} /></td>
                          </>
                        )}
                        {!activated && (
                          <td className="px-1.5 py-2 sticky right-0 bg-white">
                            <div className="flex justify-end gap-1">
                              {p.status === 'pending' && canActivate && (
                                <button
                                  type="button"
                                  onClick={() => navigate('/tenants', { state: { activateProspect: p } })}
                                  className="inline-flex items-center gap-1 px-2 h-7 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap"
                                >
                                  <Rocket size={13} /> Activar
                                </button>
                              )}
                              {p.status === 'pending' && canManage && (
                                <>
                                  <button type="button" onClick={() => setEditing(p)} aria-label="Editar" title="Editar" className={iconButton}>
                                    <Pencil size={14} />
                                  </button>
                                  <button type="button" onClick={() => { setDiscarding(p); setReason('') }} aria-label="Descartar" title="Descartar" className={`${iconButton} text-red-600`}>
                                    <Ban size={14} />
                                  </button>
                                </>
                              )}
                              {p.status === 'discarded' && canManage && (
                                <button type="button" onClick={() => restore(p)} aria-label="Recuperar" title="Recuperar" className={iconButton}>
                                  <RotateCcw size={14} />
                                </button>
                              )}
                              {p.status === 'activating' && <span className="text-xs text-slate-400 self-center">Activando…</span>}
                            </div>
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={page}
              perPage={perPage}
              total={total}
              totalPages={totalPages}
              onPageChange={setPage}
              onPerPageChange={(n) => { setPerPage(n); setPage(1) }}
              itemLabel="prospectos"
            />
          </>
        )}
      </Card>

      {editing && (
        <ProspectFormModal
          prospect={editing === 'new' ? null : editing}
          options={options}
          onClose={() => setEditing(null)}
          onSaved={() => { load(); loadOptions() }}
        />
      )}

      <Modal open={!!discarding} onClose={() => setDiscarding(null)} title={`Descartar — ${discarding?.business_name ?? ''}`}>
        <form onSubmit={discard} className="space-y-3">
          <label className="block text-sm text-slate-600">
            ¿Por qué se descarta?
            <input
              autoFocus
              required
              maxLength={255}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDiscarding(null)} className="px-4 py-2 border border-slate-200 rounded-lg text-sm text-slate-700">
              Cancelar
            </button>
            <button type="submit" className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium">
              Descartar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
