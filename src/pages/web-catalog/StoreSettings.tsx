// Ajustes de la tienda pública: mismas secciones que la tienda virtual de los tenants (General, Diseño, Banners).
import { useState } from 'react'
import { toast } from 'sonner'
import { ArrowDown, ArrowUp, Check, ImagePlus, Plus, Trash2 } from 'lucide-react'
import Spinner from '@/components/ui/Spinner'
import { saasAssetUrl } from '@/services/saasSettings.service'
import { webCatalogService, type LandingPlan, type PaymentMethod, type StoreBanner, type StoreConfig, type WebPlan } from '@/services/webCatalog.service'
import { apiErrorMessage } from '@/utils/apiError'
import { BTN_PRIMARY, BTN_SECONDARY, INPUT, LABEL } from '@/pages/equipos/common'

export type SettingsSection = 'landing' | 'general' | 'design' | 'banners'

const TEMPLATES = [
  { key: 'tukifac', label: 'Tukifac (azul + verde)', primary: '#19d07a', secondary: '#2e4f9e', font: 'Poppins', card: 'rounded' },
  { key: 'moderno', label: 'Moderno (verde + azul noche)', primary: '#19d07a', secondary: '#0a1a4f', font: 'Sora', card: 'rounded' },
  { key: 'tecnologia', label: 'Tecnología', primary: '#2563eb', secondary: '#0f172a', font: 'Inter', card: 'rounded' },
  { key: 'minimalista', label: 'Minimalista', primary: '#111827', secondary: '#6b7280', font: 'Inter', card: 'square' },
  { key: 'vibrante', label: 'Vibrante', primary: '#ea580c', secondary: '#7c3aed', font: 'Poppins', card: 'rounded' },
  { key: 'elegante', label: 'Elegante', primary: '#0f172a', secondary: '#b45309', font: 'Playfair Display', card: 'minimal' },
]
const FONTS = ['Poppins', 'Outfit', 'Sora', 'Inter', 'Roboto', 'Montserrat', 'Lora', 'Playfair Display']
const PAY_TYPES: { value: PaymentMethod['type']; label: string }[] = [
  { value: 'yape', label: 'Yape' },
  { value: 'plin', label: 'Plin' },
  { value: 'bank', label: 'Cuenta bancaria' },
  { value: 'cash', label: 'Efectivo / contra entrega' },
  { value: 'other', label: 'Otro' },
]
const EMPTY_PAY: PaymentMethod = { type: 'yape', label: '', enabled: true, holder: '', account: '', cci: '', bank: '', note: '' }

const CARD = 'bg-white border border-slate-200 rounded-xl p-5 space-y-4'

/** Selector de una imagen: la sube y devuelve su URL; se aplica al pulsar «Guardar». */
export function ImageField({
  value,
  onChange,
  disabled,
  className = 'w-32 h-20',
}: {
  value: string
  onChange: (url: string) => void
  disabled?: boolean
  className?: string
}) {
  const [busy, setBusy] = useState(false)
  const upload = async (file?: File) => {
    if (!file) return
    setBusy(true)
    try {
      onChange(await webCatalogService.uploadStoreImage(file))
    } catch (e) {
      toast.error(apiErrorMessage(e, 'No se pudo subir la imagen'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex items-center gap-2">
      <label
        className={`${className} rounded-lg border-2 border-dashed border-slate-300 overflow-hidden flex items-center justify-center text-slate-400 cursor-pointer hover:border-indigo-400 shrink-0`}
      >
        {busy ? <Spinner size={20} /> : value ? <img src={saasAssetUrl(value)} alt="" className="w-full h-full object-contain" /> : <ImagePlus size={20} />}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          disabled={disabled || busy}
          onChange={(e) => {
            void upload(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </label>
      {value && !disabled && (
        <button type="button" className="text-red-500" title="Quitar imagen" onClick={() => onChange('')}>
          <Trash2 size={15} />
        </button>
      )}
    </div>
  )
}

export default function StoreSettings({
  section,
  initial,
  plans,
  canEdit,
  onSaved,
}: {
  plans: WebPlan[]
  section: SettingsSection
  initial: StoreConfig
  canEdit: boolean
  onSaved: (cfg: StoreConfig) => void
}) {
  const [cfg, setCfg] = useState(initial)
  const [saving, setSaving] = useState(false)
  const set = (patch: Partial<StoreConfig>) => setCfg((c) => ({ ...c, ...patch }))
  const setPay = (i: number, patch: Partial<PaymentMethod>) =>
    set({ payment_methods: cfg.payment_methods.map((m, n) => (n === i ? { ...m, ...patch } : m)) })
  const setBanner = (i: number, patch: Partial<StoreBanner>) =>
    set({ banners: cfg.banners.map((b, n) => (n === i ? { ...b, ...patch } : b)) })
  const moveBanner = (i: number, dir: -1 | 1) => {
    const next = [...cfg.banners]
    ;[next[i], next[i + dir]] = [next[i + dir], next[i]]
    set({ banners: next })
  }

  const planExtra = (id: number): LandingPlan =>
    cfg.landing_plans.find((p) => p.plan_id === id) ?? { plan_id: id, hidden: false, highlight: false, tagline: '', features: [] }
  const setPlan = (id: number, patch: Partial<LandingPlan>) =>
    set({ landing_plans: [...cfg.landing_plans.filter((p) => p.plan_id !== id), { ...planExtra(id), ...patch }] })
  const setFaq = (i: number, patch: Partial<StoreConfig['faqs'][number]>) => set({ faqs: cfg.faqs.map((f, n) => (n === i ? { ...f, ...patch } : f)) })

  const save = async () => {
    setSaving(true)
    try {
      const saved = await webCatalogService.saveSettings(cfg)
      setCfg(saved)
      onSaved(saved)
      toast.success('Ajustes guardados')
    } catch (e) {
      toast.error(apiErrorMessage(e, 'No se pudo guardar'))
    } finally {
      setSaving(false)
    }
  }

  const text = (key: 'store_name' | 'tagline' | 'whatsapp' | 'phone' | 'email' | 'address' | 'facebook' | 'youtube' | 'tiktok', label: string, placeholder = '') => (
    <div>
      <label className={LABEL} htmlFor={`st-${key}`}>
        {label}
      </label>
      <input id={`st-${key}`} className={INPUT} placeholder={placeholder} value={cfg[key]} disabled={!canEdit} onChange={(e) => set({ [key]: e.target.value })} />
    </div>
  )

  return (
    <div className="space-y-4 max-w-3xl">
      {section === 'general' && (
        <>
          <div className={CARD}>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input type="checkbox" checked={!cfg.disabled} disabled={!canEdit} onChange={(e) => set({ disabled: !e.target.checked })} />
              Tienda activa
            </label>
            <div>
              <span className={LABEL}>Logo de la tienda</span>
              <ImageField value={cfg.logo_url} disabled={!canEdit} className="w-20 h-20" onChange={(logo_url) => set({ logo_url })} />
            </div>
            {text('store_name', 'Nombre de la tienda')}
            {text('tagline', 'Frase corta')}
            <div>
              <label className={LABEL}>Descripción</label>
              <textarea className={INPUT} rows={3} value={cfg.description} disabled={!canEdit} onChange={(e) => set({ description: e.target.value })} />
            </div>
          </div>
          <div className={CARD}>
            <h3 className="font-semibold text-slate-800">Contacto</h3>
            {text('whatsapp', 'WhatsApp para pedidos', '51999999999')}
            <div className="grid sm:grid-cols-2 gap-3">
              {text('phone', 'Teléfono')}
              {text('email', 'Correo')}
            </div>
            {text('address', 'Dirección')}
            <div className="grid sm:grid-cols-3 gap-3">
              {text('facebook', 'Facebook', 'https://…')}
              {text('youtube', 'YouTube', 'https://…')}
              {text('tiktok', 'TikTok', 'https://…')}
            </div>
          </div>
          <div className={CARD}>
            <h3 className="font-semibold text-slate-800">Medios de pago</h3>
            <p className="text-sm text-slate-500">El cliente elige uno al pedir. Son informativos: la web no cobra.</p>
            {cfg.payment_methods.map((m, i) => (
              <div key={i} className="border border-slate-200 rounded-lg p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select className={`${INPUT} !w-auto`} value={m.type} disabled={!canEdit} onChange={(e) => setPay(i, { type: e.target.value as PaymentMethod['type'] })}>
                    {PAY_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <input className={`${INPUT} flex-1 min-w-40`} placeholder="Nombre que ve el cliente (opcional)" value={m.label} disabled={!canEdit} onChange={(e) => setPay(i, { label: e.target.value })} />
                  <label className="flex items-center gap-1 text-sm text-slate-600">
                    <input type="checkbox" checked={m.enabled} disabled={!canEdit} onChange={(e) => setPay(i, { enabled: e.target.checked })} /> Activo
                  </label>
                  {canEdit && (
                    <button type="button" className="text-red-500 p-1" title="Quitar" onClick={() => set({ payment_methods: cfg.payment_methods.filter((_, n) => n !== i) })}>
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
                {m.type !== 'cash' && (
                  <div className="grid sm:grid-cols-2 gap-2">
                    {m.type === 'bank' && <input className={INPUT} placeholder="Banco" value={m.bank} disabled={!canEdit} onChange={(e) => setPay(i, { bank: e.target.value })} />}
                    <input className={INPUT} placeholder={m.type === 'bank' ? 'N° de cuenta' : 'Número'} value={m.account} disabled={!canEdit} onChange={(e) => setPay(i, { account: e.target.value })} />
                    {m.type === 'bank' && <input className={INPUT} placeholder="CCI" value={m.cci} disabled={!canEdit} onChange={(e) => setPay(i, { cci: e.target.value })} />}
                    <input className={INPUT} placeholder="Titular" value={m.holder} disabled={!canEdit} onChange={(e) => setPay(i, { holder: e.target.value })} />
                  </div>
                )}
                <input className={INPUT} placeholder="Nota (opcional)" value={m.note} disabled={!canEdit} onChange={(e) => setPay(i, { note: e.target.value })} />
              </div>
            ))}
            {canEdit && cfg.payment_methods.length < 10 && (
              <button type="button" className={BTN_SECONDARY} onClick={() => set({ payment_methods: [...cfg.payment_methods, EMPTY_PAY] })}>
                <Plus size={14} /> Agregar medio de pago
              </button>
            )}
          </div>
          <div className={CARD}>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input type="checkbox" checked={cfg.notice_enabled} disabled={!canEdit} onChange={(e) => set({ notice_enabled: e.target.checked })} />
              Mostrar un aviso al entrar a la tienda
            </label>
            <textarea
              className={INPUT}
              rows={3}
              maxLength={300}
              placeholder="Ej.: Atendemos pedidos de lunes a sábado de 9:00 a 18:00."
              value={cfg.notice_message}
              disabled={!canEdit}
              onChange={(e) => set({ notice_message: e.target.value })}
            />
          </div>
        </>
      )}

      {section === 'landing' && (
        <>
          <div className={CARD}>
            <div>
              <label className={LABEL} htmlFor="st-ribbon">Cinta superior</label>
              <input id="st-ribbon" className={INPUT} maxLength={160} value={cfg.ribbon} disabled={!canEdit} placeholder="Vacío: anuncia el mayor descuento por periodo de tus planes" onChange={(e) => set({ ribbon: e.target.value })} />
            </div>
          </div>
          <div className={CARD}>
            <div>
              <h3 className="font-semibold text-slate-800">Planes en la portada</h3>
              <p className="text-sm text-slate-500">Precios, descuentos, límites y módulos se toman de la sección Planes.</p>
            </div>
            <div>
              <label className={LABEL} htmlFor="st-note">Texto junto al precio</label>
              <input id="st-note" className={INPUT} maxLength={30} value={cfg.price_note} disabled={!canEdit} placeholder="Ej.: + IGV" onChange={(e) => set({ price_note: e.target.value })} />
            </div>
            {plans.length === 0 && <p className="text-sm text-slate-500">No hay planes de pago activos.</p>}
            {plans.map((p) => {
              const extra = planExtra(p.id)
              return (
                <div key={p.id} className="border border-slate-200 rounded-lg p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="font-semibold text-slate-800">{p.name}</span>
                    <span className="text-sm text-slate-500">S/ {p.price.toFixed(2)} al mes</span>
                    <label className="flex items-center gap-1 text-sm text-slate-600 ml-auto">
                      <input type="checkbox" checked={!extra.hidden} disabled={!canEdit} onChange={(e) => setPlan(p.id, { hidden: !e.target.checked })} /> Mostrar
                    </label>
                    <label className="flex items-center gap-1 text-sm text-slate-600">
                      <input type="checkbox" checked={extra.highlight} disabled={!canEdit} onChange={(e) => setPlan(p.id, { highlight: e.target.checked })} /> Recomendado
                    </label>
                  </div>
                  {!extra.hidden && (
                    <>
                      <input className={INPUT} maxLength={80} value={extra.tagline} disabled={!canEdit} placeholder="Frase corta (vacío: la descripción del plan)" onChange={(e) => setPlan(p.id, { tagline: e.target.value })} />
                      <textarea className={INPUT} rows={3} value={extra.features.join('\n')} disabled={!canEdit} placeholder={'Beneficios extra, uno por línea. Ej.:\nCertificado digital gratis'} onChange={(e) => setPlan(p.id, { features: e.target.value.split('\n') })} />
                    </>
                  )}
                </div>
              )
            })}
          </div>
          <div className={CARD}>
            <h3 className="font-semibold text-slate-800">Preguntas frecuentes</h3>
            {cfg.faqs.map((f, i) => (
              <div key={i} className="border border-slate-200 rounded-lg p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <input className={INPUT} maxLength={160} value={f.question} disabled={!canEdit} placeholder="Pregunta" onChange={(e) => setFaq(i, { question: e.target.value })} />
                  {canEdit && (
                    <button type="button" className="text-red-500 p-1" title="Quitar" onClick={() => set({ faqs: cfg.faqs.filter((_, n) => n !== i) })}>
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
                <textarea className={INPUT} rows={2} maxLength={600} value={f.answer} disabled={!canEdit} placeholder="Respuesta" onChange={(e) => setFaq(i, { answer: e.target.value })} />
              </div>
            ))}
            {canEdit && cfg.faqs.length < 20 && (
              <button type="button" className={BTN_SECONDARY} onClick={() => set({ faqs: [...cfg.faqs, { question: '', answer: '' }] })}>
                <Plus size={14} /> Agregar pregunta
              </button>
            )}
          </div>
        </>
      )}

      {section === 'design' && (
        <div className={CARD}>
          <div>
            <span className={LABEL}>Plantilla</span>
            <div className="grid sm:grid-cols-3 gap-2">
              {TEMPLATES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => set({ template_key: t.key, primary_color: t.primary, secondary_color: t.secondary, font_family: t.font, card_style: t.card })}
                  className={`text-left rounded-xl border p-3 ${cfg.template_key === t.key ? 'border-indigo-600 ring-2 ring-indigo-200' : 'border-slate-200 hover:border-slate-300'}`}
                >
                  <div className="flex items-center gap-1 mb-2">
                    <span className="w-5 h-5 rounded-full border border-black/10" style={{ background: t.primary }} />
                    <span className="w-5 h-5 rounded-full border border-black/10" style={{ background: t.secondary }} />
                    {cfg.template_key === t.key && <Check size={14} className="ml-auto text-indigo-600" />}
                  </div>
                  <span className="text-xs font-semibold text-slate-800">{t.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {(['primary_color', 'secondary_color'] as const).map((k) => (
              <div key={k}>
                <label className={LABEL}>{k === 'primary_color' ? 'Color primario (botones)' : 'Color secundario (títulos)'}</label>
                <div className="flex items-center gap-2">
                  <input type="color" value={cfg[k]} disabled={!canEdit} onChange={(e) => set({ [k]: e.target.value })} className="w-10 h-9 rounded-lg border border-slate-200 cursor-pointer" />
                  <input className={`${INPUT} font-mono`} value={cfg[k]} disabled={!canEdit} onChange={(e) => set({ [k]: e.target.value })} />
                </div>
              </div>
            ))}
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className={LABEL}>Tipografía</label>
              <select className={INPUT} value={cfg.font_family} disabled={!canEdit} onChange={(e) => set({ font_family: e.target.value })}>
                {FONTS.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL}>Tarjetas</label>
              <select className={INPUT} value={cfg.card_style} disabled={!canEdit} onChange={(e) => set({ card_style: e.target.value })}>
                <option value="rounded">Redondeadas con sombra</option>
                <option value="square">Bordes rectos</option>
                <option value="minimal">Minimalista sin sombra</option>
              </select>
            </div>
            <div>
              <label className={LABEL}>Categorías</label>
              <select className={INPUT} value={cfg.category_style} disabled={!canEdit} onChange={(e) => set({ category_style: e.target.value })}>
                <option value="pills">Botones de texto</option>
                <option value="circles">Íconos circulares</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {section === 'banners' && (
        <>
          <div className={CARD}>
            <div>
              <label className={LABEL}>Estilo del banner principal</label>
              <select className={INPUT} value={cfg.hero_style} disabled={!canEdit} onChange={(e) => set({ hero_style: e.target.value })}>
                <option value="split">Con texto: título y botón a la izquierda, imagen a la derecha</option>
                <option value="image">Solo imagen: la imagen completa a todo el ancho</option>
              </select>
            </div>
            <div>
              <span className={LABEL}>Imagen de fondo (se usa si no hay banners)</span>
              <ImageField value={cfg.background_image_url} disabled={!canEdit} onChange={(background_image_url) => set({ background_image_url })} />
            </div>
          </div>
          {cfg.banners.map((b, i) => (
            <div key={b.image_url} className={CARD}>
              <div className="flex flex-wrap items-center gap-3">
                <img src={saasAssetUrl(b.image_url)} alt="" className="w-48 h-20 object-cover rounded-lg border border-slate-200" />
                <label className="flex items-center gap-1 text-sm text-slate-600">
                  <input type="checkbox" checked={b.active} disabled={!canEdit} onChange={(e) => setBanner(i, { active: e.target.checked })} /> Activo
                </label>
                {canEdit && (
                  <div className="ml-auto flex gap-1">
                    <button type="button" className={BTN_SECONDARY} disabled={i === 0} onClick={() => moveBanner(i, -1)} title="Subir">
                      <ArrowUp size={14} />
                    </button>
                    <button type="button" className={BTN_SECONDARY} disabled={i === cfg.banners.length - 1} onClick={() => moveBanner(i, 1)} title="Bajar">
                      <ArrowDown size={14} />
                    </button>
                    <button type="button" className={BTN_SECONDARY} onClick={() => set({ banners: cfg.banners.filter((_, n) => n !== i) })} title="Quitar">
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
              <div className="grid sm:grid-cols-2 gap-2">
                <input className={INPUT} placeholder="Título" value={b.title} disabled={!canEdit} onChange={(e) => setBanner(i, { title: e.target.value })} />
                <input className={INPUT} placeholder="Texto del botón" value={b.button_text} disabled={!canEdit} onChange={(e) => setBanner(i, { button_text: e.target.value })} />
                <input className={INPUT} placeholder="Subtítulo" value={b.subtitle} disabled={!canEdit} onChange={(e) => setBanner(i, { subtitle: e.target.value })} />
                <input className={INPUT} placeholder="Enlace (https://… o #productos)" value={b.link_url} disabled={!canEdit} onChange={(e) => setBanner(i, { link_url: e.target.value })} />
              </div>
            </div>
          ))}
          {canEdit && cfg.banners.length < 8 && (
            <div className={CARD}>
              <span className={LABEL}>Agregar banner al carrusel</span>
              <ImageField
                value=""
                onChange={(image_url) => set({ banners: [...cfg.banners, { image_url, title: '', subtitle: '', button_text: '', link_url: '', active: true }] })}
              />
            </div>
          )}
        </>
      )}

      {canEdit && (
        <button type="button" className={BTN_PRIMARY} disabled={saving} onClick={() => void save()}>
          {saving ? 'Guardando…' : 'Guardar cambios'}
        </button>
      )}
    </div>
  )
}
