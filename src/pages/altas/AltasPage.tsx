import { useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import FollowUpTab from './FollowUpTab'
import ProspectsTab from './ProspectsTab'

type Section = 'prospects' | 'follow'

export default function AltasPage() {
  const { hasPermission } = useAuth()
  const sections: { key: Section; label: string }[] = []
  if (hasPermission('prospectos.view')) sections.push({ key: 'prospects', label: 'Prospectos' })
  if (hasPermission('empresas.view')) sections.push({ key: 'follow', label: 'Activadas: seguimiento' })
  const [chosen, setChosen] = useState<Section | null>(null)
  const section = chosen ?? sections[0]?.key

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-800">Altas</h1>
      {sections.length > 1 && (
        <div role="tablist" className="flex gap-1 border-b border-slate-200">
          {sections.map((s) => (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={section === s.key}
              onClick={() => setChosen(s.key)}
              className={`px-4 py-2 -mb-px border-b-2 text-sm font-medium ${
                section === s.key ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
      {section === 'prospects' ? <ProspectsTab /> : <FollowUpTab />}
    </div>
  )
}
