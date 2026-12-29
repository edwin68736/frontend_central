/** Cómo entró el cliente (mismos valores que valida el backend). */
export const ENTRY_TYPE_LABELS: Record<string, string> = {
  '': 'Sin especificar',
  paid: 'Pagando',
  free_1: '1 mes gratis',
  free_3: '3 meses gratis',
  free_6: '6 meses gratis',
}

export const TRAINING_LABELS: Record<string, string> = {
  '': 'Pendiente',
  scheduled: 'Programada',
  done: 'Realizada',
  no_show: 'No ingresó',
}

export const TAX_REGIME_LABELS: Record<string, string> = {
  '': 'Sin especificar',
  nrus: 'NRUS',
  rer: 'RER',
  mype: 'MYPE',
  general: 'Régimen general',
}

export const CERTIFICATE_LABELS: Record<string, string> = {
  '': 'Sin especificar',
  demo: 'Demo',
  sunat: 'SUNAT (propio)',
  pse: 'PSE',
}

/** Canales sugeridos; también se puede escribir otro. */
export const DEFAULT_CHANNELS = ['Tukifac', 'ZContable']
