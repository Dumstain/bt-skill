// La biblioteca de skills: qué cumple la forma, qué se anuncia en un mensaje, cuándo algo le gustó al piloto y cómo se anota un uso.
import type { BtArticulo, BtBase, BtComo, BtDatos, BtProyecto, BtSkill, BtUsoSkill } from '../types'
import { citada, esFecha } from './formatos.js'
import { json, limpiar, objeto, situar } from './logica.js'
import type { Entorno } from './logica.js'
import { letraAjena, limpiarMarkdown, nombreValido, partirEntrada, sinAcentos, traeInvisibles } from './texto.js'

/** La que enseña a guardar cómo se hizo algo. Se llega por el panel: ni se anuncia ni se cuenta. */
export const DESTILAR = 'destilar'
/** Más avisos por mensaje ya no son una pista, son ruido. */
const MAX_ANUNCIOS = 2

// ---------- La forma ----------
export const nombreSkillValido = (nombre: string): boolean => /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(nombre)

/** Lo que acaba en un aviso que lee Claude: en un renglón, sin comillas invertidas y con nada que no se vea o engañe. */
const frase = (v: unknown, min: number, max: number): string | null => {
  const t = typeof v === 'string' ? v.trim() : ''
  const largo = Array.from(t).length

  return largo >= min && largo <= max && sinAcentos(t) !== '' && !/[`\t\n\r]/.test(t) && !traeInvisibles(t) && letraAjena(t) === null ? t : null
}

/** Una lista entera, o nada: con un elemento que no cumple, no cumple ella. */
const lista = (v: unknown, max: number, entender: (x: unknown) => string | null): string[] | null => {
  const suyos = Array.isArray(v) ? v.map(entender) : []

  return suyos.length > 0 && suyos.length <= max && suyos.every(x => x !== null) ? suyos : null
}

const entero = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 999 ? v : null)

/** Lo que dice el `bt.json` de una skill; null si no cumple. */
export const skillDe = (nombre: string, contenido: string): Omit<BtSkill, 'usos'> | null => {
  const o = objeto(json(contenido))
  const version = entero(o?.version)
  const fecha = typeof o?.fecha === 'string' && esFecha(o.fecha) ? o.fecha : null
  const para = frase(o?.para, 1, 120)
  // Sin acentos ni signos, que es como se comparan: «c++» sería una «c» suelta.
  const palabras = lista(o?.palabras, 12, x => (sinAcentos(String(x)).length >= 3 ? frase(x, 3, 30) : null))
  const de = lista(o?.de, 8, x => (typeof x === 'string' && nombreValido(x) ? x : null))
  if (!nombreSkillValido(nombre) || version === null || fecha === null || para === null || palabras === null || de === null) return null

  return { nombre, version, fecha, para, palabras, de }
}

/** El encabezado de un SKILL.md. */
const ENCABEZADO = /^---\n([\s\S]*?)\n---(?:\n|$)/
const conLF = (md: string): string => md.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')

/** Una skill sin `bt.json`: dice para qué es la primera frase de su descripción. Sin palabras con que pedirla, no se anuncia sola. */
export const skillSinFicha = (nombre: string, md: string): Omit<BtSkill, 'usos'> => {
  // Con `>` o `|`, la descripción son los renglones con sangría que siguen.
  const [, debajo, enSuRenglon = ''] =
    /^description:[ \t]*(?:[>|][-+\d]*[ \t]*((?:\n(?:[ \t]+.*)?)*)|(.*))$/m.exec(ENCABEZADO.exec(conLF(md))?.[1] ?? '') ?? []
  const descripcion = debajo === undefined ? enSuRenglon : debajo.replace(/\s+/g, ' ').trim()
  const [frase1 = ''] = descripcion.replace(/^(["'])(.*)\1$/, '$2').split(/(?<=[.!?]) /)

  return { nombre, version: 1, fecha: '', para: limpiar(frase1, 160), palabras: [], de: [] }
}

/** «mi-skill» -> «Mi skill». */
export const enTitulo = (nombre: string): string => {
  const t = nombre.replace(/-/g, ' ')

  return `${t.slice(0, 1).toUpperCase()}${t.slice(1)}`
}

/** Los apartados que se le enseñan al piloto: qué lo vuelve excepcional y qué lo logró. */
const APARTADOS = ['La vara', 'Lo que lo hizo bueno']
export const apartados = (md: string): { titulo: string; texto: string }[] => {
  const { secciones } = partirEntrada(md)

  return APARTADOS.flatMap(titulo => secciones.find(s => s.titulo === titulo && s.texto !== '') ?? [])
}

const DE_SKILL = 'skill:'
export const idDeSkill = (nombre: string): string => `${DE_SKILL}${nombre}`
export const skillDeId = (id: string): string | null => (id.startsWith(DE_SKILL) ? id.slice(DE_SKILL.length) : null)

/** Una skill como artículo de lo que se sabe: se encuentra también por sus palabras. */
export const articuloDeSkill = (s: Omit<BtSkill, 'usos'>, md: string): BtArticulo => {
  const cuerpo = conLF(md).replace(ENCABEZADO, '').replace(/^# .*$/m, '')

  return {
    id: idDeSkill(s.nombre),
    clase: 'skill',
    titulo: enTitulo(s.nombre),
    fuente: `Biblioteca, versión ${s.version}`,
    texto: limpiarMarkdown([s.para, s.palabras.join(', '), cuerpo].join('\n\n'), 12000),
  }
}

// ---------- Los usos ----------
const COMO: readonly BtComo[] = ['mejor', 'igual', 'peor']
const USO = /^(\d{4}-\d{2}-\d{2})-([A-Za-z0-9_]{1,8})-([a-z0-9-]{3,30})\.json$/

const partesUso = (archivo: string): { fecha: string; hilo: string; skill: string } | null => {
  const [, fecha = '', hilo = '', skill = ''] = USO.exec(archivo) ?? []

  return esFecha(fecha) && nombreSkillValido(skill) ? { fecha, hilo, skill } : null
}

export const esUso = (archivo: string): boolean => partesUso(archivo) !== null

/** Un uso ya entendido; null si no se entiende. De qué skill y cuándo lo dice el nombre del archivo, que es uno por hilo. */
export const usoDe = (archivo: string, contenido: string): (BtUsoSkill & { skill: string }) | null => {
  const partes = partesUso(archivo)
  const o = objeto(json(contenido))
  const version = entero(o?.version)
  const proyecto = typeof o?.proyecto === 'string' ? limpiar(o.proyecto, 80) : ''
  const como = o?.como === null ? null : COMO.find(c => c === o?.como)
  if (partes === null || version === null || proyecto === '' || como === undefined || o?.skill !== partes.skill) return null

  return { archivo, skill: partes.skill, fecha: partes.fecha, version, proyecto, como }
}

const enDisco = (uso: Record<string, unknown>): string => `${JSON.stringify(uso, null, 2)}\n`

/** El mismo uso con lo que contestó el piloto, sin tocar nada más; null si no se entiende. */
export const conComo = (archivo: string, contenido: string, como: BtComo): string | null =>
  usoDe(archivo, contenido) === null ? null : enDisco({ ...objeto(json(contenido)), como })

/** El archivo de un uso nuevo: su nombre, y lo que lleva dentro. null si la sesión no tiene con qué nombrarlo. */
export const usoNuevo = (
  sesion: string,
  { fecha, skill, version, proyecto }: { fecha: string; skill: string; version: number; proyecto: string },
): { archivo: string; contenido: string } | null => {
  const archivo = `${fecha}-${sesion.slice(0, 8)}-${skill}.json`

  return esUso(archivo) ? { archivo, contenido: enDisco({ fecha, skill, version, proyecto, como: null }) } : null
}

/** ¿Es ese archivo el uso de esta skill en esta sesión? La fecha no cuenta: una sesión puede pasar de la medianoche. */
export const esElMismoUso = (archivo: string, sesion: string, skill: string): boolean => {
  const partes = partesUso(archivo)

  return partes !== null && partes.hilo === sesion.slice(0, 8) && partes.skill === skill
}

/** Los usos que caben en la pantalla de una skill, en su orden: primero tienen lugar los que falta calificar, y luego los más nuevos. */
const MAX_A_LA_VISTA = 12
export const usosALaVista = (usos: BtUsoSkill[]): BtUsoSkill[] => {
  const caben = [...usos.filter(u => u.como === null), ...usos.filter(u => u.como !== null)].slice(0, MAX_A_LA_VISTA)

  return usos.filter(u => caben.includes(u))
}

/** Guardar y mejorar lo hace `destilar`: mientras no esté en la biblioteca, no se ofrecen. */
export const sabeGuardar = (datos: BtDatos | null): boolean => datos?.biblioteca.some(s => s.nombre === DESTILAR) ?? false

/** Las skills que están en el buzón: entran cuando el piloto las aprueba. */
export const enElBuzon = (datos: BtDatos | null): number =>
  (datos?.buzon ?? []).filter(e => /^biblioteca\\[^\\]+\\$/.test(e.aparte ?? '')).length

/** De cuántos usos falta que el piloto diga cómo quedaron. */
export const porCalificar = (datos: BtDatos | null): number =>
  (datos?.biblioteca ?? []).reduce((n, s) => n + s.usos.filter(u => u.como === null).length, 0)

/** Dónde se lee una skill de la biblioteca: no se carga sola, Claude la lee de ahí. */
export const rutaDeSkill = (base: BtBase, nombre: string): string => `${base.raiz}\\biblioteca\\${nombre}\\SKILL.md`

/** La skill de la biblioteca que se lee en esa ruta; null si no es de ninguna. */
export const skillLeida = (ruta: string, cwd: string | undefined, { home, base }: Pick<Entorno, 'home' | 'base'>): string | null => {
  const enTramos = (r: string, desde?: string): string[] => {
    const lugar = situar(r, desde, home)

    return typeof lugar === 'string' ? [] : [lugar.unidad, ...lugar.tramos]
  }
  const [archivo, nombre = '', carpeta, ...raiz] = enTramos(ruta, cwd).map(x => x.toLowerCase()).reverse()
  const suRaiz = raiz.reverse().join('\\')
  const suya = [base.raiz, base.raizReal].some(r => enTramos(r).join('\\').toLowerCase() === suRaiz)

  return suya && archivo === 'skill.md' && carpeta === 'biblioteca' && nombreSkillValido(nombre) ? nombre : null
}

const plana = (ruta: string): string => ruta.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()

/** El proyecto del registro que tiene dentro esa carpeta, el más cercano; si ninguno, el nombre de la carpeta. */
export const proyectoDeCarpeta = (carpeta: string, registro: Pick<BtProyecto, 'nombre' | 'rutas'>[]): string => {
  const aqui = `${plana(carpeta)}/`
  const suyos = registro
    .flatMap(({ nombre, rutas }) => rutas.map(ruta => ({ nombre, dentro: `${plana(ruta)}/` })))
    .filter(p => aqui.startsWith(p.dentro))
    .sort((a, b) => b.dentro.length - a.dentro.length)

  return suyos[0]?.nombre ?? (limpiar(carpeta.split(/[\\/]/).filter(x => x !== '').pop(), 80) || 'sin carpeta')
}

// ---------- El aviso a los hilos ----------
/** Una palabra ya sin acentos, ella o su plural. */
const conPlural = (p: string): string => `(?:${p}(?:e?s)?${p.endsWith('z') ? `|${p.slice(0, -1)}ces` : ''})`

/** La primera de esas palabras que el texto dice, completa. `dicho`: el texto ya pasado por `sinAcentos`. */
const palabraDicha = (dicho: string, palabras: string[]): string | null =>
  palabras.find(p => new RegExp(`(?<![^ ])${sinAcentos(p).split(' ').map(conPlural).join(' ')}(?![^ ])`, 'u').test(dicho)) ?? null

const avisoDe = (base: BtBase, s: Omit<BtSkill, 'usos'>, palabra: string): string =>
  `«${base.nombre}», biblioteca del piloto. Para «${palabra}» hay una skill que él aprobó: ${citada(rutaDeSkill(base, s.nombre))}, versión ${s.version}. ${s.para.replace(/\.+$/, '')}. Si lo que pide aquí es hacer, editar o mejorar algo así, léela completa con la herramienta Read antes de empezar, aunque otra skill también parezca servir, síguela y dile en una línea que la usas. Si este mensaje no va de eso, sigue como si este aviso no estuviera.`

/** Las skills que vienen al caso en un mensaje y no se han anunciado, con lo que hay que decirle a Claude de cada una. */
export const anuncios = (
  base: BtBase,
  texto: string,
  skills: Omit<BtSkill, 'usos'>[],
  anunciadas: string[],
): { nombre: string; aviso: string }[] => {
  const dicho = sinAcentos(texto)

  return skills
    .filter(s => s.nombre !== DESTILAR && !anunciadas.includes(s.nombre))
    .flatMap(s => {
      const palabra = palabraDicha(dicho, s.palabras)

      return palabra === null ? [] : [{ nombre: s.nombre, aviso: avisoDe(base, s, palabra) }]
    })
    .slice(0, MAX_ANUNCIOS)
}

// ---------- Cuando algo le gustó ----------
const BUENO =
  '(?:excelentes?|excepcional(?:es)?|increibles?|espectacular(?:es)?|impresionantes?|genial(?:es)?|hermos[oa]s?|padrisim[oa]s?|chingon(?:es|as?)?)'
const MUY = '(?:(?:muy|super|re|bien|tan|todo|toda|realmente|verdaderamente|simplemente) )*'
/** «está», para que no se confunda con «esta» al quitar los acentos. */
const CON_ACENTO = 'estaconacento'
/** Sin su acento, «esta» también es «esta idea»: solo cuenta si ahí acaba lo que dice, o sigue de qué habla. */
const SIN_ACENTO = `esta ${MUY}${BUENO}(?= (?:el|la|los|las|lo|todo|toda|eso|esto|asi|ya|bt|gracias)(?![^ ])|$)`
const CELEBRA = new RegExp(
  `(?<![^ ])(?:me ${MUY}encant(?:o|a|an|aron)|(?:quedo|quedaron|salio|salieron|estan|${CON_ACENTO}) ${MUY}${BUENO}|${SIN_ACENTO}|quedo perfect[oa]|excelente trabajo|(?<!(?:de|del|el|en|al) )w+o+w+)(?![^ ])`,
  'u',
)
/** Delante de eso, en la misma frase, lo niega, lo pide, lo pone en duda o solo lo señala: «usa el que me encantó», «el anterior quedó genial». */
const NO_CELEBRA =
  /(?<![^ ])(?:no|ni|nunca|tampoco|nada|nadie|jamas|casi|ningun[oa]?|si|que|como|donde|cuando|antes|anterior(?:es)?|competencia|quier[oae]\w*|quisiera\w*|queremos|necesit\w+|busco|ojala|espero|haz\w*|haga\w*|dame|pon\w*|quede\w*)(?![^ ])/u
/** La frase empieza con una orden: habla de lo que falta por hacer. */
const ORDENA = /^(?:usa|utiliza|cambia|revisa|comprueba|verifica|confirma|asegura|checa|copia|arregla|corrige|quita|agrega)(?:me|te|se|l[oae]s?){0,2}(?![^ ])/u
/** Un «que» que no señala otra cosa: la opinión es suya, o habla de lo que Claude hizo. */
const QUE_SUYO = /(?<![^ ])(?:(?:creo|siento|pienso|digo|la verdad(?: es)?|es) que|que (?:me |le )?\w+[ai]ste)(?![^ ])/gu

/** Una queja en el mismo mensaje: todavía no es momento de guardar. */
const QUEJA =
  /(?<![^ ])(?:fe[oa]s?|(?<!nada )mal|horribles?|rar[oa]s?|terribles?|falla\w*|error(?:es)?|no (?:me |se |lo |la )?(?:gust\w+|sirve\w*|funciona\w*|jala\w*|abre\w*|carga\w*|ve|ven|entiende\w*))(?![^ ])/u
/** Lo que viene enseguida le pone un pero: «me encanta la idea, pero está muy cargado». */
const llevaPero = (frases: string[], i: number): boolean => {
  for (let j = i; j + 1 < frases.length && !/[.!?\n]$/.test(frases[j]!.trimEnd()); j += 1) if (/^\s*(?:pero|aunque)(?!\p{L})/u.test(frases[j + 1]!)) return true
  return false
}

/** ¿Dice el piloto, con palabras fuertes, que algo le gustó? Ante la duda, no: que falte un ofrecimiento no estorba, y uno de más sí. */
export const celebra = (texto: string): boolean => {
  // Ya está pidiendo guardarlo o mejorarla.
  if (/biblioteca[\\/]destilar[\\/]/i.test(texto)) return false
  const suyo = texto
    .normalize('NFC')
    .toLowerCase()
    // Lo citado no lo dice él.
    .replace(/^[ \t]*>.*$/gm, '.')
    .replace(/«[^»]*»|“[^”]*”|"[^"]*"|`[^`]*`/g, ' ')
    // Una pregunta lo es entera, también entre sus comas.
    .replace(/¿[^?\n]*\??/g, '.')
    .replace(/(?<!\p{L})sí(?!\p{L})/gu, ' ')
    .replace(/(?<!\p{L})está(?!\p{L})/gu, CON_ACENTO)
  if (QUEJA.test(sinAcentos(suyo))) return false
  const frases = suyo.split(/(?<=[.,;:!?\n])|(?<!\p{L})(?=(?:pero|aunque|porque|y)(?!\p{L}))/u)

  return frases.some((f, i) => {
    if (f.includes('?')) return false
    const dicho = sinAcentos(f).replace(/^(?:pero|aunque|porque|y) /, '')
    const hallado = CELEBRA.exec(dicho)
    const antes = dicho.slice(0, hallado?.index).replace(QUE_SUYO, ' ').trim()

    return hallado !== null && !NO_CELEBRA.test(antes) && !ORDENA.test(antes) && !llevaPero(frases, i)
  })
}
