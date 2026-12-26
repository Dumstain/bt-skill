// El emblema del panel: un monolito hexagonal quieto con un ojo que cambia de forma según el estado.
// Toda la vida está en el ojo: la losa no se mueve nunca. Al cambiar de estado, el ojo parpadea y abre ya con su forma nueva.
import { ENTRA, LUZ, SIN_MOVIMIENTO } from './tokens.js'

// La base trae tres marcadores de texto: ESTILO_DEL_OJO, MARCAS_DEL_OJO y COLOR_ESTADO; cada forma trae los suyos.
const BASE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" role="img">
<defs>
<linearGradient id="losa" x1="0" y1="0" x2="0.8" y2="1">
<stop offset="0" stop-color="#33414c"/>
<stop offset="0.45" stop-color="#151d24"/>
<stop offset="1" stop-color="#070a0d"/>
</linearGradient>
<linearGradient id="canto" x1="0" y1="0" x2="0.6" y2="1">
<stop offset="0" stop-color="#8b9ba8"/>
<stop offset="0.5" stop-color="#44525e"/>
<stop offset="1" stop-color="#2a343c"/>
</linearGradient>
<linearGradient id="cristal" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#ffffff" stop-opacity="0.16"/>
<stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
</linearGradient>
<radialGradient id="aura" cx="0.5" cy="0.5" r="0.5">
<stop offset="0" stop-color="COLOR_ESTADO" stop-opacity="0.62"/>
<stop offset="0.42" stop-color="COLOR_ESTADO" stop-opacity="0.18"/>
<stop offset="1" stop-color="COLOR_ESTADO" stop-opacity="0"/>
</radialGradient>
<clipPath id="cuenca"><circle cx="200" cy="200" r="102"/></clipPath>
</defs>
<style>
.aura { animation: aliento 6s ease-in-out infinite; }
@keyframes aliento { 0%, 100% { opacity: 0.65; } 50% { opacity: 1; } }
.abre { transform-origin: 200px 200px; animation: abrir ${ENTRA} both; }
@keyframes abrir { from { transform: scaleY(0.04); } to { transform: scaleY(1); } }
ESTILO_DEL_OJO
${SIN_MOVIMIENTO}
</style>
<!-- losa hexagonal: no se mueve -->
<path d="M200 18 L358 109 L358 291 L200 382 L42 291 L42 109 Z" fill="url(#losa)" stroke="url(#canto)" stroke-width="6" stroke-linejoin="round"/>
<path d="M200 27 L350 113 L350 172 Q200 118 50 172 L50 113 Z" fill="url(#cristal)"/>
<path d="M200 42 L200 86 M200 314 L200 358" stroke="#000000" stroke-width="3" stroke-linecap="round" opacity="0.55"/>
<!-- cuenca -->
<circle cx="200" cy="200" r="105" fill="#020304" stroke="url(#canto)" stroke-width="5"/>
<!-- el ojo: toda la vida esta aqui -->
<g clip-path="url(#cuenca)">
<circle class="aura" cx="200" cy="200" r="102" fill="url(#aura)"/>
<g transform="translate(200 200) scale(1.34) translate(-200 -200)"><g class="abre">
MARCAS_DEL_OJO
</g></g>
<ellipse cx="200" cy="128" rx="60" ry="19" fill="#ffffff" opacity="0.07"/>
</g>
</svg>`

export type FormaOjo = 'sereno' | 'atento' | 'llave' | 'trabajando' | 'alerta' | 'contento' | 'sin_enlace'

type DatosForma = { nombre: string; cuando: string; color: string; glifo: string; estilo: string; marcas: string }

const PARPADEO =
  '.ojo { transform-origin: 200px 200px; animation: parpadeo 7s 1s infinite; }\n@keyframes parpadeo { 0%, 92%, 100% { transform: scaleY(1); } 94.5%, 96% { transform: scaleY(0.05); } }'
const PUPILA = '<circle cx="200" cy="200" r="9" fill="#ffffff" opacity="0.95"/>'

/** Las siete formas del ojo. */
export const FORMAS: Record<FormaOjo, DatosForma> = {
  sereno: {
    nombre: 'Sereno',
    cuando: 'Todo en orden',
    color: LUZ.calma,
    glifo: '◉',
    estilo: `${PARPADEO}\n.mira { animation: mirar 14s ease-in-out infinite; }\n@keyframes mirar { 0%, 20%, 45%, 60%, 85%, 100% { transform: translate(0px, 0px); } 25%, 40% { transform: translate(10px, -3px); } 65%, 80% { transform: translate(-10px, 2px); } }`,
    marcas: `<g class="ojo">\n<circle cx="200" cy="200" r="46" fill="none" stroke="COLOR_ESTADO" stroke-width="6"/>\n<g class="mira">\n<circle cx="200" cy="200" r="25" fill="COLOR_ESTADO"/>\n${PUPILA}\n</g>\n</g>`,
  },
  // Mira hacia la derecha, a la acción que propone el panel: el ojo dice dónde seguir.
  atento: {
    nombre: 'Atento',
    cuando: 'Hay algo que te espera',
    color: LUZ.atento,
    glifo: '◎',
    estilo: `${PARPADEO}\n.mira { animation: senalar 5.2s ease-in-out infinite; }\n@keyframes senalar { 0%, 30%, 78%, 100% { transform: translate(0px, 0px); } 42%, 66% { transform: translate(16px, 5px); } }`,
    marcas: `<g class="ojo">\n<ellipse cx="200" cy="200" rx="55" ry="34" fill="none" stroke="COLOR_ESTADO" stroke-width="6"/>\n<g class="mira">\n<circle cx="200" cy="200" r="19" fill="COLOR_ESTADO"/>\n<circle cx="200" cy="200" r="7" fill="#ffffff" opacity="0.95"/>\n</g>\n</g>`,
  },
  llave: {
    nombre: 'Llave abierta',
    cuando: 'El piloto abrió la llave',
    color: LUZ.llave,
    glifo: '◈',
    estilo: `${PARPADEO}\n.rombo { transform-origin: 200px 200px; animation: respira 4s ease-in-out infinite; }\n@keyframes respira { 0%, 100% { transform: rotate(45deg) scale(1); } 50% { transform: rotate(45deg) scale(1.08); } }`,
    marcas: `<g class="ojo">\n<rect class="rombo" x="162" y="162" width="76" height="76" rx="9" fill="none" stroke="COLOR_ESTADO" stroke-width="6" transform="rotate(45 200 200)"/>\n<circle cx="200" cy="200" r="18" fill="COLOR_ESTADO"/>\n<circle cx="200" cy="200" r="7" fill="#ffffff" opacity="0.95"/>\n</g>`,
  },
  trabajando: {
    nombre: 'Trabajando',
    cuando: 'Claude está trabajando',
    color: LUZ.calma,
    glifo: '◌',
    estilo:
      '.gira { transform-origin: 200px 200px; animation: giro 3.6s linear infinite; }\n.contragira { transform-origin: 200px 200px; animation: contragiro 6s linear infinite; }\n@keyframes giro { to { transform: rotate(360deg); } }\n@keyframes contragiro { to { transform: rotate(-360deg); } }',
    marcas:
      '<circle class="gira" cx="200" cy="200" r="46" fill="none" stroke="COLOR_ESTADO" stroke-width="6" stroke-dasharray="60 36.3" stroke-linecap="round"/>\n<circle class="contragira" cx="200" cy="200" r="30" fill="none" stroke="COLOR_ESTADO" stroke-width="3" stroke-dasharray="22 25.1" stroke-linecap="round" opacity="0.7"/>\n<circle cx="200" cy="200" r="12" fill="COLOR_ESTADO"/>\n<circle cx="200" cy="200" r="5" fill="#ffffff" opacity="0.95"/>',
  },
  alerta: {
    nombre: 'Alerta',
    cuando: 'Algo pide tu atención ya',
    color: LUZ.alerta,
    glifo: '▬',
    estilo:
      '.barre { animation: barrer 3.4s ease-in-out infinite; }\n@keyframes barrer { 0%, 100% { transform: translateX(-20px); } 50% { transform: translateX(20px); } }',
    marcas:
      '<rect x="136" y="189" width="128" height="22" rx="11" fill="COLOR_ESTADO"/>\n<rect class="barre" x="172" y="196" width="56" height="8" rx="4" fill="#ffffff" opacity="0.92"/>',
  },
  // Al terminar de revisar: el ojo sonríe.
  contento: {
    nombre: 'Contento',
    cuando: 'Terminaste de revisar',
    color: LUZ.calma,
    glifo: '◠',
    estilo:
      '.sube { animation: subir 4.8s ease-in-out infinite; }\n@keyframes subir { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-7px); } }',
    marcas:
      '<g class="sube">\n<path d="M152 214 Q200 150 248 214" fill="none" stroke="COLOR_ESTADO" stroke-width="15" stroke-linecap="round"/>\n<path d="M166 205 Q200 163 234 205" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity="0.55"/>\n</g>',
  },
  sin_enlace: {
    nombre: 'Sin enlace',
    cuando: 'No encuentro tu base',
    color: LUZ.gris,
    glifo: '○',
    estilo:
      '.deriva { transform-origin: 200px 200px; animation: giro 40s linear infinite; }\n@keyframes giro { to { transform: rotate(360deg); } }',
    marcas:
      '<circle class="deriva" cx="200" cy="200" r="46" fill="none" stroke="COLOR_ESTADO" stroke-width="4" stroke-dasharray="6 10.06"/>\n<rect x="180" y="197" width="40" height="6" rx="3" fill="COLOR_ESTADO"/>',
  },
}

/** El SVG completo de una forma, con el color pedido. Los reemplazos son por función: el texto no se interpreta. */
export const emblema = (forma: FormaOjo, color: string): string =>
  BASE.replace('ESTILO_DEL_OJO', () => FORMAS[forma].estilo)
    .replace('MARCAS_DEL_OJO', () => FORMAS[forma].marcas)
    .replaceAll('COLOR_ESTADO', color)

/**
 * La escena de fondo del aspecto: un horizonte en calma con el emblema tenue abajo a la derecha, lejos del texto.
 * Quieta a propósito: la vida está en el ojo del panel, no detrás de lo que se lee.
 */
export const escenaFondo = (color: string): string => {
  const nido = emblema('sereno', color).replace(
    '<svg ',
    () => '<svg x="1100" y="390" width="450" height="450" preserveAspectRatio="xMaxYMax meet" ',
  )

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
<defs>
<linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1"><stop class="c1" offset="0"/><stop class="c2" offset="1"/></linearGradient>
</defs>
<style>
.aura, .abre, .ojo, .mira { animation: none !important; }
.c1 { stop-color: #f1f5f7; } .c2 { stop-color: #dbe7ec; } .o1 { fill: #c3dbe3; } .o2 { fill: #b2d3d3; }
@media (prefers-color-scheme: dark) { .c1 { stop-color: #0f1418; } .c2 { stop-color: #13212a; } .o1 { fill: #17303a; } .o2 { fill: #16383a; } }
</style>
<rect width="1600" height="900" fill="url(#cielo)"/>
<path class="o1" opacity="0.55" d="M0 700 C300 610 560 640 820 700 C1090 762 1330 742 1600 650 L1600 900 L0 900 Z"/>
<path class="o2" opacity="0.5" d="M0 790 C260 730 520 762 800 800 C1100 840 1340 812 1600 750 L1600 900 L0 900 Z"/>
<g opacity="0.14">${nido}</g>
</svg>`
}
