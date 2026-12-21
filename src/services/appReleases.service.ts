import { api } from './api'

export type AppProduct = 'tukifac' | 'tukichef'
export type AppPlatform = 'windows' | 'android'
export type AppReleaseStatus = 'draft' | 'published' | 'withdrawn'

export interface AppRelease {
  id: number
  product: AppProduct
  platform: AppPlatform
  version: string
  version_code: number
  notes: string
  status: AppReleaseStatus
  mandatory: boolean
  file_name: string
  file_size: number
  sha256: string
  has_signature: boolean
  store_url: string
  published_at: string | null
  created_at: string
}

export interface CreateAppReleaseInput {
  product: AppProduct
  platform: AppPlatform
  version: string
  notes: string
  mandatory: boolean
  // windows
  installer?: File | null
  signature?: File | null
  // android
  versionCode?: string
  storeUrl?: string
}

const BASE = '/superadmin/app-releases'

export const appReleasesService = {
  list: () =>
    api.get<{ data: AppRelease[]; max_installer_mb: number }>(BASE).then((r) => r.data),

  create: (input: CreateAppReleaseInput, onProgress?: (pct: number) => void) => {
    const fd = new FormData()
    fd.append('product', input.product)
    fd.append('platform', input.platform)
    fd.append('version', input.version.trim())
    fd.append('notes', input.notes)
    fd.append('mandatory', input.mandatory ? 'true' : 'false')
    if (input.platform === 'windows') {
      if (input.installer) fd.append('installer', input.installer)
      if (input.signature) fd.append('signature', input.signature)
    } else {
      fd.append('version_code', input.versionCode ?? '')
      fd.append('store_url', input.storeUrl ?? '')
    }
    return api
      .post<{ data: AppRelease }>(BASE, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 0, // un instalador grande por una conexión lenta tarda más que el timeout por defecto
        onUploadProgress: (e) => {
          if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100))
        },
      })
      .then((r) => r.data.data)
  },

  update: (id: number, body: { notes?: string; mandatory?: boolean; store_url?: string; version_code?: number }) =>
    api.patch<{ data: AppRelease }>(`${BASE}/${id}`, body).then((r) => r.data.data),
  publish: (id: number) => api.post<{ data: AppRelease }>(`${BASE}/${id}/publish`).then((r) => r.data.data),
  withdraw: (id: number) => api.post<{ data: AppRelease }>(`${BASE}/${id}/withdraw`).then((r) => r.data.data),
  remove: (id: number) => api.delete(`${BASE}/${id}`).then((r) => r.data),
  downloadBlob: (id: number) => api.get<Blob>(`${BASE}/${id}/download`, { responseType: 'blob', timeout: 0 }).then((r) => r.data),
}
