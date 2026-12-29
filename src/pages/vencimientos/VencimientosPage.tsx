import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Check, MessageCircle, NotebookPen } from 'lucide-react'
import { Card, CardBody } from '@/components/ui/Card'
import Spinner from '@/components/ui/Spinner'
import PaginationBar from '@/components/ui/PaginationBar'
import type { PerPageOption } from '@/services/pagination'
import { useAuth } from '@/contexts/AuthContext'
import { tenantsService, type Tenant, type TenantProfileOptions } from '@/services/tenants.service'
import { waNumber } from '@/pages/equipos/whatsapp'
import { TenantProfileModal } from '@/pages/tenants/TenantProfileModal'
import { RANGES, daysBetween, formatDay, limaDay, rangeDates, reminderText, type ExpiryRange } from './expiry'

function dueLabel(days: number): string {
  if (days === 0) return 'Hoy'
  const unit = Math.abs(days) === 1 ? 'día' : 'días'
  return days > 0 ? `en ${days} ${unit}` : `hace ${-days} ${unit}`
}

export default function VencimientosPage() {
  const { hasPermission } = useAuth()
  const canEdit = hasPermission('empresas.update')
  const [range, setRange] = useState<ExpiryRange>('7')
  const [rows, setRows] = useState<Tenant[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState<PerPageOption>(50)
  const [loading, setLoading] = useState(true)
  const [marking, setMarking] = useState<number | null>(null)
  const [profileTenant, setProfileTenant] = useState<Tenant | null>(null)
  const [options, setOptions] = useState<TenantProfileOptions>({ sellers: [], channels: [] })
  // Solo se pinta la respuesta del último pedido (cambiar de pestaña rápido no mezcla listas).
  const request = useRef(0)
  const today = limaDay()

  const load = useCallback(async () => {
    const id = ++request.current
    setLoading(true)
    try {
      const { from, to } = rangeDates(range, limaDay())
      const res = await tenantsService.list({
        end_from: from,
        end_to: to,
        sort: 'end_date',
        dir: range === 'overdue' ? 'desc' : 'asc',
        page,
        per_page: perPage,
      })
      if (id !== request.current) return
      setRows(res.data)
      setTotal(res.total)
      setTotalPages(res.total_pages)
    } catch {
      if (id !== request.current) return
      setRows([])
      setTotal(0)
      toast.error('No se pudieron cargar los vencimientos')
    } finally {
      if (id === request.current) setLoading(false)
    }
  }, [range, page, perPage])

  useEffect(() => { load() }, [load])
  useEffect(() => { tenantsService.getProfileOptions().then(setOptions).catch(() => {}) }, [])

  const markNotified = async (t: Tenant, day: string) => {
    setMarking(t.id)
    try {
      const note = await tenantsService.addNote(t.id, `Se avisó del vencimiento del ${formatDay(day)}.`, '', day)
      setRows((prev) => prev.map((r) => (r.id === t.id ? { ...r, last_notice: note } : r)))
    } catch {
      toast.error('No se pudo marcar como avisado')
    } finally {
      setMarking(null)
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">Vencimientos</h1>
        <p className="text-sm text-slate-500">A quién avisar. El mensaje de WhatsApp se abre ya escrito; tú lo envías.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {RANGES.map((r) => (
          <button
            key={r.key}
            type="button"
            aria-pressed={range === r.key}
            onClick={() => { setRange(r.key); setPage(1) }}
            className={`px-3 py-2 rounded-lg border text-sm font-medium ${
              range === r.key ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      <Card>
        {loading ? (
          <CardBody><div className="flex justify-center py-10"><Spinner size={28} /></div></CardBody>
        ) : rows.length === 0 ? (
          <CardBody><p className="text-center text-sm text-slate-400 py-8">No hay empresas en este rango.</p></CardBody>
        ) : (
          <>
            <p className="px-4 py-3 text-sm text-slate-500 border-b border-slate-100">{total} empresa(s)</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    {['Empresa', 'Vence', 'Plan', 'Contacto', 'Vendedor', 'Aviso', ''].map((h) => (
                      <th key={h} className="px-4 py-3 text-left font-semibold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((t) => {
                    const day = t.subscription ? limaDay(new Date(t.subscription.end_date)) : ''
                    const phone = t.profile?.contact_phone || t.phone || ''
                    const wa = waNumber(phone)
                    const plan = t.plan_name || t.plan || ''
                    const notice = t.last_notice?.notice_for === day ? t.last_notice : undefined
                    const text = reminderText({
                      contact: t.profile?.contact_name ?? '',
                      company: t.name,
                      plan,
                      day,
                      today,
                      channel: t.profile?.channel ?? '',
                    })
                    return (
                      <tr key={t.id}>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-700">{t.name}</div>
                          <div className="text-xs text-slate-400">
                            {t.ruc || t.slug}
                            {t.status !== 'active' && <span className="ml-2 text-red-600">{t.status === 'suspended' ? 'Suspendida' : 'Inactiva'}</span>}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="text-slate-700">{formatDay(day)}</div>
                          <div className={`text-xs ${day < today ? 'text-red-600' : 'text-amber-600'}`}>{dueLabel(daysBetween(today, day))}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{plan || '—'}</td>
                        <td className="px-4 py-3 text-slate-600">
                          <div>{t.profile?.contact_name || '—'}</div>
                          <div className="text-xs text-slate-400">{phone || 'Sin celular'}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{t.profile?.seller || '—'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {notice ? (
                            <div className="text-emerald-700 text-xs" title={notice.author_email}>
                              <Check size={13} className="inline mr-1" />
                              Avisado el {formatDay(limaDay(new Date(notice.created_at)))}
                            </div>
                          ) : canEdit ? (
                            <button
                              type="button"
                              disabled={marking === t.id}
                              onClick={() => markNotified(t, day)}
                              className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            >
                              Marcar avisado
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">Sin avisar</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-2">
                            {wa && (
                              <a
                                href={`https://wa.me/${wa}?text=${encodeURIComponent(text)}`}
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
