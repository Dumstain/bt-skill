// Los objetos del inicio y las marcas de estado. Una sola familia: formas llenas, esquinas redondas, luz desde arriba.
// Los objetos llevan el color; la interfaz se queda callada. Nada de esto se mueve.
import { TINTA } from './tokens.js'

export type NombreObjeto =
  | 'buzon'
  | 'proyectos'
  | 'gasto'
  | 'saber'
  | 'candado'
  | 'llave'
  | 'ajustes'
  | 'preferencia'
  | 'regla'
  | 'solucion'
  | 'biblioteca'
  | 'skill'
  | 'video'
  | 'interfaz'
  | 'destilar'

const lienzo = (defs: string, cuerpo: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs>${defs}</defs>${cuerpo}</svg>`
const grad = (id: string, arriba: string, abajo: string) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${arriba}"/><stop offset="1" stop-color="${abajo}"/></linearGradient>`
const brillo = (d: string) => `<path d="${d}" fill="#ffffff" opacity="0.26"/>`
const hexagono = (x: number, y: number, relleno: string) =>
  `<path d="M${x} ${y - 18} L${x + 15.6} ${y - 9} L${x + 15.6} ${y + 9} L${x} ${y + 18} L${x - 15.6} ${y + 9} L${x - 15.6} ${y - 9} Z" fill="${relleno}" stroke="${relleno}" stroke-width="5" stroke-linejoin="round"/>`

/** El objeto de cada sección, en un lienzo de 96 por 96. */
export const OBJETOS: Record<NombreObjeto, string> = {
  buzon: lienzo(
    grad('a', '#f7b25f', '#d97b22'),
    `<rect x="13" y="24" width="70" height="50" rx="12" fill="url(#a)"/>${brillo('M25 24 H71 A12 12 0 0 1 83 36 V40 Q48 30 13 40 V36 A12 12 0 0 1 25 24 Z')}<path d="M23 37 L48 56 L73 37" fill="none" stroke="#ffffff" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
  proyectos: lienzo(
    grad('a', '#7fc4e2', '#3a8bb4') + grad('b', '#a4d8ec', '#58a7ca'),
    `${hexagono(48, 28, 'url(#b)')}${hexagono(28, 63, 'url(#a)')}${hexagono(68, 63, 'url(#a)')}${brillo('M32.4 19 L48 10 L63.6 19 L63.6 25 Q48 18 32.4 25 Z')}`,
  ),
  gasto: lienzo(
    grad('a', '#63cfa8', '#2f9a78'),
    `<path d="M17 66 A31 31 0 0 1 79 66" fill="none" stroke="#9fb0ba" stroke-opacity="0.45" stroke-width="13" stroke-linecap="round"/><path d="M17 66 A31 31 0 0 1 63.5 39.2" fill="none" stroke="url(#a)" stroke-width="13" stroke-linecap="round"/><path d="M48 66 L62 48" stroke="${TINTA.gris}" stroke-width="6" stroke-linecap="round"/><circle cx="48" cy="66" r="7" fill="${TINTA.gris}"/>`,
  ),
  saber: lienzo(
    grad('a', '#d391c6', '#99508f') + grad('b', '#dfa8d4', '#ab62a1'),
    `<path d="M48 31 C39 22 26 20 13 23 L13 69 C26 66 40 68 48 76 Z" fill="url(#a)" stroke="url(#a)" stroke-width="3" stroke-linejoin="round"/><path d="M48 31 C57 22 70 20 83 23 L83 69 C70 66 56 68 48 76 Z" fill="url(#b)" stroke="url(#b)" stroke-width="3" stroke-linejoin="round"/><path d="M22 36 Q32 35 40 40 M22 48 Q32 47 40 52 M74 36 Q64 35 56 40 M74 48 Q64 47 56 52" fill="none" stroke="#ffffff" stroke-width="3.6" stroke-linecap="round" opacity="0.8"/>`,
  ),
  candado: lienzo(
    grad('a', '#93b1c1', '#54788c'),
    `<path d="M32 46 V34 A16 16 0 0 1 64 34 V46" fill="none" stroke="#7f98a6" stroke-width="8" stroke-linecap="round"/><rect x="21" y="43" width="54" height="38" rx="11" fill="url(#a)"/>${brillo('M32 43 H64 A11 11 0 0 1 75 54 V56 Q48 49 21 56 V54 A11 11 0 0 1 32 43 Z')}<circle cx="48" cy="59" r="5.5" fill="#ffffff"/><path d="M48 61 V70" stroke="#ffffff" stroke-width="5" stroke-linecap="round"/>`,
  ),
  llave: lienzo(
    grad('a', '#86d3e6', '#2f8fb0'),
    `<circle cx="32" cy="48" r="16" fill="none" stroke="url(#a)" stroke-width="10"/><path d="M48 48 H82 M70 48 V61 M81 48 V58" fill="none" stroke="#3b9bbb" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
  // Una estrella: lo que el piloto quiere.
  preferencia: lienzo(
    grad('a', '#f8cf72', '#d8982a'),
    `<path d="M48 16 L56.8 37.9 L80.3 39.5 L62.3 54.6 L68 77.5 L48 65 L28 77.5 L33.7 54.6 L15.7 39.5 L39.2 37.9 Z" fill="url(#a)" stroke="url(#a)" stroke-width="8" stroke-linejoin="round"/>${brillo('M48 13 L57.5 35 L80 37 Q48 41 16 37 L38.5 35 Z')}`,
  ),
  // Un escudo: lo que todos obedecen.
  regla: lienzo(
    grad('a', '#8fb4dd', '#4a7cb4'),
    `<path d="M48 15 L77 26 V46 C77 63 65 75 48 82 C31 75 19 63 19 46 V26 Z" fill="url(#a)" stroke="url(#a)" stroke-width="6" stroke-linejoin="round"/>${brillo('M48 12 L80 24 V42 Q48 32 16 42 V24 Z')}<path d="M34 49 L44 59 L63 38" fill="none" stroke="#ffffff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
  // Un botiquín: lo que se busca cuando algo falla.
  solucion: lienzo(
    grad('a', '#63cfa8', '#2f9a78'),
    `<path d="M36 32 V26 A7 7 0 0 1 43 19 H53 A7 7 0 0 1 60 26 V32" fill="none" stroke="#7f98a6" stroke-width="7" stroke-linecap="round"/><rect x="13" y="30" width="70" height="50" rx="12" fill="url(#a)"/>${brillo('M25 30 H71 A12 12 0 0 1 83 42 V46 Q48 38 13 46 V42 A12 12 0 0 1 25 30 Z')}<path d="M48 43 V67 M36 55 H60" stroke="#ffffff" stroke-width="8" stroke-linecap="round"/>`,
  ),
  biblioteca: lienzo(
    grad('a', '#d391c6', '#99508f') + grad('b', '#dfa8d4', '#ab62a1') + grad('c', '#b9a3dc', '#7760ab'),
    `<rect x="13" y="78" width="70" height="6" rx="3" fill="#9fb0ba" opacity="0.5"/><rect x="16" y="26" width="18" height="50" rx="5" fill="url(#a)"/><rect x="37" y="18" width="18" height="58" rx="5" fill="url(#b)"/><rect x="59" y="25" width="17" height="52" rx="5" fill="url(#c)" transform="rotate(-9 67 76)"/><path d="M21 37 H29 M42 30 H50 M42 38 H50" stroke="#ffffff" stroke-width="3.6" stroke-linecap="round" opacity="0.85"/>`,
  ),
  // Lo que se guarda en la biblioteca: un destello en su caja.
  skill: lienzo(
    grad('a', '#f3cf86', '#cf9738'),
    `<rect x="15" y="15" width="66" height="66" rx="17" fill="url(#a)"/>${brillo('M32 15 H64 A17 17 0 0 1 81 32 V38 Q48 27 15 38 V32 A17 17 0 0 1 32 15 Z')}<path d="M48 27 L53.6 42.4 L69 48 L53.6 53.6 L48 69 L42.4 53.6 L27 48 L42.4 42.4 Z" fill="#ffffff" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"/>`,
  ),
  video: lienzo(
    grad('a', '#efab9b', '#cb6f5f'),
    `<rect x="12" y="21" width="72" height="54" rx="14" fill="url(#a)"/>${brillo('M26 21 H70 A14 14 0 0 1 84 35 V40 Q48 30 12 40 V35 A14 14 0 0 1 26 21 Z')}<path d="M41 36 L62 48 L41 60 Z" fill="#ffffff" stroke="#ffffff" stroke-width="6" stroke-linejoin="round"/>`,
  ),
  interfaz: lienzo(
    grad('a', '#a3cdec', '#5590c4'),
    `<rect x="12" y="19" width="72" height="58" rx="13" fill="url(#a)"/>${brillo('M25 19 H71 A13 13 0 0 1 84 32 V36 H12 V32 A13 13 0 0 1 25 19 Z')}<circle cx="24" cy="28" r="3" fill="#ffffff"/><circle cx="34" cy="28" r="3" fill="#ffffff"/><rect x="22" y="44" width="23" height="23" rx="6" fill="#ffffff" opacity="0.92"/><path d="M54 48 H73 M54 58 H67" stroke="#ffffff" stroke-width="5.5" stroke-linecap="round"/>`,
  ),
  destilar: lienzo(
    grad('a', '#93d8cd', '#3d9f90'),
    `<path d="M48 14 C59 31 73 43 73 58 A25 25 0 0 1 23 58 C23 43 37 31 48 14 Z" fill="url(#a)" stroke="url(#a)" stroke-width="4" stroke-linejoin="round"/><path d="M34 60 A14 14 0 0 0 46 73" fill="none" stroke="#ffffff" stroke-width="5.5" stroke-linecap="round" opacity="0.85"/>`,
  ),
  ajustes: lienzo(
    '',
    `<path d="M18 30 H78 M18 48 H78 M18 66 H78" stroke="#9fb0ba" stroke-width="6" stroke-linecap="round"/><circle cx="60" cy="30" r="9" fill="${TINTA.gris}"/><circle cx="34" cy="48" r="9" fill="${TINTA.gris}"/><circle cx="66" cy="66" r="9" fill="${TINTA.gris}"/>`,
  ),
}

export type NombreMarca = 'bien' | 'marcha' | 'espera' | 'pausa' | 'fuera' | 'alerta' | 'nuevo' | 'dato'

const disco = (color: string, dentro: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="${color}"/>${dentro}</svg>`
const trazo = (d: string) =>
  `<path d="${d}" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`

const flecha = (d: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${d}" fill="none" stroke="${TINTA.gris}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`

export type Rumbo = 'izquierda' | 'derecha' | 'abajo'
/** Lo que lleva una flecha se pulsa: a la derecha entra, abajo ya está abierto. */
export const FLECHAS: Record<Rumbo, { fuente: string; glifo: string }> = {
  izquierda: { fuente: flecha('M14.5 6.5 L9 12 L14.5 17.5'), glifo: '‹' },
  derecha: { fuente: flecha('M9.5 6.5 L15 12 L9.5 17.5'), glifo: '›' },
  abajo: { fuente: flecha('M6.5 9.5 L12 15 L17.5 9.5'), glifo: '▾' },
}

const redondel = (color: string, dentro: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.4" fill="none" stroke="${color}" stroke-width="2.4"/>${dentro}</svg>`

/** El redondel de una respuesta entre varias: lleno el de la elegida, para no decirlo solo con color. */
export const OPCION: Record<'elegida' | 'libre', { fuente: string; glifo: string; alt: string }> = {
  elegida: { fuente: redondel(TINTA.atento, `<circle cx="12" cy="12" r="5" fill="${TINTA.atento}"/>`), glifo: '●', alt: 'elegida' },
  libre: { fuente: redondel(TINTA.gris, ''), glifo: '○', alt: 'sin elegir' },
}

/** Marcas de estado de 24 por 24. Siempre van junto a su palabra: el color nunca va solo. */
export const MARCAS: Record<NombreMarca, string> = {
  bien: disco(TINTA.calma, trazo('M7 12.6 L10.6 16 L17 8.6')),
  marcha: disco(TINTA.calma, '<path d="M9.8 8.2 L16 12 L9.8 15.8 Z" fill="#ffffff" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>'),
  espera: disco(TINTA.llave, trazo('M12 6.8 V12 L15.6 14.2')),
  pausa: disco(TINTA.gris, trazo('M9.4 8.4 V15.6 M14.6 8.4 V15.6')),
  fuera: disco(TINTA.gris, trazo('M8.2 8.2 L15.8 15.8 M15.8 8.2 L8.2 15.8')),
  alerta: disco(TINTA.alerta, trazo('M12 6.6 V13 M12 17 V17.1')),
  nuevo: disco(TINTA.atento, trazo('M12 7.2 V16.8 M7.2 12 H16.8')),
  dato: disco(TINTA.gris, trazo('M12 11 V17 M12 7 V7.1')),
}
