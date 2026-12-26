// De dónde sale la base: del archivo que deja el setup de la skill BT en la carpeta de skills de la persona.
import { json, objeto } from './logica.js'
import { sinInvisibles, traeInvisibles } from './texto.js'
import type { BtBase, BtSitio, BtUbicacion } from '../types'

/** Lo que hace falta para buscarla; el módulo lo arma con llamadas a `$`. */
export type Buscador = {
  /** undefined si el motor no lo dice: entonces manda la forma de la carpeta de la persona. */
  plataforma: string | undefined
  home: string | undefined
  exists: (ruta: string) => Promise<boolean>
  read: (ruta: string) => Promise<string>
  /** Qué es y a dónde lleva, con los enlaces resueltos. Rechaza si no existe. */
  real: (ruta: string) => Promise<{ kind: string; realPath?: string }>
}

export const rutaConfig = (home: string): string => `${home}\\.claude\\skills\\bt\\bt.config.json`

const RESERVADOS = /^(?:bt|con|prn|aux|nul|com[1-9]|lpt[1-9])$/
const slugValido = (s: unknown): s is string =>
  typeof s === 'string' && s.length <= 40 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) && !RESERVADOS.test(s)

/** Un nombre que se puede enseñar y citar: acaba en mensajes que manda el piloto y en avisos que lee Claude. */
const nombreCitable = (v: unknown): string | null => {
  const n = typeof v === 'string' ? v.trim() : ''
  const largo = Array.from(n).length

  return largo >= 1 && largo <= 60 && !/["“”„«»‹›`\t\n\r]/.test(n) && !traeInvisibles(n) ? n : null
}

const dentro = (hija: string, madre: string): boolean => `${hija}\\`.toLowerCase().startsWith(`${madre}\\`.toLowerCase())

/** Una carpeta donde el setup dejaría crear una base: completa, de este equipo y que no sea de Windows ni de Claude Code. */
const raizValida = (v: unknown, home: string): string | null => {
  const ruta = typeof v === 'string' ? v.replace(/\//g, '\\').replace(/(?<=.)\\+/g, '\\').replace(/\\$/, '') : ''
  if (!/^[A-Za-z]:\\[^\\]/.test(ruta) || /[:<>"|?*\u0000-\u001f]/.test(ruta.slice(2)) || sinInvisibles(ruta) !== ruta) return null
  const disco = home.slice(0, 2)
  const ajenas = ['Windows', 'Program Files', 'Program Files (x86)', 'ProgramData'].map(x => `${disco}\\${x}`)
  const skills = `${home}\\.claude\\skills`
  if (ruta.split('\\').includes('..') || dentro(home, ruta) || dentro(skills, ruta) || [...ajenas, skills].some(x => dentro(ruta, x))) return null

  return ruta
}

/** La base que dice el archivo; null si no se entiende o si apunta a donde una base no puede estar. */
export const baseDeConfig = (contenido: string, home: string): Omit<BtBase, 'raizReal'> | null => {
  const o = objeto(json(contenido))
  const raiz = raizValida(o?.ruta, home)

  return raiz === null || !slugValido(o?.slug) ? null : { nombre: nombreCitable(o.nombre) ?? o.slug, slug: o.slug, raiz }
}

/** Dónde está la base de quien usa el panel, o qué le falta para tenerla. */
export async function buscarBase({ plataforma = 'windows', home: dicha = '', exists, read, real }: Buscador): Promise<BtUbicacion> {
  const home = dicha.replace(/\//g, '\\').replace(/\\+$/, '')
  if (plataforma !== 'windows' || !/^[A-Za-z]:\\/.test(home)) return { sitio: 'no-es-windows', base: null, home: '' }
  const sin = (sitio: BtSitio): BtUbicacion => ({ sitio, base: null, home })
  const hay = (ruta: string) => exists(ruta).catch(() => false)
  const config = rutaConfig(home)
  const contenido = await read(config).catch(() => null)
  if (contenido === null && !(await hay(config))) return sin((await hay(config.replace(/[^\\]+$/, 'SKILL.md'))) ? 'sin-base' : 'sin-skill')
  const base = baseDeConfig(contenido ?? '', home)
  if (base === null) return sin('config-rota')
  const { kind, realPath } = await real(base.raiz).catch(() => ({ kind: '', realPath: undefined }))
  const estaba = kind === 'dir' && realPath !== undefined

  return { sitio: estaba ? 'lista' : 'sin-carpeta', base: { ...base, raizReal: estaba ? realPath : base.raiz }, home }
}
