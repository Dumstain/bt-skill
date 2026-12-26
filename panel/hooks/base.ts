// Lectura de la base: de sus Markdown y JSONL a los datos del panel. Nunca escribe.
import { DESTILAR, articuloDeSkill, esUso, nombreSkillValido, skillDe, skillSinFicha, usoDe } from './biblioteca.js'
import { diasDesde } from './formatos.js'
import { CANDADO_ANTERIOR, CANDADO_CONOCIDO, PESOS, aLaPrimera, calcular, dicePesos, filasTabla, json, limpiar, objeto, parseTareas, pesosDe, renglonesTabla } from './logica.js'
import type { Pesos, Tarea } from './logica.js'
import {
  ID_SOLUCION,
  huecos,
  huella,
  idValido,
  letraAjena,
  limpiarMarkdown,
  partirEntrada,
  sha256,
  sinAcentos,
  sinDisfraz,
  textoPlano,
  traeHuecos,
  traeInvisibles,
} from './texto.js'
import type {
  BtArticulo,
  BtBase,
  BtCalculo,
  BtCandado,
  BtClase,
  BtCuracion,
  BtDatos,
  BtEntrada,
  BtGasto,
  BtGrupo,
  BtLectura,
  BtNota,
  BtProyecto,
  BtSkill,
  BtVoto,
} from '../types'

/** La base que se lee y lo que se necesita del disco; el módulo lo arma con llamadas $.fs.* escritas una a una. */
export type Lector = {
  base: BtBase
  exists: (ruta: string) => Promise<boolean>
  list: (ruta: string) => Promise<{ name: string; kind: string }[]>
  read: (ruta: string) => Promise<string>
  stat: (ruta: string) => Promise<{ mtimeMs: number }>
}

const MAX_BUZON = 200
const TANDA = 12
/** Lo más que se enseña de un texto exacto. Uno más largo no se recorta: no se acepta, porque el piloto no lo vería entero. */
const MAX_EXACTO = 12_000
const MAX_RENGLONES = 200
/** Una skill va entera, y su versión nueva lleva además lo que sale de la anterior. Las mismas medidas están en `repaso.py`. */
const DE_SKILL = /^(?:Skill nueva para la biblioteca:|Cambia la skill) `([^`\n]*)/
const MAX_EXACTO_DE_SKILL = 24_000
const MAX_RENGLONES_DE_SKILL = 500
const MAX_COMPARAR = 300
const MAX_ENSENAR = 60
const MAX_CARPETAS = 30
const MAX_NOMBRES = 40
const MAX_SKILLS = 40
const MAX_USOS = 200
/** Una carpeta de curación se llama con su fecha: así su nombre no puede decir nada más. */
const CURACION = /^\d{4}-\d{2}-\d{2}(?:-\d{1,2})?$/
const REPASO = /^(\d{4}-\d{2}-\d{2})(?:-(\d{1,6}))?\.json$/i
const VOTOS: BtVoto[] = ['aprobar', 'luego', 'descartar']

const ruta = (fs: Lector, rel: string) => `${fs.base.raiz}\\${rel}`
const leer = (fs: Lector, rel: string): Promise<string | null> => fs.read(ruta(fs, rel)).catch(() => null)
const listar = (fs: Lector, rel: string) => fs.list(ruta(fs, rel)).catch(() => null)
const hay = (fs: Lector, rel: string): Promise<boolean> => fs.exists(ruta(fs, rel)).catch(() => false)
/** Cuándo se escribió por última vez; null si no se sabe. */
const escritoEn = (fs: Lector, rel: string): Promise<number | null> => fs.stat(ruta(fs, rel)).then(s => s.mtimeMs, () => null)
const menor = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** Lee de 12 en 12: son muchos archivos chicos y el disco también es de los demás. */
async function porTandas<T, R>(lista: T[], hacer: (x: T) => Promise<R>): Promise<R[]> {
  const hechos: R[] = []
  for (let i = 0; i < lista.length; i += TANDA) hechos.push(...(await Promise.all(lista.slice(i, i + TANDA).map(hacer))))
  return hechos
}

const cadena = (v: unknown, max: number): string => (typeof v === 'string' ? limpiar(v, max) : '')

/** Al terminar cada turno se vuelve a leer todo, y casi nunca cambió: con lo mismo se devuelve lo que ya había salido de ello. */
const recordar = <T, C = undefined>(hacer: (texto: string, con?: C) => T): ((texto: string, con?: C) => T) => {
  let ultimo: { texto: string; con: C | undefined; hecho: T } | null = null

  return (texto, con) => (ultimo?.texto === texto && ultimo.con === con ? ultimo : (ultimo = { texto, con, hecho: hacer(texto, con) })).hecho
}

// ---------- Gasto ----------
type Renglon = { t: Tarea; conModelo: boolean; fecha: string; causa: string; linea: string }

/**
 * La seña de los renglones sin valorar. Con ella se guarda lo que el piloto contesta: si se calcula de otra manera, lo ya contestado
 * aparece sin contestar. Se recuerda porque cada turno se piden las mismas.
 */
const senas = new Map<string, string>()
const senaDe = (rs: Renglon[]): string => {
  const texto = rs.map(r => r.linea).join('\n')
  if (texto !== '' && !senas.has(texto)) senas.set(texto, huella(texto))
  return senas.get(texto) ?? ''
}

const susPesos = recordar(pesosDe)
const leerTareas = recordar((contenido: string, pesos?: Pesos): { renglones: Renglon[]; rotos: number[] } => {
  const renglones: Renglon[] = []
  const rotos: number[] = []
  senas.clear()
  contenido.split(/\r?\n/).forEach((cruda, i) => {
    const linea = cruda.replace(/^\uFEFF/, '')
    if (linea.trim() === '') return
    const o = objeto(json(linea))
    let t = parseTareas(linea, pesos).tareas[0]
    const conModelo = t !== undefined
    // Sin modelo claro sigue siendo una tarea: se normaliza con un modelo prestado que nunca llega a pesar.
    if (t === undefined && o !== null) t = parseTareas(JSON.stringify({ ...o, modelo: 'haiku' })).tareas[0]
    if (t === undefined || o === null) {
      rotos.push(i + 1)
      return
    }
    renglones.push({
      t,
      conModelo,
      fecha: typeof o.fecha === 'string' ? o.fecha : '',
      causa: cadena(o.causa_desperdicio, 80),
      linea,
    })
  })
  return { renglones, rotos }
})

function calculoDe(rs: Renglon[], pesos: Pesos): BtCalculo {
  const c = calcular(rs.filter(r => r.conModelo).map(r => r.t), pesos)
  for (const { t, conModelo } of rs) {
    if (conModelo) continue
    c.tareas += 1
    c.agentes += t.agentes
    c.tokens += t.tokens ?? 0
    c.minutos += t.segundos / 60
  }
  return { ...c, ...aLaPrimera(rs.map(r => r.t)) }
}

const sinValorar = (rs: Renglon[]): Renglon[] => rs.filter(r => r.t.valio === null || r.t.valio === '')

const cifras = (rs: Renglon[], pesos: Pesos) => ({
  calculo: calculoDe(rs, pesos),
  sinModelo: rs.filter(r => !r.conModelo).length,
  porValorar: sinValorar(rs).length,
})

function gastoDe(rs: Renglon[], pesos: Pesos): BtGasto {
  const causas = new Map<string, number>()
  const porProyecto = new Map<string, Renglon[]>()
  for (const r of rs) {
    if (r.causa !== '') causas.set(r.causa, (causas.get(r.causa) ?? 0) + 1)
    const grupo = porProyecto.get(r.t.proyecto)
    if (grupo === undefined) porProyecto.set(r.t.proyecto, [r])
    else grupo.push(r)
  }
  return {
    ...cifras(rs, pesos),
    causas: [...causas].map(([causa, tareas]) => ({ causa, tareas })).sort((a, b) => b.tareas - a.tareas),
    proyectos: [...porProyecto]
      .map(([nombre, suyas]) => ({ nombre, ...cifras(suyas, pesos), pendientes: senaDe(sinValorar(suyas)) }))
      .sort((a, b) => b.calculo.peso - a.calculo.peso || b.calculo.tokens - a.calculo.tokens || menor(a.nombre, b.nombre)),
  }
}

function gastoPorRango(rs: Renglon[], ahora: number, pesos: Pesos): NonNullable<BtDatos['gasto']> {
  const ultimos = (dias: number) =>
    rs.filter(r => {
      const d = diasDesde(r.fecha, ahora)
      return d !== null && d >= 0 && d < dias
    })
  return { dias7: gastoDe(ultimos(7), pesos), dias30: gastoDe(ultimos(30), pesos), todo: gastoDe(rs, pesos) }
}

// ---------- Tablas ----------
const grupoDe = (estado: string): BtProyecto['grupo'] => {
  // Sin acentos ni signos: puede venir en negritas, o con un emoji delante.
  const e = sinAcentos(estado)
  if (e.startsWith('esperando')) return 'esperando'
  if (/^(?:en )?pausa/.test(e)) return 'pausa'
  if (/^(?:terminad|cerrad|completad|finalizad)[oa]/.test(e)) return 'terminado'
  return 'activo'
}

/** Las carpetas que nombra la celda: a veces trae dos, con una explicación en medio. */
const rutasDe = (celda: string): string[] =>
  (celda.includes('`') ? [...celda.matchAll(/`([^`]+)`/g)].map(x => x[1]!) : [celda]).map(x => limpiar(x, 200)).filter(x => /^[A-Za-z]:[\\/]/.test(x))

/** La carpeta de cada archivo que nombra la celda. */
const carpetasDe = (celda: string): string[] => rutasDe(celda).map(x => x.replace(/[\\/]+[^\\/]*\.\w{1,5}$/, ''))

/** Cada dato del registro, por el título de su columna: cada quien puede tener las suyas, en otro orden. */
const COLUMNAS = {
  nombre: ['proyecto'],
  carpeta: ['carpeta'],
  tipo: ['tipo'],
  estado: ['estado'],
  actualizado: ['actualizado'],
  siguiente: ['siguiente paso', 'siguiente'],
  detalle: ['estado detallado en', 'plan'],
} as const

function registroDe(contenido: string): BtProyecto[] {
  let titulos: string[] = []
  let hubo = false
  const renglones = renglonesTabla(contenido).map(x => ({ ...x, vistos: x.celdas.map(sinAcentos) }))
  // «Proyecto» puede ser lo que alguien escribió en una celda, o la columna de otra tabla: la de proyectos dice también su estado.
  const conEstado = renglones.some(x => x.vistos.includes('proyecto') && x.vistos.includes('estado'))
  return renglones.flatMap(({ celdas: fila, encabezado, vistos }) => {
    const suyo = vistos.includes('proyecto') && (conEstado ? vistos.includes('estado') : !hubo)
    if (encabezado || suyo) {
      titulos = suyo ? vistos : []
      hubo ||= suyo
      return []
    }
    const dato = (cual: keyof typeof COLUMNAS): string => fila[titulos.findIndex(t => (COLUMNAS[cual] as readonly string[]).includes(t))] ?? ''
    const nombre = limpiar(dato('nombre'), 80)
    // Le puede faltar alguna celda del final; si no llega ni a su estado, no es un proyecto.
    if (titulos.length === 0 || fila.length <= titulos.indexOf('estado') || nombre === '') return []
    const estado = limpiar(textoPlano(dato('estado')), 40)
    const actualizado = limpiar(dato('actualizado'), 40)
    // Sin columna de carpeta, la dice el archivo donde está el detalle.
    const rutas = titulos.includes('carpeta') ? rutasDe(dato('carpeta')) : carpetasDe(dato('detalle'))
    return [
      {
        nombre,
        carpeta: titulos.includes('carpeta') ? limpiar(dato('carpeta').replace(/`/g, ''), 200) : (rutas[0] ?? ''),
        rutas,
        tipo: limpiar(textoPlano(dato('tipo')), 200),
        estado,
        grupo: grupoDe(estado),
        actualizado: /^\d{4}-\d{2}-\d{2}$/.test(actualizado) ? actualizado : '',
        siguiente: limpiar(textoPlano(dato('siguiente')), 1200),
      },
    ]
  })
}

/** Los que siguen en pie: los que acaban se mueven a la sección «Cerrados». */
const experimentosDe = (contenido: string) =>
  filasTabla(contenido.replace(/^## +Cerrados\b[\s\S]*/im, ''))
    .filter(c => c.length >= 5 && /^\d{1,6}$/.test(c[0] ?? '') && !sinAcentos(c[4] ?? '').startsWith('cerrado'))
    .map(c => ({ n: Number(c[0]), hipotesis: limpiar(c[1], 300), decide: limpiar(c[3], 200), estado: limpiar(c[4], 300) }))

// ---------- Buzón ----------
type Propuesta = { id: string; nombre: string; rel: string }

const esPropuesta = (f: { name: string; kind: string }) =>
  f.kind === 'file' && /\.md$/i.test(f.name) && f.name.toLowerCase() !== 'plantilla.md'

/** Fecha del campo si sirve; si no, la que lleve el nombre del archivo. */
const fechaDe = (campo: string, nombre: string): string =>
  /^\d{4}-\d{2}-\d{2}$/.test(campo) ? campo : (/^\d{4}-\d{2}-\d{2}/.exec(nombre)?.[0] ?? '')

/**
 * Como se llama en el registro: así «agenda de citas» y «agenda-citas-dental» son uno. Si lo escrito ya está ahí, se queda; si
 * no, manda el nombre del archivo, que tiene que empezar con el nombre completo de un proyecto o con dos de sus palabras.
 */
function proyectoDe(id: string, escrito: string, registro: BtProyecto[]): string {
  if (registro.some(p => p.nombre === escrito)) return escrito
  const partes = (id.split('/').pop() ?? '').replace(/^\d{4}-\d{2}-\d{2}-/, '').split('-')
  const parecidos = registro.flatMap(({ nombre }) => {
    const suyas = nombre.split('-')
    let iguales = 0
    while (iguales < suyas.length && suyas[iguales] === partes[iguales]) iguales += 1
    const entero = iguales === suyas.length
    return entero || iguales >= 2 ? [{ nombre, iguales, entero }] : []
  })
  parecidos.sort((a, b) => Number(b.entero) - Number(a.entero) || b.iguales - a.iguales)
  return parecidos[0]?.nombre ?? escrito
}

const GRUPOS: readonly BtGrupo[] = ['preferencia', 'regla', 'solucion', 'leccion', 'nueva']
/** Los destinos que no son regla. Lo que no esté aquí se trata como regla, que es lo que más cuidado pide. */
const DESTINO: readonly (readonly [RegExp, BtGrupo])[] = [
  [/^piloto\\/i, 'preferencia'],
  [/^soluciones\\/i, 'solucion'],
  [/^(?:lecciones\\|INDICE\.md$|EXPERIMENTOS\.md$)/i, 'leccion'],
]

/** Lugares que mandan más que una solución o una lección: los de la base, las instrucciones de los agentes y sus ajustes. */
const MANDA =
  /(?<![\p{L}\p{N}])(?:(?:reglas|biblioteca|piloto|plantillas|encargos|fichas|fuentes|herramientas|skills?|mods|hooks|agents|commands|\.claude)[\\/]|(?:briefing|paleta|readme|cambios|crecimiento|skill|indice|agents|claude[\w.-]*)\.md|settings[\w.-]*\.json|\.mcp\.json)[^\s»),;]*/iu

/** Órdenes que traen algo de fuera, sin decir qué. */
const ORDEN = String.raw`(?<![\p{L}\p{N}.\\/-])(?:(?:npx|pnpx|bunx|pipx|uvx|curl|wget|iwr|irm|invoke-(?:webrequest|restmethod)|install-(?:module|package|script)|git clone|docker (?:pull|run))|(?:npm|pnpm|yarn|bun|pip3?|uv|winget|choco|scoop|cargo|gem|brew|apt(?:-get)?|go|dotnet tool) (?:install|i|add|ci|dlx|create|init|get|update|upgrade|exec|x))(?![\p{L}\p{N}-])`
/** Direcciones de internet, y esas órdenes con lo que les sigue en la frase. */
const DE_FUERA = new RegExp(String.raw`(?:(?:https?|ftp):\/\/|www\.)[^\s${'`'}»")]+|${ORDEN}[^\n${'`'}»;]{0,60}`, 'giu')

/** Lo de fuera que un texto nombra, sin repetir. */
const deFuera = (texto: string): string[] => [...new Set([...texto.matchAll(DE_FUERA)].map(x => limpiar(x[0], 120).replace(/[.,:]+$/, '')))]

/**
 * Cuánto manda un texto: lo dicen los archivos que nombra cada renglón que anuncia un cambio, no una etiqueta. Gana el que más
 * manda. `va`: esos archivos. `aparte`: lo primero que nombra, en cualquier parte, que mande más que una solución o venga de fuera;
 * no se acepta sin abrirlo.
 */
function pesoDelTexto(exacto: string | null, nombres: { nombre: string }[]): Pick<BtEntrada, 'grupo' | 'aparte' | 'va'> {
  const texto = exacto ?? ''
  // Una skill entra entera, con todo lo que traiga su carpeta; lo demás del texto es lo que ella dice.
  const skill = DE_SKILL.exec(texto)?.[1]
  const destinos =
    skill !== undefined
      ? [`biblioteca\\${skill}\\`]
      : [...texto.matchAll(/^(?:En|Archivo nuevo) `[^\n]*/gm)].flatMap(renglon =>
          [...renglon[0].matchAll(/`([^`]+)`/g)].map(x => x[1]!.replace(/\//g, '\\')).filter((d, i) => i === 0 || /\\|\.\w{1,5}$/.test(d)),
        )
  const grupos = destinos.map(d => (d.includes('..') ? 'regla' : (DESTINO.find(([forma]) => forma.test(d))?.[1] ?? 'regla')))
  return {
    grupo: GRUPOS.find(g => grupos.includes(g)) ?? 'regla',
    aparte: limpiar(MANDA.exec(sinDisfraz(texto))?.[0], 80).replace(/[.:]+$/, '') || nombres[0]?.nombre || null,
    va: [...new Set(destinos.map(d => limpiar(d, 120)))].slice(0, 12),
  }
}

/** De lo que más manda a lo que menos; dentro de cada grupo, como venga en el repaso y luego de nueva a vieja. */
function ordenar(entradas: BtEntrada[], repaso: string[]): BtEntrada[] {
  const lugar = new Map(repaso.map((id, i) => [id, i]))
  return entradas.sort(
    (a, b) =>
      GRUPOS.indexOf(a.grupo) - GRUPOS.indexOf(b.grupo) ||
      (lugar.get(a.id) ?? 0) - (lugar.get(b.id) ?? 0) ||
      menor(b.fecha, a.fecha) ||
      menor(a.id, b.id),
  )
}

/**
 * Las propuestas, y los ids de todas las que hay aunque no se hayan podido leer: null si alguna carpeta no se dejó ver, porque
 * entonces que falte una no quiere decir que ya no esté.
 */
async function leerBuzon(fs: Lector, avisos: string[]): Promise<{ propuestas: BtEntrada[]; ids: string[] | null }> {
  const raiz = await listar(fs, 'buzon')
  if (raiz === null) {
    avisos.push('No pude leer buzon.')
    return { propuestas: [], ids: null }
  }
  const carpetas = raiz.filter(
    f => f.kind === 'dir' && !f.name.startsWith('_') && f.name.toLowerCase() !== 'descartadas',
  )
  const dentro = await Promise.all(carpetas.map(c => listar(fs, `buzon\\${c.name}`)))
  const archivos = raiz.filter(esPropuesta).map(f => ({ carpeta: '', archivo: f.name }))
  carpetas.forEach((c, i) => {
    const lista = dentro[i]
    if (!lista) avisos.push(`No pude leer buzon\\${limpiar(c.name, 60)}.`)
    else archivos.push(...lista.filter(esPropuesta).map(f => ({ carpeta: c.name, archivo: f.name })))
  })

  const propuestas: Propuesta[] = []
  for (const { carpeta, archivo } of archivos) {
    const nombre = archivo.replace(/\.md$/i, '')
    const id = carpeta === '' ? nombre : `${carpeta}/${nombre}`
    const rel = carpeta === '' ? `buzon\\${archivo}` : `buzon\\${carpeta}\\${archivo}`
    if (idValido(id)) propuestas.push({ id, nombre, rel })
    else avisos.push(`Una propuesta tiene un nombre de archivo que no puedo usar: ${limpiar(archivo, 60)}.`)
  }
  if (propuestas.length > MAX_BUZON) {
    avisos.push(`El buzón tiene ${propuestas.length} propuestas: enseño las primeras ${MAX_BUZON}.`)
  }

  const elegidas = propuestas.slice(0, MAX_BUZON)
  const textos = await porTandas(elegidas, p => leer(fs, p.rel))
  const leidas = elegidas.flatMap((p, i) => {
    const texto = textos[i]
    if (typeof texto !== 'string') {
      avisos.push(`No pude leer ${p.rel}.`)
      return []
    }
    const e = partirEntrada(texto)
    return [
      {
        id: p.id,
        titulo: limpiar(textoPlano(e.titulo), 160) || limpiar(p.nombre, 160),
        fecha: fechaDe(e.fecha, p.nombre),
        proyecto: e.proyecto,
        tipo: e.tipo,
        grupo: 'nueva' as const,
        aparte: null,
        va: [],
      },
    ]
  })
  return { propuestas: leidas, ids: dentro.every(lista => lista !== null) ? propuestas.map(p => p.id) : null }
}

// ---------- Curación ----------
/** Los archivos de una carpeta de curación, cada uno con la ruta que tiene en la base. Lo que no se puede ver cuenta como uno más. */
async function archivosDe(fs: Lector, carpeta: string, dentro = '', nivel = 0): Promise<string[]> {
  const lista = nivel > 3 ? null : await listar(fs, `${carpeta}${dentro}`)
  if (lista === null) return [`${dentro}\\*`]
  const suyos = await Promise.all(
    lista.map(async f =>
      f.kind === 'file' ? [`${dentro}\\${f.name}`] : f.kind === 'dir' ? archivosDe(fs, carpeta, `${dentro}\\${f.name}`, nivel + 1) : [],
    ),
  )
  return suyos.flat()
}

const LF = (s: string) => s.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')

/** Un archivo que el piloto no vería completo. Los huecos que ya estaban en la base no cuentan: no los trae el cambio. */
const noSeVe = (preparado: string | null, vigente: string | null): boolean =>
  preparado === null ||
  traeInvisibles(LF(preparado)) ||
  letraAjena(preparado) !== null ||
  huecos(LF(preparado)) > huecos(LF(vigente ?? ''))

/** Primero lo que falta, y de eso lo que más manda: lo último que se nombra es lo que menos importa si no cabe. */
const PRIMERO: readonly RegExp[] = [/^piloto\\/i, /^reglas\\/i, /^(?!soluciones\\|lecciones\\)/i, /^soluciones\\/i]
const lugarDe = (f: { ruta: string; aplicado: boolean }): number => {
  const i = PRIMERO.findIndex(forma => forma.test(f.ruta))
  return (f.aplicado ? PRIMERO.length + 1 : 0) + (i < 0 ? PRIMERO.length : i)
}

/** Qué trae una carpeta y qué le falta a la base: así se sabe qué se va a tocar y si ya se aplicó. */
export async function mirarCuracion(fs: Lector, nombre: string): Promise<BtCuracion & { rutas: string[]; pendientes: string[] }> {
  const carpeta = `buzon\\_curacion\\${nombre}`
  const rutas = await archivosDe(fs, carpeta)
  const vistos = await porTandas(rutas.slice(0, MAX_COMPARAR), async ruta => {
    const [preparado, vigente] = await Promise.all([leer(fs, `${carpeta}${ruta}`), leer(fs, ruta.slice(1))])
    const aplicado = preparado !== null && preparado === vigente
    const [hecho, cambio] = aplicado || vigente === null ? [null, null] : await Promise.all([escritoEn(fs, `${carpeta}${ruta}`), escritoEn(fs, ruta.slice(1))])
    return {
      ruta: limpiar(ruta.slice(1), 120),
      aplicado,
      // La base cambió este archivo después de que se preparó: lo preparado parte de uno viejo.
      atrasado: hecho !== null && cambio !== null && cambio > hecho,
      nuevo: vigente === null,
      ilegible: noSeVe(preparado, vigente) || traeInvisibles(ruta) || letraAjena(ruta) !== null,
      // Tal cual: `huella` iguala los saltos de renglón, y aquí un salto distinto también es otro archivo.
      marca: preparado === null ? '-' : huella(JSON.stringify(preparado)),
      // Para Windows, `Reglas\\A.md` y `reglas\\a.md` son el mismo archivo.
      suya: ruta.slice(1).toLowerCase(),
    }
  })
  vistos.sort((a, b) => lugarDe(a) - lugarDe(b) || menor(a.ruta, b.ruta))
  return {
    nombre,
    valido: true,
    archivos: vistos.slice(0, MAX_ENSENAR).map(({ ruta, aplicado, nuevo }) => ({ ruta, aplicado, nuevo })),
    total: rutas.length,
    faltan: rutas.length - vistos.filter(f => f.aplicado).length,
    // De los que no se miraron no se puede decir nada: tampoco se ofrecen.
    ilegible: rutas.length > MAX_COMPARAR || vistos.some(f => f.ilegible && !f.aplicado),
    // Solo lo que trae, no qué tiene ya la base: aplicarla no es cambiarla.
    huella: huella(vistos.map(f => `${f.suya}|${f.marca}`).sort().join('\n')),
    superada: vistos.some(f => f.atrasado),
    rutas: vistos.map(f => f.suya),
    pendientes: vistos.filter(f => !f.aplicado).map(f => f.suya),
  }
}

async function leerCuracion(fs: Lector, avisos: string[], ahora: number): Promise<BtCuracion[]> {
  // Sin carpeta de curación no hay cambios por aplicar: no es un aviso.
  const nombres = ((await listar(fs, 'buzon\\_curacion')) ?? []).filter(f => f.kind === 'dir').map(f => f.name)
  const sirve = (nombre: string) => CURACION.test(nombre) && (diasDesde(nombre.slice(0, 10), ahora) ?? -1) >= 0
  const buenas = nombres.filter(sirve).sort((a, b) => menor(b, a))
  // Las que no se llaman como una fecha solo se nombran, y al final: no pueden quitarle el sitio a una que sí.
  const otras = nombres.filter(nombre => !sirve(nombre)).sort(menor)
  if (buenas.length > MAX_CARPETAS) avisos.push(`Hay ${buenas.length} carpetas de cambios preparados: miro las ${MAX_CARPETAS} más recientes.`)
  const miradas = await Promise.all(buenas.slice(0, MAX_CARPETAS).map(nombre => mirarCuracion(fs, nombre)))
  // Van de la más nueva a la más vieja. Aplicar una vieja regresaría los archivos que otra más nueva también trae.
  const masNuevas = new Set<string>()
  const suyas = miradas.map(({ rutas, pendientes, ...carpeta }) => {
    const superada = carpeta.superada || pendientes.some(ruta => masNuevas.has(ruta))
    rutas.forEach(ruta => masNuevas.add(ruta))
    return { ...carpeta, superada }
  })
  return [
    ...suyas,
    ...otras.slice(0, 5).map(nombre => ({
      nombre: limpiar(nombre, 40),
      valido: false,
      archivos: [],
      total: 0,
      faltan: 0,
      ilegible: false,
      huella: '',
      superada: false,
    })),
  ]
}

/** Se comparan 50 KB: por eso se recuerda. */
const huellaDelCandado = recordar((contenido: string): string => sha256(LF(contenido)))

/** Qué `candado.ps1` hay ahora en la base. */
export const mirarCandado = async (fs: Lector): Promise<BtCandado> => {
  const contenido = await leer(fs, 'herramientas\\candado.ps1')

  if (contenido === null) return 'falta'
  const suya = huellaDelCandado(contenido)

  return suya === CANDADO_CONOCIDO ? 'bueno' : suya === CANDADO_ANTERIOR ? 'anterior' : 'otro'
}

// ---------- Repaso ----------
/** Las entradas de un repaso, o null si el archivo no se entiende. */
const entradasRepaso = (contenido: string): Record<string, unknown> | null =>
  objeto(objeto(json(contenido))?.entradas)

/** El texto exacto, sin tocarle nada: si no se puede enseñar completo, no es un texto que el piloto pueda aprobar. */
function exactoDe(v: unknown): { exacto: string | null; aviso: string | null } {
  const texto = typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trimEnd() : ''
  if (texto === '') return { exacto: null, aviso: null }
  const no = (aviso: string) => ({ exacto: null, aviso })
  if (traeInvisibles(texto)) return no('El texto que preparé trae caracteres que no se ven, o que engañan. No te lo doy por bueno.')
  const ajena = letraAjena(texto)
  if (ajena !== null) return no(`El texto que preparé trae letras de otro alfabeto en «${limpiar(ajena, 40)}», que se confunden con las nuestras. No te lo doy por bueno.`)
  if (traeHuecos(texto)) return no('El texto que preparé trae huecos grandes, donde algo se podría quedar sin ver. No te lo doy por bueno.')
  const [letras, renglones] = DE_SKILL.test(texto) ? [MAX_EXACTO_DE_SKILL, MAX_RENGLONES_DE_SKILL] : [MAX_EXACTO, MAX_RENGLONES]
  if (texto.length > letras || texto.split('\n').length > renglones) return no('El texto que preparé es demasiado largo para enseñártelo completo aquí.')
  return { exacto: texto, aviso: null }
}

/** Una entrada del repaso ya validada. La usan las dos lecturas para que las huellas coincidan. */
function entradaRepaso(v: unknown) {
  const e = objeto(v)
  const recomienda = VOTOS.find(x => x === e?.recomienda)
  if (e === null || recomienda === undefined) return null
  const { exacto, aviso } = exactoDe(e.texto)
  const nota: BtNota = { recomienda, motivo: cadena(e.motivo, 400), huella: exacto === null ? null : huella(exacto) }
  // En palabras llanas, cuando el de quien la propone no se entiende sin haber estado ahí.
  const titulo = limpiar(textoPlano(cadena(e.titulo, 160)), 160)
  const todos = (Array.isArray(e.nombres) ? e.nombres : [])
    .map(n => ({
      nombre: cadena(objeto(n)?.nombre, 120),
      comprobado: objeto(n)?.comprobado === true,
      como: cadena(objeto(n)?.como, 300),
    }))
    .filter(n => n.nombre !== '')
  // Lo de fuera que el texto trae y el repaso no menciona también se enseña, y va primero: nadie dijo haberlo comprobado.
  // A una orden le puede seguir el resto de la frase; por eso basta con decir cómo empieza, si también dice qué trae.
  const dicho = (x: string) => {
    const suelto = x.toLowerCase()
    const orden = new RegExp(`^${ORDEN}`, 'iu').exec(suelto)?.[0]
    const trae = orden === undefined ? null : suelto.slice(orden.length).trimStart()
    return todos.some(({ nombre }) => {
      const suyo = nombre.toLowerCase()
      return suyo.includes(suelto) || (trae !== null && suyo.length >= 5 && ((suyo.length > orden!.length && suelto.startsWith(suyo)) || trae.startsWith(suyo)))
    })
  }
  const callados = deFuera(exacto ?? '')
    .filter(x => !dicho(x))
    .map(nombre => ({ nombre, comprobado: false, como: 'Está en el texto y nadie dijo haberlo comprobado.' }))
  const nombres = [...callados, ...todos.filter(n => !n.comprobado), ...todos.filter(n => n.comprobado)]
  return { nota, titulo, exacto, aviso, nombres: nombres.slice(0, MAX_NOMBRES), masNombres: Math.max(0, nombres.length - MAX_NOMBRES) }
}

type Repaso = NonNullable<BtDatos['repaso']> & { pesos: Record<string, ReturnType<typeof pesoDelTexto> & { titulo?: string }> }

const claveDe = recordar((contenido: string): string => huella(contenido).slice(0, 8))

/** El repaso más reciente que hay ahora en el buzón; null si no hay ninguno que se pueda leer. */
export async function repasoVigente(fs: Lector, ahora: number, avisos: string[] = []) {
  const orden = (nombre: string) => {
    const m = REPASO.exec(nombre)
    return `${m?.[1] ?? ''}-${(m?.[2] ?? '0').padStart(6, '0')}`
  }
  const candidatos = ((await listar(fs, 'buzon\\_revision')) ?? []).filter(f => f.kind === 'file' && REPASO.test(f.name)).map(f => f.name)
  // Con una fecha que todavía no llega, un repaso taparía a todos los que vengan después.
  const deHoy = candidatos.filter(nombre => {
    const dias = diasDesde(nombre.slice(0, 10), ahora)
    if (dias !== null && dias >= 0) return true
    avisos.push(`No uso el repaso ${limpiar(nombre, 40)}: su fecha no puede ser.`)
    return false
  })
  const archivo = deHoy.sort((a, b) => menor(orden(b), orden(a)))[0]
  if (archivo === undefined) return null
  // Claude deja uno por día y quita el suyo anterior: si hay dos del mismo, alguien más escribió ahí.
  const otros = deHoy.filter(nombre => nombre !== archivo && nombre.slice(0, 10) === archivo.slice(0, 10)).length
  const contenido = await leer(fs, `buzon\\_revision\\${archivo}`)
  if (contenido === null) {
    avisos.push(`No pude leer buzon\\_revision\\${archivo}.`)
    return null
  }
  return { archivo, clave: claveDe(contenido), otros, contenido }
}

/** Las entradas que se entienden, en el orden en que Claude las escribió, con lo que pesa cada una; null si no se entiende el archivo. */
const leidasDe = recordar((contenido: string) => {
  const entradas = entradasRepaso(contenido)

  return entradas === null
    ? null
    : Object.entries(entradas).flatMap(([id, v]) => {
        const e = entradaRepaso(v)

        return e === null ? [] : [{ id, nota: e.nota, peso: { ...pesoDelTexto(e.exacto, e.nombres), ...(e.titulo === '' ? {} : { titulo: e.titulo }) } }]
      })
})

/** El repaso vigente, solo con lo que sigue en el buzón y en el orden en que Claude lo escribió. */
async function leerRepaso(fs: Lector, buzon: BtEntrada[], avisos: string[], ahora: number): Promise<Repaso | null> {
  const vigente = await repasoVigente(fs, ahora, avisos)
  if (vigente === null) return null
  const { contenido, ...repaso } = vigente
  const todas = leidasDe(contenido)
  if (todas === null) {
    avisos.push(`No entiendo el repaso ${repaso.archivo}.`)
    return null
  }
  const estan = new Set(buzon.map(e => e.id))
  const leidas = todas.filter(e => estan.has(e.id))
  return {
    ...repaso,
    notas: Object.fromEntries(leidas.map(e => [e.id, e.nota])),
    pesos: Object.fromEntries(leidas.map(e => [e.id, e.peso])),
  }
}

// ---------- Biblioteca ----------
/** Lo que dice de sí una skill de la biblioteca; null si le falta su SKILL.md o si su nombre o su bt.json no cumplen. */
export async function leerSkill(fs: Lector, nombre: string): Promise<Omit<BtSkill, 'usos'> | null> {
  if (!nombreSkillValido(nombre)) return null
  const [ficha, suya] = [`biblioteca\\${nombre}\\bt.json`, `biblioteca\\${nombre}\\SKILL.md`]
  const [contenido, esta] = await Promise.all([leer(fs, ficha), hay(fs, suya)])
  if (!esta) return null
  if (contenido !== null) return skillDe(nombre, contenido)
  // Sin bt.json basta con su SKILL.md; uno que está y no se deja leer, no cumple.
  const md = (await hay(fs, ficha)) ? null : await leer(fs, suya)

  return md === null ? null : skillSinFicha(nombre, md)
}

/** Las que cumplen, por nombre; al final la que enseña a guardar otras. null si la biblioteca no está o no se deja ver. */
export async function leerSkills(fs: Lector, avisos: string[] = []): Promise<Omit<BtSkill, 'usos'>[] | null> {
  const carpetas = await listar(fs, 'biblioteca')
  if (carpetas === null) return null
  const nombres = carpetas.filter(f => f.kind === 'dir').map(f => f.name).sort(menor)
  if (nombres.length > MAX_SKILLS) avisos.push(`La biblioteca tiene ${nombres.length} skills: uso las primeras ${MAX_SKILLS}.`)
  const vistas = await porTandas(nombres.slice(0, MAX_SKILLS), async nombre => ({ nombre, skill: await leerSkill(fs, nombre) }))
  const buenas = vistas.flatMap(({ nombre, skill }) => {
    if (skill === null) avisos.push(`No uso la skill ${limpiar(nombre, 40)}: le falta su SKILL.md, o su nombre o su bt.json no cumplen.`)

    return skill ?? []
  })

  return buenas.sort((a, b) => Number(a.nombre === DESTILAR) - Number(b.nombre === DESTILAR))
}

/** Las skills con sus usos, del más nuevo al más viejo. */
async function leerBiblioteca(fs: Lector, avisos: string[]): Promise<BtSkill[]> {
  // Sin biblioteca todavía no hay skills: no es un aviso.
  const [skills, archivos] = await Promise.all([leerSkills(fs, avisos), listar(fs, 'metricas\\skills')])
  const recientes = (archivos ?? [])
    .filter(f => f.kind === 'file' && esUso(f.name))
    .map(f => f.name)
    .sort((a, b) => menor(b, a))
    .slice(0, MAX_USOS)
  const usos = await porTandas(recientes, async archivo => usoDe(archivo, (await leer(fs, `metricas\\skills\\${archivo}`)) ?? ''))
  const rotos = usos.filter(u => u === null).length
  if (rotos > 0) avisos.push(`No entiendo ${rotos === 1 ? 'un archivo' : `${rotos} archivos`} de metricas\\skills.`)

  return (skills ?? []).map(s => ({
    ...s,
    usos: s.nombre === DESTILAR ? [] : usos.flatMap(u => (u?.skill === s.nombre ? [{ archivo: u.archivo, fecha: u.fecha, version: u.version, proyecto: u.proyecto, como: u.como }] : [])),
  }))
}

// ---------- Las tres lecturas ----------
export async function leerBase(fs: Lector, ahora: number): Promise<BtDatos> {
  const d: BtDatos = {
    avisos: [],
    version: null,
    gasto: null,
    rotos: [],
    registro: [],
    experimentos: [],
    buzon: [],
    enBuzon: null,
    curacion: [],
    candado: 'falta',
    soluciones: null,
    repaso: null,
    biblioteca: [],
  }
  const rels = [
    'BRIEFING.md',
    'metricas\\tareas.jsonl',
    'registro\\proyectos.md',
    'EXPERIMENTOS.md',
    'soluciones\\CATALOGO.md',
  ]
  const avisosBuzon: string[] = []
  const avisosBiblioteca: string[] = []
  const [textos, { propuestas: buzon, ids }, curacion, biblioteca, candado, resumen] = await Promise.all([
    Promise.all(rels.map(rel => leer(fs, rel))),
    leerBuzon(fs, avisosBuzon),
    leerCuracion(fs, avisosBuzon, ahora),
    leerBiblioteca(fs, avisosBiblioteca),
    mirarCandado(fs),
    leer(fs, 'herramientas\\resumen.js'),
  ])
  // Los avisos se anotan en orden fijo, no según qué lectura acabó antes.
  rels.forEach((rel, i) => {
    if (textos[i] === null) d.avisos.push(`No pude leer ${rel}.`)
  })
  d.avisos.push(...avisosBuzon, ...avisosBiblioteca)
  d.enBuzon = ids
  d.curacion = curacion
  d.biblioteca = biblioteca
  d.candado = candado

  const [briefing, tareas, registro, experimentos, catalogo] = textos
  let version = /Versi[oó]n\s+(\d[\w.]*)/i.exec(briefing ?? '')?.[1]
  if (version === undefined) {
    const cambios = await leer(fs, 'CAMBIOS.md')
    if (cambios === null) d.avisos.push('No pude leer CAMBIOS.md.')
    else version = /^## .*?Versi[oó]n\s+(\d[\w.]*)/im.exec(cambios)?.[1]
  }
  d.version = limpiar(version?.replace(/\.+$/, ''), 20) || null

  if (typeof tareas === 'string') {
    const pesos = susPesos(resumen ?? '')
    if (pesos === PESOS && dicePesos(resumen ?? '')) d.avisos.push('No entiendo los pesos de herramientas\\resumen.js: el gasto usa los de fábrica.')
    const { renglones, rotos } = leerTareas(tareas, pesos)
    d.gasto = gastoPorRango(renglones, ahora, pesos)
    d.rotos = rotos
  }
  if (typeof registro === 'string') d.registro = registroDe(registro)
  if (typeof experimentos === 'string') d.experimentos = experimentosDe(experimentos)
  if (typeof catalogo === 'string') d.soluciones = cuantasSoluciones(catalogo)

  const repaso = await leerRepaso(fs, buzon, d.avisos, ahora)
  if (repaso !== null) d.repaso = { archivo: repaso.archivo, clave: repaso.clave, otros: repaso.otros, notas: repaso.notas }
  d.buzon = ordenar(
    buzon.map(e => ({
      ...e,
      proyecto: proyectoDe(e.id, e.proyecto, d.registro),
      ...(repaso !== null && Object.hasOwn(repaso.pesos, e.id) ? repaso.pesos[e.id]! : { grupo: 'nueva' as const, aparte: null, va: [] }),
    })),
    Object.keys(repaso?.notas ?? {}),
  )
  return d
}

/** La propuesta completa; null si el id no sirve o el archivo ya no está. */
export async function leerLectura(fs: Lector, id: string, archivoRepaso: string | null): Promise<BtLectura | null> {
  if (!idValido(id)) return null
  const contenido = await leer(fs, `buzon\\${id.replace('/', '\\')}.md`)
  if (contenido === null) return null

  let repaso: ReturnType<typeof entradaRepaso> = null
  // El nombre del repaso también acaba en una ruta: solo vale con su forma.
  if (archivoRepaso !== null && REPASO.test(archivoRepaso)) {
    const entradas = entradasRepaso((await leer(fs, `buzon\\_revision\\${archivoRepaso}`)) ?? '')
    if (entradas !== null && Object.hasOwn(entradas, id)) repaso = entradaRepaso(entradas[id])
  }
  const suya = partirEntrada(contenido)
  const original = limpiar(textoPlano(suya.titulo), 160)
  return {
    id,
    secciones: [
      // Quien no siguió la plantilla pudo decirlo todo aquí.
      ...(suya.inicio === '' ? [] : [{ titulo: 'Al principio', texto: suya.inicio }]),
      ...suya.secciones,
      ...(repaso === null || repaso.titulo === '' || original === '' ? [] : [{ titulo: 'El título que traía', texto: original }]),
    ],
    exacto: repaso?.exacto ?? null,
    aviso: repaso?.aviso ?? null,
    huella: repaso?.nota.huella ?? null,
    nombres: repaso?.nombres ?? [],
    masNombres: repaso?.masNombres ?? 0,
    vieja: false,
  }
}

// ---------- Lo que se sabe ----------
/** El catálogo nace con una solución de muestra: no es algo que se sepa. */
const DE_MUESTRA = /^\(Ejemplo inventado\)/i

const enTabla = (catalogo: string): [id: string, sintoma: string][] =>
  filasTabla(catalogo).flatMap(([id = '', sintoma = '']): [string, string][] => (ID_SOLUCION.test(id) ? [[id, sintoma]] : []))

/** El encabezado de una solución: `S-1 · Título`, o con guion o dos puntos, que es como sale sin mirar la plantilla. */
const DE_SOLUCION = /^([A-Za-z]{1,6}-\d{1,4})\s*[·:–—-]\s*(.+)$/

/** Las del catálogo, escritas como sección (`## S-1 · …`) o como párrafo (`**S-1 · …**`, que acaba en la línea en blanco). */
function soluciones(catalogo: string): BtArticulo[] {
  const sintomas = new Map(enTabla(catalogo))
  const entera = (id: string, titulo: string, texto: string): BtArticulo[] =>
    ID_SOLUCION.test(id) && !DE_MUESTRA.test(titulo)
      ? [{ id, clase: 'solucion', titulo: limpiar(sintomas.get(id) || titulo, 160), fuente: `Catálogo, ${id}`, texto }]
      : []
  const parrafos = catalogo
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .split(/\n[ \t]*\n/)
    .flatMap(parrafo => {
      const [, id = '', titulo = ''] = /^\s*\*\*(\S+) · ([\s\S]*?)\*\*/.exec(parrafo) ?? []
      return entera(id, titulo, limpiarMarkdown(parrafo, 12000))
    })
  const suyas = partirEntrada(catalogo.replace(/^###(?= +[A-Za-z]{1,6}-\d)/gm, '##')).secciones.flatMap(s => {
    const [, id = '', titulo = ''] = DE_SOLUCION.exec(s.titulo) ?? []
    return entera(id, titulo, s.texto)
  })
  return [...parrafos, ...suyas]
}

/** Cuentan las de la tabla y las que solo están abajo. */
const cuantasSoluciones = (catalogo: string): number =>
  new Set([...enTabla(catalogo).flatMap(([id, sintoma]) => (DE_MUESTRA.test(sintoma) ? [] : [id])), ...soluciones(catalogo).map(s => s.id)]).size

/** Un Markdown entero como un solo artículo: su `# título` y lo demás. */
function entero(contenido: string, id: string, clase: BtClase, archivo: string): BtArticulo {
  const titulo = partirEntrada(contenido).titulo || limpiar(archivo, 160)
  const cuerpo = contenido.replace(/^\uFEFF/, '').replace(/^# .*$/m, '')
  return { id, clase, titulo, fuente: titulo, texto: limpiarMarkdown(cuerpo, 12000) }
}

function secciones(contenido: string, clase: BtClase, archivo: string): BtArticulo[] {
  const e = partirEntrada(contenido)
  if (e.secciones.length === 0) return [entero(contenido, `${clase}:${archivo}:1`, clase, archivo)]
  return e.secciones.map((s, i) => ({
    id: `${clase}:${archivo}:${i + 1}`,
    clase,
    titulo: s.titulo,
    fuente: e.titulo || limpiar(archivo, 160),
    texto: s.texto,
  }))
}

/** Las preferencias confirmadas: cada sección nace diciendo que está vacía, con una muestra de cómo se escribe un renglón. */
const confirmadas = (contenido: string): BtArticulo[] =>
  secciones(contenido, 'preferencia', 'preferencias').flatMap(a => {
    const texto = a.texto
      .replace(/^\(Todavía sin preferencias confirmadas\.\)$/m, '')
      .replace(/^Formato de cada renglón:\s+- \*\*Qué prefiere, en una frase\.\*\*.*$/m, '')
      .trim()
    return texto === '' ? [] : [{ ...a, texto }]
  })

/** Los Markdown de una carpeta, por nombre, sin el que explica para qué es la carpeta; lo que no se lee se salta. */
async function carpeta(fs: Lector, rel: string): Promise<{ archivo: string; contenido: string }[]> {
  const nombres = ((await listar(fs, rel)) ?? [])
    .filter(f => f.kind === 'file' && /\.md$/i.test(f.name) && f.name.toLowerCase() !== 'leeme.md')
    .map(f => f.name)
    .sort(menor)
  const textos = await Promise.all(nombres.map(n => leer(fs, `${rel}\\${n}`)))
  return nombres.flatMap((n, i) => {
    const contenido = textos[i]
    return typeof contenido === 'string' ? [{ archivo: n.replace(/\.md$/i, ''), contenido }] : []
  })
}

export async function leerSaber(fs: Lector): Promise<BtArticulo[]> {
  const [leidas, catalogo, reglas, lecciones, preferencias, fichas, encargos] = await Promise.all([
    leerSkills(fs),
    leer(fs, 'soluciones\\CATALOGO.md'),
    carpeta(fs, 'reglas'),
    carpeta(fs, 'lecciones'),
    leer(fs, 'piloto\\preferencias.md'),
    carpeta(fs, 'fichas'),
    carpeta(fs, 'encargos'),
  ])
  const skills = leidas ?? []
  const cuerpos = await porTandas(skills, s => leer(fs, `biblioteca\\${s.nombre}\\SKILL.md`))
  const porSecciones = (archivos: typeof reglas, clase: BtClase) =>
    archivos.flatMap(a => secciones(a.contenido, clase, a.archivo))
  return [
    ...skills.map((s, i) => articuloDeSkill(s, cuerpos[i] ?? '')),
    ...soluciones(catalogo ?? ''),
    ...porSecciones(reglas, 'regla'),
    ...porSecciones(lecciones, 'leccion'),
    ...confirmadas(preferencias ?? ''),
    ...porSecciones(fichas, 'ficha'),
    ...encargos.map(a => entero(a.contenido, `encargo:${a.archivo}`, 'encargo', a.archivo)),
  ]
}
