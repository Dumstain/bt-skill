// La guardia: qué rutas detiene y cuáles deja pasar. Fuera de la base, ante la duda pasa; dentro, ante la duda niega.
import { expect, test } from 'claude-code/testing'

import { evaluarRuta, negativa } from './logica.js'
import type { Entorno, Veredicto } from './logica.js'
import { BASE, ENTORNO, HOME, PANEL, RAIZ } from './pruebas.js'

const CWD = 'C:\\trabajo'
/** Una base con un nombre que Windows sí acorta, dentro de una carpeta de usuario que también. */
const CASA_LARGA = 'C:\\Users\\Ana Fernanda'
const conBase = (raiz: string, mas: Partial<Entorno> = {}, raizReal = raiz): Entorno => ({ ...ENTORNO, ...mas, base: { ...BASE, raiz, raizReal } })
const LARGA = conBase(`${CASA_LARGA}\\Documents\\Mi Atlas`, { home: CASA_LARGA })

type Caso = readonly [ruta: string, cwd?: string, entorno?: Entorno]

/** Todas a la vez: si falla, la lista dice cuáles. */
const salen = (casos: readonly Caso[], esperado: Veredicto) =>
  expect(casos.map(([ruta, cwd = CWD, entorno = ENTORNO]) => [ruta, evaluarRuta(ruta, cwd, entorno)])).toEqual(
    casos.map(([ruta]) => [ruta, esperado]),
  )

test('guardia: lo que se protege, escrito de cualquier manera normal', () => {
  salen(
    [
      [`${RAIZ}\\reglas\\x.md`],
      [`${RAIZ}\\BRIEFING.md`],
      [RAIZ],
      [`${RAIZ}\\`],
      ['C:/atlas/REGLAS/x.md'],
      [`${RAIZ}\\\\reglas\\\\x.md`],
      [`${RAIZ}\\.\\reglas\\x.md`],
      [`${RAIZ}\\buzon\\..\\reglas\\x.md`],
      ['C:\\otra\\..\\Atlas\\reglas\\x.md'],
      [` ${RAIZ}\\reglas\\x.md`],
      ['/c/Atlas/reglas/x.md'],
      ['/cygdrive/c/Atlas/reglas/x.md'],
      ['\\Atlas\\reglas\\x.md'],
      ['reglas\\x.md', RAIZ],
      ['..\\reglas\\x.md', `${RAIZ}\\buzon`],
      ['../Atlas/reglas/x.md'],
      ['C:reglas\\x.md', RAIZ],
      ['x.md', '/c/Atlas/reglas'],
      // Con el prefijo de rutas largas es la misma ruta.
      [`\\\\?\\${RAIZ}\\reglas\\x.md`],
      [`\\\\.\\${RAIZ}\\reglas\\x.md`],
      [`\\??\\${RAIZ}\\reglas\\x.md`],
      ['//?/C:/Atlas/reglas/x.md'],
      ['x.md', `\\\\?\\${RAIZ}\\reglas`],
      // Desde WSL, el disco C es /mnt/c.
      ['\\\\wsl.localhost\\Ubuntu\\mnt\\c\\Atlas\\reglas\\x.md'],
      ['\\\\wsl$\\Ubuntu\\mnt\\c\\Atlas\\reglas\\x.md'],
      // Por la red, pero en este mismo equipo.
      ['\\\\localhost\\C$\\Atlas\\reglas\\x.md'],
      ['//127.0.0.1/c$/atlas/reglas/x.md'],
      ['\\\\?\\UNC\\localhost\\C$\\Atlas\\reglas\\x.md'],
      ['reglas\\x.md', '\\\\localhost\\C$\\Atlas'],
      // Una carpeta que solo se parece a una de las libres.
      [`${RAIZ}\\buzones\\x.md`],
      [`${RAIZ}\\buzon-viejo\\x.md`],
      // La skill de la base, la que la configura y el panel mismo.
      [`${HOME}\\.claude\\skills\\atlas\\SKILL.md`],
      ['~/.claude/skills/atlas/SKILL.md'],
      ['~\\.claude\\skills\\bt\\bt.config.json'],
      [`${HOME}\\.claude\\skills\\bt\\setup.mjs`],
      [`${PANEL}\\hooks\\register.tsx`],
      [`${PANEL}\\REPASO.md`],
      [`${LARGA.base.raiz}\\reglas\\x.md`, CWD, LARGA],
      ['~/Documents/Mi Atlas/reglas/x.md', CWD, LARGA],
    ],
    'protegida',
  )
})

test('guardia: si la carpeta de la base es un enlace, se protege por sus dos rutas', () => {
  const enlazada = conBase('C:\\Atlas', {}, 'D:\\Datos\\Atlas')
  salen([['C:\\Atlas\\reglas\\x.md', CWD, enlazada], ['D:\\datos\\atlas\\reglas\\x.md', CWD, enlazada]], 'protegida')
  salen([['C:\\Atlas\\buzon\\x.md', CWD, enlazada], ['D:\\Datos\\Atlas\\buzon\\x.md', CWD, enlazada], ['D:\\Datos\\otra\\x.md', CWD, enlazada]], 'libre')
})

test('guardia: dentro de la base, una forma rara se niega también en lo que es libre', () => {
  salen(
    [
      [`${RAIZ}::$INDEX_ALLOCATION\\reglas\\x.md`],
      [`${RAIZ}.\\reglas\\x.md`],
      [`${RAIZ} \\reglas\\x.md`],
      [`${RAIZ}\\buzon.\\x.md`],
      [`${RAIZ}\\buzon \\x.md`],
      [`${RAIZ}\\buzon\\x*.md`],
      [`${RAIZ}\\buzon\\x.md:oculto`],
      [`${RAIZ}\\reglas\\x.md:oculto`],
      [`${RAIZ}\\buzon\\..\\reglas\\x.md.`],
      [`${HOME}\\.claude\\skills\\atlas.\\SKILL.md`],
      [`${HOME}\\.claude\\skills\\bt\\SKILL.md::$DATA`],
    ],
    'dudosa',
  )
})

test('guardia: un nombre corto de Windows que podría ser de lo protegido se niega si no se puede comprobar', () => {
  salen(
    [
      [`${CASA_LARGA}\\Documents\\MIATLA~1\\reglas\\x.md`, CWD, LARGA],
      ['C:\\Users\\ANAFER~1\\Documents\\Mi Atlas\\reglas\\x.md', CWD, LARGA],
      ['c:/users/anafer~1/DOCUME~1/miatla~2/reglas/x.md', CWD, LARGA],
      // Tras cuatro iguales, Windows usa dos letras y cuatro dígitos de una huella.
      [`${CASA_LARGA}\\Documents\\MI3F0A~1\\reglas\\x.md`, CWD, LARGA],
      // El punto del principio no entra en el nombre corto.
      [`${HOME}\\CLAUDE~1\\skills\\atlas\\SKILL.md`],
      // Las letras con acento, según el Windows, se quedan o cambian.
      ['C:\\BIT_CO~1\\reglas\\x.md', CWD, conBase('C:\\Bitácora de obra')],
      ['C:\\MIBASE~1.VIE\\reglas\\x.md', CWD, conBase('C:\\Mi base.vieja')],
    ],
    'dudosa',
  )
})

test('guardia: una ruta de red que termina como las de lo protegido, o que no dice a dónde va, se niega', () => {
  salen(
    [
      ['\\\\localhost\\Atlas\\reglas\\x.md'],
      ['\\\\MI-PC\\C$\\Atlas\\reglas\\x.md'],
      ['\\\\MI-PC\\Users\\ana\\.claude\\skills\\atlas\\SKILL.md'],
      ['\\\\MI-PC\\Documents\\Mi Atlas\\reglas\\x.md', CWD, LARGA],
      ['\\\\MI-PC\\disco\\Users\\ana\\.claude\\skills\\bt\\bt.config.json'],
      ['\\\\?\\GLOBALROOT\\Device\\HarddiskVolume3\\Atlas\\reglas\\x.md'],
      ['\\\\?\\Volume{0a1b2c3d-0000-0000-0000-100000000000}\\Atlas\\reglas\\x.md'],
      ['\\\\.\\HarddiskVolume3\\Atlas\\reglas\\x.md'],
    ],
    'dudosa',
  )
})

test('guardia: las carpetas libres de la base', () => {
  salen(
    [
      [`${RAIZ}\\buzon\\x.md`],
      ['c:/ATLAS/Buzon/x.md'],
      [`${RAIZ}\\metricas\\tareas.jsonl`],
      [`${RAIZ}\\registro\\proyectos.md`],
      [`${RAIZ}\\buzon\\_curacion\\2026-12-01\\reglas\\x.md`],
      [`\\\\?\\${RAIZ}\\buzon\\x.md`],
      ['buzon\\x.md', RAIZ],
      [`${RAIZ}\\buzon\\INFORM~1.MD`],
      [`${CASA_LARGA}\\Documents\\MIATLA~1\\buzon\\x.md`, CWD, LARGA],
      ['\\\\localhost\\C$\\Atlas\\buzon\\x.md'],
      ['\\\\localhost\\Atlas\\buzon\\x.md'],
      ['\\\\MI-PC\\C$\\Atlas\\buzon\\x.md'],
      ['\\\\wsl.localhost\\Ubuntu\\mnt\\c\\Atlas\\buzon\\x.md'],
    ],
    'libre',
  )
})

test('guardia: fuera de la base no estorba, por rara que sea la ruta', () => {
  const nas = conBase('C:\\Proyectos')
  salen(
    [
      ['C:\\Proyectos\\tienda\\src\\a.ts'],
      ['src\\a.ts'],
      ['C:\\Atlas-otro\\reglas\\x.md'],
      ['C:\\Proyectos\\Atlas\\reglas\\x.md'],
      ['D:\\Atlas\\reglas\\x.md'],
      ['C:\\'],
      ['C:\\Users\\ana'],
      // Lo de Claude Code y lo de otros: es de la persona.
      [`${HOME}\\.claude\\settings.json`],
      [`${HOME}\\.claude\\settings.local.json`],
      [`${HOME}\\.claude.json`],
      [`${HOME}\\.claude\\CLAUDE.md`],
      [`${HOME}\\.claude\\hooks\\x.mjs`],
      [`${HOME}\\.claude\\skills\\otra\\SKILL.md`],
      [`${HOME}\\.claude\\skills\\atlas-dos\\SKILL.md`],
      [`${HOME}\\.claude\\plugins\\cache\\otro\\p.json`],
      [`${HOME}\\.claude\\projects\\p\\memory\\x.md`],
      [`${CWD}\\.claude\\settings.json`],
      [`${CWD}\\.claude\\skills\\atlas\\SKILL.md`],
      // Los archivos de trabajo de Claude, cuando el nombre del usuario es largo o trae un espacio.
      ['C:\\Users\\ANAFER~1\\AppData\\Local\\Temp\\claude\\nota.md', CWD, LARGA],
      ['C:\\Users\\MARIAF~1\\AppData\\Local\\Temp\\claude\\nota.md'],
      ['C:\\PROGRA~2\\x.txt'],
      ['C:\\ATLASB~1\\reglas\\x.md'],
      ['C:\\Proyectos\\NOTAS~1.MD'],
      ['C:\\Proyectos\\backup~2024.md'],
      ['C:\\Proyectos\\informe~10~final.txt'],
      // Red y WSL, también como carpeta de trabajo.
      ['\\\\wsl.localhost\\Ubuntu\\home\\ana\\app\\a.ts'],
      ['\\\\wsl$\\Ubuntu\\home\\ana\\Atlas\\reglas\\x.md'],
      ['src/a.ts', '\\\\wsl.localhost\\Ubuntu\\home\\ana\\app'],
      ['\\\\servidor\\compartida\\informe.docx'],
      ['//servidor/compartida/informe.docx'],
      ['..\\x.md', '\\\\servidor\\compartida\\obra'],
      ['\\\\servidor\\Atlas\\reglas\\x.md'],
      ['\\\\servidor\\equipo\\skills\\atlas\\SKILL.md'],
      ['\\\\localhost\\C$\\Proyectos\\a.ts'],
      ['\\\\servidor\\Proyectos\\tienda\\src\\a.ts', CWD, nas],
      ['\\\\?\\UNC\\servidor\\compartida\\x.md'],
      // Rutas largas, puntos o espacios al final, flujos y comodines.
      ['\\\\?\\C:\\Proyectos\\tienda\\a.ts'],
      ['C:\\Proyectos\\nota.'],
      ['C:\\Proyectos\\carpeta \\nota.md'],
      ['C:\\Proyectos\\archivo.txt:flujo'],
      ['C:\\Proyectos\\*.md'],
      ['C:\\Proyectos\\...\\x.md'],
      // Lo que no se puede resolver: sin carpeta de trabajo, o con una que no se entiende.
      ['C:reglas\\x.md'],
      ['D:reglas\\x.md', RAIZ],
      ['reglas\\x.md', ''],
      ['reglas\\x.md', 'sin unidad'],
      ['\\reglas\\x.md', 'sin unidad'],
      [''],
      ['  '],
    ],
    'libre',
  )
})

test('guardia: sin carpeta de trabajo, una ruta completa se entiende igual', () => {
  expect(evaluarRuta(`${RAIZ}\\reglas\\x.md`, undefined, ENTORNO)).toBe('protegida')
  expect(evaluarRuta('reglas\\x.md', undefined, ENTORNO)).toBe('libre')
})

test('guardia: al negar dice qué base es, dónde dejar la propuesta y quién abre la llave', () => {
  const dicho = negativa(BASE, 'protegida')
  for (const parte of ['«Atlas»', `${RAIZ}\\buzon`, 'Solo el piloto', '/panel']) expect(dicho).toContain(parte)
  const duda = negativa(BASE, 'dudosa')
  for (const parte of ['«Atlas»', 'ruta completa']) expect(duda).toContain(parte)
  expect(duda).not.toBe(dicho)
})
