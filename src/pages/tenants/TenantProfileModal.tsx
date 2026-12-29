import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import Modal from '@/components/ui/Modal'
import Spinner from '@/components/ui/Spinner'
import { useAuth } from '@/contexts/AuthContext'
import {
  tenantsService,
  type Tenant,
  type TenantNote,
  type TenantProfileInput,
  type TenantProfileOptions,
} from '@/services/tenants.service'
import { CERTIFICATE_LABELS, DEFAULT_CHANNELS, ENTRY_TYPE_LABELS, TAX_REGIME_LABELS, TRAINING_LABELS } from './entryTypes'

const EMPTY: TenantProfileInput = {
  seller: '', channel: '', contact_name: '', contact_phone: '',
  start_date: '', entry_type: '', churn_date: '', churn_reason: '',
  form_received: false, deposit_received: false, whatsapp_group: false,
  printer_delivered: false, printer_model: '',
  training_status: '', training_at: '', trainer: '', recording_sent: false,
  tax_regime: '', certificate: '', jungle_zone: false,
}

type TextKey = { [K in keyof TenantProfileInput]: TenantProfileInput[K] extends string ? K : never }[keyof TenantProfileInput]
type FlagKey = Exclude<keyof TenantProfileInput, TextKey>

// Sugerencias: escribir siempre igual el motivo permite agruparlo en los reportes.
const CHURN_REASONS = ['Ya no quiere', 'Cambia de RUC', 'Nunca lo usó', 'Precio', 'Cerró el negocio']

const inputClass =
  'w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-50'

/** "2027-01-05" → "05/01/2027" (día calendario, sin zona horaria). */
const formatDay = (day: string) => day.split('-').reverse().join('/')

const errorMessage = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-slate-500 mb-1">{label}</span>
      {children}
    </label>
  )
}

/** Ficha comercial y bitácora de seguimiento de una empresa. Se monta solo mientras está abierta. */
export function TenantProfileModal({
  tenant,
  options,
  onClose,
  onSaved,
}: {
  tenant: Tenant
  options: TenantProfileOptions
  onClose: () => void
  onSaved: () => void
}) {
  const { hasPermission } = useAuth()
  const canEdit = hasPermission('empresas.update')
  const [form, setForm] = useState<TenantProfileInput>(EMPTY)
  const [notes, setNotes] = useState<TenantNote[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState('')
  const [nextContact, setNextContact] = useState('')
  const [addingNote, setAddingNote] = useState(false)

  useEffect(() => {
    let alive = true
    tenantsService
      .getProfile(tenant.id)
      .then(({ profile, notes }) => {
        if (!alive) return
        // Solo los campos editables: el PUT no lleva tenant_id ni fechas de auditoría.
        const entries = (Object.keys(EMPTY) as (keyof TenantProfileInput)[]).map((key) => [key, profile[key] ?? EMPTY[key]])
        setForm(Object.fromEntries(entries) as unknown as TenantProfileInput)
        setNotes(notes)
      })
      .catch((e) => {
        if (!alive) return
        // Sin la ficha cargada no se deja guardar: un formulario vacío pisaría la real.
        setFailed(true)
        toast.error(errorMessage(e, 'No se pudo cargar la ficha'))
      })
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [tenant.id])

  const set = (key: TextKey) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const check = (key: FlagKey, label: string) => (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" checked={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.checked }))} />
      {label}
    </label>
  )

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      await tenantsService.saveProfile(tenant.id, form)
      toast.success('Ficha guardada')
      onSaved()
    } catch (err) {
      toast.error(errorMessage(err, 'No se pudo guardar la ficha'))
    } finally {
      setSaving(false)
    }
  }

  const addNote = async () => {
    setAddingNote(true)
    try {
      const created = await tenantsService.addNote(tenant.id, note, nextContact)
      setNotes((prev) => [created, ...prev])
      setNote('')
      setNextContact('')
    } catch (err) {
      toast.error(errorMessage(err, 'No se pudo guardar la nota'))
    } finally {
      setAddingNote(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={`Ficha — ${tenant.name}`} maxWidth="max-w-2xl">
      {loading ? (
        <div className="flex justify-center py-10"><Spinner size={28} /></div>
      ) : failed ? (
        <p className="text-sm text-red-600 py-6 text-center">No se pudo cargar la ficha. Cierra y vuelve a abrirla.</p>
      ) : (
        <div className="space-y-6">
          <form onSubmit={save} className="space-y-4">
            <fieldset disabled={!canEdit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Vendedor">
                <input className={inputClass} list="profile-sellers" maxLength={80} value={form.seller} onChange={set('seller')} />
              </Field>
              <Field label="Canal">
                <input className={inputClass} list="profile-channels" maxLength={40} value={form.channel} onChange={set('channel')} />
              </Field>
              <Field label="Persona de contacto">
                <input className={inputClass} maxLength={120} value={form.contact_name} onChange={set('contact_name')} />
              </Field>
              <Field label="Celular de contacto">
                <input className={inputClass} maxLength={30} value={form.contact_phone} onChange={set('contact_phone')} />
              </Field>
              <Field label="Fecha real de inicio">
                <input type="date" className={inputClass} value={form.start_date} onChange={set('start_date')} />
              </Field>
              <Field label="Cómo entró">
                <select className={inputClass} value={form.entry_type} onChange={set('entry_type')}>
                  {Object.entries(ENTRY_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </Field>
              <Field label="Fecha de baja">
                <input type="date" className={inputClass} value={form.churn_date} onChange={set('churn_date')} />
              </Field>
              <Field label="Motivo de baja">
                <input className={inputClass} list="profile-churn-reasons" maxLength={255} value={form.churn_reason} onChange={set('churn_reason')} />
              </Field>
            </fieldset>
            <fieldset disabled={!canEdit} className="border-t border-slate-100 pt-3 space-y-3">
              <h3 className="text-sm font-semibold text-slate-700">Datos tributarios</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Régimen">
                  <select className={inputClass} value={form.tax_regime} onChange={set('tax_regime')}>
                    {Object.entries(TAX_REGIME_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Certificado">
                  <select className={inputClass} value={form.certificate} onChange={set('certificate')}>
                    {Object.entries(CERTIFICATE_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </Field>
              </div>
              {check('jungle_zone', 'Región selva')}
            </fieldset>

            <fieldset disabled={!canEdit} className="border-t border-slate-100 pt-3 space-y-3">
              <h3 className="text-sm font-semibold text-slate-700">Alta y capacitación</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {check('form_received', 'Formulario recibido')}
                {check('deposit_received', 'Adelanto recibido')}
                {check('whatsapp_group', 'Grupo de WhatsApp creado')}
                {check('printer_delivered', 'Ticketera entregada')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Modelo de ticketera">
                  <input className={inputClass} maxLength={80} value={form.printer_model} onChange={set('printer_model')} />
                </Field>
                <Field label="Capacitación">
                  <select className={inputClass} value={form.training_status} onChange={set('training_status')}>
                    {Object.entries(TRAINING_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Fecha y hora de capacitación">
                  <input type="datetime-local" className={inputClass} value={form.training_at} onChange={set('training_at')} />
                </Field>
                <Field label="Capacitador">
                  <input className={inputClass} maxLength={80} value={form.trainer} onChange={set('trainer')} />
                </Field>
              </div>
              {check('recording_sent', 'Grabación enviada')}
            </fieldset>
            <datalist id="profile-churn-reasons">
              {CHURN_REASONS.map((r) => <option key={r} value={r} />)}
            </datalist>
            <datalist id="profile-sellers">
              {options.sellers.map((s) => <option key={s} value={s} />)}
            </datalist>
            <datalist id="profile-channels">
              {[...new Set([...DEFAULT_CHANNELS, ...options.channels])].map((c) => <option key={c} value={c} />)}
            </datalist>
            {canEdit && (
              <div className="flex justify-end">
                <button type="submit" disabled={saving} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-sm font-medium">
                  {saving ? 'Guardando...' : 'Guardar ficha'}
                </button>
              </div>
            )}
          </form>

          <section className="border-t border-slate-100 pt-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-700">Seguimiento</h3>
            {canEdit && (
              <div className="space-y-2">
                <textarea
                  aria-label="Nueva nota"
                  className={inputClass}
                  rows={2}
                  maxLength={2000}
                  placeholder="Qué se habló o qué quedó pendiente..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <Field label="Próximo contacto (opcional)">
                    <input type="date" className={inputClass} value={nextContact} onChange={(e) => setNextContact(e.target.value)} />
                  </Field>
                  <button
                    type="button"
                    onClick={addNote}
                    disabled={addingNote || !note.trim()}
                    className="px-4 py-2 border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-lg text-sm font-medium"
                  >
                    Agregar nota
                  </button>
                </div>
              </div>
            )}
            {notes.length === 0 ? (
              <p className="text-sm text-slate-400">Sin notas todavía.</p>
            ) : (
              <ul className="space-y-2 max-h-64 overflow-y-auto">
                {notes.map((n) => (
                  <li key={n.id} className="rounded-lg bg-slate-50 px-3 py-2">
                    <p className="text-sm text-slate-700 whitespace-pre-wrap">{n.note}</p>
                    <p className="text-xs text-slate-400 mt-1">
                      {new Date(n.created_at).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' })}
                      {' · '}{n.author_email}
                      {n.next_contact && ` · Próximo contacto: ${formatDay(n.next_contact)}`}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Modal>
  )
}
