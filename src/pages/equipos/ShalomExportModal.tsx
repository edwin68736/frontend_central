import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, Download } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import Spinner from '@/components/ui/Spinner'
import { shalomExport, type ShalomPreview, type ShalomRow } from '@/services/shalomExport.service'
import { apiError, BTN_PRIMARY, BTN_SECONDARY, INPUT, LABEL } from './common'

interface Choice {
  package: string
  quantity: string
  declaration: string
  includeSent: boolean
}

const EMPTY: Choice = { package: '', quantity: '1', declaration: '', includeSent: false }

const validQuantity = (q: string) => /^\d{1,3}$/.test(q) && Number(q) >= 1

/** El pedido puede entrar en el archivo (le puede faltar solo elegir tamaño o cantidad). */
const exportable = (r: ShalomRow, c: Choice) => !r.excluded && r.problems.length === 0 && (!r.sent || c.includeSent)

/**
 * Exportación de los pedidos elegidos al Excel de carga masiva de Shalom. El tamaño, la cantidad y la declaración jurada
 * no se guardan en el pedido: se eligen aquí. Lo que falta se muestra por pedido y ese pedido no entra en el archivo.
 */
export default function ShalomExportModal({ ids, onClose }: { ids: number[]; onClose: () => void }) {
  const open = ids.length > 0
  const [data, setData] = useState<ShalomPreview | null>(null)
  const [choices, setChoices] = useState<Record<number, Choice>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setData(null)
    setChoices({})
    setError('')
    shalomExport.preview(ids)
      .then((p) => { if (!cancelled) setData(p) })
      .catch((e) => { if (!cancelled) { toast.error(apiError(e, 'No se pudieron revisar los pedidos')); onClose() } })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ids.join(',')])

  const rows = data?.rows ?? []
  const choice = (id: number) => choices[id] ?? EMPTY
  const update = (id: number, patch: Partial<Choice>) => setChoices((s) => ({ ...s, [id]: { ...(s[id] ?? EMPTY), ...patch } }))
  const updateAll = (patch: Partial<Choice>) => setChoices((s) => Object.fromEntries(rows.map((r) => [r.order_id, { ...(s[r.order_id] ?? EMPTY), ...patch }])))

  const included = rows.filter((r) => exportable(r, choice(r.order_id)))
  const pending = included.filter((r) => !choice(r.order_id).package || !validQuantity(choice(r.order_id).quantity))
  const left = rows.length - included.length

  const download = async () => {
    setBusy(true)
    setError('')
    try {
      const { blob, filename } = await shalomExport.download(included.map((r) => {
        const c = choice(r.order_id)
        return { order_id: r.order_id, package: c.package, quantity: Number(c.quantity), declaration: c.declaration, include_sent: c.includeSent }
      }))
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.success(`Excel de Shalom generado con ${included.length} pedido(s)`)
    } catch (e) {
      setError(apiError(e, e instanceof Error ? e.message : 'No se pudo generar el Excel'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Exportar para Shalom" maxWidth="max-w-5xl">
      {!data ? <div className="flex justify-center py-10"><Spinner /></div> : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="sh-all-package" className={LABEL}>Tamaño para todos</label>
              <select id="sh-all-package" value="" onChange={(e) => e.target.value && updateAll({ package: e.target.value })} className={INPUT}>
                <option value="">Aplicar a todos…</option>
                {data.packages.map((p) => <option key={p.name} value={p.name}>{p.name}{p.weight > 0 ? ` (hasta ${p.weight} kg)` : ''}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="sh-all-declaration" className={LABEL}>Declaración jurada para todos (opcional)</label>
              <select id="sh-all-declaration" value="" onChange={(e) => e.target.value && updateAll({ declaration: e.target.value === '-' ? '' : e.target.value })} className={INPUT}>
                <option value="">Aplicar a todos…</option>
                <option value="-">En blanco</option>
                {data.declarations.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>

          {left > 0 && (
            <p role="alert" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              {left} de {rows.length} pedido(s) no entrarán en el archivo. Revisa el motivo en cada uno.
            </p>
          )}

          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {rows.map((r) => {
              const c = choice(r.order_id)
              const ok = exportable(r, c)
              return (
                <li key={r.order_id} aria-label={`Pedido ${r.order_number}`} className={`px-3 py-2.5 text-sm ${ok ? '' : 'bg-slate-50'}`}>
                  <p className="text-slate-800"><span className="font-semibold">N° {r.order_number}</span> · {r.customer_name}</p>
                  {r.excluded ? <p className="text-slate-500">No se exporta: {r.excluded}</p> : (
                    <>
                      <p className="text-xs text-slate-500">
                        Destinatario: {r.recipient_name || '—'} {r.recipient_doc} · Cel. {r.phone || '—'} · {r.origin || '—'} → {r.destination || '—'}
                      </p>
                      {r.problems.length > 0 && (
                        <ul className="mt-1 list-disc pl-5 text-xs text-red-700">{r.problems.map((p) => <li key={p}>{p}</li>)}</ul>
                      )}
                      {r.sent && r.problems.length === 0 && (
                        <label className="mt-1 flex items-center gap-2 text-xs text-amber-800">
                          <input type="checkbox" className="rounded" checked={c.includeSent} onChange={(e) => update(r.order_id, { includeSent: e.target.checked })} />
                          {r.sent}. Incluir de todos modos (puede duplicar el envío en Shalom)
                        </label>
                      )}
                      {ok && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          <select aria-label={`Tamaño del pedido ${r.order_number}`} value={c.package} onChange={(e) => update(r.order_id, { package: e.target.value })}
                            className={`${INPUT} !w-44 ${c.package ? '' : '!border-amber-400'}`}>
                            <option value="">Elige el tamaño…</option>
                            {data.packages.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
                          </select>
                          <input aria-label={`Cantidad del pedido ${r.order_number}`} type="number" min={1} max={999} value={c.quantity}
                            onChange={(e) => update(r.order_id, { quantity: e.target.value })} className={`${INPUT} !w-20`} />
                          <select aria-label={`Declaración del pedido ${r.order_number}`} value={c.declaration} onChange={(e) => update(r.order_id, { declaration: e.target.value })} className={`${INPUT} !w-auto max-w-full`}>
                            <option value="">Sin declaración</option>
                            {data.declarations.map((d) => <option key={d} value={d}>{d}</option>)}
                          </select>
                        </div>
                      )}
                    </>
                  )}
                </li>
              )
            })}
          </ul>

          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            {pending.length > 0 && <span className="text-xs text-amber-700">Falta tamaño o cantidad en {pending.length} pedido(s)</span>}
            <button type="button" className={BTN_SECONDARY} onClick={onClose}>Cerrar</button>
            <button type="button" className={BTN_PRIMARY} disabled={busy || included.length === 0 || pending.length > 0} onClick={() => void download()}>
              <Download size={16} /> {busy ? 'Generando…' : `Descargar Excel (${included.length})`}
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}
