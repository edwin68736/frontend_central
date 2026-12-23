import { api } from './api'

export type AnnouncementProduct = 'all' | 'tukifac' | 'tukichef'

export interface Announcement {
  id: number
  title: string
  body_raw: string
  body_html: string
  active: boolean
  starts_at: string | null
  ends_at: string | null
  product: AnnouncementProduct
  revision: number
  created_at: string
  updated_at: string
}

export interface AnnouncementInput {
  title: string
  body: string
  product: AnnouncementProduct
  starts_at: string | null // RFC3339
  ends_at: string | null
}

const BASE = '/superadmin/announcements'

export const announcementsService = {
  list: () => api.get<{ data: Announcement[] }>(BASE).then((r) => r.data.data),
  create: (i: AnnouncementInput) => api.post<Announcement>(BASE, i).then((r) => r.data),
  update: (id: number, i: AnnouncementInput) => api.patch<Announcement>(`${BASE}/${id}`, i).then((r) => r.data),
  activate: (id: number) => api.post<Announcement>(`${BASE}/${id}/activate`).then((r) => r.data),
  deactivate: (id: number) => api.post<Announcement>(`${BASE}/${id}/deactivate`).then((r) => r.data),
  remove: (id: number) => api.delete(`${BASE}/${id}`).then((r) => r.data),
  preview: (body: string) => api.post<{ body_html: string }>(`${BASE}/preview`, { body }).then((r) => r.data.body_html),
}
