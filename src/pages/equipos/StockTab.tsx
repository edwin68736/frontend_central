import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Download, History, PackagePlus, SlidersHorizontal, PackageMinus, Search } from 'lucide-react'
import { writeXlsx } from 'hucre'
import { downloadXlsxBytes } from '@/utils/downloadXlsx'
import Modal from '@/components/ui/Modal'
import Spinner from '@/components/ui/Spinner'
import { useAuth } from '@/contexts/AuthContext'
import {
  equiposService,
  EQUIP_KIND_LABEL,
  type DamagedEntry,
  type EquipKind,
  type EquipMovement,
  type EquipStockRow,
  type MovementKind,
} from '@/services/equipos.service'
import PaginationBar from '@/components/ui/PaginationBar'
import SearchSelect from '@/components/ui/SearchSelect'
import { equiposWarehouses, type Warehouse } from '@/services/equiposWarehouses.service'
import { useConfirm } from './ConfirmProvider'
import { fmtDate } from './ordersCommon'
import { useDebounced, usePaging } from './hooks'
import { apiError, BTN_PRIMARY, BTN_SECONDARY, currentPeriod, formatDateTime, INPUT, LABEL, SemaphoreBadge } from './common'

const MOVEMENT_LABEL: Record<string, string> = {
  apertura: 'Stock inicial',
  ingreso: 'Ingreso',
  salida_pedido: 'Salida por pedido',
  salida_reenvio: 'Salida por reenvío',
  reingreso_retorno: 'Reingreso por retorno',
  ajuste: 'Ajuste',
  baja: 'Baja',
  transferencia_salida: 'Transferencia (sale)',
  transferencia_ingreso: 'Transferencia (llega)',
}

const num = (n: number) => (n === 0 ? <span className="text-slate-300">0</span> : n)

export default function StockTab() {
  const { hasPermission } = useAuth()
  const canAdjust = hasPermission('equipos.stock_adjust')
  const [period, setPeriod] = useState(currentPeriod())
  const [rows, setRows] = useState<EquipStockRow[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<'' | EquipKind>('')
  const [onlyLow, setOnlyLow] = useState(false)

  const [kardex, setKardex] = useState<EquipStockRow | null>(null)
  const [moves, setMoves] = useState<EquipMovement[]>([])
  const [movesLoading, setMovesLoading] = useState(false)
  // Historial de dañados de un producto
  const [dmgFor, setDmgFor] = useState<EquipStockRow | null>(null)
  const [dmgRows, setDmgRows] = useState<DamagedEntry[]>([])
  const [dmgLoading, setDmgLoading] = useState(false)
  const openDamaged = async (r: EquipStockRow) => {
    setDmgFor(r); setDmgRows([]); setDmgLoading(true)
    try { setDmgRows(await equiposService.damagedHistory(r.product_id)) } catch (e) { toast.error(apiError(e, 'No se pudo cargar el historial de dañados')) } finally { setDmgLoading(false) }
  }

  const [form, setForm] = useState<{ open: boolean; productId: number | ''; type: MovementKind; qty: string; date: string; note: string; cost: string }>({
    open: false, productId: '', type: 'ingreso', qty: '', date: '', note: '', cost: '',
  })
  const [saving, setSaving] = useState(false)
  const confirm = useConfirm()
  const dq = useDebounced(q, 450)
  // Almacenes: el ingreso de mercadería importada suele ir al depósito; lo demás, al Almacén 1.
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [warehouseId, setWarehouseId] = useState<number | ''>('')
  useEffect(() => { equiposWarehouses.list().then(setWarehouses).catch(() => setWarehouses([])) }, [])
  const mainWh = warehouses.find((w) => w.is_default)
  const depotWh = warehouses.find((w) => !w.is_default)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const r = await equiposService.stock(period)
      setRows(r.rows)
    } catch (e) {
      toast.error(apiError(e, 'No se pudo cargar el stock'))
    } finally {
      setLoading(false)
    }
  }, [period])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(() => {
    const term = dq.trim().toLowerCase()
    return rows.filter(
      (r) =>
        (!term || r.code.toLowerCase().includes(term) || r.name.toLowerCase().includes(term)) &&
        (!kind || r.kind === kind) &&
        (!onlyLow || r.semaphore === 'bajo'),
    )
  }, [rows, dq, kind, onlyLow])
  const stockP = usePaging(filtered, 25)
  const movesP = usePaging(moves, 25)

  const totals = useMemo(
    () =>
      filtered.reduce(
        (a, r) => ({
          opening: a.opening + r.opening,
          ing: a.ing + r.ingresos,
          adj: a.adj + r.adjustments,
          di: a.di + r.direct_independiente,
          dp: a.dp + r.direct_promo_tk,
          ci: a.ci + r.combo_independiente,
          cp: a.cp + r.combo_promo_tk,
          out: a.out + r.total_out,
          re: a.re + r.reingresos,
          cur: a.cur + r.current,
        }),
        { opening: 0, ing: 0, adj: 0, di: 0, dp: 0, ci: 0, cp: 0, out: 0, re: 0, cur: 0 },
      ),
    [filtered],
  )
  const lowCount = rows.filter((r) => r.semaphore === 'bajo').length

  const exportXlsx = async () => {
    if (rows.length === 0) return toast.error('No hay stock para exportar')
    const header = [
      'Código', 'Producto', 'Tipo', 'Stock inicial', 'Ingresos', 'Salidas directas indep.', 'Salidas directas promo TK',
      'Salidas combos indep.', 'Salidas combos promo TK', 'Total salidas', 'Reingresos', 'Ajustes', 'Stock actual', 'Dañados',
      'Umbral amarillo', 'Umbral verde', 'Semáforo',
    ]
    const body = rows.map((r) => [
      r.code, r.name, EQUIP_KIND_LABEL[r.kind], r.opening, r.ingresos, r.direct_independiente, r.direct_promo_tk,
      r.combo_independiente, r.combo_promo_tk, r.total_out, r.reingresos, r.adjustments, r.current, r.damaged ?? 0,
      r.yellow_threshold, r.green_threshold, r.semaphore,
    ])
    try {
      const bytes = await writeXlsx({ sheets: [{ name: `Stock ${period}`, rows: [header, ...body] }] })
      downloadXlsxBytes(bytes, `stock-equipos-${period}.xlsx`)
    } catch (e) {
      toast.error(apiError(e, 'No se pudo generar el Excel'))
    }
  }

  const openKardex = async (r: EquipStockRow) => {
    setKardex(r)
    setMoves([])
    setMovesLoading(true)
    try {
      setMoves(await equiposService.movements(r.product_id))
    } catch (e) {
      toast.error(apiError(e, 'No se pudo cargar el kardex'))
    } finally {
      setMovesLoading(false)
    }
  }

  const openForm = (type: MovementKind, productId?: number) =>
    setForm({ open: true, productId: productId ?? '', type, qty: '', date: '', note: '', cost: '' })

  const submit = async () => {
    const qty = Number(form.qty)
    if (!form.productId) return toast.error('Elige el producto')
    if (!Number.isInteger(qty) || qty === 0) return toast.error('La cantidad debe ser un entero distinto de cero')
    if (form.type !== 'ajuste' && qty < 0) return toast.error('Ingresa la cantidad en positivo')
    if (!form.note.trim()) return toast.error('La nota es obligatoria (ej. «Reposición 2026-09-03»)')
    const prod = rows.find((r) => r.product_id === Number(form.productId))
    const sensitive = form.type === 'ajuste' || form.type === 'baja'
    const verb = { ingreso: 'un ingreso de', ajuste: 'un ajuste de', baja: 'una baja de', apertura: 'un stock inicial de' }[form.type]
    const ok = await confirm({
      title: 'Registrar movimiento de stock',
      message: `Se registrará ${verb} ${qty} unidad(es) de ${prod?.code ?? 'producto'}.${sensitive ? ' Los ajustes y bajas requieren tu PIN.' : ''}`,
      pin: sensitive, danger: form.type === 'baja', confirmLabel: 'Registrar',
    })
    if (!ok) return
    setSaving(true)
    try {
      await equiposService.addMovement({
        product_id: Number(form.productId),
        movement_type: form.type,
        quantity: qty,
        occurred_at: form.date ? new Date(`${form.date}T12:00:00`).toISOString() : undefined,
        note: form.note.trim(),
        unit_cost: form.type === 'ingreso' && form.cost !== '' ? Number(form.cost) : undefined,
        warehouse_id: warehouseId === '' ? undefined : Number(warehouseId),
      }, ok.pin || undefined)
      toast.success('Movimiento registrado')
      setForm((f) => ({ ...f, open: false }))
      void load()
      if (kardex && kardex.product_id === Number(form.productId)) void openKardex(kardex)
    } catch (e) {
      toast.error(apiError(e, 'No se pudo registrar el movimiento'))
    } finally {
      setSaving(false)
    }
  }

  const typeTitle = { ingreso: 'Ingreso de mercadería', ajuste: 'Ajuste de stock', baja: 'Baja de stock', apertura: 'Stock inicial' }[form.type]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className={LABEL}>Mes</label>
          <input type="month" value={period} onChange={(e) => e.target.value && setPeriod(e.target.value)} className={INPUT + ' w-44'} />
        </div>
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <label className={LABEL}>Buscar</label>
          <Search size={15} className="absolute left-3 top-[2.35rem] text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Código o nombre…" className={INPUT + ' pl-9'} />
        </div>
        <div>
          <label className={LABEL}>Tipo</label>
          <select value={kind} onChange={(e) => setKind(e.target.value as '' | EquipKind)} className={INPUT + ' w-44'}>
            <option value="">Todos</option>
            {(Object.keys(EQUIP_KIND_LABEL) as EquipKind[]).map((k) => (
              <option key={k} value={k}>{EQUIP_KIND_LABEL[k]}</option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700 pb-2 cursor-pointer">
          <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} className="rounded" />
          Solo stock bajo{lowCount > 0 && <span className="text-red-600 font-medium">({lowCount})</span>}
        </label>
        <button type="button" className={BTN_SECONDARY + (canAdjust ? '' : ' ml-auto')} onClick={() => void exportXlsx()} disabled={loading || rows.length === 0} title="Descarga todo el stock del mes seleccionado, sin filtros">
          <Download size={14} /> Excel
        </button>
        {canAdjust && (
          <div className="flex gap-2 ml-auto">
            <button type="button" className={BTN_PRIMARY} onClick={() => openForm('ingreso')}><PackagePlus size={16} /> Ingreso</button>
            <button type="button" className={BTN_SECONDARY} onClick={() => openForm('ajuste')}><SlidersHorizontal size={14} /> Ajuste</button>
            <button type="button" className={BTN_SECONDARY} onClick={() => openForm('baja')}><PackageMinus size={14} /> Baja</button>
          </div>
        )}
      </div>

      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-16"><Spinner /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wide">
                <tr>
                  <th rowSpan={2} className="px-3 py-2 text-left">Producto</th>
                  <th rowSpan={2} className="px-3 py-2 text-right">Inicial</th>
                  <th rowSpan={2} className="px-3 py-2 text-right" title="Reposiciones del mes">Ingresos</th>
                  <th colSpan={2} className="px-3 py-1 text-center border-l border-slate-200">Salidas directas</th>
                  <th colSpan={2} className="px-3 py-1 text-center border-l border-slate-200">Salidas por combos</th>
                  <th rowSpan={2} className="px-3 py-2 text-right border-l border-slate-200">Total sal.</th>
                  <th rowSpan={2} className="px-3 py-2 text-right">Reingr.</th>
                  <th rowSpan={2} className="px-3 py-2 text-right" title="Ajustes y bajas del mes (con signo)">Ajustes</th>
                  <th rowSpan={2} className="px-3 py-2 text-right border-l border-slate-200">Stock actual</th>
                  <th rowSpan={2} className="px-3 py-2 text-right" title="Equipos recibidos dañados en retornos: no vuelven al stock">Dañados</th>
                  <th rowSpan={2} className="px-3 py-2 text-center">Semáforo</th>
                  <th rowSpan={2} className="px-3 py-2" />
                </tr>
                <tr>
                  <th className="px-3 py-1 text-right border-l border-slate-200 normal-case font-medium">Indep.</th>
                  <th className="px-3 py-1 text-right normal-case font-medium">Promo TK</th>
                  <th className="px-3 py-1 text-right border-l border-slate-200 normal-case font-medium">Indep.</th>
                  <th className="px-3 py-1 text-right normal-case font-medium">Promo TK</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {stockP.rows.map((r) => (
                  <tr key={r.product_id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2">
                      <p className="font-medium text-slate-800">{r.code}</p>
                      <p className="text-xs text-slate-400">{EQUIP_KIND_LABEL[r.kind]} · umbrales {r.yellow_threshold}/{r.green_threshold}</p>
                    </td>
                    <td className="px-3 py-2 text-right">{num(r.opening)}</td>
                    <td className="px-3 py-2 text-right text-emerald-700">{num(r.ingresos)}</td>
                    <td className="px-3 py-2 text-right border-l border-slate-100">{num(r.direct_independiente)}</td>
                    <td className="px-3 py-2 text-right">{num(r.direct_promo_tk)}</td>
                    <td className="px-3 py-2 text-right border-l border-slate-100">{num(r.combo_independiente)}</td>
                    <td className="px-3 py-2 text-right">{num(r.combo_promo_tk)}</td>
                    <td className="px-3 py-2 text-right font-medium border-l border-slate-100">{num(r.total_out)}</td>
                    <td className="px-3 py-2 text-right">{num(r.reingresos)}</td>
                    <td className="px-3 py-2 text-right">{num(r.adjustments)}</td>
                    <td className={`px-3 py-2 text-right font-semibold border-l border-slate-100 ${r.current < 0 ? 'text-red-600' : 'text-slate-800'}`}>{r.current}</td>
                    <td className={`px-3 py-2 text-right ${(r.damaged ?? 0) > 0 ? 'font-medium text-red-600' : 'text-slate-400'}`}><span>{num(r.damaged ?? 0)}</span>{(r.damaged ?? 0) > 0 && <button type="button" onClick={() => void openDamaged(r)} title="Ver historial de dañados" aria-label={`Ver historial de dañados de ${r.code}`} className="ml-1.5 inline-flex align-middle p-1 rounded text-slate-400 hover:text-red-600 hover:bg-slate-100"><History size={13} /></button>}</td>
                    <td className="px-3 py-2 text-center"><SemaphoreBadge value={r.semaphore} /></td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <button type="button" className={BTN_SECONDARY} onClick={() => void openKardex(r)} title="Ver kardex del producto">
                        <History size={13} /> Kardex
                      </button>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={13} className="px-4 py-12 text-center text-slate-400">No hay productos para mostrar</td></tr>
                )}
              </tbody>
              {filtered.length > 0 && (
                <tfoot className="bg-slate-50 font-semibold text-slate-700 tabular-nums">
                  <tr>
                    <td className="px-3 py-2">Totales ({filtered.length})</td>
                    <td className="px-3 py-2 text-right">{totals.opening}</td>
                    <td className="px-3 py-2 text-right">{totals.ing}</td>
                    <td className="px-3 py-2 text-right border-l border-slate-200">{totals.di}</td>
                    <td className="px-3 py-2 text-right">{totals.dp}</td>
                    <td className="px-3 py-2 text-right border-l border-slate-200">{totals.ci}</td>
                    <td className="px-3 py-2 text-right">{totals.cp}</td>
                    <td className="px-3 py-2 text-right border-l border-slate-200">{totals.out}</td>
                    <td className="px-3 py-2 text-right">{totals.re}</td>
                    <td className="px-3 py-2 text-right">{totals.adj}</td>
                    <td className="px-3 py-2 text-right border-l border-slate-200">{totals.cur}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
        {filtered.length > 0 && <PaginationBar {...stockP.barProps} itemLabel="productos" />}
      </section>
      <p className="text-xs text-slate-400">
        El stock sale del kardex de cada producto (no de fórmulas): inicial + ingresos + reingresos + ajustes − salidas = stock actual (al cierre del mes elegido). Las salidas
        vienen de los pedidos y de los componentes de los combos, separadas por tipo de salida.
      </p>

      <Modal open={!!dmgFor} onClose={() => setDmgFor(null)} title={dmgFor ? `Dañados — ${dmgFor.code}` : ''} maxWidth="max-w-3xl">
        {dmgFor && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">Retornos recibidos en estado «dañado» que suman a este producto. No vuelven al stock.</p>
            {dmgLoading ? <div className="flex justify-center py-8"><Spinner /></div> : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-slate-500 bg-slate-50 border-b border-slate-200"><th className="px-3 py-2">Recibido</th><th className="px-3">Retorno</th><th className="px-3">Pedido</th><th className="px-3">Cliente</th><th className="px-3 text-right">Cant.</th><th className="px-3">Observaciones</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {dmgRows.map((e) => (
                      <tr key={e.return_id}><td className="px-3 py-2 whitespace-nowrap">{fmtDate(e.received_at)}</td><td className="px-3">N° {e.return_number}</td><td className="px-3">{e.order_id ? `N° ${e.order_number}` : '—'}</td><td className="px-3">{e.customer_name}</td><td className="px-3 text-right font-medium text-red-600">{e.quantity}</td><td className="px-3 text-slate-500">{e.notes}</td></tr>
                    ))}
                    {dmgRows.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-400">Sin retornos dañados registrados.</td></tr>}
                  </tbody>
                  {dmgRows.length > 0 && <tfoot><tr className="bg-slate-50 font-semibold text-slate-700"><td className="px-3 py-2" colSpan={4}>Total</td><td className="px-3 text-right text-red-600">{dmgRows.reduce((a, e) => a + e.quantity, 0)}</td><td /></tr></tfoot>}
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={!!kardex} onClose={() => setKardex(null)} title={kardex ? `Kardex — ${kardex.code}` : ''} maxWidth="max-w-3xl">
        {kardex && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">Stock del mes: <strong className="text-slate-800">{kardex.current}</strong> <SemaphoreBadge value={kardex.semaphore} /></span>
              {canAdjust && (
                <div className="flex gap-2">
                  <button type="button" className={BTN_SECONDARY} onClick={() => openForm('ingreso', kardex.product_id)}><PackagePlus size={13} /> Ingreso</button>
                  <button type="button" className={BTN_SECONDARY} onClick={() => openForm('ajuste', kardex.product_id)}><SlidersHorizontal size={13} /> Ajuste</button>
                </div>
              )}
            </div>
            {movesLoading ? (
              <div className="flex justify-center py-10"><Spinner /></div>
            ) : (
              <div className="max-h-[55vh] overflow-y-auto border border-slate-200 rounded-lg">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500 sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-left">Fecha</th>
                      <th className="px-3 py-2 text-left">Movimiento</th>
                      <th className="px-3 py-2 text-right">Cant.</th>
                      <th className="px-3 py-2 text-left">Detalle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {movesP.rows.map((m) => (
                      <tr key={m.id}>
                        <td className="px-3 py-1.5 whitespace-nowrap text-slate-600">{formatDateTime(m.occurred_at)}</td>
                        <td className="px-3 py-1.5">{MOVEMENT_LABEL[m.movement_type] ?? m.movement_type}</td>
                        <td className={`px-3 py-1.5 text-right tabular-nums font-medium ${m.quantity < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</td>
                        <td className="px-3 py-1.5 text-slate-500 text-xs">
                          {[
                            m.order_number != null ? `Pedido ${m.order_number}` : '',
                            m.combo_code ? `vía ${m.combo_code}` : '',
                            m.sale_type_snapshot === 'promo_tk' ? 'Promo TK' : '',
                            m.note,
                          ].filter(Boolean).join(' · ')}
                        </td>
                      </tr>
                    ))}
                    {moves.length === 0 && <tr><td colSpan={4} className="px-3 py-8 text-center text-slate-400">Sin movimientos</td></tr>}
                  </tbody>
                </table>
              </div>
            )}
            {!movesLoading && moves.length > 0 && <PaginationBar {...movesP.barProps} itemLabel="movimientos" />}
          </div>
        )}
      </Modal>

      <Modal open={form.open} onClose={() => setForm((f) => ({ ...f, open: false }))} title={typeTitle}>
        <div className="space-y-3">
          <div>
            <label className={LABEL}>Producto *</label>
            <SearchSelect value={form.productId === '' ? null : form.productId} placeholder="Selecciona…" searchPlaceholder="Buscar producto…"
              options={rows.map((r) => ({ value: r.product_id, label: r.code, hint: r.name !== r.code ? r.name : undefined }))}
              onChange={(v) => setForm((f) => ({ ...f, productId: v ? Number(v) : '' }))} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL}>Cantidad * {form.type === 'ajuste' && <span className="text-slate-400 font-normal">(− resta)</span>}</label>
              <input type="number" step={1} value={form.qty} onChange={(e) => setForm((f) => ({ ...f, qty: e.target.value }))} className={INPUT} />
            </div>
            <div>
              <label className={LABEL}>Fecha (opcional)</label>
              <input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} className={INPUT} />
            </div>
          </div>
          {warehouses.length > 1 && (
            <div>
              <label className={LABEL}>Almacén</label>
              <select value={warehouseId === '' ? (mainWh?.id ?? '') : warehouseId} onChange={(e) => setWarehouseId(e.target.value ? Number(e.target.value) : '')} className={INPUT}>
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}{w.is_default ? ' · el que vende' : ''}</option>)}
              </select>
              {form.type === 'ingreso' && depotWh && <p className="text-[11px] text-slate-500 mt-0.5">Mercadería importada: ingrésala a {depotWh.name} y luego pídela al Almacén 1 con un requerimiento.</p>}
            </div>
          )}
          {form.type === 'ingreso' && (
            <div>
              <label className={LABEL}>Costo unitario de compra (opcional)</label>
              <input type="number" min={0} step="0.01" value={form.cost} onChange={(e) => setForm((f) => ({ ...f, cost: e.target.value }))} placeholder="Para calcular la utilidad" className={INPUT} />
            </div>
          )}
          <div>
            <label className={LABEL}>Nota * <span className="text-slate-400 font-normal">(queda en el kardex y en auditoría)</span></label>
            <input value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} placeholder="Ej. Reposición 2026-09-03" className={INPUT} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className={BTN_SECONDARY} onClick={() => setForm((f) => ({ ...f, open: false }))}>Cancelar</button>
            <button type="button" className={BTN_PRIMARY} disabled={saving} onClick={() => void submit()}>{saving ? 'Guardando…' : 'Registrar'}</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
