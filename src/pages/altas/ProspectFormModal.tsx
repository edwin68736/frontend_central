import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import Modal from '@/components/ui/Modal'
import { useAuth } from '@/contexts/AuthContext'
import {
  prospectsService,
  type Prospect,
  type ProspectDuplicate,
  type ProspectInput,
  type ProspectOptions,
} from '@/services/prospects.service'
import { limaDay } from '@/pages/vencimientos/expiry'
import { CYCLE_LABELS, FORM_LABELS, PAYMENT_LABELS, RUBRO_LABELS } from './prospectLabels'

const inputClass =
  'w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-50 disabled:text-slate-500'

function initial(p: Prospect | null): ProspectInput {
  return {
    registered_on: p?.registered_on ?? limaDay(),
    // Vacío = lo asigna el servidor a quien registra.
    seller_name: p?.seller_name ?? '',
    business_name: p?.business_name ?? '',
    document: p?.document ?? '',
    phone: p?.phone ?? '',
    rubro: p?.rubro ?? 'general',
    plan_id: p?.plan_id ?? 0,
    months: p?.months ?? 0,
    notes: p?.notes ?? '',
    payment_status: p?.payment_status ?? 'pending',
    deposit_amount: p?.deposit_amount ?? 0,
    form_status: p?.form_status ?? 'pending',
  }
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-slate-500 mb-1">{label}</span>
      {children}
    </label>
  )
}

/** Alta o edición de un prospecto. Se monta solo mientras está abierto. */
export function ProspectFormModal({
  prospect,
  options,
  onClose,
  onSaved,
}: {
  prospect: Prospect | null
  options: ProspectOptions
  onClose: () => void
  onSaved: () => void
}) {
  const { user } = useAuth()
  // Solo el administrador cambia el vendedor; el servidor lo vuelve a exigir.
  const isAdmin = user?.role === 'superadmin'
  const [form, setForm] = useState<ProspectInput>(() => initial(prospect))
  const [duplicates, setDuplicates] = useState<ProspectDuplicate[]>([])
  const [saving, setSaving] = useState(false)

  const set = <K extends keyof ProspectInput>(key: K, value: ProspectInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  useEffect(() => {
    let alive = true
    const timer = setTimeout(() => {
      prospectsService
        .duplicates(form.document.trim(), form.phone.trim(), prospect?.id)
        .then((found) => alive && setDuplicates(found))
        .catch(() => {})
    }, 400)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [form.document, form.phone, prospect?.id])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      if (prospect) await prospectsService.update(prospect.id, form)
      else await prospectsService.create(form)
      toast.success(prospect ? 'Prospecto actualizado' : 'Prospecto registrado')
      onSaved()
      onClose()
    } catch (err) {
      toast.error(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'No se pudo guardar',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={prospect ? 'Editar prospecto' : 'Nuevo prospecto'} maxWidth="max-w-2xl">
      <form onSubmit={submit} className="space-y-4">
        <h3 className="text-sm font-semibold text-slate-700">Datos para activación</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Fecha de registro">
            <input type="date" className={inputClass} value={form.registered_on} onChange={(e) => set('registered_on', e.target.value)} />
          </Field>
          <Field label="Pedido (vendedor)">
            <input
              className={inputClass}
              list="prospect-sellers"
              maxLength={80}
              disabled={!isAdmin}
              placeholder="Automático: quien registra"
              value={form.seller_name}
              onChange={(e) => set('seller_name', e.target.value)}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Empresa / razón social *">
              <input className={inputClass} required maxLength={255} value={form.business_name} onChange={(e) => set('business_name', e.target.value)} />
            </Field>
          </div>
          <Field label="Contacto (celular) *">
            <input className={inputClass} required maxLength={30} inputMode="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} />
          </Field>
          <Field label="RUC / DNI (opcional)">
            <input className={inputClass} maxLength={20} value={form.document} onChange={(e) => set('document', e.target.value)} />
          </Field>
          <Field label="Contrato">
            <select className={inputClass} value={form.plan_id} onChange={(e) => set('plan_id', Number(e.target.value))}>
              <option value={0}>Sin definir</option>
              {options.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              {/* El plan anotado puede haberse desactivado después. */}
              {prospect && prospect.plan_id > 0 && !options.plans.some((p) => p.id === prospect.plan_id) && (
                <option value={prospect.plan_id}>{prospect.plan_name}</option>
              )}
            </select>
          </Field>
          <Field label="Plan (ciclo)">
            <select className={inputClass} value={form.months} onChange={(e) => set('months', Number(e.target.value))}>
              <option value={0}>Sin definir</option>
              {Object.entries(CYCLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="Rubro *">
            <select className={inputClass} value={form.rubro} onChange={(e) => set('rubro', e.target.value as ProspectInput['rubro'])}>
              {Object.entries(RUBRO_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Observaciones">
              <textarea className={inputClass} rows={2} maxLength={1000} value={form.notes} onChange={(e) => set('notes', e.target.value)} />
            </Field>
          </div>
        </div>

        {duplicates.length > 0 && (
          <p role="alert" className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
            Ya existe con ese documento o celular:{' '}
            {duplicates.map((d) => `${d.name} (${d.kind === 'tenant' ? 'empresa' : 'prospecto'})`).join(', ')}. Puedes guardar igual.
          </p>
        )}

        <h3 className="text-sm font-semibold text-slate-700 border-t border-slate-100 pt-3">Conformidad</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Pago">
            <select className={inputClass} value={form.payment_status} onChange={(e) => set('payment_status', e.target.value as ProspectInput['payment_status'])}>
              {Object.entries(PAYMENT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="Formulario">
            <select className={inputClass} value={form.form_status} onChange={(e) => set('form_status', e.target.value as ProspectInput['form_status'])}>
              {Object.entries(FORM_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          {form.payment_status === 'deposit' && (
            <Field label="Monto del adelanto (S/)">
              <input
                type="number"
                min={0}
                step="0.01"
                className={inputClass}
                value={form.deposit_amount || ''}
                onChange={(e) => set('deposit_amount', Number(e.target.value) || 0)}
              />
              <span className="block text-[11px] text-slate-400 mt-1">Solo informativo: no registra un pago.</span>
            </Field>
          )}
        </div>

        <datalist id="prospect-sellers">
          {options.sellers.map((s) => <option key={s} value={s} />)}
        </datalist>

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 border border-slate-200 rounded-lg text-sm text-slate-700 hover:bg-slate-50">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-sm font-medium">
            {saving ? 'Guardando...' : 'Guardar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
