// Los valores de diseño del panel. Ningún otro archivo escribe un color, una duración o una medida de dibujo a mano.

/** La luz del ojo y del emblema, sobre la losa oscura. */
export const LUZ = {
  calma: '#4fd1a1',
  atento: '#ff8a1f',
  llave: '#58c4dc',
  alerta: '#e5484d',
  gris: '#6b7a86',
} as const

/** Tintas para marcas sobre el panel: contraste de 3 a 1 o más en claro (#f7f8f9) y en oscuro (#1b242c). */
export const TINTA = {
  calma: '#2f9a78',
  atento: '#c9761a',
  llave: '#2f8fb0',
  alerta: '#d5474c',
  gris: '#75838e',
} as const

/**
 * Un color por modelo, del más barato al más caro. Medidos con el validador de paletas en claro y en oscuro
 * (contraste 3:1, daltonismo y visión normal): no se cambian ni se reordenan sin volver a medir.
 */
export const COLOR_MODELO: Record<string, string> = {
  haiku: '#3f9a52',
  sonnet: '#4a80cc',
  opus: '#c9761a',
  fable: '#bd4c8c',
}
export const ORDEN_MODELOS = ['haiku', 'sonnet', 'opus', 'fable'] as const

/** Fondos translúcidos: sirven igual en claro y en oscuro. */
export const VELO = 'rgba(128,142,153,0.07)'
export const VELO_ENCIMA = 'rgba(128,142,153,0.17)'
export const CARRIL = 'rgba(128,142,153,0.26)'
export const VELO_ATENTO = 'rgba(201,118,26,0.12)'
export const VELO_LLAVE = 'rgba(47,143,176,0.14)'
export const VELO_ALERTA = 'rgba(213,71,76,0.12)'
export const VELO_CALMA = 'rgba(47,154,120,0.12)'

/** Movimiento: entrar desacelerando, sin rebotes. Entre 150 y 300 ms para lo cotidiano. */
export const ENTRA = '280ms cubic-bezier(.2,.8,.2,1)'

/** Quien pidió menos movimiento ve cada dibujo ya en su sitio. Va al final de cada <style>. */
export const SIN_MOVIMIENTO = '@media (prefers-reduced-motion: reduce) { * { animation: none !important; } }'

/** Color de los bordes y de lo que se puede pulsar (claves del tema de la aplicación). */
export const BORDE = 'promptBorder'
export const ACENTO = 'claude'
