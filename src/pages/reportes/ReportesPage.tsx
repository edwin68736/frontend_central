import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import Spinner from '@/components/ui/Spinner'
import { tenantsService, type ReportCount, type TenantReport } from '@/services/tenants.service'
import { limaDay } from '@/pages/vencimientos/expiry'

const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic']

const monthLabel = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`

/** "2026-12" menos 11 → "2026-01" */
function shiftMonth(month: string, offset: number): string {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + offset, 1))
  return d.toISOString().slice(0, 7)
}

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 flex-1 rounded-full bg-slate-100 overflow-hidden">
        <div className={`h-full ${color}`} style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
      </div>
      <span className="w-10 text-right tabular-nums text-slate-700">{value}</span>
    </div>
  )
}

function Ranking({ title, rows, empty, color }: { title: string; rows: ReportCount[]; empty: string; color: string }) {
  const max = Math.max(0, ...rows.map((r) => r.count))
  return (
    <Card>
      <CardHeader><h2 className="text-sm font-semibold text-slate-700">{title}</h2></CardHeader>
      <CardBody>
        {rows.length === 0 ? (
          <p className="text-sm text-slate-400">Sin datos en este periodo.</p>
        ) : (
          <ul className="space-y-3 max-h-80 overflow-y-auto">
            {rows.map((r) => (
              <li key={r.label} className="text-sm">
                <div className={r.label ? 'text-slate-600 mb-1' : 'text-slate-400 mb-1'}>{r.label || empty}</div>
                <Bar value={r.count} max={max} color={color} />
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  )
}

export default function ReportesPage() {
  const current = limaDay().slice(0, 7)
  const [from, setFrom] = useState(shiftMonth(current, -11))
  const [to, setTo] = useState(current)
  // La respuesta se guarda con su periodo: mientras no coincida con el elegido, está cargando.
  const [result, setResult] = useState<{ period: string; report: TenantReport | null } | null>(null)
  const period = `${from}|${to}`
  const loading = result?.period !== period
  const report = result?.report

  useEffect(() => {
    if (!from || !to || from > to) return
    let alive = true
    tenantsService
      .getReport(from, to)
      .then((r) => alive && setResult({ period: `${from}|${to}`, report: r }))
      .catch((e) => {
        if (!alive) return
        setResult({ period: `${from}|${to}`, report: null })
        toast.error((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'No se pudo cargar el reporte')
      })
    return () => { alive = false }
  }, [from, to])

  const max = Math.max(0, ...(report?.months ?? []).flatMap((m) => [m.new, m.churn]))
  const inputClass = 'px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white'

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">Reportes de altas y bajas</h1>
        <p className="text-sm text-slate-500">
          El alta cuenta por la fecha real de inicio (o la de creación); la baja, solo si la ficha tiene fecha de baja.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
        <label className="flex items-center gap-2">
          Desde
          <input type="month" className={inputClass} value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="flex items-center gap-2">
          Hasta
          <input type="month" className={inputClass} value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>

      {loading ? (
        <div className="flex justify-center py-10"><Spinner size={28} /></div>
      ) : report && (
        <>
          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold text-slate-700">
                Por mes · {report.total_new} altas y {report.total_churn} bajas
              </h2>
            </CardHeader>
            <CardBody>
              <table className="w-full text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr>
                    <th className="text-left font-semibold pb-2 w-28">Mes</th>
                    <th className="text-left font-semibold pb-2 pr-6">Altas</th>
                    <th className="text-left font-semibold pb-2">Bajas</th>
                  </tr>
                </thead>
                <tbody>
                  {report.months.map((m) => (
                    <tr key={m.month}>
                      <td className="py-1.5 text-slate-600 whitespace-nowrap">{monthLabel(m.month)}</td>
                      <td className="py-1.5 pr-6"><Bar value={m.new} max={max} color="bg-blue-500" /></td>
                      <td className="py-1.5"><Bar value={m.churn} max={max} color="bg-red-400" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardBody>
          </Card>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Ranking title="Altas por vendedor" rows={report.new_by_seller} empty="Sin vendedor" color="bg-blue-500" />
            <Ranking title="Altas por canal" rows={report.new_by_channel} empty="Sin canal" color="bg-teal-500" />
            <Ranking title="Motivos de baja" rows={report.churn_reasons} empty="Sin motivo" color="bg-red-400" />
          </div>
        </>
      )}
    </div>
  )
}
