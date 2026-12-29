import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, Plus, Search, Trash2 } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import Spinner from '@/components/ui/Spinner'
import SearchSelect from '@/components/ui/SearchSelect'
import {
  equiposService, type EquipAgency, type EquipCarrier, type EquipCombo, type EquipProduct,
} from '@/services/equipos.service'
import {
  equiposOrders, negativeStockItems, type DeliveryMode, type EquipCustomerRow, type LineType,
  type NegativeStockItem, type OrderInput, type OrderItemInput, type OrderView, type SaleType,
} from '@/services/equiposOrders.service'
import { apiError, BTN_PRIMARY, BTN_SECONDARY, INPUT, LABEL } from './common'
import { money, toDateInput, todayISO } from './ordersCommon'
import { useDebounced } from './hooks'
import ShalomLocationSelects from './ShalomLocationSelects'
import { useConfirm } from './ConfirmProvider'

const DEPARTMENTS = ['Amazonas', 'Áncash', 'Apurímac', 'Arequipa', 'Ayacucho', 'Cajamarca', 'Callao', 'Cusco', 'Huancavelica', 'Huánuco', 'Ica', 'Junín', 'La Libertad', 'Lambayeque', 'Lima', 'Loreto', 'Madre de Dios', 'Moquegua', 'Pasco', 'Piura', 'Puno', 'San Martín', 'Tacna', 'Tumbes', 'Ucayali']

const emptyItem = (): OrderItemInput => ({ line_type: 'producto', product_id: null, combo_id: null, description: '', plan_months: 0, quantity: 1, unit_price: 0, is_courtesy: false, notes: '' })

const emptyShipment = (carrierId: number | null) => ({
  carrier_id: carrierId, guide_number: '', destination_agency: '', destination_department: '', destination_province: '',
  destination_district: '', delivery_mode: 'agencia' as DeliveryMode, scheduled_dispatch_date: '', notes: '',
  origin_agency_id: null as number | null, destination_agency_id: null as number | null,
})

const emptyForm = (carrierId: number | null): OrderInput => ({
  customer_id: null, customer_name: '', customer_doc_type: 'DNI', customer_doc_number: '', contact_doc_type: 'DNI', contact_dni: '', contact_name: '', customer_phone: '',
  save_customer: true, sale_type: 'independiente', order_date: todayISO(), billing_doc_type: 'ninguno', notes: '',
  items: [emptyItem()], shipment: emptyShipment(carrierId),
})

function fromView(o: OrderView): OrderInput {
  return {
    customer_id: o.customer_id, customer_name: o.customer_name, customer_doc_type: o.customer_doc_type || 'DNI',
    customer_doc_number: o.customer_doc_number, contact_doc_type: o.contact_doc_type || 'DNI', contact_dni: o.contact_dni, contact_name: o.contact_name ?? '', customer_phone: o.customer_phone, save_customer: false,
    sale_type: o.sale_type, order_date: toDateInput(o.order_date), billing_doc_type: o.billing_doc_type || 'ninguno', notes: o.notes,
    items: o.items.map((i) => ({
      line_type: i.line_type, product_id: i.product_id, combo_id: i.combo_id, description: i.description, plan_months: i.plan_months,
      quantity: i.quantity, unit_price: i.unit_price, is_courtesy: i.is_courtesy, notes: i.notes,
    })),
    shipment: o.shipment
      ? {
          carrier_id: o.shipment.carrier_id, guide_number: o.shipment.guide_number, destination_agency: o.shipment.destination_agency,
          destination_department: o.shipment.destination_department, destination_province: o.shipment.destination_province,
          destination_district: o.shipment.destination_district, delivery_mode: o.shipment.delivery_mode,
          scheduled_dispatch_date: toDateInput(o.shipment.scheduled_dispatch_date), notes: o.shipment.notes, freight_cost: o.shipment.freight_cost,
          origin_agency_id: o.shipment.origin_agency_id, destination_agency_id: o.shipment.destination_agency_id,
        }
      : null,
  }
}

interface Props {
  open: boolean
  onClose: () => void
  /** Si se indica, se edita ese pedido; si no, se crea uno nuevo. */
  orderId?: number
  onSaved: (order: OrderView) => void
}

export default function OrderEditor({ open, onClose, orderId, onSaved }: Props) {
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [products, setProducts] = useState<EquipProduct[]>([])
  const [combos, setCombos] = useState<EquipCombo[]>([])
  const [carriers, setCarriers] = useState<EquipCarrier[]>([])
  const [plans, setPlans] = useState<{ id: number; name: string; months: number; price: number }[]>([])
  const [form, setForm] = useState<OrderInput>(emptyForm(null))
  const [status, setStatus] = useState<string>('borrador')
  const [createdId, setCreatedId] = useState<number | null>(null)
  const [neg, setNeg] = useState<{ items: NegativeStockItem[]; note: string; run: (note: string) => Promise<void> } | null>(null)
  const [search, setSearch] = useState('')
  const [found, setFound] = useState<EquipCustomerRow[]>([])
  const ask = useConfirm()
  const [verified, setVerified] = useState('')
  const [looking, setLooking] = useState(false)
  const [otherPickup, setOtherPickup] = useState(false)
  const [lookingPickup, setLookingPickup] = useState(false)
  const [agencies, setAgencies] = useState<EquipAgency[]>([])
  const [manualAgency, setManualAgency] = useState(false)

  useEffect(() => {
    if (!open) return
    setNeg(null); setSearch(''); setFound([]); setCreatedId(null)
    let alive = true
    ;(async () => {
      setLoading(true)
      try {
        const [p, c, ca, pl] = await Promise.all([equiposService.listProducts(), equiposService.listCombos(), equiposService.listCarriers(false), equiposOrders.listPlans().catch(() => [])])
        if (!alive) return
        setProducts(p.products); setCombos(c); setCarriers(ca); setPlans(pl)
        const def = ca.find((x) => x.is_default)?.id ?? ca[0]?.id ?? null
        if (orderId) {
          const o = await equiposOrders.getOrder(orderId)
          if (!alive) return
          const view = fromView(o)
          const sh = view.shipment
          // Pedidos guardados sin origen: se propone el de por defecto del transportista.
          if (sh && sh.delivery_mode === 'agencia' && !sh.origin_agency_id) sh.origin_agency_id = ca.find((x) => x.id === sh.carrier_id)?.default_origin_agency_id ?? null
          setForm(view); setStatus(o.status); setOtherPickup(!!(o.contact_dni || o.contact_name))
          setManualAgency(!o.shipment?.destination_agency_id && !!o.shipment?.destination_agency)
        } else {
          {
            const f = emptyForm(def)
            if (f.shipment) f.shipment.origin_agency_id = ca.find((x) => x.id === def)?.default_origin_agency_id ?? null
            setForm(f); setStatus('borrador'); setOtherPickup(false); setManualAgency(false)
          }
        }
      } catch (e) {
        toast.error(apiError(e, 'No se pudo cargar el formulario'))
        onClose()
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, orderId])

  const set = <K extends keyof OrderInput>(k: K, v: OrderInput[K]) => setForm((f) => ({ ...f, [k]: v }))
  const setItem = (i: number, patch: Partial<OrderItemInput>) =>
    setForm((f) => ({ ...f, items: f.items.map((it, idx) => (idx === i ? { ...it, ...patch } : it)) }))
  const setShip = (patch: Partial<NonNullable<OrderInput['shipment']>>) =>
    setForm((f) => ({ ...f, shipment: { ...(f.shipment ?? emptyShipment(null)), ...patch } }))

  const refPrice = (it: OrderItemInput): number => {
    if (it.line_type === 'producto') { const p = products.find((x) => x.id === it.product_id); return p?.reference_price || p?.last_price || 0 }
    if (it.line_type === 'combo') return combos.find((c) => c.id === it.combo_id)?.reference_price ?? 0
    return 0
  }

  // Agencias del transportista elegido (si las tiene cargadas): el destino se elige por departamento → provincia → distrito → agencia.
  const carrier = carriers.find((c) => c.id === form.shipment?.carrier_id)
  const carrierId = carrier?.id
  const hasAgencies = (carrier?.agency_count ?? 0) > 0
  useEffect(() => {
    if (!open || !carrierId || !hasAgencies) { setAgencies([]); return }
    let alive = true
    equiposService.listAgencies(carrierId, false).then((r) => alive && setAgencies(r)).catch(() => alive && setAgencies([]))
    return () => { alive = false }
  }, [open, carrierId, hasAgencies])
  const selDep = form.shipment?.destination_department ?? ''
  const selProv = form.shipment?.destination_province ?? ''
  const selDist = form.shipment?.destination_district ?? ''
  const agDepartments = useMemo(() => [...new Set(agencies.map((a) => a.department).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')), [agencies])
  const agProvinces = useMemo(() => [...new Set(agencies.filter((a) => a.department === selDep).map((a) => a.province).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')), [agencies, selDep])
  const agDistricts = useMemo(() => [...new Set(agencies.filter((a) => a.department === selDep && (!selProv || a.province === selProv)).map((a) => a.district).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')), [agencies, selDep, selProv])
  const agOptions = useMemo(() => agencies
    .filter((a) => !selDep || (a.department === selDep && (!selProv || a.province === selProv) && (!selDist || a.district === selDist)))
    .map((a) => ({ value: a.id, label: a.name, hint: [a.district, a.province, a.department].filter(Boolean).join(' · ') + (a.address ? ` — ${a.address}` : '') })), [agencies, selDep, selProv, selDist])
  const originOptions = useMemo(() => agencies
    .map((a) => ({ value: a.id, label: a.name, hint: [a.district, a.province, a.department].filter(Boolean).join(' · ') + (a.address ? ` — ${a.address}` : '') })), [agencies])
  const pickAgency = (id: number | null) => {
    const a = agencies.find((x) => x.id === id)
    if (!a) return setShip({ destination_agency_id: null, destination_agency: '' })
    setShip({
      destination_agency_id: a.id, destination_agency: a.address ? `${a.name} - ${a.address}` : a.name,
      ...(a.department ? { destination_department: a.department, destination_province: a.province, destination_district: a.district } : {}),
    })
  }
  // Campos de texto del destino (agencia escrita a mano). Con Shalom activo se reemplazan por los selectores de ubicación.
  const manualPlaceFields = (
    <>
                    <div>
                      <label className={LABEL}>Departamento</label>
                      <input list="equip-deps" value={form.shipment?.destination_department ?? ''} onChange={(e) => setShip({ destination_department: e.target.value })} className={INPUT} />
                      <datalist id="equip-deps">{DEPARTMENTS.map((d) => <option key={d} value={d} />)}</datalist>
                    </div>
                    <div><label className={LABEL}>Provincia</label><input value={form.shipment?.destination_province ?? ''} onChange={(e) => setShip({ destination_province: e.target.value })} className={INPUT} /></div>
                    <div><label className={LABEL}>Distrito</label><input value={form.shipment?.destination_district ?? ''} onChange={(e) => setShip({ destination_district: e.target.value })} className={INPUT} /></div>
    </>
  )
  // 'pendiente_recojo' es el valor antiguo de "recojo en oficina": se muestra como oficina y se conserva si no se cambia.
  const isAgency = (form.shipment?.delivery_mode ?? 'agencia') === 'agencia'
  const changeMode = (mode: 'agencia' | 'oficina') => {
    setManualAgency(false)
    if (mode === 'agencia') {
      const def = carriers.find((x) => x.is_default) ?? carriers[0]
      const cid = form.shipment?.carrier_id ?? def?.id ?? null
      const c = carriers.find((x) => x.id === cid)
      setShip({ delivery_mode: 'agencia', carrier_id: cid, origin_agency_id: c?.default_origin_agency_id ?? null })
      return
    }
    // Sin transportista no hay guía, flete, agencias ni destino: se limpian para no guardar datos que ya no se ven.
    setShip({
      delivery_mode: form.shipment?.delivery_mode === 'pendiente_recojo' ? 'pendiente_recojo' : 'oficina',
      carrier_id: null, guide_number: '', freight_cost: null, origin_agency_id: null, destination_agency_id: null, destination_agency: '',
      destination_department: '', destination_province: '', destination_district: '',
    })
  }
  const changeCarrier = (id: number | null) => {
    const c = carriers.find((x) => x.id === id)
    setManualAgency(false)
    setShip({ carrier_id: id, origin_agency_id: c?.default_origin_agency_id ?? null, destination_agency_id: null })
  }

  const total = useMemo(() => form.items.reduce((s, it) => s + (it.is_courtesy ? 0 : it.quantity * it.unit_price), 0), [form.items])

  const debSearch = useDebounced(search, 450)
  useEffect(() => {
    if (!open) return
    if (debSearch.trim().length < 2) { setFound([]); return }
    let alive = true
    equiposOrders.listCustomers(debSearch.trim(), 8).then((r) => alive && setFound(r)).catch(() => alive && setFound([]))
    return () => { alive = false }
  }, [debSearch, open])
  const onSearch = (q: string) => setSearch(q)

  // Consulta RUC/DNI en apiperu.dev: trae el nombre/razón social al completar el documento.
  const runLookup = async (type: string, number: string, silent: boolean) => {
    if (type !== 'DNI' && type !== 'RUC') return
    setLooking(true)
    try {
      const r = await equiposOrders.lookup(type === 'DNI' ? 'dni' : 'ruc', number)
      if (r.success && r.name) {
        setForm((f) => (f.customer_doc_number === number ? { ...f, customer_name: r.name } : f))
        setVerified(`${type} ${number}${r.status ? ` · ${r.status}${r.condition ? ` / ${r.condition}` : ''}` : ''}`)
      } else if (!silent) toast.warning('El documento no se encontró en la consulta; puedes escribir el nombre a mano')
    } catch (e) {
      if (!silent) toast.warning(apiError(e, 'No se pudo consultar el documento'))
    } finally {
      setLooking(false)
    }
  }
  const debDoc = useDebounced(form.customer_doc_number, 600)
  useEffect(() => {
    if (!open || orderId || form.customer_id) return
    const t = form.customer_doc_type
    if ((t === 'DNI' && /^\d{8}$/.test(debDoc)) || (t === 'RUC' && /^\d{11}$/.test(debDoc))) void runLookup(t, debDoc, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debDoc, form.customer_doc_type, open])
  // Consulta el DNI de quien recoge y trae su nombre (será el destinatario del rótulo).
  const runPickupLookup = async (number: string, silent: boolean) => {
    setLookingPickup(true)
    try {
      const r = await equiposOrders.lookup('dni', number)
      if (r.success && r.name) setForm((f) => (f.contact_dni === number ? { ...f, contact_name: r.name } : f))
      else if (!silent) toast.warning('El DNI no se encontró en la consulta; puedes escribir el nombre a mano')
    } catch (e) {
      if (!silent) toast.warning(apiError(e, 'No se pudo consultar el DNI'))
    } finally {
      setLookingPickup(false)
    }
  }
  const debPickup = useDebounced(form.contact_dni, 600)
  useEffect(() => {
    if (!open || !otherPickup || orderId || form.contact_doc_type !== 'DNI') return
    if (/^\d{8}$/.test(debPickup)) void runPickupLookup(debPickup, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debPickup, otherPickup, open])
  const togglePickup = (on: boolean) => {
    setOtherPickup(on)
    if (!on) setForm((f) => ({ ...f, contact_doc_type: 'DNI', contact_dni: '', contact_name: '' }))
  }
  const pickCustomer = (c: EquipCustomerRow) => {
    setForm((f) => ({
      ...f, customer_id: c.id, customer_name: c.name, customer_doc_type: c.doc_type, customer_doc_number: c.doc_number ?? '',
      contact_doc_type: 'DNI', contact_dni: c.contact_dni, contact_name: '', customer_phone: c.phone, save_customer: false,
    }))
    setOtherPickup(!!c.contact_dni)
    setSearch(''); setFound([])
  }

  const validate = (): string | null => {
    const f = form
    if (!f.customer_name.trim()) return 'Indica el nombre del cliente'
    const doc = f.customer_doc_number.trim()
    if (doc) {
      if (f.customer_doc_type === 'DNI' && !/^\d{8}$/.test(doc)) return 'El DNI debe tener 8 dígitos'
      if (f.customer_doc_type === 'RUC' && !/^\d{11}$/.test(doc)) return 'El RUC debe tener 11 dígitos'
    } else if (f.save_customer) return 'Para guardar el cliente indica su documento'
    if (otherPickup) {
      if (f.contact_doc_type === 'CE') {
        if (!/^[A-Za-z0-9]{9,12}$/.test(f.contact_dni)) return 'El carné de extranjería de quien recoge debe tener entre 9 y 12 letras o dígitos'
      } else if (!/^\d{8}$/.test(f.contact_dni)) return 'El DNI de quien recoge debe tener 8 dígitos'
      if (!f.contact_name.trim()) return 'Indica el nombre de quien recoge'
    }
    const phone = f.customer_phone.replace(/[\s-]/g, '')
    if (phone && !/^(\+?51)?9\d{8}$/.test(phone) && !/^\+?\d{7,15}$/.test(phone)) return 'El teléfono no parece válido'
    if (f.items.length === 0) return 'Agrega al menos un ítem'
    for (const [n, it] of f.items.entries()) {
      const tag = `Ítem ${n + 1}`
      if (it.line_type === 'producto' && !it.product_id) return `${tag}: elige el producto`
      if (it.line_type === 'combo' && !it.combo_id) return `${tag}: elige el combo`
      if ((it.line_type === 'plan' || it.line_type === 'otro') && !it.description.trim()) return `${tag}: escribe la descripción`
      if (!(it.quantity > 0)) return `${tag}: la cantidad debe ser mayor a 0`
      if (it.unit_price < 0) return `${tag}: el precio no puede ser negativo`
    }
    // Envío por agencia: no se guarda ni se confirma sin agencia de destino (de la lista o escrita a mano).
    if (isAgency && !form.shipment?.destination_agency_id && !(form.shipment?.destination_agency ?? '').trim()) return 'Elige la agencia de destino'
    const g = form.shipment?.guide_number.trim()
    if (g && carrier?.guide_format) {
      try {
        if (!new RegExp(carrier.guide_format).test(g)) return `La guía no tiene el formato de ${carrier.name}`
      } catch { /* formato mal escrito en el catálogo: lo valida el servidor */ }
    }
    return null
  }

  const payload = (): OrderInput => ({ ...form, shipment: form.shipment && form.shipment.carrier_id ? form.shipment : form.shipment })

  const finish = (o: OrderView, warnings: string[], msg: string) => {
    warnings.forEach((w) => toast.warning(w, { duration: 8000 }))
    toast.success(msg)
    onSaved(o)
    onClose()
  }

  const confirmWith = async (id: number, allow: boolean, note: string): Promise<boolean> => {
    try {
      const r = await equiposOrders.confirmOrder(id, allow ? { allow_negative: true, negative_note: note } : {})
      finish(r.order, r.warnings, `Pedido N° ${r.order.order_number} confirmado`)
      return true
    } catch (e) {
      const items = negativeStockItems(e)
      if (items) {
        setNeg({
          items, note: '',
          run: async (n) => {
            if (!n.trim()) return void toast.error('Escribe la nota que justifica el stock negativo')
            await confirmWith(id, true, n.trim())
          },
        })
        return false
      }
      toast.error(apiError(e, 'No se pudo confirmar el pedido'))
      return false
    }
  }

  const requestSave = async (confirmOrder: boolean) => {
    const err = validate()
    if (err) return toast.error(err)
    const editingConfirmed = !!(orderId ?? createdId) && status === 'registrado'
    const r = await ask({
      title: editingConfirmed ? 'Guardar cambios del pedido' : confirmOrder ? 'Confirmar pedido' : 'Guardar borrador',
      message: editingConfirmed
        ? 'El pedido ya está confirmado: al guardar se recalculan el stock y los saldos. Ingresa tu PIN para continuar.'
        : confirmOrder ? `Se confirmará el pedido por ${money(total)} y se descontará el stock.` : 'Se guardará como borrador; todavía no descuenta stock.',
      pin: editingConfirmed,
      confirmLabel: editingConfirmed ? 'Guardar cambios' : confirmOrder ? 'Confirmar pedido' : 'Guardar borrador',
    })
    if (r) await save(confirmOrder, r.pin)
  }

  const save = async (confirm: boolean, pin = '') => {
    setSaving(true)
    try {
      const id = orderId ?? createdId
      if (id) {
        const run = async (allow: boolean, note: string) => {
          const r = await equiposOrders.updateOrder(id, { ...payload(), allow_negative: allow, negative_note: note }, pin || undefined)
          if (confirm && r.order.status === 'borrador') return void (await confirmWith(id, false, ''))
          finish(r.order, r.warnings, 'Pedido actualizado')
        }
        try {
          await run(false, '')
        } catch (e) {
          const items = negativeStockItems(e)
          if (!items) throw e
          setNeg({
            items, note: '',
            run: async (n) => {
              if (!n.trim()) return void toast.error('Escribe la nota que justifica el stock negativo')
              setSaving(true)
              try { await run(true, n.trim()) } catch (e2) { toast.error(apiError(e2, 'No se pudo guardar')) } finally { setSaving(false) }
            },
          })
        }
        return
      }
      const created = await equiposOrders.createOrder(payload())
      setCreatedId(created.order.id)
      if (confirm) {
        created.warnings.forEach((w) => toast.warning(w, { duration: 8000 }))
        const ok = await confirmWith(created.order.id, false, '')
        if (!ok) onSaved(created.order) // quedó guardado como borrador
      } else finish(created.order, created.warnings, `Borrador N° ${created.order.order_number} guardado`)
    } catch (e) {
      toast.error(apiError(e, 'No se pudo guardar el pedido'))
    } finally {
      setSaving(false)
    }
  }

  const editable = status !== 'anulado'
  const title = orderId ? `Editar pedido${status === 'registrado' ? ' (confirmado)' : ''}` : 'Nuevo pedido'

  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-5xl">
      {loading ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : (
        <div className="space-y-6">
          {status === 'registrado' && (
            <div className="flex gap-2 text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-lg p-3">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>El pedido ya está confirmado: si cambias los ítems, el stock se recalcula con las nuevas cantidades.</span>
            </div>
          )}

          {/* Cliente */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-800">Cliente</h3>
            <div className="relative">
              <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
              <input value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Buscar cliente existente por nombre, documento o teléfono…" className={INPUT + ' pl-9'} />
              {found.length > 0 && (
                <ul className="absolute z-10 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-56 overflow-auto">
                  {found.map((c) => (
                    <li key={c.id}>
                      <button type="button" onClick={() => pickCustomer(c)} className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 flex justify-between gap-3">
                        <span className="font-medium text-slate-800">{c.name}</span>
                        <span className="text-slate-500">{c.doc_type} {c.doc_number} · {c.orders} pedidos{c.balance > 0 ? ` · debe ${money(c.balance)}` : ''}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {form.customer_id && <p className="text-xs text-emerald-700">Cliente existente seleccionado. Editar el documento lo trata como otro cliente.</p>}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className={LABEL}>Tipo de documento</label>
                <select value={form.customer_doc_type} onChange={(e) => setForm((f) => ({ ...f, customer_doc_type: e.target.value, customer_id: null }))} className={INPUT}>
                  <option value="DNI">DNI</option><option value="RUC">RUC</option><option value="CE">C. extranjería</option>
                </select>
              </div>
              <div>
                <label className={LABEL}>N° de documento</label>
                <div className="flex gap-1">
                  <input value={form.customer_doc_number} onChange={(e) => { setVerified(''); setForm((f) => ({ ...f, customer_doc_number: e.target.value.trim(), customer_id: null })) }} className={INPUT} />
                  {(form.customer_doc_type === 'DNI' || form.customer_doc_type === 'RUC') && (
                    <button type="button" className={BTN_SECONDARY} disabled={looking || !form.customer_doc_number} onClick={() => void runLookup(form.customer_doc_type, form.customer_doc_number, false)}>{looking ? '…' : 'Consultar'}</button>
                  )}
                </div>
                {verified && <p className="text-[11px] text-emerald-700 mt-0.5">Verificado: {verified}</p>}
              </div>
              <div className="col-span-2"><label className={LABEL}>Nombre / razón social *</label><input value={form.customer_name} onChange={(e) => set('customer_name', e.target.value)} className={INPUT} /></div>
              <div><label className={LABEL}>Celular / WhatsApp</label><input value={form.customer_phone} onChange={(e) => set('customer_phone', e.target.value)} className={INPUT} /></div>
              <div className="col-span-2 flex flex-col justify-end gap-1.5 pb-2">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={form.save_customer} disabled={!!form.customer_id} onChange={(e) => set('save_customer', e.target.checked)} className="rounded" />
                  Guardar como cliente (para su historial de pagos)
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={otherPickup} onChange={(e) => togglePickup(e.target.checked)} className="rounded" />
                  Recoge otra persona (no el cliente)
                </label>
              </div>
            </div>
            {otherPickup && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 rounded-lg bg-slate-50 p-3">
                <div>
                  <label className={LABEL}>Tipo de documento</label>
                  <select value={form.contact_doc_type} onChange={(e) => setForm((f) => ({ ...f, contact_doc_type: e.target.value, contact_dni: '', contact_name: '' }))} className={INPUT}>
                    <option value="DNI">DNI</option><option value="CE">C. extranjería</option>
                  </select>
                </div>
                <div>
                  <label className={LABEL}>{form.contact_doc_type === 'CE' ? 'C.E. de quien recoge' : 'DNI de quien recoge'}</label>
                  <div className="flex gap-1">
                    <input value={form.contact_dni} maxLength={form.contact_doc_type === 'CE' ? 12 : 8} onChange={(e) => set('contact_dni', form.contact_doc_type === 'CE' ? e.target.value.trim().toUpperCase() : e.target.value.replace(/\D/g, ''))} className={INPUT} />
                    {form.contact_doc_type === 'DNI' && (
                      <button type="button" className={BTN_SECONDARY} disabled={lookingPickup || form.contact_dni.length !== 8} onClick={() => void runPickupLookup(form.contact_dni, false)}>{lookingPickup ? '…' : 'Consultar'}</button>
                    )}
                  </div>
                </div>
                <div className="col-span-2">
                  <label className={LABEL}>Nombre de quien recoge *</label>
                  <input value={form.contact_name} onChange={(e) => set('contact_name', e.target.value)} className={INPUT} />
                  <p className="text-[11px] text-slate-500 mt-0.5">Este nombre irá como destinatario en el rótulo.</p>
                </div>
              </div>
            )}
          </section>

          {/* Datos del pedido */}
          <section className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            <div><label className={LABEL}>Fecha del pedido</label><input type="date" max={todayISO()} value={form.order_date} onChange={(e) => set('order_date', e.target.value)} className={INPUT} /></div>
            <div>
              <label className={LABEL}>Tipo de venta</label>
              <select value={form.sale_type} onChange={(e) => set('sale_type', e.target.value as SaleType)} className={INPUT}>
                <option value="independiente">Independiente</option><option value="promo_tk">Promo TK</option>
              </select>
            </div>
            <div><label className={LABEL}>Observaciones</label><input value={form.notes} onChange={(e) => set('notes', e.target.value)} className={INPUT} /></div>
          </section>

          {/* Ítems */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-800">Ítems</h3>
              <button type="button" className={BTN_SECONDARY} onClick={() => set('items', [...form.items, emptyItem()])}><Plus size={12} /> Agregar ítem</button>
            </div>
            <div className="space-y-2">
              {form.items.map((it, i) => {
                const ref = refPrice(it)
                const dev = ref > 0 && !it.is_courtesy ? (it.unit_price - ref) / ref : 0
                return (
                  <div key={i} className="grid grid-cols-12 gap-2 items-start bg-slate-50 rounded-lg p-2">
                    <select aria-label="Tipo de ítem" value={it.line_type} onChange={(e) => setItem(i, { line_type: e.target.value as LineType, product_id: null, combo_id: null, description: '' })} className={INPUT + ' col-span-3 sm:col-span-2'}>
                      <option value="producto">Producto</option><option value="combo">Combo</option><option value="plan">Plan Tukifac</option><option value="otro">Otro</option>
                    </select>
                    <div className="col-span-9 sm:col-span-4 space-y-1">
                      {it.line_type === 'producto' && (
                        <SearchSelect ariaLabel="Producto" value={it.product_id} placeholder="Elegir producto…" searchPlaceholder="Buscar producto…"
                          options={products.filter((p) => p.active).map((p) => ({ value: p.id, label: p.code, hint: p.name !== p.code ? p.name : undefined }))}
                          onChange={(v) => {
                            const pr = products.find((x) => x.id === Number(v))
                            setItem(i, { product_id: pr?.id ?? null, unit_price: pr ? (pr.reference_price || pr.last_price || 0) : 0 })
                          }} />
                      )}
                      {it.line_type === 'combo' && (
                        <SearchSelect ariaLabel="Combo" value={it.combo_id} placeholder="Elegir combo…" searchPlaceholder="Buscar combo…"
                          options={combos.filter((c) => c.active).map((c) => ({ value: c.id, label: c.code, hint: c.components.map((x) => `${x.quantity}×${x.product_code}`).join(' + ') }))}
                          onChange={(v) => {
                            const cb = combos.find((x) => x.id === Number(v))
                            setItem(i, { combo_id: cb?.id ?? null, unit_price: cb ? cb.reference_price : 0 })
                          }} />
                      )}
                      {it.line_type === 'otro' && (
                        <input aria-label="Descripción" value={it.description} onChange={(e) => setItem(i, { description: e.target.value })} placeholder="Descripción" className={INPUT} />
                      )}
                      {it.line_type === 'plan' && (
                        <select aria-label="Plan de Tukifac" value={it.description} className={INPUT}
                          onChange={(e) => {
                            const pl = plans.find((x) => x.name === e.target.value)
                            // Cada opción ya es plan + periodo: fija los meses y propone el precio del periodo (editable).
                            setItem(i, pl ? { description: pl.name, plan_months: pl.months, unit_price: pl.price } : { description: e.target.value })
                          }}>
                          <option value="">Elegir plan…</option>
                          {plans.map((pl) => <option key={pl.name} value={pl.name}>{pl.name}</option>)}
                          {/* Pedidos antiguos con un plan escrito a mano: se conserva su descripción. */}
                          {it.description && !plans.some((pl) => pl.name === it.description) && <option value={it.description}>{it.description}</option>}
                        </select>
                      )}
                      {it.line_type === 'plan' && it.description && !plans.some((pl) => pl.name === it.description) && (
                        <input type="number" min={0} aria-label="Meses del plan" value={it.plan_months || ''}
                          onChange={(e) => setItem(i, { plan_months: Number(e.target.value) })} placeholder="Meses" className={INPUT} />
                      )}
                    </div>
                    <input type="number" min={0} step="1" aria-label="Cantidad" value={it.quantity} onChange={(e) => setItem(i, { quantity: Number(e.target.value) })} className={INPUT + ' col-span-3 sm:col-span-1 text-right'} />
                    <div className="col-span-4 sm:col-span-2">
                      <input type="number" min={0} step="0.01" aria-label="Precio unitario" value={it.is_courtesy ? 0 : it.unit_price} disabled={it.is_courtesy} onChange={(e) => setItem(i, { unit_price: Number(e.target.value) })} className={INPUT + ' text-right'} />
                      {Math.abs(dev) > 0.3 && <p className="text-[11px] text-amber-700 mt-0.5">{Math.round(dev * 100)}% vs lista ({money(ref)})</p>}
                    </div>
                    <label className="col-span-3 sm:col-span-1 flex items-center gap-1 text-xs text-slate-600 pt-2.5"><input type="checkbox" checked={it.is_courtesy} onChange={(e) => setItem(i, { is_courtesy: e.target.checked })} className="rounded" /> Obsequio</label>
                    <div className="col-span-2 sm:col-span-2 flex items-center justify-end gap-2 pt-2">
                      <span className="text-sm font-medium text-slate-700">{money(it.is_courtesy ? 0 : it.quantity * it.unit_price)}</span>
                      {form.items.length > 1 && <button type="button" aria-label="Quitar ítem" onClick={() => set('items', form.items.filter((_, idx) => idx !== i))} className="text-slate-400 hover:text-red-600"><Trash2 size={15} /></button>}
                    </div>
                  </div>
                )
              })}
            </div>
            <p className="text-right text-base font-semibold text-slate-800">Total: {money(total)}</p>
          </section>

          {/* Envío */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-800">Envío</h3>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className={LABEL}>Modalidad de entrega</label>
                <select value={isAgency ? 'agencia' : 'oficina'} onChange={(e) => changeMode(e.target.value === 'agencia' ? 'agencia' : 'oficina')} className={INPUT}>
                  <option value="agencia">Envío por agencia</option>
                  <option value="oficina">Recojo en oficina</option>
                </select>
              </div>
              {isAgency && (
                <div>
                  <label className={LABEL}>Transportista</label>
                  <SearchSelect value={form.shipment?.carrier_id} placeholder="Sin definir" searchPlaceholder="Buscar transportista…" clearable
                    options={carriers.map((c) => ({ value: c.id, label: c.name }))} onChange={(v) => changeCarrier(v ? Number(v) : null)} />
                </div>
              )}
              {!isAgency ? null : hasAgencies && !manualAgency ? (
                <>
                  <div>
                    <label className={LABEL}>Departamento</label>
                    <select value={selDep} onChange={(e) => setShip({ destination_department: e.target.value, destination_province: '', destination_district: '', destination_agency_id: null, destination_agency: '' })} className={INPUT}>
                      <option value="">Todos</option>
                      {agDepartments.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL}>Provincia</label>
                    <select value={selProv} disabled={!selDep} onChange={(e) => setShip({ destination_province: e.target.value, destination_district: '', destination_agency_id: null, destination_agency: '' })} className={INPUT}>
                      <option value="">Todas</option>
                      {agProvinces.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL}>Distrito</label>
                    <select value={selDist} disabled={!selDep} onChange={(e) => setShip({ destination_district: e.target.value, destination_agency_id: null, destination_agency: '' })} className={INPUT}>
                      <option value="">Todos</option>
                      {agDistricts.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className={LABEL}>Agencia de destino</label>
                    <SearchSelect value={form.shipment?.destination_agency_id} placeholder="Elegir agencia…" searchPlaceholder="Buscar agencia…" clearable
                      options={agOptions} onChange={(v) => pickAgency(v ? Number(v) : null)} />
                    <button type="button" className="text-[11px] text-indigo-600 hover:underline mt-0.5" onClick={() => { setManualAgency(true); setShip({ destination_agency_id: null }) }}>La agencia no está en la lista: escribirla a mano</button>
                  </div>
                </>
              ) : (
                <>
                  {carrier?.code === 'shalom' ? (
                    <ShalomLocationSelects
                      value={{ department: selDep, province: selProv, district: selDist }} canonicalDepartments={DEPARTMENTS}
                      onChange={(v) => setShip({ destination_department: v.department, destination_province: v.province, destination_district: v.district })}
                      fallback={manualPlaceFields}
                    />
                  ) : manualPlaceFields}
                  <div>
                    <label className={LABEL}>Agencia / dirección de destino</label>
                    <input value={form.shipment?.destination_agency ?? ''} onChange={(e) => setShip({ destination_agency: e.target.value })} className={INPUT} />
                    {hasAgencies && <button type="button" className="text-[11px] text-indigo-600 hover:underline mt-0.5" onClick={() => setManualAgency(false)}>Elegir de la lista de agencias</button>}
                  </div>
                </>
              )}
              {isAgency && hasAgencies && (
                <div className="col-span-2">
                  <label className={LABEL}>Agencia de origen</label>
                  <SearchSelect ariaLabel="Agencia de origen" value={form.shipment?.origin_agency_id} placeholder="Elegir agencia…" searchPlaceholder="Buscar agencia…" clearable
                    options={originOptions} onChange={(v) => setShip({ origin_agency_id: v ? Number(v) : null })} />
                  {!carrier?.default_origin_agency_id && <p className="text-[11px] text-slate-500 mt-0.5">Para que salga elegida sola, marca con la estrella una agencia en Transportistas → Agencias.</p>}
                </div>
              )}
            </div>
            {/* La guía, el flete y el despacho programado ya no se piden al armar el pedido: se registran después (Datos de envío / Shalom). */}
          </section>

          {neg && (
            <div className="border border-red-200 bg-red-50 rounded-lg p-3 space-y-2">
              <p className="text-sm font-medium text-red-800">Esta confirmación dejaría el stock en negativo:</p>
              <ul className="text-sm text-red-700 list-disc ml-5">
                {neg.items.map((n) => <li key={n.product_id}>{n.code}: hay {n.current}, se necesitan {n.needed} → quedaría en {n.resulting}</li>)}
              </ul>
              <textarea value={neg.note} onChange={(e) => setNeg({ ...neg, note: e.target.value })} placeholder="Nota obligatoria (ej. llega reposición el viernes)" rows={2} className={INPUT} />
              <div className="flex justify-end gap-2">
                <button type="button" className={BTN_SECONDARY} onClick={() => setNeg(null)}>Revisar</button>
                <button type="button" className={BTN_PRIMARY} disabled={saving} onClick={() => void neg.run(neg.note)}>Confirmar igualmente</button>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" className={BTN_SECONDARY} onClick={onClose}>Cancelar</button>
            {editable && status !== 'registrado' && (
              <button type="button" className={BTN_SECONDARY} disabled={saving} onClick={() => void requestSave(false)}>Guardar borrador</button>
            )}
            {editable && (
              <button type="button" className={BTN_PRIMARY} disabled={saving} onClick={() => void requestSave(status !== 'registrado')}>
                {saving ? 'Guardando…' : status === 'registrado' ? 'Guardar cambios' : 'Guardar y confirmar'}
              </button>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
