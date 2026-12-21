import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Upload, Download, Trash2, Eye, EyeOff, AlertTriangle, Pencil } from 'lucide-react'
import {
  appReleasesService,
  type AppPlatform,
  type AppProduct,
  type AppRelease,
} from '@/services/appReleases.service'
import { useAuth } from '@/contexts/AuthContext'
import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import Spinner from '@/components/ui/Spinner'
import { apiErrorMessage } from '@/utils/apiError'
import { downloadBlob } from '@/utils/downloadBlob'

const INPUT =
  'w-full border border-slate-300 rounded-lg px-3 py-2 text-slate-800 text-sm bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500'
const LABEL = 'block text-sm font-medium text-slate-700 mb-1'
const BTN = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-50'

const PRODUCT_LABEL: Record<AppProduct, string> = { tukifac: 'Tukifac', tukichef: 'Tukichef' }
const PLATFORM_LABEL: Record<AppPlatform, string> = { windows: 'Windows', android: 'Android' }
const STATUS: Record<AppRelease['status'], { label: string; variant: 'green' | 'yellow' | 'gray' }> = {
  published: { label: 'Publicada', variant: 'green' },
  draft: { label: 'Borrador', variant: 'yellow' },
  withdrawn: { label: 'Retirada', variant: 'gray' },
}

function fmtSize(n: number): string {
  if (!n) return '—'
  return n >= 1 << 20 ? `${(n / (1 << 20)).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`
}
function fmtDate(s: string | null): string {
  if (!s) return '—'
  const d = new Date(s)
  const p = (x: number) => String(x).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`
}
function cmpVersion(a: string, b: string): number {
  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0)
  return 0
}

interface FormState {
  product: AppProduct
  platform: AppPlatform
  version: string
  notes: string
  mandatory: boolean
  installer: File | null
  signature: File | null
  versionCode: string
  storeUrl: string
}
const EMPTY: FormState = {
  product: 'tukifac', platform: 'windows', version: '', notes: '', mandatory: false,
  installer: null, signature: null, versionCode: '', storeUrl: '',
}

export default function AppReleasesPage() {
  const { hasPermission } = useAuth()
  const canManage = hasPermission('app_releases.manage')
  const canDelete = hasPermission('app_releases.delete')

  const [rows, setRows] = useState<AppRelease[]>([])
  const [maxMb, setMaxMb] = useState(80)
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'all' | AppProduct>('all')
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<FormState>(EMPTY)
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState(0)
  const [edit, setEdit] = useState<AppRelease | null>(null)
  const [editNotes, setEditNotes] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)

  const load = useCallback(async () => {
    try {
      const r = await appReleasesService.list()
      setRows(r.data)
      setMaxMb(r.max_installer_mb)
    } catch (e) {
      toast.error(apiErrorMessage(e, 'No se pudieron cargar las versiones'))
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { void load() }, [load])

  const shown = useMemo(() => rows.filter((r) => filter === 'all' || r.product === filter), [rows, filter])

  // La versión publicada vigente de cada producto/plataforma (la que reciben los clientes).
  const currentIds = useMemo(() => {
    const best = new Map<string, AppRelease>()
    for (const r of rows) {
      if (r.status !== 'published') continue
      const k = `${r.product}/${r.platform}`
      const b = best.get(k)
      if (!b || cmpVersion(r.version, b.version) > 0) best.set(k, r)
    }
    return new Set([...best.values()].map((r) => r.id))
  }, [rows])

  const submit = async () => {
    if (!/^\d+\.\d+\.\d+$/.test(form.version.trim())) return toast.error('La versión debe tener el formato x.y.z (ej. 2.6.0)')
    if (form.platform === 'windows') {
      if (!form.installer) return toast.error('Selecciona el instalador (.exe)')
      if (!form.signature) return toast.error('Selecciona el archivo de firma (.sig) que se generó junto al instalador')
      if (form.installer.size > maxMb << 20) return toast.error(`El instalador pesa más de ${maxMb} MB`)
    } else {
      if (!/^\d+$/.test(form.versionCode.trim())) return toast.error('Indica el versionCode de Android (número entero)')
      if (!form.storeUrl.trim().startsWith('https://play.google.com/')) return toast.error('Indica el enlace de la ficha en Play Store')
    }
    setSaving(true)
    setProgress(0)
    try {
      await appReleasesService.create(
        { ...form, versionCode: form.versionCode.trim(), storeUrl: form.storeUrl.trim() },
        setProgress,
      )
      toast.success('Versión subida como borrador. Revísala y publícala cuando esté lista.')
      setOpen(false)
      setForm(EMPTY)
      await load()
    } catch (e) {
      toast.error(apiErrorMessage(e, 'No se pudo subir la versión'))
    } finally {
      setSaving(false)
    }
  }

  const act = async (r: AppRelease, fn: () => Promise<unknown>, ok: string, errMsg: string) => {
    setBusyId(r.id)
    try {
      await fn()
      toast.success(ok)
      await load()
    } catch (e) {
      toast.error(apiErrorMessage(e, errMsg))
    } finally {
      setBusyId(null)
    }
  }

  const publish = (r: AppRelease) => {
    const msg = `¿Publicar ${PRODUCT_LABEL[r.product]} ${r.version} para ${PLATFORM_LABEL[r.platform]}?\n\nLos clientes verán el aviso de actualización de inmediato.${r.mandatory ? '\nEstá marcada como obligatoria (solo avisa; el usuario puede continuar).' : ''}`
    if (window.confirm(msg)) void act(r, () => appReleasesService.publish(r.id), 'Versión publicada', 'No se pudo publicar')
  }
  const withdraw = (r: AppRelease) => {
    if (window.confirm(`¿Retirar ${r.version}? Los clientes dejarán de recibirla; el archivo se conserva hasta que la elimines.`))
      void act(r, () => appReleasesService.withdraw(r.id), 'Versión retirada', 'No se pudo retirar')
  }
  const remove = (r: AppRelease) => {
    const what = r.file_name ? ` y su instalador (${fmtSize(r.file_size)}) del disco del servidor` : ''
    if (window.confirm(`¿Eliminar la versión ${r.version}${what}?\n\nNo se puede deshacer.`))
      void act(r, () => appReleasesService.remove(r.id), 'Versión eliminada', 'No se pudo eliminar')
  }
  const toggleMandatory = (r: AppRelease) =>
    void act(r, () => appReleasesService.update(r.id, { mandatory: !r.mandatory }),
      r.mandatory ? 'Ya no es obligatoria' : 'Marcada como obligatoria', 'No se pudo cambiar')
  const saveNotes = async () => {
    if (!edit) return
    setSaving(true)
    try {
      await appReleasesService.update(edit.id, { notes: editNotes })
      toast.success('Notas guardadas')
      setEdit(null)
      await load()
    } catch (e) {
      toast.error(apiErrorMessage(e, 'No se pudieron guardar las notas'))
    } finally {
      setSaving(false)
    }
  }
  const download = async (r: AppRelease) => {
    setBusyId(r.id)
    try {
      downloadBlob(await appReleasesService.downloadBlob(r.id), r.file_name)
    } catch (e) {
      toast.error(apiErrorMessage(e, 'No se pudo descargar el instalador'))
    } finally {
      setBusyId(null)
    }
  }

  if (loading) return <div className="flex justify-center py-20"><Spinner /></div>

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Versiones de las apps</h1>
          <p className="text-sm text-slate-500 mt-1">
            Instaladores de Windows de Tukifac y Tukichef, y avisos de actualización para Android.
          </p>
        </div>
        {canManage && (
          <button type="button" onClick={() => { setForm(EMPTY); setOpen(true) }}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium">
            <Upload size={16} /> Subir versión
          </button>
        )}
      </div>

      <div className="flex gap-2">
        {(['all', 'tukifac', 'tukichef'] as const).map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-lg text-sm border ${filter === f ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-300'}`}>
            {f === 'all' ? 'Todas' : PRODUCT_LABEL[f]}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
            <tr>
              <th className="text-left px-4 py-3">Producto</th>
              <th className="text-left px-4 py-3">Versión</th>
              <th className="text-left px-4 py-3">Estado</th>
              <th className="text-left px-4 py-3">Archivo</th>
              <th className="text-left px-4 py-3">Publicada</th>
              <th className="text-right px-4 py-3">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">Aún no hay versiones cargadas.</td></tr>
            )}
            {shown.map((r) => {
              const st = STATUS[r.status]
              const busy = busyId === r.id
              return (
                <tr key={r.id} className="align-top">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-800">{PRODUCT_LABEL[r.product]}</div>
                    <div className="text-xs text-slate-500">{PLATFORM_LABEL[r.platform]}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-800">{r.version}</div>
                    {r.platform === 'android' && <div className="text-xs text-slate-500">code {r.version_code}</div>}
                    {currentIds.has(r.id) && <div className="mt-1"><Badge variant="blue">Vigente</Badge></div>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      <Badge variant={st.variant}>{st.label}</Badge>
                      {r.mandatory && <Badge variant="red">Obligatoria</Badge>}
                    </div>
                    {r.notes && <p className="mt-1 text-xs text-slate-500 max-w-xs whitespace-pre-line line-clamp-3">{r.notes}</p>}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {r.platform === 'windows' ? (
                      <>
                        <div>{fmtSize(r.file_size)}</div>
                        <div className="font-mono text-[11px] text-slate-400" title={r.sha256}>SHA-256 {r.sha256.slice(0, 12)}…</div>
                        {!r.has_signature && <div className="text-red-600">Sin firma</div>}
                      </>
                    ) : (
                      <span className="text-slate-400">Play Store (sin archivo)</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{fmtDate(r.published_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {canManage && r.status !== 'published' && (
                        <button type="button" disabled={busy} onClick={() => publish(r)}
                          className={`${BTN} bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700`}><Eye size={13} /> Publicar</button>
                      )}
                      {canManage && r.status === 'published' && (
                        <button type="button" disabled={busy} onClick={() => withdraw(r)}
                          className={`${BTN} bg-white text-slate-700 border-slate-300 hover:bg-slate-50`}><EyeOff size={13} /> Retirar</button>
                      )}
                      {canManage && (
                        <button type="button" disabled={busy} onClick={() => toggleMandatory(r)}
                          className={`${BTN} bg-white text-slate-700 border-slate-300 hover:bg-slate-50`}
                          title="Una versión obligatoria solo avisa más fuerte: el usuario puede seguir usando la app">
                          <AlertTriangle size={13} /> {r.mandatory ? 'Quitar obligatoria' : 'Obligatoria'}
                        </button>
                      )}
                      {canManage && (
                        <button type="button" disabled={busy} onClick={() => { setEdit(r); setEditNotes(r.notes) }}
                          className={`${BTN} bg-white text-slate-700 border-slate-300 hover:bg-slate-50`}><Pencil size={13} /> Notas</button>
                      )}
                      {r.platform === 'windows' && (
                        <button type="button" disabled={busy} onClick={() => void download(r)}
                          className={`${BTN} bg-white text-slate-700 border-slate-300 hover:bg-slate-50`}><Download size={13} /> Instalador</button>
                      )}
                      {canDelete && (
                        <button type="button" disabled={busy || currentIds.has(r.id)} onClick={() => remove(r)}
                          title={currentIds.has(r.id) ? 'Es la versión vigente: retírala primero' : 'Elimina la versión y su instalador del disco'}
                          className={`${BTN} bg-white text-red-600 border-red-200 hover:bg-red-50`}><Trash2 size={13} /> Eliminar</button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-slate-500">
        Cada versión sube como <b>borrador</b>: el archivo se guarda en el servidor y no se ofrece a nadie hasta que la publiques.
        Para liberar espacio, elimina versiones anteriores (se borra el instalador del disco).
      </p>

      <Modal open={open} onClose={() => !saving && setOpen(false)} title="Subir versión" maxWidth="max-w-xl">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL}>Producto</label>
              <select className={INPUT} value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value as AppProduct })}>
                <option value="tukifac">Tukifac</option>
                <option value="tukichef">Tukichef</option>
              </select>
            </div>
            <div>
              <label className={LABEL}>Plataforma</label>
              <select className={INPUT} value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value as AppPlatform })}>
                <option value="windows">Windows (escritorio)</option>
                <option value="android">Android (aviso a Play Store)</option>
              </select>
            </div>
          </div>
          <div>
            <label className={LABEL}>Versión</label>
            <input className={INPUT} placeholder="2.6.0" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} />
          </div>

          {form.platform === 'windows' ? (
            <>
              <div>
                <label className={LABEL}>Instalador (.exe) — máx. {maxMb} MB</label>
                <input type="file" accept=".exe,.msi" className={INPUT}
                  onChange={(e) => setForm({ ...form, installer: e.target.files?.[0] ?? null })} />
                <p className="text-xs text-slate-400 mt-1">Está en <code>src-tauri/target/release/bundle/nsis/</code>, termina en <code>-setup.exe</code>.</p>
              </div>
              <div>
                <label className={LABEL}>Firma del updater (.sig)</label>
                <input type="file" accept=".sig" className={INPUT}
                  onChange={(e) => setForm({ ...form, signature: e.target.files?.[0] ?? null })} />
                <p className="text-xs text-slate-400 mt-1">El archivo <code>…-setup.exe.sig</code> que se genera junto al instalador al compilar con la clave del updater.</p>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={LABEL}>versionCode (build.gradle)</label>
                <input className={INPUT} inputMode="numeric" placeholder="102600" value={form.versionCode}
                  onChange={(e) => setForm({ ...form, versionCode: e.target.value })} />
              </div>
              <div className="col-span-2">
                <label className={LABEL}>Enlace de la ficha en Play Store</label>
                <input className={INPUT} placeholder="https://play.google.com/store/apps/details?id=com.tukifac.tenant" value={form.storeUrl}
                  onChange={(e) => setForm({ ...form, storeUrl: e.target.value })} />
              </div>
            </div>
          )}

          <div>
            <label className={LABEL}>Novedades (se muestran al cliente)</label>
            <textarea className={INPUT} rows={4} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" className="mt-1" checked={form.mandatory} onChange={(e) => setForm({ ...form, mandatory: e.target.checked })} />
            <span>Marcar como obligatoria <span className="text-slate-400">— la app mostrará un aviso fuerte, pero el usuario podrá seguir usándola bajo su propio riesgo.</span></span>
          </label>

          {saving && (
            <div>
              <div className="h-2 bg-slate-100 rounded"><div className="h-2 bg-indigo-600 rounded" style={{ width: `${progress}%` }} /></div>
              <p className="text-xs text-slate-500 mt-1">{progress < 100 ? `Subiendo… ${progress}%` : 'Validando y guardando en el servidor…'}</p>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" disabled={saving} onClick={() => setOpen(false)} className={`${BTN} bg-white text-slate-700 border-slate-300`}>Cancelar</button>
            <button type="button" disabled={saving} onClick={() => void submit()} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium disabled:opacity-50">
              {saving ? 'Subiendo…' : 'Subir como borrador'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? `Notas de ${edit.version}` : ''}>
        <textarea className={INPUT} rows={6} value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
        <div className="flex justify-end gap-2 pt-3">
          <button type="button" onClick={() => setEdit(null)} className={`${BTN} bg-white text-slate-700 border-slate-300`}>Cancelar</button>
          <button type="button" disabled={saving} onClick={() => void saveNotes()} className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium disabled:opacity-50">Guardar</button>
        </div>
      </Modal>
    </div>
  )
}
