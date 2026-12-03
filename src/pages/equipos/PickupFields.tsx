import { INPUT, LABEL } from './common'

/** Persona que recoge un retorno (todo opcional; con documento o teléfono el nombre es obligatorio). */
export interface PickupForm { name: string; doc_type: string; doc: string; phone: string }
export const EMPTY_PICKUP: PickupForm = { name: '', doc_type: 'DNI', doc: '', phone: '' }

/** Texto de error de validación local (el servidor vuelve a validar); '' si está bien. */
export function pickupError(p: PickupForm): string {
  const name = p.name.trim(), doc = p.doc.trim(), phone = p.phone.trim()
  if (!name && (doc || phone)) return 'Indica el nombre de la persona que recoge'
  if (doc && p.doc_type === 'DNI' && !/^\d{8}$/.test(doc)) return 'El DNI debe tener 8 dígitos'
  if (doc && p.doc_type !== 'DNI' && !/^[A-Za-z0-9]{6,15}$/.test(doc)) return 'El documento debe tener entre 6 y 15 letras o números'
  if (phone && !/^[0-9+\-() ]{6,20}$/.test(phone)) return 'Teléfono inválido'
  return ''
}

export default function PickupFields({ value, onChange }: { value: PickupForm; onChange: (v: PickupForm) => void }) {
  return (
    <div className="space-y-2">
      <div><label className={LABEL}>Nombre de quien recoge</label><input aria-label="Nombre de quien recoge" maxLength={200} value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} placeholder="Opcional" className={INPUT} /></div>
      <div className="grid grid-cols-3 gap-2">
        <div><label className={LABEL}>Documento</label><select aria-label="Tipo de documento de quien recoge" value={value.doc_type} onChange={(e) => onChange({ ...value, doc_type: e.target.value })} className={INPUT}><option value="DNI">DNI</option><option value="CE">CE</option><option value="PAS">Pasaporte</option></select></div>
        <div><label className={LABEL}>N° documento</label><input aria-label="N° de documento de quien recoge" maxLength={15} value={value.doc} onChange={(e) => onChange({ ...value, doc: e.target.value })} className={INPUT} /></div>
        <div><label className={LABEL}>Teléfono</label><input aria-label="Teléfono de quien recoge" maxLength={20} value={value.phone} onChange={(e) => onChange({ ...value, phone: e.target.value })} className={INPUT} /></div>
      </div>
    </div>
  )
}
