// Dibujos que salen de un dato: barras, cuenta regresiva de la llave y el sello de una decisión.
// Devuelven el texto de un SVG. Sin letras dentro: el texto lo pone la vista, con las tintas de la aplicación.
import { CARRIL, ENTRA, SIN_MOVIMIENTO, TINTA } from './tokens.js'

export type Parte = { pct: number; color: string }

const HUECO = 3
const corto = (n: number) => String(Math.round(n * 100) / 100)

/**
 * Una barra de `ancho` por `alto`. Las partes van una tras otra, separadas por un hueco, y crecen desde la izquierda al
 * aparecer. `pct` va de 0 a 100 sobre la barra completa; lo que falte queda como carril. El dibujo se encoge hasta caber, pero
 * no se estira: `ancho` tiene que ser al menos el del sitio donde va.
 */
export const barra = (
  partes: Parte[],
  { alto = 12, retraso = 0, ancho = 600 }: { alto?: number; retraso?: number; ancho?: number } = {},
): string => {
  const visibles = partes.filter(p => Number.isFinite(p.pct) && p.pct > 0)
  let x = 0
  const tramos = visibles
    .map((p, i) => {
      const bruto = (Math.min(100, p.pct) / 100) * ancho
      const suyo = Math.max(2, Math.min(ancho - x, bruto) - (i < visibles.length - 1 ? HUECO : 0))
      const tramo = `<rect x="${corto(x)}" y="0" width="${corto(suyo)}" height="${alto}" fill="${p.color}"/>`
      x = Math.min(ancho, x + bruto)

      return tramo
    })
    .join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}"><defs><clipPath id="r"><rect width="${ancho}" height="${alto}" rx="${alto / 2}"/></clipPath></defs><style>.t { transform-origin: 0 0; animation: crece ${ENTRA} ${retraso}ms both; } @keyframes crece { from { transform: scaleX(0); } to { transform: scaleX(1); } } ${SIN_MOVIMIENTO}</style><g clip-path="url(#r)"><rect width="${ancho}" height="${alto}" fill="${CARRIL}"/><g class="t">${tramos}</g></g></svg>`
}

const RADIO = 42
const VUELTA = 2 * Math.PI * RADIO

/**
 * El aro de la llave: se vacía solo, sin que el panel se vuelva a dibujar. El arranque se redondea al minuto para que
 * dos dibujos seguidos den el mismo texto y la cuenta no salte. `total` y los tiempos van en milisegundos.
 */
export const aro = (hasta: number, ahora: number, total: number): string => {
  const pasado = Math.max(0, Math.floor((total - (hasta - ahora)) / 60_000) * 60_000)
  const quieto = VUELTA * Math.min(1, pasado / total)

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><style>.a { animation: vacia ${Math.round(total / 1000)}s linear -${Math.round(pasado / 1000)}s forwards; } @keyframes vacia { from { stroke-dashoffset: 0; } to { stroke-dashoffset: ${corto(VUELTA)}; } } ${SIN_MOVIMIENTO}</style><circle cx="48" cy="48" r="${RADIO}" fill="none" stroke="${CARRIL}" stroke-width="7"/><circle class="a" cx="48" cy="48" r="${RADIO}" fill="none" stroke="${TINTA.llave}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${corto(VUELTA)}" stroke-dashoffset="${corto(quieto)}" transform="rotate(-90 48 48)"/><g fill="none" stroke="${TINTA.llave}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="37" cy="48" r="8.5"/><path d="M45.5 48 H66 M58.5 48 V55 M65.5 48 V53.5"/></g></svg>`
}

const SELLOS = {
  aprobar: { color: TINTA.calma, d: 'M12 21 L18.4 27 L29 14.4', largo: 27 },
  luego: { color: TINTA.llave, d: 'M20 11 V20.6 L26.6 24.6', largo: 19 },
  descartar: { color: TINTA.gris, d: 'M14 14 L26 26 M26 14 L14 26', largo: 36 },
  // Un lápiz: pidió un cambio. Un separador: le interesa y falta prepararlo.
  cambios: { color: TINTA.llave, d: 'M13 27 L14.4 21.4 L24.2 11.6 L28.4 15.8 L18.6 25.6 Z', largo: 46 },
  interesa: { color: TINTA.llave, d: 'M14.5 12 H25.5 V28 L20 23.6 L14.5 28 Z', largo: 58 },
} as const

/** El sello que se dibuja al decidir una propuesta: el trazo aparece en 280 ms. */
export const sello = (voto: keyof typeof SELLOS): string => {
  const s = SELLOS[voto]

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><style>.d { transform-origin: 20px 20px; animation: cae ${ENTRA} both; } .t { stroke-dasharray: ${s.largo}; animation: traza 280ms 90ms ease-out both; } @keyframes cae { from { transform: scale(0.6); opacity: 0; } to { transform: scale(1); opacity: 1; } } @keyframes traza { from { stroke-dashoffset: ${s.largo}; } to { stroke-dashoffset: 0; } } ${SIN_MOVIMIENTO}</style><circle class="d" cx="20" cy="20" r="18" fill="${s.color}"/><path class="t" d="${s.d}" fill="none" stroke="#ffffff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`
}
