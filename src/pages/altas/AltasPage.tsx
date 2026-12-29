import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Check, MessageCircle, Minus, NotebookPen } from 'lucide-react'
import { Card, CardBody } from '@/components/ui/Card'
import Spinner from '@/components/ui/Spinner'
import PaginationBar from '@/components/ui/PaginationBar'
import type { PerPageOption } from '@/services/pagination'
import { tenantsService, type Tenant, type TenantListParams, type TenantProfileOptions } from '@/services/tenants.service'
import { waNumber } from '@/pages/equipos/whatsapp'
import { TenantProfileModal } from '@/pages/tenants/TenantProfileModal'
import { TRAINING_LABELS } from '@/pages/tenants/entryTypes'
import { addDays, formatDay, limaDay } from '@/pages/vencimientos/expiry'

type Tab = 'any' | 'form' | 'training' | 'emission' | 'agenda'

const TABS: { key: Tab; label: string }[] = [
  { key: 'any', label: 'Todo lo pendiente' },
  { key: 'form', label: 'Sin formulario' },
  { key: 'training', label: 'Sin capacitar' },
  { key: 'emission', label: 'Sin emitir' },
  { key: 'agenda', label: 'Capacitaciones programadas' },
]

function Step({ done, label }: { done?: boolean; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${done ? 'text-emerald-700' : 'text-slate-400'}`}>
      {done ? <Check size={13} /> : <Minus size={13} />}
      {label}
    </span>
  )
}

export default function AltasPage() {
  const [tab, setTab] = useState<Tab>('any')
  const [days, setDays] = useState(60)
  const [rows, setRows] = useState<Tenant[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState<PerPageOption>(50)
  const [loading, setLoading] = useState(true)
  const [profileTenant, setProfileTenant] = useState<Tenant | null>(null)
  const [options, setOptions] = useState<TenantProfileOptions>({ sellers: [], channels: [] })
  // Solo se pinta la respuesta del último pedido.
  const request = useRef(0)

  const load = useCallback(async () => {
    const id = ++request.current
    setLoading(true)
    // La agenda muestra todas las programadas, sin importar cuándo se creó la empresa.
    const filter: TenantListParams =
      tab === 'agenda'
        ? { training: 'scheduled', sort: 'training', dir: 'asc' }
        : { onboarding: tab, created_from: addDays(limaDay(), -days), sort: 'created_at', dir: 'desc' }
    try {
      const res = await tenantsService.list({ ...filter, page, per_page: perPage })
      if (id !== request.current) return
      setRows(res.data)
      setTotal(res.total)
      setTotalPages(res.total_pages)
    } catch {
      if (id !== request.current) return
      setRows([])
      setTotal(0)
      toast.error('No se pudieron cargar las altas')
    } finally {
      if (id === request.current) setLoading(false)
    }
  }, [tab, days, page, perPage])

  useEffect(() => { load() }, [load])
  useEffect(() => { tenantsService.getProfileOptions().then(setOptions).catch(() => {}) }, [])

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">Altas</h1>
        <p className="text-sm text-slate-500">Qué le falta a cada empresa nueva. Los pasos se marcan en su ficha.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={tab === t.key}
            onClick={() => { setTab(t.key); setPage(1) }}
            className={`px-3 py-2 rounded-lg border text-sm font-medium ${
              tab === t.key ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
        {tab !== 'agenda' && (
          <select
            aria-label="Creadas en"
            value={days}
            onChange={(e) => { setDays(Number(e.target.value)); setPage(1) }}
            className="ml-auto px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
          >
            {[30, 60, 90, 180, 365].map((n) => <option key={n} value={n}>Creadas en los últimos {n} días</option>)}
          </select>
        )}
      </div>

      <Card>
        {loading ? (
          <CardBody><div className="flex justify-center py-10"><Spinner size={28} /></div></CardBody>
        ) : rows.length === 0 ? (
          <CardBody>
            <p className="text-center text-sm text-slate-400 py-8">
              {tab === 'agenda' ? 'No hay capacitaciones programadas.' : 'No hay altas pendientes en este periodo.'}
            </p>
          </CardBody>
        ) : (
          <>
            <p className="px-4 py-3 text-sm text-slate-500 border-b border-slate-100">{total} empresa(s)</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    {['Empresa', 'Creada', 'Pasos', 'Capacitación', 'Vendedor', ''].map((h) => (
                      <th key={h} className="px-4 py-3 text-left font-semibold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((t) => {
                    const p = t.profile
                    const phone = p?.contact_phone || t.phone || ''
                    const wa = waNumber(phone)
                    const [trainingDay, trainingTime] = (p?.training_at ?? '').split('T')
                    return (
                      <tr key={t.id}>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-700">{t.name}</div>
                          <div className="text-xs text-slate-400">{t.ruc || t.slug} · {phone || 'Sin celular'}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{formatDay(limaDay(new Date(t.created_at)))}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-x-3 gap-y-1">
                            <Step done={p?.form_received} label="Formulario" />
                            <Step done={p?.deposit_received} label="Adelanto" />
                            <Step done={p?.whatsapp_group} label="Grupo" />
                            <Step done={p?.printer_delivered} label="Ticketera" />
                            <Step done={t.has_emitted} label="Emitió" />
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="text-slate-700">{TRAINING_LABELS[p?.training_status ?? '']}</div>
                          {trainingDay && (
                            <div className="text-xs text-slate-400">
                              {formatDay(trainingDay)} {trainingTime}{p?.trainer && ` · ${p.trainer}`}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{p?.seller || '—'}</td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-2">
                            {wa && (
                              <a
                                href={`https://wa.me/${wa}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                              >
                                <MessageCircle size={13} /> WhatsApp
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setProfileTenant(t)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50"
                            >
                              <NotebookPen size={13} /> Ficha
                            </button>
                          </div>
                        </td>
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
              itemLabel="empresas"
            />
          </>
        )}
      </Card>

      {profileTenant && (
        <TenantProfileModal
          key={profileTenant.id}
          tenant={profileTenant}
          options={options}
          onClose={() => setProfileTenant(null)}
          onSaved={load}
        />
      )}
    </div>
  )
}
