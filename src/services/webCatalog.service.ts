import { api } from './api'

export type WebSourceKind = 'product' | 'combo'

export interface WebCatalogRow {
  source_kind: WebSourceKind
  source_id: number
  code: string
  name: string
  kind: string
  reference_price: number
  source_active: boolean
  visible: boolean
  featured: boolean
  title: string
  description: string
  price: number
  old_price: number
  category_id: number | null
  sort: number
  images: string[]
}

export interface WebCatalogCategory {
  id: number
  name: string
  sort: number
  image_url: string
}

export interface PaymentMethod {
  type: 'yape' | 'plin' | 'bank' | 'cash' | 'other'
  label: string
  enabled: boolean
  holder: string
  account: string
  cci: string
  bank: string
  note: string
}

export interface StoreBanner {
  image_url: string
  title: string
  subtitle: string
  button_text: string
  link_url: string
  active: boolean
}

export interface LandingPlan {
  plan_id: number
  hidden: boolean
  highlight: boolean
  tagline: string
  features: string[]
}

export interface Faq {
  question: string
  answer: string
}

/** Plan de la sección Planes; aquí solo se lee. */
export interface WebPlan {
  id: number
  name: string
  price: number
}

export interface StoreConfig {
  ribbon: string
  price_note: string
  landing_plans: LandingPlan[]
  faqs: Faq[]
  disabled: boolean
  store_name: string
  tagline: string
  description: string
  logo_url: string
  whatsapp: string
  phone: string
  email: string
  address: string
  facebook: string
  youtube: string
  tiktok: string
  notice_enabled: boolean
  notice_message: string
  payment_methods: PaymentMethod[]
  template_key: string
  primary_color: string
  secondary_color: string
  font_family: string
  card_style: string
  category_style: string
  hero_style: string
  background_image_url: string
  banners: StoreBanner[]
}

export type WebCatalogItemInput = Partial<{
  visible: boolean
  featured: boolean
  title: string
  description: string
  price: number
  old_price: number
  category_id: number
  sort: number
  images: string[]
}>

const BASE = '/superadmin/web-catalog'
const itemUrl = (r: WebCatalogRow) => `${BASE}/items/${r.source_kind}/${r.source_id}`

export const webCatalogService = {
  list: (): Promise<{ items: WebCatalogRow[]; categories: WebCatalogCategory[]; settings: StoreConfig; plans: WebPlan[] }> =>
    api.get(BASE).then((r) => r.data),
  saveItem: (row: WebCatalogRow, body: WebCatalogItemInput) => api.put(itemUrl(row), body).then((r) => r.data.data),
  uploadImage: (row: WebCatalogRow, file: File) => {
    const form = new FormData()
    form.append('image', file)
    return api
      .post(`${itemUrl(row)}/image`, form, { headers: { 'Content-Type': 'multipart/form-data' } })
      .then((r) => r.data.data as { images: string[] })
  },
  saveCategory: (name: string, sort: number, id?: number, image_url?: string) => {
    const body = { name, sort, image_url }
    return (id ? api.put(`${BASE}/categories/${id}`, body) : api.post(`${BASE}/categories`, body)).then((r) => r.data.data)
  },
  deleteCategory: (id: number) => api.delete(`${BASE}/categories/${id}`),
  saveSettings: (s: StoreConfig) => api.put(`${BASE}/settings`, s).then((r) => r.data.data as StoreConfig),
  uploadStoreImage: (file: File) => {
    const form = new FormData()
    form.append('image', file)
    return api.post(`${BASE}/image`, form, { headers: { 'Content-Type': 'multipart/form-data' } }).then((r) => r.data.url as string)
  },
}
