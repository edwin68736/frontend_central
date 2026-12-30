import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeft, ImagePlus, Pencil, Search, Star, Tags, Trash2 } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import Spinner from '@/components/ui/Spinner'
import PaginationBar from '@/components/ui/PaginationBar'
import { useAuth } from '@/contexts/AuthContext'
import { saasAssetUrl } from '@/services/saasSettings.service'
import { EQUIP_KIND_LABEL, type EquipKind } from '@/services/equipos.service'
import {
  webCatalogService,
  type WebCatalogCategory,
  type WebCatalogRow,
  type StoreConfig, type WebPlan,
} from '@/services/webCatalog.service'
import { usePaging } from '@/pages/equipos/hooks'
import { apiErrorMessage } from '@/utils/apiError'
import { BTN_PRIMARY, BTN_SECONDARY, INPUT, LABEL } from '@/pages/equipos/common'
import StoreSettings, { ImageField, type SettingsSection } from './StoreSettings'

const TABS: { id: 'products' | SettingsSection; label: string }[] = [
  { id: 'products', label: 'Productos' },
  { id: 'landing', label: 'Portada' },
  { id: 'general', label: 'General' },
  { id: 'design', label: 'Diseño' },
  { id: 'banners', label: 'Banners' },
]

const MAX_IMAGES = 6
const rowKey = (r: WebCatalogRow) => `${r.source_kind}:${r.source_id}`
const kindLabel = (k: string) => (k === 'combo' ? 'Combo' : EQUIP_KIND_LABEL[k as EquipKind] ?? k)
const money = (n: number) => `S/ ${n.toFixed(2)}`
const webPrice = (r: WebCatalogRow) => r.price || r.reference_price

interface Form {
  visible: boolean
  featured: boolean
  title: string
  description: string
  price: string
  old_price: string
  category_id: string
  sort: string
}

const toForm = (r: WebCatalogRow): Form => ({
  visible: r.visible,
  featured: r.featured,
  title: r.title,
  description: r.description,
  price: r.price ? String(r.price) : '',
  old_price: r.old_price ? String(r.old_price) : '',
  category_id: r.category_id ? String(r.category_id) : '',
  sort: String(r.sort),
})

export default function WebCatalogPage() {
  const { hasPermission } = useAuth()
  const canEdit = hasPermission('catalogo_web.manage')
  const [rows, setRows] = useState<WebCatalogRow[]>([])
  const [categories, setCategories] = useState<WebCatalogCategory[]>([])
  const [settings, setSettings] = useState<StoreConfig | null>(null)
  const [plans, setPlans] = useState<WebPlan[]>([])
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('products')
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<'todos' | 'publicados' | 'sin_publicar'>('todos')
  const [editKey, setEditKey] = useState<string | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [busy, setBusy] = useState(false)
  const [catOpen, setCatOpen] = useState(false)
  const [newCat, setNewCat] = useState('')

  const load = useCallback(async () => {
    try {
      const d = await webCatalogService.list()
      setRows(d.items)
      setCategories(d.categories)
      setSettings(d.settings)
      setPlans(d.plans)
    } catch (e) {
      toast.error(apiErrorMessage(e, 'No se pudo cargar el catálogo web'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const term = q.trim().toLowerCase()
  const shown = useMemo(
    () =>
      rows.filter(
        (r) =>
          (r.source_active || r.visible) &&
          (filter === 'todos' || (filter === 'publicados') === r.visible) &&
          (!term || `${r.code} ${r.name} ${r.title}`.toLowerCase().includes(term)),
      ),
    [rows, filter, term],
  )
  const paging = usePaging(shown, 25)
  const published = rows.filter((r) => r.visible).length
  const editing = rows.find((r) => rowKey(r) === editKey) ?? null
  const categoryName = (id: number | null) => categories.find((c) => c.id === id)?.name ?? '—'

  const run = async (fn: () => Promise<unknown>, ok: string, fail: string) => {
    setBusy(true)
    try {
      await fn()
      if (ok) toast.success(ok)
      await load()
      return true
    } catch (e) {
      toast.error(apiErrorMessage(e, fail))
      return false
    } finally {
      setBusy(false)
    }
  }

  const togglePublish = (r: WebCatalogRow) => {
    if (!r.visible && webPrice(r) <= 0) return toast.error('Ponle un precio antes de publicarlo')
    return run(
      () => webCatalogService.saveItem(r, { visible: !r.visible }),
      r.visible ? 'Quitado de la web' : 'Publicado en la web',
      'No se pudo cambiar la publicación',
    )
  }

  const openEdit = (r: WebCatalogRow) => {
    setEditKey(rowKey(r))
    setForm(toForm(r))
  }

  const save = async () => {
    if (!editing || !form) return
    const price = Number(form.price) || 0
    if (form.visible && (price || editing.reference_price) <= 0) return toast.error('Ponle un precio para publicarlo')
    const ok = await run(
      () =>
        webCatalogService.saveItem(editing, {
          visible: form.visible,
          featured: form.featured,
          title: form.title,
          description: form.description,
          price,
          old_price: Number(form.old_price) || 0,
          category_id: Number(form.category_id) || 0,
          sort: Math.floor(Number(form.sort) || 0),
        }),
      'Ficha guardada',
      'No se pudo guardar la ficha',
    )
    if (ok) setEditKey(null)
  }

  const upload = (files: FileList | null) => {
    if (!editing || !files?.length) return
    const list = Array.from(files).slice(0, MAX_IMAGES - editing.images.length)
    void run(
      async () => {
        for (const f of list) await webCatalogService.uploadImage(editing, f)
      },
      'Fotos subidas',
      'No se pudo subir la foto',
    )
  }

  const setImages = (images: string[]) => {
    if (editing) void run(() => webCatalogService.saveItem(editing, { images }), '', 'No se pudo actualizar las fotos')
  }

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner size={36} />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Catálogo web</h1>
          <p className="text-sm text-slate-500">
            {published} publicado{published === 1 ? '' : 's'} en tukifac.com/productos. Los productos y combos se crean en
            Equipos.
          </p>
        </div>
        {canEdit && tab === 'products' && (
          <button className={BTN_SECONDARY} onClick={() => setCatOpen(true)}>
            <Tags size={15} /> Categorías
          </button>
        )}
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${tab === t.id ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {settings && !settings.whatsapp && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Falta el número de WhatsApp: sin él la web no puede recibir pedidos. Ponlo en la pestaña «General».
        </p>
      )}

      {tab !== 'products' && settings && (
        <StoreSettings section={tab} plans={plans} initial={settings} canEdit={canEdit} onSaved={setSettings} />
      )}

      {tab === 'products' && (
      <>
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-56">
          <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
          <input className={`${INPUT} pl-9`} placeholder="Buscar por nombre o código" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className={`${INPUT} !w-auto`} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
          <option value="todos">Todos</option>
          <option value="publicados">Publicados</option>
          <option value="sin_publicar">Sin publicar</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-slate-500 border-b border-slate-100">
              <th className="px-4 py-3">Producto</th>
              <th className="px-4 py-3">Categoría</th>
              <th className="px-4 py-3 text-right">Precio web</th>
              <th className="px-4 py-3">En la web</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {paging.rows.map((r) => (
              <tr key={rowKey(r)} className="border-b border-slate-50">
                <td className="px-4 py-2">
                  <div className="flex items-center gap-3">
                    {r.images[0] ? (
                      <img src={saasAssetUrl(r.images[0])} alt="" className="w-11 h-11 rounded-lg object-cover border border-slate-200" />
                    ) : (
                      <div className="w-11 h-11 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400">
                        <ImagePlus size={16} />
                      </div>
                    )}
                    <div>
                      <div className="font-medium text-slate-800 flex items-center gap-1">
                        {r.title || r.name}
                        {r.featured && <Star size={13} className="text-amber-500 fill-amber-400" />}
                      </div>
                      <div className="text-xs text-slate-400">
                        {r.code} · {kindLabel(r.kind)}
                        {!r.source_active && <span className="text-red-600"> · inactivo en Equipos (no se muestra)</span>}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-2 text-slate-600">{categoryName(r.category_id)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{money(webPrice(r))}</td>
                <td className="px-4 py-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={r.visible} disabled={!canEdit || busy} onChange={() => void togglePublish(r)} />
                    <span className={r.visible ? 'text-emerald-700' : 'text-slate-400'}>{r.visible ? 'Publicado' : 'No'}</span>
                  </label>
                </td>
                <td className="px-4 py-2 text-right">
                  {canEdit && (
                    <button className={BTN_SECONDARY} onClick={() => openEdit(r)}>
                      <Pencil size={13} /> Ficha
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {paging.rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                  No hay productos con ese filtro.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <PaginationBar {...paging.barProps} />
      </div>
      </>
      )}

      <Modal open={!!editing && !!form} onClose={() => setEditKey(null)} title={editing ? `Ficha web: ${editing.name}` : ''} maxWidth="max-w-2xl">
        {editing && form && (
          <div className="space-y-4">
            <div>
              <span className={LABEL}>
                Fotos ({editing.images.length}/{MAX_IMAGES}) — la primera es la portada
              </span>
              <div className="flex flex-wrap gap-2">
                {editing.images.map((src, i) => (
                  <div key={src} className="relative w-24">
                    <img src={saasAssetUrl(src)} alt="" className="w-24 h-24 rounded-lg object-cover border border-slate-200" />
                    <div className="flex justify-between mt-1">
                      {i > 0 ? (
                        <button
                          className="text-xs text-indigo-600 inline-flex items-center gap-1"
                          disabled={busy}
                          onClick={() => setImages([src, ...editing.images.filter((x) => x !== src)])}
                        >
                          <ArrowLeft size={12} /> Portada
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Portada</span>
                      )}
                      <button
                        className="text-red-500"
                        title="Quitar foto"
                        disabled={busy}
                        onClick={() => setImages(editing.images.filter((x) => x !== src))}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
                {editing.images.length < MAX_IMAGES && (
                  <label className="w-24 h-24 rounded-lg border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-xs text-slate-500 cursor-pointer hover:border-indigo-400">
                    {busy ? <Spinner size={20} /> : <ImagePlus size={20} />}
                    Agregar
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      className="hidden"
                      disabled={busy}
                      onChange={(e) => {
                        upload(e.target.files)
                        e.target.value = ''
                      }}
                    />
                  </label>
                )}
              </div>
            </div>
            <div>
              <label className={LABEL}>Título en la web</label>
              <input className={INPUT} maxLength={150} placeholder={editing.name} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div>
              <label className={LABEL}>Descripción</label>
              <textarea
                className={INPUT}
                rows={4}
                maxLength={4000}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={LABEL}>Precio web (S/)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className={INPUT}
                  placeholder={`Referencia: ${editing.reference_price.toFixed(2)}`}
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                />
              </div>
              <div>
                <label className={LABEL}>Precio antes (tachado, opcional)</label>
                <input type="number" min="0" step="0.01" className={INPUT} value={form.old_price} onChange={(e) => setForm({ ...form, old_price: e.target.value })} />
              </div>
              <div>
                <label className={LABEL}>Categoría</label>
                <select className={INPUT} value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}>
                  <option value="">Sin categoría</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL}>Orden (menor va primero)</label>
                <input type="number" className={INPUT} value={form.sort} onChange={(e) => setForm({ ...form, sort: e.target.value })} />
              </div>
            </div>
            <div className="flex flex-wrap gap-5 text-sm text-slate-700">
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={form.visible} onChange={(e) => setForm({ ...form, visible: e.target.checked })} />
                Publicado en la web
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={form.featured} onChange={(e) => setForm({ ...form, featured: e.target.checked })} />
                Destacado (aparece primero y en la portada)
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button className={BTN_SECONDARY} onClick={() => setEditKey(null)}>
                Cerrar
              </button>
              <button className={BTN_PRIMARY} disabled={busy} onClick={() => void save()}>
                Guardar
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={catOpen} onClose={() => setCatOpen(false)} title="Categorías de la web">
        <div className="space-y-3">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void run(() => webCatalogService.saveCategory(newCat, categories.length), 'Categoría creada', 'No se pudo crear').then(
                (ok) => ok && setNewCat(''),
              )
            }}
          >
            <input className={INPUT} placeholder="Nueva categoría (ej. Impresoras)" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
            <button className={BTN_PRIMARY} disabled={busy || !newCat.trim()}>
              Agregar
            </button>
          </form>
          {categories.map((c) => (
            <div key={`${c.id}:${c.name}`} className="flex items-center gap-2">
              <ImageField
                className="w-11 h-11"
                value={c.image_url}
                onChange={(url) => void run(() => webCatalogService.saveCategory(c.name, c.sort, c.id, url), 'Categoría actualizada', 'No se pudo guardar')}
              />
              <input
                className={INPUT}
                defaultValue={c.name}
                onBlur={(e) => {
                  const name = e.target.value.trim()
                  if (name && name !== c.name)
                    void run(() => webCatalogService.saveCategory(name, c.sort, c.id), 'Categoría actualizada', 'No se pudo guardar')
                }}
              />
              <button
                className="text-red-500 p-2"
                title="Eliminar categoría"
                disabled={busy}
                onClick={() => {
                  if (window.confirm(`¿Eliminar la categoría «${c.name}»? Sus productos quedan sin categoría.`))
                    void run(() => webCatalogService.deleteCategory(c.id), 'Categoría eliminada', 'No se pudo eliminar')
                }}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
          {categories.length === 0 && <p className="text-sm text-slate-400">Aún no hay categorías.</p>}
        </div>
      </Modal>

    </div>
  )
}
