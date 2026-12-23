import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Plus, Pencil, Trash2, Power, PowerOff } from 'lucide-react'
import {
  announcementsService,
  type Announcement,
  type AnnouncementInput,
  type AnnouncementProduct,
} from '@/services/announcements.service'
import { useAuth } from '@/contexts/AuthContext'
import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import Spinner from '@/components/ui/Spinner'
import { apiErrorMessage } from '@/utils/apiError'
import { sanitizeAnnouncementHtml } from '@/lib/sanitizeAnnouncement'

const INPUT =
  'w-full border border-slate-300 rounded-lg px-3 py-2 text-slate-800 text-sm bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500'
const LABEL = 'block text-sm font-medium text-slate-700 mb-1'
const BTN = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-50'

const PRODUCT_LABEL: Record<AnnouncementProduct, string> = { all: 'Tukifac y Tukichef', tukifac: 'Solo Tukifac', tukichef: 'Solo Tukichef' }

const TEMPLATE = `<h2 style="color:#b91c1c;text-align:center">¡Feliz Navidad!</h2>
<p style="text-align:center">Todo el equipo de <strong>Tukifac</strong> les desea unas fiestas llenas de alegría.</p>`

interface FormState {
  title: string
  body: string
  product: AnnouncementProduct
  startsAt: string // datetime-local
  endsAt: string
}
const EMPTY: FormState = { title: '', body: TEMPLATE, product: 'all', startsAt: '', endsAt: '' }

function toLocalInput(s: string | null): string {
  if (!s) return ''
  const d = new Date(s)
  const p = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
function toRFC(s: string): string | null {
  return s ? new Date(s).toISOString() : null
}
function fmtDate(s: string | null): string {
  if (!s) return '—'
  const d = new Date(s)
  const p = (x: number) => String(x).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** Vista previa fiel: el mismo marco que ve el cliente, con el HTML pasado por el servidor y por DOMPurify. */
function Preview({ title, html }: { title: string; html: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-5">
      <p className="text-[11px] uppercase tracking-wide text-slate-400 mb-2">Así lo verá el cliente</p>
      <h3 className="text-lg font-semibold text-slate-800 mb-2">{title || 'Título del aviso'}</h3>
      <div className="text-sm text-slate-700 [&_a]:text-indigo-600 [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
        dangerouslySetInnerHTML={{ __html: sanitizeAnnouncementHtml(html) }} />
    </div>
  )
}

export default function AnnouncementsPage() {
  const { hasPermission } = useAuth()
  const canManage = hasPermission('announcements.manage')
  const canDelete = hasPermission('announcements.delete')

  const [rows, setRows] = useState<Announcement[]>([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [editId, setEditId] = useState<number | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY)
  const [previewHtml, setPreviewHtml] = useState('')
  const [saving, setSaving] = useState(false)
  const [toToggle, setToToggle] = useState<Announcement | null>(null)
  const [viewing, setViewing] = useState<Announcement | null>(null)

  const load = useCallback(async () => {
    try {
      setRows(await announcementsService.list())
    } catch (e) {
      toast.error(apiErrorMessage(e, 'No se pudieron cargar los avisos'))
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { void load() }, [load])

  // Vista previa con el HTML que realmente guardaría el servidor (sanitizado), con pausa al escribir.
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => {
      announcementsService.preview(form.body).then(setPreviewHtml).catch(() => setPreviewHtml(''))
    }, 400)
    return () => clearTimeout(t)
  }, [open, form.body])

  const openNew = () => { setEditId(null); setForm(EMPTY); setOpen(true) }
  const openEdit = (a: Announcement) => {
    setEditId(a.id)
    setForm({ title: a.title, body: a.body_raw, product: a.product, startsAt: toLocalInput(a.starts_at), endsAt: toLocalInput(a.ends_at) })
    setOpen(true)
  }

  const save = async () => {
    const input: AnnouncementInput = {
      title: form.title, body: form.body, product: form.product,
      starts_at: toRFC(form.startsAt), ends_at: toRFC(form.endsAt),
    }
    setSaving(true)
    try {
      if (editId) await announcementsService.update(editId, input)
      else await announcementsService.create(input)
      toast.success(editId ? 'Aviso actualizado' : 'Aviso guardado (inactivo: actívalo cuando esté listo)')
      setOpen(false)
      await load()
    } catch (e) {
      toast.error(apiErrorMessage(e, 'No se pudo guardar el aviso'))
    } finally {
      setSaving(false)
    }
  }

  const confirmToggle = async () => {
    if (!toToggle) return
    try {
      if (toToggle.active) await announcementsService.deactivate(toToggle.id)
      else await announcementsService.activate(toToggle.id)
      toast.success(toToggle.active ? 'Aviso desactivado' : 'Aviso activado para todos los tenants')
      setToToggle(null)
      await load()
    } catch (e) {
      toast.error(apiErrorMessage(e, 'No se pudo cambiar el estado'))
    }
  }

  const remove = async (a: Announcement) => {
    if (!window.confirm(`¿Eliminar el aviso «${a.title}»?`)) return
    try {
      await announcementsService.remove(a.id)
      await load()
    } catch (e) {
      toast.error(apiErrorMessage(e, 'No se pudo eliminar'))
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-800">Avisos globales</h1>
          <p className="text-sm text-slate-500">
            Mensajes (Navidad, Año Nuevo, comunicados) que ven los usuarios de todos los tenants al iniciar sesión, una sola vez,
            mientras el aviso esté activo y dentro de su vigencia. Si lo editas, vuelve a mostrarse.
          </p>
        </div>
        {canManage && (
          <button type="button" onClick={openNew} className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium">
            <Plus size={16} /> Nuevo aviso
          </button>
        )}
      </div>

      {loading ? <Spinner /> : rows.length === 0 ? (
        <p className="text-sm text-slate-500 py-8 text-center">Aún no hay avisos.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-2">Título</th>
                <th className="text-left px-4 py-2">Para</th>
                <th className="text-left px-4 py-2">Vigencia</th>
                <th className="text-left px-4 py-2">Rev.</th>
                <th className="text-left px-4 py-2">Estado</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className="border-t border-slate-100">
                  <td className="px-4 py-2 font-medium text-slate-800">
                    <button type="button" className="hover:underline text-left" onClick={() => setViewing(a)}>{a.title}</button>
                  </td>
                  <td className="px-4 py-2 text-slate-600">{PRODUCT_LABEL[a.product]}</td>
                  <td className="px-4 py-2 text-slate-600">{fmtDate(a.starts_at)} → {fmtDate(a.ends_at)}</td>
                  <td className="px-4 py-2 text-slate-600">{a.revision}</td>
                  <td className="px-4 py-2"><Badge variant={a.active ? 'green' : 'gray'}>{a.active ? 'Activo' : 'Inactivo'}</Badge></td>
                  <td className="px-4 py-2">
                    <div className="flex justify-end gap-1.5">
                      {canManage && (
                        <>
                          <button type="button" className={`${BTN} bg-white text-slate-700 border-slate-300`} onClick={() => setToToggle(a)}>
                            {a.active ? <><PowerOff size={13} /> Desactivar</> : <><Power size={13} /> Activar</>}
                          </button>
                          <button type="button" className={`${BTN} bg-white text-slate-700 border-slate-300`} onClick={() => openEdit(a)}><Pencil size={13} /> Editar</button>
                        </>
                      )}
                      {canDelete && (
                        <button type="button" className={`${BTN} bg-white text-red-600 border-red-200`} onClick={() => void remove(a)}><Trash2 size={13} /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} onClose={() => !saving && setOpen(false)} title={editId ? 'Editar aviso' : 'Nuevo aviso'} maxWidth="max-w-3xl">
        <div className="space-y-3">
          <div>
            <label className={LABEL}>Título</label>
            <input className={INPUT} maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div>
            <label className={LABEL}>Mensaje (HTML simple)</label>
            <textarea className={`${INPUT} font-mono`} rows={8} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
            <p className="text-xs text-slate-400 mt-1">
              Permitido: p, br, strong, em, u, span, h1–h4, listas, blockquote y enlaces (https o mailto). Estilos: color, tamaño, negrita, alineación.
              Imágenes, scripts y el resto se eliminan.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={LABEL}>Destinatarios</label>
              <select className={INPUT} value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value as AnnouncementProduct })}>
                {(Object.keys(PRODUCT_LABEL) as AnnouncementProduct[]).map((k) => <option key={k} value={k}>{PRODUCT_LABEL[k]}</option>)}
              </select>
            </div>
            <div>
              <label className={LABEL}>Desde (opcional)</label>
              <input type="datetime-local" className={INPUT} value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
            </div>
            <div>
              <label className={LABEL}>Hasta (opcional)</label>
              <input type="datetime-local" className={INPUT} value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
            </div>
          </div>
          <Preview title={form.title} html={previewHtml} />
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" disabled={saving} onClick={() => setOpen(false)} className={`${BTN} bg-white text-slate-700 border-slate-300`}>Cancelar</button>
            <button type="button" disabled={saving} onClick={() => void save()} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium disabled:opacity-50">
              {saving ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={!!viewing} onClose={() => setViewing(null)} title="Vista previa">
        {viewing && <Preview title={viewing.title} html={viewing.body_html} />}
      </Modal>

      <Modal open={!!toToggle} onClose={() => setToToggle(null)} title={toToggle?.active ? 'Desactivar aviso' : 'Activar aviso'}>
        {toToggle && (
          <div className="space-y-3">
            <p className="text-sm text-slate-700">
              {toToggle.active
                ? `«${toToggle.title}» dejará de mostrarse a los usuarios.`
                : `«${toToggle.title}» se mostrará a ${PRODUCT_LABEL[toToggle.product].toLowerCase()} (todos los tenants), una vez por usuario, en el próximo inicio de sesión o en pocos minutos si ya tienen la app abierta.`}
            </p>
            <Preview title={toToggle.title} html={toToggle.body_html} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setToToggle(null)} className={`${BTN} bg-white text-slate-700 border-slate-300`}>Cancelar</button>
              <button type="button" onClick={() => void confirmToggle()} className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium">
                {toToggle.active ? 'Desactivar' : 'Sí, activar para todos'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
