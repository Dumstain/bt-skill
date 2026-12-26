// Funciones puras de texto: Markdown limpio, entradas del buzón, huella y búsqueda.
import { limpiar } from './logica.js'
import type { BtArticulo, BtBusqueda, BtClase } from '../types'

/** Como `limpiar`, pero conserva saltos de línea y tabuladores: el Markdown depende de ellos. */
export function limpiarMarkdown(s: unknown, max: number): string {
  const t = String(s ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    // Solo se quitan las líneas en blanco del principio: la sangría de la primera puede ser código.
    .replace(/^(?:[ \t]*\n)+/, '')
    .trimEnd()
  const puntos = Array.from(t)
  return puntos.length <= max ? t : `${puntos.slice(0, max - 1).join('').trimEnd()}…`
}

// Una IA lee estos caracteres y el piloto no los ve: con ellos se puede esconder una orden dentro de un texto normal.
const INVISIBLE =
  /[\p{Cf}\p{Co}\p{Cn}\p{Cs}\u034F\u115F\u1160\u17B4\u17B5\u180B-\u180F\u2028\u2029\u2800\u3164\uFE00-\uFE0F\uFFA0\u{16FE4}\u{1D159}\u{E0100}-\u{E01EF}]|(?![\n\t])\p{Cc}/u
/**
 * Lo que se ve, pero engaña: un signo que se dibuja encima de otro y no es un acento, o no va sobre una letra, o ya es el tercero; y
 * los signos y números de otros alfabetos, o de adorno. Con algunos al principio, la ventana del candado se salta el renglón entero.
 */
const ENGAÑOSO =
  /(?<!\p{L}\p{M}?)\p{M}|(?![\u0300-\u0333\u0339-\u036F])\p{M}|(?!\p{L})[\u02B0-\u02FF\u0370-\u0390\u03CA-\u1DFF\u{10000}-\u{1EFFF}\u{1FC00}-\u{10FFFF}]/u
/** Un emoji sí los usa para componerse: tonos de piel, familias y teclas numeradas. */
const EMOJI =
  /(?!\p{Cn})\p{Extended_Pictographic}\p{Emoji_Modifier}?\uFE0F?(?:\u200D(?!\p{Cn})\p{Extended_Pictographic}\p{Emoji_Modifier}?\uFE0F?)*|[0-9#*]\uFE0F\u20E3/gu

/** El texto trae caracteres que no se ven, o que engañan. */
export const traeInvisibles = (s: string): boolean => {
  const sin = s.replace(EMOJI, ' ')

  return INVISIBLE.test(sin) || ENGAÑOSO.test(sin)
}

/**
 * La primera palabra con letras de otro alfabeto, o null. Muchas son iguales a las nuestras y dicen otra cosa, y las que se escriben
 * de derecha a izquierda cambian el orden en que se lee un renglón. Una letra griega suelta, o ℹ, sí vale: es un símbolo.
 */
export const letraAjena = (s: string): string | null =>
  (s.replace(/\u2139\uFE0F/g, '\u2139 ').match(/[\p{L}\p{M}]+/gu) ?? []).find(p => /[^\P{L}A-Za-zªµº\u00C0-\u024F\u1E00-\u1EFF]/u.test(p) && !/^[\u0391-\u03C9\u2139]$/u.test(p)) ?? null

/** Lo mismo que se ve, sin nada más: para lo que el piloto escribe o pega. */
export const sinInvisibles = (s: string): string =>
  s
    .replace(/\r\n?/g, '\n')
    .split(new RegExp(`(${EMOJI.source})`, 'gu'))
    .map((parte, i) => (i % 2 === 1 ? parte : parte.replace(new RegExp(INVISIBLE.source, 'gu'), '')))
    .join('')

export type Trozo = { texto: string; estilo: 'llano' | 'fuerte' | 'cursiva' | 'codigo' }

// Una marca solo lo es si abre junto a la palabra y cierra junto a ella, como en una frase; la cursiva, además, si lleva un espacio o
// dos puntos dentro. Así un comodín (`*.md`, `**/x`, `*tmp*`) se ve entero. Unas comillas invertidas en blanco también se ven.
const ABRE = String.raw`(?<=^|[\s(«“"¿¡])`
const DENTRO = String.raw`(?=[\p{L}\p{N}¿¡«“"(])`
const CIERRA = String.raw`(?=$|\s|[.,;:)»”"?!…]+(?:\s|$))`
const MARCA = new RegExp(
  [
    '`[^`]*[^`\\s][^`]*`',
    String.raw`${ABRE}\*\*${DENTRO}[^*${'`'}]*[^*${'`'}\s\\/]\*\*${CIERRA}`,
    String.raw`${ABRE}\*${DENTRO}(?=[^*${'`'}]*[\s:])[^*${'`'}]*[^*${'`'}\s\\/]\*${CIERRA}`,
  ].join('|'),
  'u',
)

/**
 * Un renglón de Markdown en trozos con estilo. Solo entiende negrita, cursiva y comillas invertidas, y lo único que quita son
 * esas marcas: todo lo demás se ve tal cual. Por eso el texto que se aprueba se dibuja con esto y no con un lector de Markdown.
 */
export const trozos = (renglon: string): Trozo[] =>
  renglon
    .split(new RegExp(`(${MARCA.source})`, 'u'))
    .map((texto, i): Trozo => {
      if (i % 2 === 0) return { texto, estilo: 'llano' }
      if (texto.startsWith('`')) return { texto: texto.slice(1, -1), estilo: 'codigo' }

      return texto.startsWith('**') ? { texto: texto.slice(2, -2), estilo: 'fuerte' } : { texto: texto.slice(1, -1), estilo: 'cursiva' }
    })
    .filter(x => x.texto !== '')

/**
 * Cuánto hueco hay en el que se puede dejar algo fuera de la vista, sobre lo que se dibuja: los renglones de más tras tres seguidos
 * sin una letra ni un número, y los espacios de cada tira de más de veinte.
 */
export const huecos = (s: string): number => {
  let vacios = 0

  return s.split('\n').reduce((suma, renglon) => {
    const visto = trozos(renglon)
      .map(x => x.texto)
      .join('')
    vacios = /[\p{L}\p{N}]/u.test(visto) ? 0 : vacios + 1

    return suma + (vacios > 3 ? 1 : 0) + (visto.match(/[^\S\n]{21,}/g) ?? []).join('').length
  }, 0)
}
export const traeHuecos = (s: string): boolean => huecos(s) > 0

/** El mismo texto sin marcas, acentos ni diagonales disfrazadas, para buscar en él: lo que se lee igual queda igual. */
export const sinDisfraz = (s: string): string =>
  s
    .normalize('NFKD')
    .replace(/[\p{M}*`]/gu, '')
    .replace(/[\u2044\u2215\u2216\u2571\u2572\u27CB\u27CD\u29F5\u29F8\u29F9]/g, '\\')

export type Entrada = {
  titulo: string
  fecha: string
  proyecto: string
  tipo: string
  /** Lo que dice antes de su primera sección, sin el título ni la cabecera. */
  inicio: string
  secciones: { titulo: string; texto: string }[]
}

/** El `# título`, los renglones de cabecera y las secciones `## ` de un Markdown. */
export function partirEntrada(md: string): Entrada {
  let titulo: string | null = null
  const campos: Record<string, string> = {}
  const inicio: string[] = []
  const secciones: { titulo: string; lineas: string[] }[] = []
  // La cerca abierta: dentro de ella un «## » es código, no un encabezado.
  let cerca: string | null = null
  for (const linea of md.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
    const actual = secciones[secciones.length - 1]
    const marca = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(linea)
    if (cerca !== null) {
      // Cierra la misma marca, igual de larga o más, y sin nada detrás.
      if (marca !== null && marca[1]!.startsWith(cerca) && marca[2]!.trim() === '') cerca = null
    } else if (marca !== null) {
      cerca = marca[1]!
    } else {
      const seccion = /^## +(.*)$/.exec(linea)
      if (seccion !== null) {
        secciones.push({ titulo: seccion[1]!, lineas: [] })
        continue
      }
      // Título y campos solo valen en la cabecera: más abajo pueden ser ejemplos.
      if (actual === undefined) {
        const t = /^# +(.*)$/.exec(linea)
        if (t !== null && titulo === null) {
          titulo = t[1]!
          continue
        }
        const campo = /^- (Fecha|Proyecto|Quién propone|Tipo):(.*)$/.exec(linea)
        if (campo !== null && campos[campo[1]!] === undefined) {
          campos[campo[1]!] = campo[2]!
          continue
        }
      }
    }
    ;(actual?.lineas ?? inicio).push(linea)
  }
  return {
    titulo: limpiar(titulo, 160),
    fecha: limpiar(campos.Fecha, 60),
    proyecto: limpiar(campos.Proyecto, 60),
    tipo: limpiar(campos.Tipo, 60),
    inicio: limpiarMarkdown(inicio.join('\n'), 12000),
    secciones: secciones.map(s => ({ titulo: limpiar(s.titulo, 160), texto: limpiarMarkdown(s.lineas.join('\n'), 12000) })),
  }
}

// SHA-256 (FIPS 180-4), a mano porque el módulo no tiene la criptografía del navegador. No basta una suma corta:
// la huella decide qué texto entra a la base, y con una de 32 bits cualquiera fabrica dos textos con la misma.
// Va sin funciones ni listas dentro de las vueltas: el programa corre los complementos sin compilar, y así tarda la décima parte.
// prettier-ignore
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

export function sha256(texto: string): string {
  const bytes = new TextEncoder().encode(texto)
  // El mensaje, un bit encendido, ceros y el largo en bits: en bloques de 64 bytes.
  const datos = new Uint8Array(Math.ceil((bytes.length + 9) / 64) * 64)
  datos.set(bytes)
  datos[bytes.length] = 0x80
  const vista = new DataView(datos.buffer)
  vista.setUint32(datos.length - 8, Math.floor(bytes.length / 0x20000000))
  vista.setUint32(datos.length - 4, (bytes.length * 8) >>> 0)

  // prettier-ignore
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19])
  const w = new Int32Array(64)
  for (let inicio = 0; inicio < datos.length; inicio += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = vista.getInt32(inicio + i * 4)
    for (let i = 16; i < 64; i += 1) {
      const x = w[i - 15]!
      const y = w[i - 2]!
      w[i] =
        w[i - 16]! +
        (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) +
        w[i - 7]! +
        (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10))
    }
    let a = h[0]! | 0
    let b = h[1]! | 0
    let c = h[2]! | 0
    let d = h[3]! | 0
    let e = h[4]! | 0
    let f = h[5]! | 0
    let g = h[6]! | 0
    let z = h[7]! | 0
    for (let i = 0; i < 64; i += 1) {
      const uno = (z + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + (g ^ (e & (f ^ g))) + K[i]! + w[i]!) | 0
      const dos = (((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) | (c & (a | b)))
      z = g
      g = f
      f = e
      e = (d + uno) | 0
      d = c
      c = b
      b = a
      a = (uno + dos) | 0
    }
    h[0]! += a
    h[1]! += b
    h[2]! += c
    h[3]! += d
    h[4]! += e
    h[5]! += f
    h[6]! += g
    h[7]! += z
  }

  return Array.from(h, x => x.toString(16).padStart(8, '0')).join('')
}

/** Los 32 primeros dígitos del SHA-256: dice si el texto que el piloto vio es el mismo que entraría. */
export const huella = (texto: string): string => sha256(texto.replace(/\r\n?/g, '\n').trimEnd()).slice(0, 32)

// Lo que acaba en una ruta o en un mensaje del piloto. Solo letras de aquí: otros alfabetos traen signos que parecen un espacio
// o un punto, y con ellos un nombre de archivo podría decir otra cosa.
const LETRA = 'A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ_.-'
const ID = new RegExp(`^(?:[${LETRA}]{1,80}/)?[${LETRA}]{1,140}$`)
const NOMBRE = new RegExp(`^(?![_.-])[${LETRA}]{1,40}$`)

/** Unas letras y un número: `S-12`, `EJ-1`. */
export const ID_SOLUCION = /^[A-Za-z]{1,6}-\d{1,4}$/

/** Una carpeta como mucho y sin «..». */
export const idValido = (id: string): boolean => ID.test(id) && !id.includes('..')

/** Un nombre de proyecto que se puede citar. Sin espacios: con ellos cabría una frase escrita por otro. */
export const nombreValido = (nombre: string): boolean => NOMBRE.test(nombre)

export const sinAcentos = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

// ---------- Búsqueda ----------
const VACIAS = new Set(
  'de la el los las un una en que se no con por para del al me mi mis lo es su esta este esto muy mas todo cada vez cuando como hay tengo quiero puedo puede hace hacen sale salen solo sola lugar'.split(' '),
)
/** Se busca por lo que se ve, y eso es lo que cuentan las soluciones. */
const PUNTOS_CLASE: Partial<Record<BtClase, number>> = { skill: 3, solucion: 3, preferencia: 1 }
/** Si nada lo dice todo, se enseñan pocos: lo que solo se parece, a la larga estorba. */
const PARECIDOS = 5
const FRAGMENTO = 140

/**
 * Lo mismo dicho de otra manera, sin acentos: así se encuentra con las palabras de cada quien. Con `*`, el principio de la palabra;
 * sin él, la palabra o su plural: «cara» no es «carácter», ni «día» es «diagnóstico».
 */
const SINONIMOS = [
  'celular cel telefono tel movil iphone android',
  'simbol* acento* letra caracter* signo raro rara rota roto',
  'gasto gasta* consum* costo cuesta* caro cara acab*',
  'lado ancho* desbord* horizontal* recorr* muev* mover movio',
  'lento lenta lentitud tarda* tardo velocidad traba trabado trabada trabar',
  'vacio vacia nada blanco desaparec*',
  'boton* toca tocar clic* pulsa* apriet* apret*',
  'repit* repet* duplic* doble',
  'fecha hora dia',
  'cierr* cerr* cae caer cayo muere* murio apag*',
  'contrasena clave credencial* sesion*',
  'video grabacion* clip',
  'pantalla pagina vista interfaz',
].map(g => g.split(' '))

/** ¿Es esta palabra una de esas maneras de decirlo? */
const esComo = (palabra: string, manera: string): boolean =>
  manera.endsWith('*') ? palabra.startsWith(manera.slice(0, -1)) : [manera, `${manera}s`, `${manera}es`].includes(palabra)
/** La palabra del piloto: desde su raíz, para que valgan plurales y géneros; una corta tiene que ser ella misma. */
const suya = (palabra: string): string => (palabra.length >= 5 ? `${palabra.slice(0, -1)}*` : palabra)
/** Todas las maneras de decir una palabra: la suya y las de su grupo. */
const comoSeDiga = (palabra: string): string[] => [
  ...new Set([suya(palabra), ...SINONIMOS.filter(g => g.some(x => esComo(palabra, x))).flat()]),
]

const esta = (palabras: string[], maneras: string[]): boolean => palabras.some(p => maneras.some(x => esComo(p, x)))

/** Markdown a una sola línea sin marcas; lo que va entre comillas invertidas se deja tal cual. */
export function textoPlano(md: string): string {
  return md
    .replace(/^[ \t]*(?:```|~~~).*$/gm, ' ')
    .replace(/^[ \t]*\|?(?:[ \t]*:?-{3,}:?[ \t]*\|?)+[ \t]*$/gm, ' ')
    .replace(/^[ \t]*(?:#{1,6}[ \t]+|>[ \t]?|[-*+][ \t]+|\d+\.[ \t]+)/gm, '')
    .split(/(`[^`]*`)/)
    .map((parte, i) =>
      i % 2 === 1
        ? parte.slice(1, -1)
        : parte
            .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
            .replace(/\*\*|__|~~/g, '')
            .replace(/(?<![\p{L}\p{N}])([*_])(?![\s*_])([^*_]+?)(?<!\s)\1(?![\p{L}\p{N}])/gu, '$2')
            .replace(/\|/g, ' '),
    )
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Hasta 140 caracteres alrededor de la primera coincidencia, cortando solo entre palabras. */
function fragmentoDe(md: string, maneras: string[]): string {
  const palabras = textoPlano(md).split(' ')
  const largo = (i: number) => Array.from(palabras[i] ?? '').length
  const hallada = Math.max(
    0,
    palabras.findIndex(p => {
      const partes = sinAcentos(p).split(' ')
      return esta(partes, maneras)
    }),
  )
  // Dos caracteres se guardan para las «…».
  const tope = FRAGMENTO - 2
  let ini = hallada
  let fin = hallada + 1
  let total = largo(hallada)
  const cabe = (i: number, max: number) => total + 1 + largo(i) <= max
  const antes = Math.min(tope, total + 40)
  while (ini > 0 && cabe(ini - 1, antes)) total += 1 + largo(--ini)
  while (fin < palabras.length && cabe(fin, tope)) total += 1 + largo(fin++)
  while (ini > 0 && cabe(ini - 1, tope)) total += 1 + largo(--ini)
  const puntos = Array.from(palabras.slice(ini, fin).join(' '))
  const cortado = fin < palabras.length || puntos.length > tope
  return `${ini > 0 ? '…' : ''}${puntos.slice(0, tope).join('')}${cortado ? '…' : ''}`
}

/** Busca por palabras y sus sinónimos, sin acentos ni orden; si ningún artículo las tiene todas, vale con la mitad. */
export function buscarEn(articulos: BtArticulo[], consulta: string, max: number): BtBusqueda {
  const todas = [...new Set(sinAcentos(consulta).split(' ').filter(p => p !== ''))]
  const utiles = todas.filter(p => p.length > 2 && !VACIAS.has(p))
  const palabras = utiles.length > 0 ? utiles : todas
  const maneras = palabras.map(comoSeDiga)

  const vistos = articulos.map(a => {
    const titulo = sinAcentos(a.titulo).split(' ')
    const texto = sinAcentos(a.texto).split(' ')
    let cuantas = 0
    let puntos = PUNTOS_CLASE[a.clase] ?? 0
    palabras.forEach((palabra, i) => {
      const otras = maneras[i] ?? []
      const enTitulo = esta(titulo, otras)
      const enTexto = esta(texto, otras)
      // La palabra misma vale más que un sinónimo, y la primera que escribió un poco más que las siguientes.
      const peso = Math.max(0.5, 1 - i * 0.05)
      if (enTitulo) puntos += (esta(titulo, [suya(palabra)]) ? 6 : 4) * peso
      if (enTexto) puntos += (esta(texto, [suya(palabra)]) ? 1 : 0.5) * peso
      if (enTitulo || enTexto) cuantas += 1
    })
    return { a, cuantas, puntos }
  })

  const con = (minimo: number) => vistos.filter(v => v.cuantas >= minimo)
  let entran = palabras.length === 0 ? [] : con(palabras.length)
  const exacta = entran.length > 0
  if (!exacta && palabras.length > 0) entran = con(Math.ceil(palabras.length / 2))
  // `sort` es estable: a igualdad de puntos queda el orden original.
  entran.sort((x, y) => y.puntos - x.puntos)
  if (!exacta) entran = entran.slice(0, PARECIDOS)

  return {
    consulta: limpiar(consulta, 200),
    exacta,
    total: entran.length,
    hallazgos: entran.slice(0, max).map(({ a }) => ({
      id: a.id,
      clase: a.clase,
      titulo: a.titulo,
      fuente: a.fuente,
      fragmento: fragmentoDe(a.texto, maneras.flat()),
    })),
  }
}
