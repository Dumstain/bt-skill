// De dónde sale la base: qué se acepta de `bt.config.json` y qué falta en cada caso.
import { expect, test } from 'claude-code/testing'

import { CONFIG, HOME, RAIZ, configDe } from './pruebas.js'
import { baseDeConfig, buscarBase } from './sitio.js'
import type { Buscador } from './sitio.js'

const nombreDe = (nombre: unknown) => baseDeConfig(configDe({ nombre }), HOME)?.nombre
const raizDe = (ruta: unknown, home = HOME) => baseDeConfig(configDe({ ruta }), home)?.raiz

test('sitio: lo que escribe el setup se entiende tal cual', () => {
  expect(baseDeConfig(configDe(), HOME)).toEqual({ nombre: 'Atlas', slug: 'atlas', raiz: RAIZ })
  expect(baseDeConfig(`\uFEFF${configDe({ renombrada: '2026-12-02' })}\r\n`, HOME)?.raiz).toBe(RAIZ)
})

test('sitio: un nombre que se puede citar se usa; uno que no, deja el nombre corto', () => {
  for (const bien of ['Atlas', 'La Bitácora de Ana', "O'Higgins", 'Proyectos & más (2026)', 'Ñandú 100%', 'x'.repeat(60), 'Atlas 🚀']) {
    expect(nombreDe(bien)).toBe(bien)
  }
  expect(nombreDe('  Atlas  ')).toBe('Atlas')
  for (const mal of ['', '   ', 'x'.repeat(61), 'a\nb', 'a\tb', 'a"b', 'a“b', 'a«b', 'a»b', 'a`b', 'a\u202Eb', 'a\u200Bb', 7, null, undefined]) {
    expect(nombreDe(mal)).toBe('atlas')
  }
})

test('sitio: el nombre corto tiene que ser de los que da el setup', () => {
  const con = (slug: unknown) => baseDeConfig(configDe({ slug }), HOME)
  for (const bien of ['atlas', 'mi-base-2', 'x'.repeat(40)]) expect(con(bien)?.slug).toBe(bien)
  for (const mal of ['', 'bt', 'con', 'lpt1', 'Atlas', 'mi base', '-a', 'a-', 'a--b', 'x'.repeat(41), '..\\otra', 'a/b', null, 3]) expect(con(mal)).toBeNull()
})

test('sitio: la carpeta tiene que ser una donde el setup dejaría crear una base', () => {
  const buenas: readonly (readonly [string, string])[] = [
    [RAIZ, RAIZ],
    ['C:/Atlas/', RAIZ],
    ['D:\\Mis cosas\\Atlas', 'D:\\Mis cosas\\Atlas'],
    [`${HOME}\\atlas`, `${HOME}\\atlas`],
    ["C:\\Año 100% (mío) & 'más' $x\\Atlas", "C:\\Año 100% (mío) & 'más' $x\\Atlas"],
    ['C:\\Windows-viejo\\Atlas', 'C:\\Windows-viejo\\Atlas'],
  ]
  expect(buenas.map(([ruta]) => raizDe(ruta))).toEqual(buenas.map(([, sale]) => sale))
  const malas = [
    '', 'Atlas', 'C:', 'C:\\', 'C:Atlas', '\\Atlas', '/home/ana/atlas', '~\\atlas',
    '\\\\servidor\\Atlas', '//servidor/Atlas', '\\\\?\\C:\\Atlas', '\\\\wsl.localhost\\Ubuntu\\home\\ana\\atlas',
    'C:\\a\\..\\Atlas', 'C:\\Atlas\\..', 'C:\\At"las', 'C:\\At*las', 'C:\\Atlas:oculto', 'C:\\Atlas\n', 'C:\\At\u202Elas', 'C:\\At\u200Blas',
    HOME, HOME.toUpperCase(), 'C:\\Users', 'C:\\Windows', 'c:\\windows\\Atlas', 'C:\\Program Files\\Atlas', 'C:\\Program Files (x86)\\Atlas', 'C:\\ProgramData\\x',
    `${HOME}\\.claude`, `${HOME}\\.claude\\skills`, `${HOME}\\.claude\\skills\\bt`, `${HOME}\\.claude\\skills\\bt\\plantilla`,
    null, 5, ['C:\\Atlas'],
  ]
  expect(malas.filter(ruta => raizDe(ruta) !== undefined)).toEqual([])
})

test('sitio: un archivo que no es el del setup no da una base', () => {
  for (const mal of ['', 'hola', '[]', 'null', '"C:\\\\Atlas"', '{}', '{"nombre":"Atlas"}']) expect(baseDeConfig(mal, HOME)).toBeNull()
})

/** Un equipo con todo en su sitio; cada prueba le quita algo. */
const equipo = (mas: Partial<Buscador> = {}): Buscador => ({
  plataforma: 'windows',
  home: HOME,
  exists: async () => true,
  read: async ruta => {
    if (ruta !== CONFIG) throw new Error('ENOENT')
    return configDe()
  },
  real: async ruta => ({ kind: 'dir', realPath: ruta }),
  ...mas,
})
const noEsta = async () => {
  throw new Error('ENOENT')
}

test('sitio: la carpeta de la persona vale con cualquiera de las dos diagonales, y con una al final', async () => {
  for (const home of ['C:/Users/ana', 'C:\\Users\\ana\\']) {
    const { sitio, home: casa } = await buscarBase(equipo({ home }))
    expect([sitio, casa], home).toEqual(['lista', HOME])
  }
})

test('sitio: con todo en su sitio, la base está lista y se sabe a dónde lleva', async () => {
  expect(await buscarBase(equipo())).toEqual({ sitio: 'lista', base: { nombre: 'Atlas', slug: 'atlas', raiz: RAIZ, raizReal: RAIZ }, home: HOME })
  expect((await buscarBase(equipo({ real: async () => ({ kind: 'dir', realPath: 'D:\\Datos\\Atlas' }) }))).base?.raizReal).toBe('D:\\Datos\\Atlas')
  // Si el motor no dice en qué sistema corre, lo dice la carpeta de la persona.
  expect((await buscarBase(equipo({ plataforma: undefined }))).sitio).toBe('lista')
})

test('sitio: dice qué falta', async () => {
  const sitio = async (mas: Partial<Buscador>) => (await buscarBase(equipo(mas))).sitio
  for (const plataforma of ['macos', 'linux', 'wsl', 'unknown']) expect(await sitio({ plataforma })).toBe('no-es-windows')
  expect(await sitio({ home: '/home/ana', plataforma: undefined })).toBe('no-es-windows')
  expect(await sitio({ home: undefined })).toBe('no-es-windows')
  expect(await sitio({ read: noEsta, exists: async () => false })).toBe('sin-skill')
  expect(await sitio({ read: noEsta, exists: async ruta => ruta.endsWith('\\skills\\bt\\SKILL.md') })).toBe('sin-base')
  // Está, pero no se deja leer o no dice lo que debe.
  expect(await sitio({ read: noEsta })).toBe('config-rota')
  expect(await sitio({ read: async () => '{"nombre": "Atl' })).toBe('config-rota')
  expect(await sitio({ read: async () => configDe({ ruta: 'C:\\' }) })).toBe('config-rota')
})

test('sitio: si la carpeta no está, dice cuál es la que falta', async () => {
  for (const real of [noEsta, async () => ({ kind: 'file', realPath: RAIZ }), async () => ({ kind: 'other' })]) {
    const u = await buscarBase(equipo({ real }))
    expect([u.sitio, u.base?.raiz]).toEqual(['sin-carpeta', RAIZ])
  }
})
