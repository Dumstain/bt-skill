// Lógica pura del panel: rutas protegidas, cálculo de métricas, formatos, comandos del candado y tablas.
import type { BtBase, BtCalculo, BtConteo } from '../types'

// ---------- Rutas protegidas ----------
/** Dentro de la base, estas carpetas son libres para los agentes. */
const LIBRES: readonly string[] = ['buzon', 'metricas', 'registro']

/** Lo que cambia de una persona a otra: su carpeta, dónde quedó instalado el panel y su base. */
export type Entorno = { home: string; panel: string; base: BtBase }
export type Veredicto = 'libre' | 'protegida' | 'dudosa'

/** Una ruta ya entendida: su unidad («c:»), o «//servidor» si es de red, y sus tramos como los escribieron. */
export type Lugar = { unidad: string; tramos: string[] }
type Arbol = Lugar & { libres: readonly string[] }

/**
 * A dónde lleva una ruta, sin mirar el disco. `libre`: no se sabe, o es de Linux; fuera de la base, ante la duda pasa. `dudosa`: una
 * forma de dispositivo que no dice a dónde va.
 */
export function situar(ruta: string, cwd: string | undefined, home: string): Lugar | 'libre' | 'dudosa' {
  let r = ruta.trim().replace(/\\/g, '/')
  if (r === '~' || r.startsWith('~/')) r = `${home.replace(/\\/g, '/')}${r.slice(1)}`
  const prefijo = /^(?:\/\/[?.]|\/\?\?)\/+/.exec(r)
  if (prefijo !== null) {
    r = r.slice(prefijo[0].length)
    if (/^unc\//i.test(r)) r = `/${r.slice(3)}`
    else if (!/^[a-z]:/i.test(r)) return 'dudosa'
  }
  // Los discos de Windows, como se ven desde WSL.
  const wsl = /^\/\/(?:wsl\.localhost|wsl\$)\/+[^/]+(.*)$/i.exec(r)
  if (wsl !== null) {
    const disco = /^\/+mnt\/+([a-z])(\/.*|)$/i.exec(wsl[1] ?? '')
    if (disco === null) return 'libre'
    r = `${disco[1]}:/${disco[2]}`
  }
  // Un disco de este equipo, por la red o al estilo de Git Bash.
  r = r.replace(/^\/\/(?:localhost|127\.[\d.]+)\/+([a-z])\$(?=\/|$)/i, '$1:/').replace(/^\/(?:cygdrive\/)?([a-z])(?=\/|$)/i, '$1:/')
  if (r === '') return 'libre'

  const [, letra, resto = ''] = /^([a-z]):(.*)$/i.exec(r) ?? []
  if (letra !== undefined && resto.startsWith('/')) return { unidad: `${letra.toLowerCase()}:`, tramos: andar([], resto) }
  if (r.startsWith('//')) {
    const [servidor, ...tramos] = andar([], r)

    return servidor === undefined ? 'libre' : { unidad: `//${servidor.toLowerCase()}`, tramos }
  }
  const aqui = cwd === undefined ? 'libre' : situar(cwd, undefined, home)
  if (letra !== undefined) {
    const unidad = `${letra.toLowerCase()}:`

    return { unidad, tramos: andar(typeof aqui !== 'string' && aqui.unidad === unidad ? aqui.tramos : [], resto) }
  }
  if (typeof aqui === 'string') return 'libre'
  // En la red, la raíz es la carpeta compartida.
  const raiz = aqui.unidad.startsWith('//') ? aqui.tramos.slice(0, 1) : []

  return { unidad: aqui.unidad, tramos: andar(r.startsWith('/') ? raiz : aqui.tramos, r) }
}

/** Sigue un camino desde una carpeta, con sus «.» y sus «..». */
const andar = (desde: string[], camino: string): string[] => {
  const tramos = [...desde]
  for (const t of camino.split('/')) {
    if (t === '..') tramos.pop()
    else if (t !== '' && t !== '.') tramos.push(t)
  }

  return tramos
}

/** Flujos (`:`), comodines y puntos o espacios al final: Windows puede leer ahí otro nombre. */
const RARO = /[:<>"|?*\u0000-\u001f]|[. ]$/
/** El nombre que Windows leería en uno así, para compararlo. */
const limpio = (tramo: string): string => {
  const t = tramo.toLowerCase()

  return t.replace(/:.*$/s, '').replace(/[. ]+$/, '') || t
}

/** Un nombre que Windows no acorta: hasta 8 letras, y un punto con hasta 3 más. */
const CABE = /^[\w!#$%&'()@^`{}~-]{1,8}(?:\.[\w!#$%&'()@^`{}~-]{1,3})?$/
/**
 * ¿Podría ser `corto` (`MIATLA~1`) el nombre corto que Windows le da a `largo`? Se queda con las primeras letras, sin puntos ni
 * espacios; cuando ya hay varios iguales, con dos y cuatro dígitos de una huella. Un acento o un signo pueden cambiar: valen por
 * cualquier letra.
 */
const podriaSer = (corto: string, largo: string): boolean => {
  const inicio = /^([^.~]{1,6})~\d{1,6}(?:\.[^.]{0,3})?$/.exec(corto)?.[1]
  if (inicio === undefined || CABE.test(largo)) return false
  const letras = largo.replace(/[ .]/g, '')
  const distinta = [...inicio].findIndex((x, i) => i >= letras.length || (/\w/.test(letras[i]!) && letras[i] !== x))

  return distinta < 0 || (distinta >= inicio.length - 4 && /^.{1,2}[0-9a-f]{4}$/.test(inicio))
}

/** Lo que es una ruta frente a una carpeta protegida de su misma unidad. */
const frente = (tramos: string[], arbol: Omit<Arbol, 'unidad'>): Veredicto => {
  const largo = arbol.tramos.length
  if (tramos.length < largo || !arbol.tramos.every((x, i) => limpio(tramos[i]!) === x || podriaSer(limpio(tramos[i]!), x))) return 'libre'
  if (tramos.some(t => RARO.test(t))) return 'dudosa'
  if (arbol.libres.includes(tramos[largo]?.toLowerCase() ?? '')) return 'libre'

  return arbol.tramos.every((x, i) => limpio(tramos[i]!) === x) ? 'protegida' : 'dudosa'
}

/**
 * Lo que es una ruta de red frente a una carpeta protegida de este equipo. No se puede comprobar: se niega si termina como ella, desde
 * la carpeta compartida o, si se comparte el disco entero, desde la que le sigue. Hacen falta dos tramos iguales: una carpeta de otro
 * servidor que solo se llame como la base puede ser de cualquiera. En este equipo, a la base le basta con uno.
 */
const enRed = ({ unidad, tramos }: Lugar, arbol: Arbol): Veredicto[] => {
  const minimo = arbol.libres.length > 0 && /^\/\/(?:localhost|127\.[\d.]+)$/.test(unidad) ? 1 : 2
  const entera = [arbol.unidad.replace(':', '$'), ...arbol.tramos]
  const finales = entera.map((_, i) => entera.slice(i)).filter(final => final.length >= minimo)
  const desde = (salta: number, cuales: string[][]) =>
    cuales.map(final => (frente(tramos.slice(salta), { tramos: final, libres: arbol.libres }) === 'libre' ? 'libre' : 'dudosa'))

  return [...desde(0, finales), ...desde(1, minimo === 1 ? finales : finales.filter(final => final.length === arbol.tramos.length))]
}

/** Lo protegido: la base menos sus carpetas libres, su skill, la que la configura (dice dónde está la base) y el panel. Nada más. */
const arbolesDe = ({ home, panel, base }: Entorno): Arbol[] => {
  const skills = `${home}\\.claude\\skills`
  const rutas = [base.raiz, base.raizReal, `${skills}\\${base.slug}`, `${skills}\\bt`, panel]

  return rutas.flatMap((ruta, i) => {
    const lugar = situar(ruta, undefined, home)

    return typeof lugar === 'string' ? [] : [{ unidad: lugar.unidad, tramos: lugar.tramos.map(limpio), libres: i < 2 ? LIBRES : [] }]
  })
}

/** ¿Es libre, es de lo protegido o podría serlo? Solo por su texto: los enlaces los sigue quien llama. */
export function evaluarRuta(ruta: string, cwd: string | undefined, entorno: Entorno): Veredicto {
  const lugar = situar(ruta, cwd, entorno.home)
  if (typeof lugar === 'string') return lugar
  const salen = arbolesDe(entorno).flatMap(arbol =>
    arbol.unidad === lugar.unidad ? frente(lugar.tramos, arbol) : lugar.unidad.startsWith('//') ? enRed(lugar, arbol) : [],
  )

  return (['protegida', 'dudosa'] as const).find(v => salen.includes(v)) ?? 'libre'
}

/** Lo que lee el agente al que se le niega una escritura. */
export const negativa = ({ nombre, raiz }: BtBase, porque: Exclude<Veredicto, 'libre'>): string =>
  porque === 'protegida'
    ? `Esa ruta es de «${nombre}», la base de conocimiento del piloto, o de lo que la cuida: su skill, la skill bt o este panel. Ahí los agentes no escriben. Deja tu propuesta en ${raiz}\\buzon, con su PLANTILLA.md. Solo el piloto puede abrir la llave, desde /panel.`
    : `Esa ruta podría ser de «${nombre}», la base de conocimiento del piloto, o de lo que la cuida: su skill, la skill bt o este panel. Ahí los agentes no escriben, y por cómo está escrita no lo pude comprobar. Usa la ruta completa normal, por ejemplo C:\\carpeta\\archivo.`

export const abierta = (hasta: number | null, ahora: number): boolean => hasta !== null && ahora < hasta

// ---------- Texto que viene de archivos ----------
/** Quita controles y marcas de dirección, junta espacios y recorta por puntos de código. */
export function limpiar(s: unknown, max: number): string {
  const t = String(s ?? '')
    .replace(/[\t\n\r]/g, ' ')
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  const puntos = Array.from(t)
  return puntos.length <= max ? t : `${puntos.slice(0, max - 1).join('').trimEnd()}…`
}

export const objeto = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null

/** Lo que dice un JSON; undefined si no lo es. */
export const json = (s: string): unknown => {
  try {
    return JSON.parse(s.replace(/^\uFEFF/, ''))
  } catch {
    return undefined
  }
}

// ---------- Cálculo ----------
export type Pesos = Readonly<Record<string, number>>
export const PESOS: Pesos = { haiku: 1, sonnet: 20, opus: 40, fable: 80 }
export const FRACCION: Record<string, number> = { si: 0, parcial: 0.5, no: 1 }
const peso1 = (modelo: string, pesos: Pesos = PESOS): number => (Object.hasOwn(pesos, modelo) ? (pesos[modelo] ?? 0) : 0)
const fraccion1 = (valio: string | null): number =>
  valio !== null && Object.hasOwn(FRACCION, valio) ? (FRACCION[valio] ?? 0) : 0

/** Si ese archivo dice sus pesos, se entiendan o no. */
export const dicePesos = (resumen: string): boolean => /^[ \t]*(?:const|let|var)\s+PESOS\b/m.test(resumen)

/** Los pesos de su `herramientas\resumen.js`, donde cada quien puede cambiarlos y agregar modelos; si no se entienden, los de siempre. */
export const pesosDe = (resumen: string): Pesos => {
  const inicio = /^[ \t]*(?:const|let|var)\s+PESOS\s*=\s*\{/m.exec(resumen)
  // Los comentarios se quitan antes de buscar dónde acaba: uno puede traer su propia llave.
  const sigue = inicio === null ? '' : resumen.slice(inicio.index + inicio[0].length).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
  const partes = sigue.slice(0, Math.max(0, sigue.indexOf('}'))).split(',').map(x => x.trim()).filter(x => x !== '')
  const suyos = partes.flatMap((x): [string, number][] => {
    const [, , entreComillas, suelto, peso] = /^(?:(['"])([^'"]{1,60})\1|([\w$]{1,60}))\s*:\s*(\d{1,9}(?:\.\d{1,9})?)$/.exec(x) ?? []
    const modelo = entreComillas ?? suelto

    return modelo === undefined ? [] : [[modelo.toLowerCase(), Number(peso)]]
  })

  return suyos.length === 0 || suyos.length < partes.length ? PESOS : Object.fromEntries(suyos)
}

export type Tarea = {
  proyecto: string
  /** Un renglón de retrabajo suma su gasto, pero no es una tarea nueva. */
  esRetrabajo: boolean
  modelo: string
  agentes: number
  tokens: number | null
  segundos: number
  resultado: string | null
  /** Rondas de retrabajo; null si el dato no sirve. Ausente cuenta 0. */
  rondas: number | null
  valio: string | null
}

const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)
const texto = (v: unknown): string | null => (typeof v === 'string' ? v.trim().toLowerCase() : null)
/** Hay filas que traen `valio` como verdadero o falso en vez de con su palabra. */
const valioDe = (v: unknown): string | null => (v === true ? 'si' : v === false ? 'no' : texto(v))
/** Un dato escrito de otra manera contaría como cero sin que nadie lo note: ese renglón no se entiende. `null` y vacío es que no se sabe. */
const seEntiende = ({ tokens, valio }: Record<string, unknown>): boolean =>
  ((tokens ?? null) === null || numero(tokens) !== null) && ((valio ?? '') === '' || Object.hasOwn(FRACCION, valioDe(valio) ?? ''))

/** Un JSON por renglón; los renglones que no sirven se cuentan y se saltan. */
export function parseTareas(contenido: string, pesos: Pesos = PESOS): { tareas: Tarea[]; invalidos: number } {
  const tareas: Tarea[] = []
  let invalidos = 0
  for (const linea of contenido.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (linea.trim() === '') continue
    let o: Record<string, unknown>
    try {
      const v: unknown = JSON.parse(linea)
      if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Error('no es objeto')
      o = v as Record<string, unknown>
    } catch {
      invalidos += 1
      continue
    }
    const proyecto = typeof o.proyecto === 'string' ? limpiar(o.proyecto, 80) : ''
    const modelo = texto(o.modelo)
    const tokens = numero(o.tokens)
    if (proyecto === '' || modelo === null || !Object.hasOwn(pesos, modelo) || !Number.isFinite((tokens ?? 0) * peso1(modelo, pesos)) || !seEntiende(o)) {
      invalidos += 1
      continue
    }
    const agentes = numero(o.agentes)
    const r = o.rondas_retrabajo
    tareas.push({
      proyecto,
      esRetrabajo: texto(o.tipo) === 'retrabajo',
      modelo,
      agentes: agentes !== null && Number.isInteger(agentes) && agentes >= 1 ? agentes : 1,
      tokens,
      segundos: numero(o.segundos) ?? 0,
      resultado: texto(o.resultado),
      rondas: r === undefined || r === null ? 0 : typeof r === 'number' && Number.isInteger(r) && r >= 0 ? r : null,
      valio: valioDe(o.valio),
    })
  }
  return { tareas, invalidos }
}

/** Sin resultado todavía no se sabe si salió a la primera. */
const seJuzga = (t: Tarea): boolean => t.resultado !== null && !t.esRetrabajo
/** Cuántas salieron bien a la primera, de las que ya se puede decir: las mismas cuentas que hace `resumen.js`. */
export const aLaPrimera = (ts: Tarea[]): Pick<BtCalculo, 'primera' | 'pctPrimera'> => {
  const juzgadas = ts.filter(seJuzga)
  const primera = juzgadas.filter(t => t.resultado === 'aceptado' && t.rondas === 0).length

  return { primera, pctPrimera: juzgadas.length === 0 ? null : (primera / juzgadas.length) * 100 }
}

const suma = (ts: Tarea[], f: (t: Tarea) => number) => ts.reduce((a, t) => a + f(t), 0)

export function calcular(ts: Tarea[], pesos: Pesos = PESOS): BtCalculo {
  const pesoDe = (t: Tarea) => (t.tokens ?? 0) * peso1(t.modelo, pesos)
  const peso = suma(ts, pesoDe)
  const desperdicioPeso = suma(ts, t => pesoDe(t) * fraccion1(t.valio))
  const porPeso = new Map<string, number>()
  for (const t of ts) porPeso.set(t.modelo, (porPeso.get(t.modelo) ?? 0) + pesoDe(t))
  const porModelo = [...porPeso].map(([modelo, p]) => ({ modelo, peso: p }))
  const caro = porModelo.reduce<string | null>((a, m) => (a === null || peso1(m.modelo, pesos) > peso1(a, pesos) ? m.modelo : a), null)
  const pesoCaro = porModelo.find(m => m.modelo === caro)?.peso ?? 0
  return {
    tareas: ts.length,
    agentes: suma(ts, t => t.agentes),
    tokens: suma(ts, t => t.tokens ?? 0),
    peso,
    minutos: suma(ts, t => t.segundos) / 60,
    ...aLaPrimera(ts),
    desperdicioPeso,
    pctDesperdicioPeso: peso === 0 ? 0 : (desperdicioPeso / peso) * 100,
    modeloCaro: caro,
    pctModeloCaro: peso === 0 ? 0 : (pesoCaro / peso) * 100,
    porModelo,
  }
}

export const contarAgente = (c: BtConteo, tieneModelo: boolean): BtConteo => ({
  agentes: c.agentes + 1,
  sin_modelo: c.sin_modelo + (tieneModelo ? 0 : 1),
})

// ---------- Formatos ----------
export const pct = (n: number, decimales = 0) => `${n.toFixed(decimales)} %`

/** 4600000 -> "4.6 M", 197000 -> "197 k"; redondea antes de elegir el sufijo (999999 -> "1.0 M"). */
export function abreviar(n: number): string {
  if (n >= 1e6 || Math.round(n / 1e3) >= 1000) return `${(n / 1e6).toFixed(1)} M`
  if (n >= 1e3) return `${Math.round(n / 1e3)} k`
  return String(Math.round(n))
}

export function horaLocal(ms: number): string {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Reparte `ancho` celdas entre los modelos por peso (mayor resto), de mayor a menor parte. */
export function barra(
  porModelo: { modelo: string; peso: number }[],
  ancho = 20,
): { modelo: string; celdas: number; pct: number }[] {
  const total = porModelo.reduce((a, m) => a + m.peso, 0)
  if (total === 0) return []
  const partes = porModelo
    .filter(m => m.peso > 0)
    .map(m => {
      const exacto = (m.peso / total) * ancho
      return { modelo: m.modelo, celdas: Math.floor(exacto), resto: exacto % 1, pct: (m.peso / total) * 100 }
    })
  let libres = ancho - partes.reduce((a, p) => a + p.celdas, 0)
  for (const p of [...partes].sort((a, b) => b.resto - a.resto)) {
    if (libres <= 0) break
    p.celdas += 1
    libres -= 1
  }
  return partes
    .sort((a, b) => b.pct - a.pct || peso1(b.modelo) - peso1(a.modelo))
    .map(({ modelo, celdas, pct: p }) => ({ modelo, celdas, pct: p }))
}

// ---------- Candado de Windows: comandos ----------
/** SHA-256 del `candado.ps1` que se publica con este panel, con saltos LF. */
export const CANDADO_CONOCIDO = '53a8877d9e82e0645f6938f2bc80a2562197b7f98b2b3c4313842f4ef694fca4'
/** El de la 1.0: solo enseña los primeros renglones de un archivo nuevo. */
export const CANDADO_ANTERIOR = 'cc8dd212f6056888d655588515f9a1ee13292ff0b8cb01a66519d87d94e0732b'

/** Solo letras, números, guion y guion bajo: el nombre acaba dentro de un comando que corre como administrador. */
export const nombreCuracionValido = (n: string): boolean => /^[A-Za-z0-9_-]{1,40}$/.test(n)

const guionDe = (base: BtBase): string => `${base.raiz}\\herramientas\\candado.ps1`
const origenDe = (base: BtBase, nombre: string): string | null =>
  nombreCuracionValido(nombre) ? `${base.raiz}\\buzon\\_curacion\\${nombre}` : null

/** powershell.exe por ruta absoluta fija: ni el PATH ni el entorno deciden qué ejecutable corre. */
export const POWERSHELL = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'

/** El comando completo para Win+R + Ctrl+Mayús+Enter; null si el nombre de la carpeta no es válido. */
export function comandoWinR(base: BtBase, accion: 'Cerrar' | 'Abrir' | 'Aplicar', nombre?: string): string | null {
  const comando = `${POWERSHELL} -NoProfile -ExecutionPolicy Bypass -File "${guionDe(base)}" -Accion ${accion}`
  if (accion !== 'Aplicar') return comando
  const origen = nombre === undefined ? null : origenDe(base, nombre)
  return origen === null ? null : `${comando} -Origen "${origen}"`
}

/** Win+R corta lo que pasa de 259 letras y cambia un `%NOMBRE%` por su valor: cualquiera de las dos correría otra cosa. */
export const cabeEnWinR = (comando: string): boolean => comando.length <= 259 && !/%[^%]+%/.test(comando)

export const argvEstado = (base: BtBase): string[] => [
  POWERSHELL, '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', guionDe(base), '-Accion', 'Estado',
]

/** Un texto entre comillas simples de PowerShell, que también toma por comilla las tipográficas: todas van dobles. */
const literal = (s: string): string => `'${s.replace(/['‘’‚‛]/g, '$&$&')}'`

/**
 * Lo que corre ya como administrador. Entre que el panel mira el candado y el piloto da el permiso pueden pasar minutos, y otro programa
 * de su cuenta podría cambiar el archivo: aquí se lee una sola vez, se comprueba su huella y se corre eso mismo que se leyó, no lo que
 * haya en el disco. Sin comillas dobles, que no pasarían por `Start-Process`.
 */
const comprobarYAplicar = (base: BtBase, origen: string): string =>
  [
    `$btTexto=[IO.File]::ReadAllText(${literal(guionDe(base))}) -replace '\\r\\n',[char]10`,
    "$btHuella=[BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($btTexto))) -replace '-'",
    `if($btHuella -ne '${CANDADO_CONOCIDO}'){[Console]::WriteLine('El candado de tu base cambio, o no se pudo leer. No se hizo nada. Enter para cerrar');[void][Console]::ReadLine();exit 9}`,
    `& ([scriptblock]::Create($btTexto)) -Accion Aplicar -Raiz ${literal(base.raiz)} -Origen ${literal(origen)}`,
  ].join(';')

/**
 * Lanza la elevación (Windows pide permiso); null si el nombre no es válido. `Start-Process` une los argumentos con espacios sin
 * ponerles comillas: por eso cada uno lleva además las suyas, dobles, que Windows no deja en una ruta.
 */
export function argvAplicar(base: BtBase, nombre: string): string[] | null {
  const origen = origenDe(base, nombre)
  if (origen === null) return null
  const lista = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', comprobarYAplicar(base, origen)]
  const argumentos = lista.map(a => literal(`"${a}"`)).join(',')

  return [POWERSHELL, '-NoProfile', '-Command', `Start-Process -FilePath ${literal(POWERSHELL)} -Verb RunAs -ArgumentList ${argumentos}`]
}

// ---------- Tablas ----------
type Fila = { celdas: string[]; encabezado: boolean }

/** Los renglones de las tablas Markdown, ya partidos en celdas y sin la línea de guiones. El primero, si la lleva debajo, es el encabezado. */
export function renglonesTabla(contenido: string): Fila[] {
  const filas: Fila[] = []
  let primera: Fila | null = null
  let abre = true
  for (const linea of contenido.split(/\r?\n/)) {
    const l = linea.trim()
    if (!l.startsWith('|')) {
      primera = null
      abre = true
      continue
    }
    const celdas = l
      .replace(/\\\|/g, '\u0000')
      .replace(/^\||\|$/g, '')
      .split('|')
      .map(c => c.replace(/\u0000/g, '|').trim())
    const fila = celdas.every(c => /^:?-+:?$/.test(c)) ? null : { celdas, encabezado: false }
    if (fila !== null) filas.push(fila)
    else if (primera !== null) primera.encabezado = true
    primera = abre ? fila : null
    abre = false
  }
  return filas
}
export const filasTabla = (contenido: string): string[][] => renglonesTabla(contenido).map(x => x.celdas)
