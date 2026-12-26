// Lo que comparten las pruebas. No lo usa el complemento.
import { CANDADO } from './candado.prueba.js'
import type { Lector } from './base.js'
import type { Entorno } from './logica.js'
import { rutaConfig } from './sitio.js'
import { huella } from './texto.js'
import type { BtBase } from '../types'

export { CANDADO }

// ---------- La persona y la base de ejemplo ----------
export const HOME = 'C:\\Users\\ana'
export const RAIZ = 'C:\\Atlas'
/** Donde está el panel mientras corre una prueba: ahí, `$.plugin.root` vale esto. */
export const PANEL = decodeURIComponent((import.meta as unknown as { url: string }).url)
  .replace(/^file:\/+/, '')
  .replace(/\/hooks\/[^/]*$/, '')
  .replace(/\//g, '\\')
export const BASE: BtBase = { nombre: 'Atlas', slug: 'atlas', raiz: RAIZ, raizReal: RAIZ }
export const ENTORNO: Entorno = { home: HOME, panel: PANEL, base: BASE }

/** Las instrucciones que cita cada mensaje que le pide cambios a Claude. */
export const GUIA = `\`${PANEL}\\REPASO.md\``

export const CONFIG = rutaConfig(HOME)
/** Lo que el setup escribe en ese archivo. */
export const configDe = (mas: Record<string, unknown> = {}): string =>
  JSON.stringify({ id: '0', nombre: BASE.nombre, slug: BASE.slug, ruta: BASE.raiz, creada: '2026-12-01', version: '1.1.0', ...mas })

/** Lo que hay en el disco de toda prueba, antes de lo que ponga cada una: dónde está la base y su candado. null si es otra cosa. */
export const loDeSiempre = (ruta: string): string | null =>
  ruta === CONFIG ? configDe() : ruta === `${RAIZ}\\herramientas\\candado.ps1` ? CANDADO : null
/** Y la carpeta de la base, cuando se pregunta a dónde lleva. */
export const miraRaiz = (ruta: string): object | null =>
  ruta === RAIZ ? { kind: 'dir', size: 0, mtimeMs: 0, isLink: false, realPath: RAIZ } : null

// ---------- Un disco ----------
/** Disco en memoria: las claves son rutas relativas a la base; null = existe pero no se puede leer. */
export function disco(archivos: Record<string, string | null>, leidos: string[] = [], fechas: Record<string, number> = {}): Lector {
  const todo = new Map(Object.entries(archivos).map(([k, v]) => [`${RAIZ}\\${k}`, v]))
  const hijos = (ruta: string) => {
    const vistos = new Map<string, string>()
    for (const k of todo.keys()) {
      if (!k.startsWith(`${ruta}\\`)) continue
      const resto = k.slice(ruta.length + 1).split('\\')
      vistos.set(resto[0]!, resto.length > 1 ? 'dir' : 'file')
    }
    return [...vistos].map(([name, kind]) => ({ name, kind }))
  }
  return {
    base: BASE,
    exists: async ruta => todo.has(ruta) || hijos(ruta).length > 0,
    list: async ruta => {
      const lista = hijos(ruta)
      if (lista.length === 0) throw new Error('no existe')
      return lista
    },
    read: async ruta => {
      leidos.push(ruta.slice(RAIZ.length + 1))
      const v = todo.get(ruta)
      if (typeof v !== 'string') throw new Error('no se lee')
      return v
    },
    stat: async ruta => {
      const mtimeMs = fechas[ruta.slice(RAIZ.length + 1)]
      if (mtimeMs === undefined) throw new Error('no se sabe')
      return { mtimeMs }
    },
  }
}

// ---------- Ayudantes ----------

type Voto = 'aprobar' | 'luego' | 'descartar'

/** El botón de votar que está a la vista: su clave lleva la propuesta. `abajo`: el que se repite al final de un texto largo. */
export const botonVoto = async (ui: any, voto: Voto, abajo = false) => {
  const forma = new RegExp(`^votar-${voto}-${abajo ? 'abajo-' : '(?!abajo-)'}`)

  return (await ui.findAll({ type: 'Button' })).find((b: any) => forma.test(String(b.key ?? '')))
}

/** Pulsa ese botón. Si no está, falla diciéndolo. */
export const pulsarVoto = async (ui: any, voto: Voto, abajo = false) => {
  const boton = await botonVoto(ui, voto, abajo)
  if (boton === undefined) throw new Error(`no está a la vista el botón de votar «${voto}»${abajo ? ' de abajo' : ''}`)

  return ui.press({ key: boton.key })
}

/** Lo que espera una propuesta recién abierta antes de dejarse decidir, con margen: la espera más larga es la de después de una nota. */
export const ESPERA_LARGA = 1600

/** La clave que el panel enseña de un repaso, para compararla con la que dice Claude. */
export const claveDelRepaso = (contenido: string): string => huella(contenido).slice(0, 8)
