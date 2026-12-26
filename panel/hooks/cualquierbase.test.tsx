// El panel con la base de cualquiera: sin ella todavía, con otro nombre y en otra carpeta, y con el candado que tenga.
import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { MARCAS } from './iconos.js'
import { argvAplicar, cabeEnWinR, comandoWinR, negativa } from './logica.js'
import { mensajeRepaso } from './mensajes.js'
import { BASE, CANDADO, CONFIG, ESPERA_LARGA, HOME, PANEL, RAIZ, configDe, pulsarVoto } from './pruebas.js'
import type { BtBase } from '../types'

const AHORA = new Date(2026, 11, 24, 12).getTime()
const PANE = {
  plugin: 'bt-panel',
  component: 'Pane',
  requestId: 'bt-panel',
  surface: 'desktop',
  props: { title: 'x', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const
const FRANJA = {
  plugin: 'bt-panel',
  component: 'AbovePrompt',
  surface: 'desktop',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 5, bodyColumns: 80, scroll: { offset: 0, bodyRows: 5 }, view: {} },
} as const
const MENU = { plugin: 'bt-panel', component: 'ContextMenu', surface: 'desktop', props: { selection: { text: 'algo' } } } as const

/** Un equipo entero, con las rutas completas. Lo que se cambia aquí es lo que el panel encuentra la próxima vez que mire. */
const equipo = (on: On) => {
  const reloj = mock.clock(on, { now: AHORA })
  const m = {
    reloj,
    plataforma: 'windows',
    /** Lo que dice el archivo del setup; null si no está. */
    config: configDe() as string | null,
    archivos: new Map<string, string>([[`${HOME}\\.claude\\skills\\bt\\SKILL.md`, '# BT']]),
    borrador: '',
    abiertos: [] as string[],
    emergentes: [] as string[],
    contextos: [] as (readonly string[] | undefined)[],
    lanzados: [] as string[][],
    copiados: [] as string[],
    /** Lo que contesta el candado cuando se le pregunta cómo está. */
    veredicto: 'CANDADO PUESTO',
  }
  const lee = (ruta: string): string | undefined => (ruta === CONFIG ? (m.config ?? undefined) : m.archivos.get(ruta))
  const hijos = (ruta: string) => {
    const vistos = new Map<string, 'file' | 'dir'>()
    for (const k of m.archivos.keys()) {
      if (!k.startsWith(`${ruta}\\`)) continue
      const [nombre = '', ...resto] = k.slice(ruta.length + 1).split('\\')
      vistos.set(nombre, resto.length > 0 ? 'dir' : 'file')
    }

    return [...vistos].map(([name, kind]) => ({ name, kind, size: 1, mtimeMs: 1, isLink: false }))
  }
  mock.env(on, { USERPROFILE: HOME })
  on('session.info', () => ({ value: { transcriptPath: '', platform: m.plataforma } }) as never)
  on('session.id', () => ({ value: 'a1b2c3d4' }))
  on('session.cwd', () => ({ value: 'C:\\trabajo' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { rateLimits: [] } as never }))
  on('fs.exists', (_, e) => ({ value: lee(e.path) !== undefined || hijos(e.path).length > 0 }))
  on('fs.stat', (_, e) => {
    const kind = lee(e.path) !== undefined ? 'file' : hijos(e.path).length > 0 ? 'dir' : null

    return (kind === null ? { deny: 'ENOENT: no such file' } : { value: { kind, size: 1, mtimeMs: 1, isLink: false, realPath: e.path } }) as never
  })
  on('fs.list', (_, e) => (hijos(e.path).length > 0 ? { value: hijos(e.path) } : { deny: 'ENOENT' }) as never)
  on('fs.read', (_, e) => (lee(e.path) === undefined ? { deny: 'ENOENT' } : { value: lee(e.path) }) as never)
  on('store.get', () => ({ value: undefined, version: 0 }) as never)
  on('store.set', (_, e) => ({ value: e.ifVersion === undefined ? undefined : { isSet: true, version: 1 } }) as never)
  on('command.register', () => ({ value: { command: 'panel' } }))
  on('ui.open', (_, e) => {
    m.abiertos.push(String((e as { title?: string }).title))

    return { value: { isPlaced: true } }
  })
  on('ui.scroll', () => ({}) as never)
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', (_, e) => {
    m.emergentes.push(e.text)

    return { value: undefined }
  })
  on('ui.copy', (_, e) => {
    m.copiados.push(e.text)

    return { value: { isCopied: true } } as never
  })
  on('prompt.read', () => ({ value: { text: m.borrador, cursor: m.borrador.length } as never }))
  on('prompt.fill', (_, e) => {
    m.borrador = e.mode === 'append' ? m.borrador + e.text : e.text

    return { isFilled: true, text: m.borrador, cursor: m.borrador.length } as never
  })
  on('prompt.submit', (_, e) => {
    m.contextos.push(e.context)

    return { text: e.text, origin: e.origin }
  })
  on('turn.complete', () => ({ text: '' }))
  on('tool.call', () => ({ result: {} }))
  on('agent.spawn', (_, e) => ({ model: e.parentModel, agentId: 'a1' }))
  on('process.run', (_, e) => {
    m.lanzados.push([...e.argv])

    return { value: { exitCode: 0, stdout: `Veredicto: ${m.veredicto}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  return m
}
type Equipo = ReturnType<typeof equipo>

/** Pone una base en el equipo, con una propuesta, una skill y un cambio preparado. */
const ponBase = (m: Equipo, base: BtBase, candado: string | null = CANDADO) => {
  m.config = configDe({ nombre: base.nombre, slug: base.slug, ruta: base.raiz })
  const pon = (rel: string, texto: string) => m.archivos.set(`${base.raiz}\\${rel}`, texto)
  pon('BRIEFING.md', 'Versión 1.0')
  pon('buzon\\a.md', '# Una idea\n')
  pon('biblioteca\\video\\SKILL.md', '# Video\n')
  pon('biblioteca\\video\\bt.json', JSON.stringify({ version: 1, fecha: '2026-12-24', para: 'Videos', palabras: ['video'], de: ['demo'] }))
  pon('buzon\\_curacion\\2026-12-24\\reglas\\n.md', 'uno')
  if (candado === null) m.archivos.delete(`${base.raiz}\\herramientas\\candado.ps1`)
  else pon('herramientas\\candado.ps1', candado)
}

const panel = ($: any, args = '') => $.command.run({ command: 'panel', args })
const arrancar = ($: any) => $.session.start({ cwd: 'C:\\trabajo', surface: 'desktop', isInteractive: true })
const finDeTurno = ($: any) => $.turn.complete({ answer: 'listo', durationMs: 1, isAborted: false, reason: 'answer', turnId: 't1' })
const escribir = async ($: any, ruta: string): Promise<string | undefined> => (await $.tool.call({ tool: 'Write', file_path: ruta, content: 'x' })).deny
const textos = async (ui: any): Promise<string> => (await ui.findAll({ type: 'Text' })).map((t: any) => t.text).join('\n')
const claves = async (ui: any): Promise<string[]> => (await ui.findAll({ type: 'Button' })).map((b: any) => String(b.key))

// ---------- Sin una base que leer ----------
const SIN_BASE: readonly {
  sitio: string
  quita: (m: Equipo) => void
  titulo: string
  dice: string
  botones: string[]
  mensaje: string
}[] = [
  {
    sitio: 'fuera de Windows',
    quita: m => void (m.plataforma = 'macos'),
    titulo: 'BT',
    dice: 'este panel por ahora solo funciona en Windows. Tu base sigue sirviendo igual en la conversación.',
    // Aquí no hay nada que pulsar: ninguna acción lo arreglaría.
    botones: [],
    mensaje: '',
  },
  {
    sitio: 'sin la skill BT',
    quita: m => {
      m.config = null
      m.archivos.delete(`${HOME}\\.claude\\skills\\bt\\SKILL.md`)
    },
    titulo: 'BT',
    dice: 'falta la skill BT',
    botones: ['siguiente', 'actualizar'],
    mensaje: 'Instala la skill BT desde https://github.com/Dumstain/bt-skill, como dice su README, y configura mi BT. Dime antes qué vas a copiar y a dónde.',
  },
  {
    sitio: 'sin base todavía',
    quita: m => void (m.config = null),
    titulo: 'BT',
    dice: 'todavía no tienes una base',
    botones: ['siguiente', 'actualizar'],
    mensaje: 'Configura mi BT.',
  },
  {
    sitio: 'con el archivo del setup roto',
    quita: m => void (m.config = '{"nombre": "Atl'),
    titulo: 'BT',
    dice: `no entiendo el archivo que dice dónde está tu base: ${CONFIG}`,
    botones: ['siguiente', 'actualizar'],
    mensaje: `Mueve mi base. No se entiende \`${CONFIG}\`: dime qué tiene mal y enséñame antes cómo quedaría.`,
  },
  {
    sitio: 'sin la carpeta de la base',
    quita: m => [...m.archivos.keys()].filter(k => k.startsWith(RAIZ)).forEach(k => m.archivos.delete(k)),
    titulo: 'Atlas',
    dice: `no encuentro la carpeta de tu base: ${RAIZ}`,
    botones: ['siguiente', 'actualizar'],
    mensaje: `Mueve mi base. «Atlas» ya no está en \`${RAIZ}\`: pregúntame en qué carpeta quedó.`,
  },
]
for (const { sitio, quita, titulo, dice, botones, mensaje } of SIN_BASE) {
  test(`${sitio}: el panel no hace nada por su cuenta, y si lo abren dice qué falta`, async ($, on) => {
    const m = equipo(on)
    ponBase(m, BASE)
    quita(m)
    await arrancar($)
    await $.prompt.submit({ text: 'me encantó el video', wait: false, origin: { kind: 'composer' } })
    await $.agent.spawn({
      tool_use_id: 't', prompt: 'p', description: 'd', subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' } as never,
      parentModel: 'padre', background: false, fork: false,
    })
    expect([m.contextos, m.emergentes, m.lanzados]).toEqual([[undefined], [], []])
    expect(await escribir($, `${RAIZ}\\reglas\\x.md`)).toBeUndefined()
    for (const donde of [FRANJA, MENU]) {
      const ui: any = await $.ui.mount(donde as never)
      expect(await claves(ui), donde.component).toEqual([])
      await ui.unmount()
    }

    // Lo que pida da igual: sin una base no hay otra pantalla que enseñar.
    for (const args of ['', 'buzón', 'llave', 'una búsqueda']) expect((await panel($, args)).text, args).toContain(dice)
    expect([...new Set(m.abiertos)]).toEqual([titulo])
    const ui = await $.ui.mount(PANE)
    expect(await textos(ui)).toContain(dice)
    expect(await claves(ui)).toEqual(botones)
    if (botones.includes('siguiente')) await ui.press({ key: 'siguiente' })
    expect(m.borrador).toBe(mensaje)
    await ui.unmount()
  })
}

test('a quien todavía no conoce BT se le dice qué es', async ($, on) => {
  const m = equipo(on)
  m.config = null
  await panel($)
  const ui = await $.ui.mount(PANE)
  expect(await textos(ui)).toContain('Tú decides qué se queda.')
  expect(await ui.find({ type: 'Link' })).toBeUndefined()
  m.archivos.delete(`${HOME}\\.claude\\skills\\bt\\SKILL.md`)
  await panel($)
  expect(await textos(ui)).toContain('Tú decides qué se queda.')
  expect(await ui.find({ type: 'Link' })).toBeDefined()
  await ui.unmount()
})

// ---------- Una base recién creada ----------
/** Lo que deja el setup, con lo que el panel lee de cada archivo. */
const ponNueva = (m: Equipo) => {
  m.config = configDe()
  const nuevos: Record<string, string> = {
    'BRIEFING.md': 'Versión 1.0 de tu base',
    'EXPERIMENTOS.md': '| # | Hipótesis | Cómo se mide | Se decide cuando | Estado |\n|---|---|---|---|---|\n| 1 | Una idea | Contando | Haya 10 tareas | Sin datos |',
    'registro\\proyectos.md': '| Proyecto | Tipo | Estado | Actualizado | Siguiente paso | Estado detallado en |\n|---|---|---|---|---|---|\n',
    'soluciones\\CATALOGO.md': '| Id | Síntoma | Tema |\n|---|---|---|\n| EJ-1 | (Ejemplo inventado) El script falla | Terminal |\n',
    'metricas\\tareas.jsonl': '',
    'buzon\\PLANTILLA.md': '# Plantilla del buzón',
    'biblioteca\\destilar\\SKILL.md': '---\nname: destilar\ndescription: Saca en limpio cómo se logró algo.\n---\n',
    'herramientas\\candado.ps1': CANDADO,
  }
  for (const [rel, texto] of Object.entries(nuevos)) m.archivos.set(`${RAIZ}\\${rel}`, texto)
}
const PASOS = ['Trabaja como siempre', 'Los agentes proponen', 'Tú decides']

test('la primera vez, el inicio lleva de la mano; con el primer proyecto ya no hace falta', async ($, on) => {
  const m = equipo(on)
  ponNueva(m)
  await arrancar($)
  expect(m.emergentes).toEqual(['Piloto, aquí Atlas. Tu base está lista.'])
  await panel($)
  const ui = await $.ui.mount(PANE)
  const franja = await $.ui.mount(FRANJA)
  expect(await textos(franja)).toContain('Tu base está lista')
  for (const paso of PASOS) expect(await textos(ui)).toContain(paso)
  await ui.press({ key: 'siguiente' })
  expect(m.borrador).toBe('Usa Atlas en esta conversación. Vamos a empezar un proyecto: ')
  // Le falta decir cuál: mandarlo tal cual saldría cortado.
  expect(await textos(ui)).toContain('Quedó en tu cuadro de mensaje. Termina la frase y mándalo.')

  m.archivos.set(`${RAIZ}\\registro\\proyectos.md`, '| Proyecto | Tipo | Estado | Actualizado | Siguiente paso | Estado detallado en |\n|---|---|---|---|---|---|\n| tienda | Web | En pausa | 2026-12-24 | Seguir | |')
  await finDeTurno($)
  for (const paso of PASOS) expect(await textos(ui)).not.toContain(paso)
  expect(await textos(ui)).toContain('Ninguno en marcha')
  await franja.unmount()
  await ui.unmount()
})

test('si algo de la base no se pudo leer, no se hace pasar por nueva', async ($, on) => {
  const m = equipo(on)
  ponNueva(m)
  m.archivos.delete(`${RAIZ}\\registro\\proyectos.md`)
  await panel($)
  const ui = await $.ui.mount(PANE)
  expect(await textos(ui)).not.toContain(PASOS[0])
  await ui.unmount()
})

for (const [pantalla, dice] of [
  ['', 'tu base ya está lista'],
  ['buzón', 'su propuesta llega aquí'],
  ['biblioteca', 'De ahí sale tu primera skill'],
  ['proyectos', 'Al empezar uno, di «usa Atlas»'],
  ['gasto', 'Cuando Claude le pase una tarea a un agente'],
  ['llave', 'no detiene lo que corre en la terminal'],
  ['ajustes', RAIZ],
] as const) {
  test(`en una base recién creada, «/panel ${pantalla}» dice qué la llena y no enseña ceros`, async ($, on) => {
    ponNueva(equipo(on))
    await panel($, pantalla)
    const ui = await $.ui.mount(PANE)
    const visto = await textos(ui)
    expect(visto).toContain(dice)
    expect(visto).not.toMatch(/(?<![\d.,])0(?![\d.,])/)
    await ui.unmount()
  })
}

test('sin tareas anotadas no se ofrecen fechas ni «Ver todo»: no hay más que ver', async ($, on) => {
  const m = equipo(on)
  ponNueva(m)
  await panel($, 'gasto')
  const ui = await $.ui.mount(PANE)
  expect(await claves(ui)).toEqual(['volver'])

  // Con una vieja, sí.
  m.archivos.set(`${RAIZ}\\metricas\\tareas.jsonl`, JSON.stringify({ fecha: '2026-01-05', proyecto: 'demo', modelo: 'sonnet', tokens: 1000, agentes: 1, resultado: 'aceptado', rondas_retrabajo: 0, valio: 'si' }))
  await finDeTurno($)
  expect(await claves(ui)).toContain('ver-todo')
  await ui.unmount()
})

test('un candado abierto se dice en calma, porque así nace; uno a medias sí es una alarma', async ($, on) => {
  const m = equipo(on)
  ponNueva(m)
  const ui = await $.ui.mount(PANE)
  for (const [veredicto, dice, dibujo] of [
    ['CANDADO ABIERTO', 'El candado está abierto', MARCAS.dato],
    ['ESTADO MIXTO: 3 archivos', 'Hay archivos sin candado', MARCAS.alerta],
  ] as const) {
    m.veredicto = veredicto
    await panel($, 'llave')
    const marca = (await ui.findAll({ type: 'Svg' })).find((s: any) => s.props.alt === dice)
    expect(marca?.props.source, dice).toBe(dibujo)
  }
  await ui.unmount()
})

test('desde Proyectos también se empieza el primero', async ($, on) => {
  const m = equipo(on)
  ponNueva(m)
  await panel($, 'proyectos')
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'empezar' })
  expect(m.borrador).toBe('Usa Atlas en esta conversación. Vamos a empezar un proyecto: ')
  expect(await textos(ui)).toContain('Quedó en tu cuadro de mensaje.')
  await ui.unmount()
})

test('en ninguna pantalla se le dice BT a la base de la persona', async ($, on) => {
  const m = equipo(on)
  ponBase(m, BASE)
  const ui = await $.ui.mount(PANE)
  for (const donde of ['', 'buzón', 'biblioteca', 'propuesta', 'proyectos', 'gasto', 'llave', 'ajustes', 'idea']) {
    await panel($, donde)
    expect(await textos(ui), donde).not.toMatch(/\bBT\b/)
  }
  await panel($, 'buzón')
  await ui.press({ key: 'revisar' })
  await m.reloj.advance(ESPERA_LARGA)
  expect(await textos(ui)).not.toMatch(/\bBT\b/)
  await pulsarVoto(ui, 'luego')
  expect(await textos(ui)).toContain('Tus decisiones')
  expect(await textos(ui)).not.toMatch(/\bBT\b/)
  await ui.unmount()
})

test('la base que aparece a media sesión se empieza a usar sola', async ($, on) => {
  const m = equipo(on)
  m.config = null
  await arrancar($)
  const ui = await $.ui.mount(PANE)
  const franja = await $.ui.mount(FRANJA)
  expect(await textos(ui)).toContain('todavía no tienes una base')
  ponBase(m, BASE)
  await finDeTurno($)
  expect(await claves(ui)).toContain('ir-buzon')
  expect(await textos(franja)).toContain('1 propuesta por repasar')
  expect(await escribir($, `${RAIZ}\\reglas\\x.md`)).toBe(negativa(BASE, 'protegida'))

  // La quitó del equipo: el panel vuelve a hacerse a un lado.
  m.config = null
  await ui.press({ key: 'actualizar' })
  expect(await textos(ui)).toContain('todavía no tienes una base')
  expect(await claves(franja)).toEqual([])
  expect(await escribir($, `${RAIZ}\\reglas\\x.md`)).toBeUndefined()
  await franja.unmount()
  await ui.unmount()
})

/** Con lo que Windows deja en un nombre y a PowerShell no le da igual. */
const RARA: BtBase = { nombre: "Bitácora de Ana (2)", slug: 'bitacora-de-ana', raiz: "D:\\Ana & D'Artagnan\\100% mío $HOME (2)", raizReal: "D:\\Ana & D'Artagnan\\100% mío $HOME (2)" }

test('si a media sesión la mueven y le cambian el nombre, todo sigue a la nueva', async ($, on) => {
  const m = equipo(on)
  ponBase(m, BASE)
  await arrancar($)
  expect(m.emergentes).toEqual(['Piloto, aquí Atlas. 1 propuesta por repasar.'])
  ponBase(m, RARA)
  await finDeTurno($)
  expect((await panel($)).text).toBe('Piloto, el panel de «Bitácora de Ana (2)» está abierto.')
  expect(m.abiertos).toEqual([RARA.nombre])
  const ui = await $.ui.mount(PANE)
  expect(await textos(ui)).toContain('Bitácora de Ana (2)')
  await ui.press({ key: 'siguiente' })
  expect(m.borrador).toBe(mensajeRepaso({ base: RARA, panel: PANEL }))
  await panel($, 'llave')
  await ui.press({ key: 'aplicar-2026-12-24' })
  expect(m.lanzados.at(-1)).toEqual(argvAplicar(RARA, '2026-12-24')!)
  await ui.unmount()
  expect(await escribir($, `${RAIZ}\\reglas\\x.md`)).toBeUndefined()
  expect(await escribir($, `${RARA.raiz}\\reglas\\x.md`)).toBe(negativa(RARA, 'protegida'))
  expect(await escribir($, `${RARA.raiz}\\buzon\\x.md`)).toBeUndefined()
})

test('un modelo que pesó poco no sale como 0 %', async ($, on) => {
  const m = equipo(on)
  ponNueva(m)
  const tarea = (modelo: string, tokens: number) => JSON.stringify({ fecha: '2026-12-20', proyecto: 'demo', modelo, tokens, agentes: 1, resultado: 'aceptado', rondas_retrabajo: 0, valio: 'si' })
  m.archivos.set(`${RAIZ}\\metricas\\tareas.jsonl`, `${tarea('haiku', 1000)}\n${tarea('fable', 100000)}`)
  await panel($, 'gasto')
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'gasto-demo' })
  expect(await textos(ui)).toContain('menos de 1 % de su gasto')
  expect(await textos(ui)).not.toMatch(/(?<!\d)0 % de su/)
  await ui.unmount()
})

test('sin repaso, en el Buzón lo principal también es pedirlo, y se puede decidir sin él', async ($, on) => {
  const m = equipo(on)
  ponBase(m, BASE)
  await panel($, 'buzón')
  const ui = await $.ui.mount(PANE)
  const principales = async () => (await ui.findAll({ type: 'Button' })).filter((b: any) => b.props.variant === 'primary').map((b: any) => b.key)
  expect(await principales()).toEqual(['pedir-repaso'])
  await ui.press({ key: 'grupo-nueva' })
  expect((await claves(ui)).filter(k => k === 'pedir-repaso')).toHaveLength(1)
  await ui.press({ key: 'pedir-repaso' })
  expect(m.borrador).toBe(mensajeRepaso({ base: BASE, panel: PANEL }))
  await ui.press({ key: 'revisar' })
  expect(await textos(ui)).toContain('Lo que propone')
  await ui.unmount()
})

// ---------- El candado que tenga su base ----------
const OTRO = '# Un guion que nadie conoce\n'
const APLICAR = ['aplicar-2026-12-24', 'copiar-2026-12-24']

for (const [cual, candado, dice] of [
  ['que nadie conoce', OTRO, 'no es el que conozco'],
  ['que no está', null, 'No encuentro el candado de tu base'],
] as const) {
  test(`un candado ${cual} no se corre ni se ofrece, y se dice por qué`, async ($, on) => {
    const m = equipo(on)
    ponBase(m, BASE, candado)
    await panel($, 'llave')
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'comprobar' })
    expect(m.lanzados).toEqual([])
    expect(await textos(ui)).toContain(dice)
    expect((await claves(ui)).filter(k => APLICAR.includes(k) || /^copiar-/.test(k))).toEqual([])

    // Vuelve a estar el que se publica: sus botones también.
    ponBase(m, BASE)
    await finDeTurno($)
    expect(await claves(ui)).toEqual(expect.arrayContaining(APLICAR))
    await ui.unmount()
  })
}

test('si cambian el candado con los botones ya a la vista, no se lanza ni se copia nada', async ($, on) => {
  const m = equipo(on)
  ponBase(m, BASE)
  await panel($, 'llave')
  const ui = await $.ui.mount(PANE)
  m.lanzados.length = 0
  for (const boton of [...APLICAR, 'copiar-abrir']) {
    ponBase(m, BASE)
    await finDeTurno($)
    ponBase(m, BASE, OTRO)
    await ui.press({ key: boton })
    expect([m.lanzados, m.copiados], boton).toEqual([[], []])
    expect(await textos(ui), boton).toContain('no es el que conozco')
    expect(await claves(ui), boton).not.toContain(boton)
  }
  await ui.unmount()
})

for (const [porque, raiz] of [
  ['es muy larga', `C:\\${'carpeta-larga\\'.repeat(9)}Atlas`],
  ['trae algo que Win+R cambiaría', 'C:\\Notas %TEMP% mías'],
] as const) {
  test(`una ruta que ${porque} no se copia para Win+R, y «Aplicar» sigue sirviendo`, async ($, on) => {
    const m = equipo(on)
    const base = { ...BASE, raiz, raizReal: raiz }
    ponBase(m, base)
    await panel($, 'llave')
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'copiar-2026-12-24' })
    expect(await textos(ui)).toContain('no lo copié. Usa el botón «Aplicar».')
    await ui.press({ key: 'copiar-abrir' })
    expect(await textos(ui)).toContain('En una carpeta con una ruta más corta sí cabe.')
    expect(m.copiados).toEqual([])
    await ui.press({ key: 'aplicar-2026-12-24' })
    expect(m.lanzados.at(-1)).toEqual(argvAplicar(base, '2026-12-24')!)
    await ui.unmount()
  })
}

test('cada argumento de «Aplicar» llega entero a PowerShell, aunque la ruta traiga comillas simples, rectas o tipográficas', () => {
  const raiz = "D:\\Ana & D'Artagnan\\la ‘otra’ base"
  // Dos veces dobles: la ruta va entre comillas dentro de una orden que también va entre comillas.
  const escrita = "''D:\\Ana & D''''Artagnan\\la ‘‘‘‘otra’’’’ base"
  const orden = argvAplicar({ ...BASE, raiz, raizReal: raiz }, '2026-12-24')?.[3] ?? ''
  for (const pedazo of [`ReadAllText(${escrita}\\herramientas\\candado.ps1'')`, `-Raiz ${escrita}''`, `-Origen ${escrita}\\buzon\\_curacion\\2026-12-24''"'`]) expect(orden).toContain(pedazo)
})

test('Win+R admite 259 letras, y cambia lo que va entre signos de porcentaje', () => {
  expect([259, 260].map(n => cabeEnWinR('x'.repeat(n)))).toEqual([true, false])
  expect(['100% mío', 'de 5% a 10%', '%TEMP%'].map(cabeEnWinR)).toEqual([true, false, false])
})

test('con una ruta normal, el comando se copia entero', async ($, on) => {
  const m = equipo(on)
  const base = { ...BASE, raiz: 'C:\\Users\\Ana Fernanda\\Mi Atlas', raizReal: 'C:\\Users\\Ana Fernanda\\Mi Atlas' }
  ponBase(m, base)
  await panel($, 'llave')
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'copiar-2026-12-24' })
  expect(m.copiados).toEqual([comandoWinR(base, 'Aplicar', '2026-12-24')!])
  await ui.unmount()
})
