import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { tenantsService } from '@/services/tenants.service'

function untilLabel(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return d.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima' })
}

/**
 * Vista previa del aviso semanal «todos sus comprobantes fueron aceptados». Mientras está activa (24 h) el aviso se
 * muestra a esta empresa aunque no sea viernes. NO cambia el aviso automático: los viernes desde las 6 p. m. sigue
 * saliendo para todas las empresas cuyos comprobantes de la semana estén aceptados.
 */
export function WeeklyNoticePreviewToggle({ tenantId }: { tenantId: number }) {
  const [state, setState] = useState<{ enabled: boolean; until: string | null } | null>(null)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    setState(null)
    setFailed(false)
    tenantsService
      .getWeeklyNoticePreview(tenantId)
      .then((s) => {
        if (!cancelled) setState(s)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [tenantId])

  const toggle = async () => {
    if (!state || saving) return
    const enabled = !state.enabled
    setSaving(true)
    try {
      const next = await tenantsService.setWeeklyNoticePreview(tenantId, enabled)
      setState(next)
      toast.success(enabled ? 'Vista previa activada por 24 horas' : 'Vista previa desactivada')
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(msg ?? 'No se pudo actualizar')
    } finally {
      setSaving(false)
    }
  }

  let help =
    'Muestra el aviso semanal de comprobantes aceptados a esta empresa ya, por 24 h. Los viernes sigue saliendo solo para todas.'
  if (failed) help = 'No se pudo leer el estado.'
  else if (state?.enabled && state.until) help = `Activa hasta ${untilLabel(state.until)} (Lima). Se ve al abrir la app o en ≤30 min.`

  return (
    <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-100">
      <div>
        <p className="text-sm font-medium text-slate-700">Aviso semanal de comprobantes (vista previa)</p>
        <p className="text-[11px] text-slate-500 mt-1 leading-snug">{help}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={!!state?.enabled}
        aria-label="Vista previa del aviso semanal"
        disabled={!state || saving}
        onClick={toggle}
        className={`relative inline-flex rounded-full transition-colors flex-shrink-0 disabled:opacity-40 ${
          state?.enabled ? 'bg-blue-600' : 'bg-slate-200'
        }`}
        style={{ height: '22px', width: '40px' }}
      >
        <span
          className={`absolute top-0.5 bg-white rounded-full shadow transition-transform ${
            state?.enabled ? 'translate-x-[19px]' : 'translate-x-0.5'
          }`}
          style={{ width: '18px', height: '18px' }}
        />
      </button>
    </div>
  )
}
