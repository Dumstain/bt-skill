// Cómo se dicen las fechas y las cantidades en el panel.
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const DIA = 86_400_000

const partes = (fecha: string): [number, number, number] | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha)
  if (m === null) return null
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const d = new Date(Date.UTC(anio, mes - 1, dia))

  // Un 31 de noviembre se convertiría en 1 de diciembre: ese día no existe.
  return d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia ? [anio, mes, dia] : null
}

/** ¿Es una fecha AAAA-MM-DD que existe, y nada más? */
export const esFecha = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && partes(s) !== null

/** El día de hoy, AAAA-MM-DD, en la hora local. */
export const fechaDeHoy = (ahora: number): string => {
  const d = new Date(ahora)

  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-')
}

/** «2026-12-23» -> «23 dic»; '' si no es una fecha. */
export const fechaCorta = (fecha: string): string => {
  const p = partes(fecha)

  return p === null ? '' : `${p[2]} ${MESES[p[1] - 1] ?? ''}`
}

/** Días de calendario entre una fecha y ahora, en la hora local; null si no es una fecha. */
export const diasDesde = (fecha: string, ahora: number): number | null => {
  const p = partes(fecha)
  if (p === null) return null
  const hoy = new Date(ahora)

  return Math.round((Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) - Date.UTC(p[0], p[1] - 1, p[2])) / DIA)
}

/** «hoy», «ayer», «hace 5 días», «hace 3 semanas», «hace 2 meses»; '' si no es una fecha. */
export const haceCuanto = (fecha: string, ahora: number): string => {
  const dias = diasDesde(fecha, ahora)
  if (dias === null) return ''
  if (dias <= 0) return 'hoy'
  if (dias === 1) return 'ayer'
  if (dias < 14) return `hace ${dias} días`
  if (dias < 60) return `hace ${Math.round(dias / 7)} semanas`

  return `hace ${Math.round(dias / 30)} meses`
}

/** «1 propuesta», «3 propuestas». */
export const cuenta = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`

/** Un título entre comillas. Las que ya traiga pasan a ser las de adentro. */
export const entreComillas = (texto: string): string => `«${texto.replace(/«/g, '“').replace(/»/g, '”')}»`

/** Una ruta como se cita en un mensaje. Si trae una comilla invertida, entre comillas dobles: Windows no las deja en un nombre. */
export const citada = (ruta: string): string => (ruta.includes('`') ? `"${ruta}"` : `\`${ruta}\``)

/** «casa · 3 de dic»: lo que haya, separado por puntos. */
export const unir = (...partes: string[]): string => partes.filter(p => p !== '').join(' · ')
