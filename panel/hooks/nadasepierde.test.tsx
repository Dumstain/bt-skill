// Nada de lo que el piloto escribe, decide o manda se pierde. Cada prueba lleva el número de la promesa que comprueba y mira solo
// lo que él ve y lo que queda guardado o escrito.
import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { argvAplicar, comandoWinR } from './logica.js'
import { BASE, ESPERA_LARGA, HOME, RAIZ, botonVoto, loDeSiempre, miraRaiz, pulsarVoto } from './pruebas.js'
import { huella } from './texto.js'

const AHORA = new Date(2026, 11, 24, 12).getTime()
const PANE = {
  plugin: 'bt-panel',
  component: 'Pane',
  requestId: 'bt-panel',
  surface: 'desktop',
  props: { title: 'Atlas', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

// ---------- Lo que hay debajo del panel ----------
/** El mensaje de decisiones de punta a punta: es lo largo, lo que el cuadro encoge. */
const LARGO = /(?:Mis|Más|Cambio mis) decisiones [\s\S]*?(?:con el candado\.|REPASO\.md`\.(?! Comprueba))/g

const mundo = (on: On) => {
  const reloj = mock.clock(on, { now: AHORA })
  const archivos = new Map<string, string>()
  /** Cuándo se escribió cada uno; si no se dice, todos a la vez. */
  const fechas = new Map<string, number>()
  const almacen = new Map<string, unknown>()
  const version = new Map<string, number>()
  const m = {
    borrador: '',
    /** Con `encoge`, el cuadro cambia cada mensaje largo por una marca y guarda aquí lo que de verdad dice. */
    encoge: false,
    pegados: new Map<string, string>(),
    llenado: true,
    /** Mientras no se abra, lo que él manda va en camino y no entra. */
    puerta: Promise.resolve() as Promise<void>,
    portapapelesTruena: false,
    copiados: [] as string[],
    lanzados: [] as string[][],
    /** Claves del almacén que no se dejan escribir. */
    noGuarda: new Set<string>(),
  }
  const otraVentana = (clave: string, valor: unknown) => {
    almacen.set(clave, valor)
    version.set(clave, (version.get(clave) ?? 0) + 1)
  }
  const encoger = (texto: string): string =>
    texto.replace(LARGO, largo => {
      const marca = `[Texto pegado #${m.pegados.size + 1}]`
      m.pegados.set(marca, largo)

      return marca
    })
  const rutas = () => [...archivos.keys()].map(k => `${RAIZ}\\${k}`)
  mock.env(on, { USERPROFILE: HOME })
  on('session.cwd', () => ({ value: 'C:\\trabajo' }))
  on('session.usage', () => ({ value: { rateLimits: [] } as never }))
  on('fs.exists', (_, e) => ({ value: e.path === RAIZ || rutas().some(r => r === e.path || r.startsWith(`${e.path}\\`)) }))
  on('fs.list', (_, e) => {
    const hijos = new Map<string, 'file' | 'dir'>()
    for (const r of rutas()) {
      if (!r.startsWith(`${e.path}\\`)) continue
      const partes = r.slice(e.path.length + 1).split('\\')
      hijos.set(partes[0] ?? '', partes.length > 1 ? 'dir' : 'file')
    }

    return { value: [...hijos].map(([name, kind]) => ({ name, kind, size: 1, mtimeMs: 1, isLink: false })) as never }
  })
  on('fs.read', (_, e) => {
    const fijo = loDeSiempre(e.path)
    if (fijo !== null) return { value: fijo }
    const v = archivos.get(e.path.slice(RAIZ.length + 1))

    return v === undefined ? ({ deny: 'ENOENT' } as never) : { value: v }
  })
  on('fs.stat', (_, e) => {
    const r = e.path.slice(RAIZ.length + 1)
    const raiz = miraRaiz(e.path)
    if (raiz !== null) return { value: raiz as never }

    return archivos.has(r) ? { value: { kind: 'file', size: 1, mtimeMs: fechas.get(r) ?? 1, isLink: false } as never } : ({ deny: 'ENOENT' } as never)
  })
  on('store.get', (_, e) => ({ value: almacen.get(e.key), version: version.get(e.key) ?? 0 }) as never)
  on('store.set', (_, e) => {
    if (m.noGuarda.has(e.key)) return { deny: 'disco lleno' } as never
    otraVentana(e.key, e.value)

    return { value: e.ifVersion === undefined ? undefined : { isSet: true, version: version.get(e.key) } } as never
  })
  on('command.register', () => ({ value: { command: 'panel' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.scroll', () => ({}) as never)
  on('ui.toast', () => ({ value: undefined }))
  on('ui.copy', (_, e) => {
    if (m.portapapelesTruena) return { deny: 'el portapapeles no contesta' } as never
    m.copiados.push(e.text)

    return { value: { isCopied: true } } as never
  })
  on('prompt.read', () => ({ value: { text: m.borrador, cursor: m.borrador.length } as never }))
  on('prompt.fill', (_, e) => {
    if (m.llenado) {
      const nuevo = String(e.mode) === 'append' ? m.borrador + e.text : e.text
      m.borrador = m.encoge ? encoger(nuevo) : nuevo
    }

    return { isFilled: m.llenado, text: m.borrador, cursor: m.borrador.length } as never
  })
  on('prompt.submit', async (_, e) => {
    await m.puerta

    return { text: e.text, origin: e.origin }
  })
  on('turn.complete', () => ({ text: '' }))
  on('process.run', (_, e) => {
    m.lanzados.push([...e.argv])

    return { value: { exitCode: 0, stdout: 'VEREDICTO: CANDADO PUESTO\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  return { reloj, archivos, fechas, almacen, otraVentana, m }
}

type Mundo = ReturnType<typeof mundo>

// ---------- Lo que hay en el disco ----------
const REPASO = 'buzon\\_revision\\2026-12-23.json'
const SOL = (x: string) => `En \`soluciones\\CATALOGO.md\`, al final:\n\n**S-1 · ${x}**`
const propuesta = (id: string, pasado = 'Algo pasó.') =>
  `# ${id.toUpperCase()}\n\n- Fecha: 2026-12-20\n- Proyecto: demo\n- Tipo: solución\n\n## Qué pasó\n\n${pasado}\n\n## Qué propongo\n\nUn cambio.\n`
type Nota = { texto: string; recomienda?: string; motivo?: string }
const repasoJson = (notas: Record<string, Nota>) =>
  JSON.stringify({
    entradas: Object.fromEntries(Object.entries(notas).map(([id, n]) => [id, { recomienda: 'aprobar', motivo: 'Sirve.', ...n }])),
  })
const notasDe = (textos: Record<string, string>): Record<string, Nota> =>
  Object.fromEntries(Object.entries(textos).map(([id, texto]) => [id, { texto }]))
/** Tres soluciones distintas, ya repasadas. */
const TRES = { uno: SOL('uno'), dos: SOL('dos'), tres: SOL('tres') }
/** Dos con el mismo texto exacto y una aparte. */
const GEMELAS = { uno: SOL('igual'), dos: SOL('igual'), tres: SOL('tres') }

const buzon = ({ archivos }: Mundo, textos: Record<string, string> = TRES) => {
  for (const id of Object.keys(textos)) archivos.set(`buzon\\${id}.md`, propuesta(id))
  archivos.set(REPASO, repasoJson(notasDe(textos)))
}
const CARPETA = (nombre: string) => `buzon\\_curacion\\${nombre}`
/** Carpetas cuyos archivos la base ya tiene iguales. */
const aplicadas = (w: Mundo, ...nombres: string[]) => {
  for (const n of nombres) {
    w.archivos.set(`${CARPETA(n)}\\reglas\\${n}.md`, n)
    w.archivos.set(`reglas\\${n}.md`, n)
  }
}
const TAREAS = 'metricas\\tareas.jsonl'
const tarea = (proyecto: string, mas: object = {}) =>
  JSON.stringify({ fecha: '2026-12-23', proyecto, modelo: 'sonnet', tokens: 1000, resultado: 'aceptado', ...mas })

// ---------- Lo que él hace ----------
const bt = ($: any, args = 'buzón') => $.command.run({ command: 'panel', args })
const abrirPanel = async ($: any, args = 'buzón') => {
  await bt($, args)

  return $.ui.mount(PANE)
}
const finDeTurno = ($: any) => $.turn.complete({ answer: 'listo', durationMs: 1, isAborted: false, reason: 'answer', turnId: 't1' })
const abrir = async ($: any, ui: any, id: string, grupo = 'solucion') => {
  await bt($)
  await ui.press({ key: `grupo-${grupo}` })
  await ui.press({ key: `ver-${id}` })
}
const teclear = (ui: any, id: string, text: string) => ui.input({ key: `nota-${id}`, text, kind: 'change' })
const conEnter = async (ui: any, id: string, text: string) => {
  await teclear(ui, id, text)
  await ui.input({ key: `nota-${id}`, text, kind: 'submit' })
}
const votar = async (ui: any, w: Mundo, voto: 'aprobar' | 'luego' | 'descartar') => {
  await w.reloj.advance(ESPERA_LARGA)
  await pulsarVoto(ui, voto)
}
const decidirUna = async ($: any, ui: any, w: Mundo, id: string, voto: 'aprobar' | 'luego' | 'descartar') => {
  await abrir($, ui, id)
  await votar(ui, w, voto)
}
const aceptarTodas = async ($: any, ui: any) => {
  await bt($)
  await ui.press({ key: 'grupo-solucion' })
  await ui.press({ key: 'aceptar-solucion' })
}
const alResumen = async ($: any, ui: any) => {
  await bt($)
  await ui.press({ key: 'ver-y-mandar' })
}
const preparar = async ($: any, ui: any) => {
  await alResumen($, ui)
  await ui.press({ key: (await ui.find({ key: 'mandar' })) === undefined ? 'mandar-otra-vez' : 'mandar' })
}
/** Pulsa Enter en su cuadro: sale lo que de verdad dice, también lo que el cuadro enseñaba encogido. */
const enviar = async ($: any, { m }: Mundo) => {
  const text = m.borrador.replace(/\[Texto pegado #\d+\]/g, marca => m.pegados.get(marca) ?? marca)
  m.borrador = ''
  await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })

  return text
}

// ---------- Lo que él ve y lo que queda ----------
const textos = async (ui: any): Promise<string> => (await ui.findAll({ type: 'Text' })).map((t: any) => t.text).join('\n')
const campo = async (ui: any) => {
  const hallado = await ui.find({ type: 'Input' })

  return [hallado?.key, hallado?.props.value]
}
const etiqueta = async (ui: any) => (await botonVoto(ui, 'aprobar'))?.props.label
const guardadas = ({ almacen }: Mundo) => (almacen.get('decisiones') ?? {}) as Record<string, any>
const veces = (texto: string, trozo: string) => texto.split(trozo).length - 1
const aplicaciones = ({ m }: Mundo) => m.lanzados.filter(a => a.includes('-Command'))

// =====================================================================================================================
// 1. Lo escrito en la nota sin pulsar Enter
// =====================================================================================================================
test('[1a] «Aceptar las N» no cuenta ni acepta la que tiene algo escrito', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'uno')
  await teclear(ui, 'uno', 'ponle fecha')
  await ui.press({ key: 'volver' })
  expect((await ui.find({ key: 'aceptar-solucion' }))?.props.label).toBe('Aceptar las 2')

  await ui.press({ key: 'aceptar-solucion' })
  expect(Object.keys(guardadas(w)).sort()).toEqual(['dos', 'tres'])
  await abrir($, ui, 'uno')
  expect(await campo(ui)).toEqual(['nota-uno', 'ponle fecha'])
})

test('[1b] la gemela que tiene algo escrito no se decide con la otra y conserva su texto', async ($, on) => {
  const w = mundo(on)
  buzon(w, GEMELAS)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'en esta sí cambia')
  await ui.press({ key: 'anterior' })
  await votar(ui, w, 'aprobar')

  expect(Object.keys(guardadas(w))).toEqual(['uno'])
  expect(await campo(ui)).toEqual(['nota-dos', 'en esta sí cambia'])
})

const SALIDAS: [string, ($: any, ui: any) => Promise<unknown>][] = [
  ['«volver»', (_, ui) => ui.press({ key: 'volver' })],
  ['«La anterior»', (_, ui) => ui.press({ key: 'anterior' })],
  ['«La siguiente»', (_, ui) => ui.press({ key: 'siguiente-entrada' })],
  ['/panel llave', $ => bt($, 'llave')],
  ['/panel con una búsqueda', $ => bt($, 'acentos')],
]
for (const [nombre, salir] of SALIDAS) {
  test(`[1c] en una aprobada, salir con ${nombre} guarda el cambio escrito y ya no va como «tal cual»`, async ($, on) => {
    const w = mundo(on)
    buzon(w)
    const ui = await abrirPanel($)
    await decidirUna($, ui, w, 'dos', 'aprobar')
    await abrir($, ui, 'dos')
    await teclear(ui, 'dos', 'solo en días hábiles')
    await salir($, ui)

    expect(guardadas(w).dos?.nota).toBe('solo en días hábiles')
    await alResumen($, ui)
    expect(await textos(ui)).toContain('Con un cambio tuyo (1)')
    expect(await textos(ui)).toContain('Tu nota: solo en días hábiles')
    await ui.press({ key: 'mandar' })
    expect(w.m.borrador).toContain('- `dos`: «solo en días hábiles»')
    expect(w.m.borrador).not.toContain('APRUEBO TAL CUAL')
  })
}

test('[1c] salir también guarda el cambio si, mientras escribía, se movió la historia de la propuesta y no su texto', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await decidirUna($, ui, w, 'dos', 'aprobar')
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'solo en días hábiles')
  w.archivos.set('buzon\\dos.md', propuesta('dos', 'Algo pasó. Un agente añadió un renglón.'))
  await finDeTurno($)
  await ui.press({ key: 'volver' })

  expect(guardadas(w).dos?.nota).toBe('solo en días hábiles')
  await alResumen($, ui)
  expect(await textos(ui)).toContain('Tu nota: solo en días hábiles')
})

test('[1d] en una sin decidir, salir no decide nada y al volver el texto sigue en el campo', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'todavía lo pienso')
  await ui.press({ key: 'siguiente-entrada' })
  await bt($, 'inicio')

  expect(guardadas(w)).toEqual({})
  await abrir($, ui, 'dos')
  expect(await campo(ui)).toEqual(['nota-dos', 'todavía lo pienso'])
})

test('[1e] una nota de 2001 letras en una aprobada no se guarda al salir, y al preparar se dice en cuál quedó', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await decidirUna($, ui, w, 'dos', 'aprobar')
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'a'.repeat(2001))
  await ui.press({ key: 'volver' })
  expect(guardadas(w).dos?.nota).toBe('')

  await preparar($, ui)
  expect(w.m.borrador).toBe('')
  expect(w.m.copiados).toEqual([])
  expect(await textos(ui)).toContain('En «DOS» dejaste un cambio sin guardar.')
})

test('[1f] «Deshacer» un cambio puesto con Enter deja la aprobación tal cual, el texto en el campo, y salir no la cambia', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await decidirUna($, ui, w, 'dos', 'aprobar')
  const aprobada = guardadas(w).dos
  await abrir($, ui, 'dos')
  await w.reloj.advance(ESPERA_LARGA)
  await conEnter(ui, 'dos', 'con la fecha')
  expect(guardadas(w).dos?.nota).toBe('con la fecha')

  await ui.press({ key: 'deshacer' })
  expect(guardadas(w).dos).toEqual(aprobada)
  expect(await campo(ui)).toEqual(['nota-dos', 'con la fecha'])
  await ui.press({ key: 'volver' })
  expect(guardadas(w).dos).toEqual(aprobada)
})

test('[1g] «Deshacer» no pisa lo que ya escribió de nuevo en esa propuesta', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'lo primero')
  await votar(ui, w, 'luego')
  await ui.press({ key: 'anterior' })
  await teclear(ui, 'dos', 'lo segundo, ya pensado')
  await ui.press({ key: 'deshacer' })

  expect(guardadas(w)).toEqual({})
  expect(await campo(ui)).toEqual(['nota-dos', 'lo segundo, ya pensado'])
})

// =====================================================================================================================
// 2. El repaso cambia entre la lista y abrir la propuesta
// =====================================================================================================================
const rehacer = (w: Mundo, cambios: Record<string, Partial<Nota>>) => {
  const notas = notasDe(TRES)
  for (const [id, c] of Object.entries(cambios)) notas[id] = { ...notas[id]!, ...c }
  w.archivos.set(REPASO, repasoJson(notas))
}
/** Enseña la lista con el repaso de antes, lo rehace en el disco sin que termine ningún turno, y abre «dos». */
const abrirTrasRehacer = async ($: any, w: Mundo, cambios: Record<string, Partial<Nota>>) => {
  buzon(w)
  const ui = await abrirPanel($)
  await ui.press({ key: 'grupo-solucion' })
  rehacer(w, cambios)
  await ui.press({ key: 'ver-dos' })

  return ui
}

test('[2] con texto, recomendación y motivo nuevos se ve todo lo nuevo, y la aprobación cuenta', async ($, on) => {
  const w = mundo(on)
  const ui = await abrirTrasRehacer($, w, { dos: { texto: SOL('dos, corregida'), recomienda: 'descartar', motivo: 'Ya no sirve.' } })

  expect(await textos(ui)).toContain('dos, corregida')
  expect(await textos(ui)).toContain('Yo la descartaría')
  expect(await textos(ui)).toContain('Ya no sirve.')
  await votar(ui, w, 'aprobar')
  await finDeTurno($)
  await alResumen($, ui)
  expect(await textos(ui)).toContain('Apruebas (1)')
})

test('[2] si solo cambiaron la recomendación y el motivo, también se ven los nuevos', async ($, on) => {
  const w = mundo(on)
  const ui = await abrirTrasRehacer($, w, { dos: { recomienda: 'descartar', motivo: 'Ya no sirve.' } })

  expect(await textos(ui)).toContain('Yo la descartaría')
  expect(await textos(ui)).toContain('Ya no sirve.')
})

test('[2] un «Luego» dado sobre la propuesta abierta después de rehacer el repaso no se vuelve a preguntar', async ($, on) => {
  const w = mundo(on)
  const ui = await abrirTrasRehacer($, w, { tres: { motivo: 'Otro motivo, en otra propuesta.' } })
  await votar(ui, w, 'luego')
  await finDeTurno($)

  await abrir($, ui, 'dos')
  expect(await textos(ui)).not.toContain('La dejaste para luego.')
  expect(await textos(ui)).toContain('Para luego')
})

// =====================================================================================================================
// 3. «Deshacer» y lo que otra ventana decidió después
// =====================================================================================================================
/** Acepta las tres aquí y, en otra ventana, descarta «dos». */
const tresYOtraDescarta = async ($: any, w: Mundo) => {
  buzon(w)
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  const suya = { ...guardadas(w).dos, voto: 'descartar', huella: null, enBloque: false }
  w.otraVentana('decisiones', { ...guardadas(w), dos: suya })

  return { ui, suya }
}

test('[3] deshace lo demás del grupo, respeta lo de la otra ventana y se lo dice', async ($, on) => {
  const w = mundo(on)
  const { ui, suya } = await tresYOtraDescarta($, w)
  await ui.press({ key: 'deshacer' })

  expect(guardadas(w)).toEqual({ dos: suya })
  expect(await textos(ui)).toContain('En otra ventana ya habías cambiado')
  expect(await textos(ui)).toContain('Eso lo dejé como está.')
})

test('[3] el aviso de la otra ventana se lee bien cuando es una sola', async ($, on) => {
  const w = mundo(on)
  const { ui } = await tresYOtraDescarta($, w)
  await ui.press({ key: 'deshacer' })

  expect(await textos(ui)).toContain('En otra ventana ya habías cambiado una de estas. Eso lo dejé como está.')
})

// =====================================================================================================================
// 4. El cuadro encoge un mensaje largo
// =====================================================================================================================
test('[4] encogido: sabe que está ahí, lo sustituye sin duplicar y al mandarlo anota todas', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  w.m.encoge = true
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  expect(w.m.borrador).toMatch(/^\[Texto pegado #\d+\]$/)
  expect(await textos(ui)).toContain('El mensaje está en tu cuadro, sin mandar')

  await decidirUna($, ui, w, 'dos', 'descartar')
  await preparar($, ui)
  expect(w.m.borrador).toMatch(/^\[Texto pegado #\d+\]$/)
  const salio = await enviar($, w)
  expect(veces(salio, 'decisiones sobre el buzón')).toBe(1)
  await alResumen($, ui)
  expect(await textos(ui)).toContain('Ya lo mandaste')
})

test('[4] encogido y con algo suyo en el cuadro: prepararlo tres veces no le borra lo que escribió ni duplica', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  w.m.encoge = true
  w.m.borrador = 'Antes de eso, revisa el correo.'
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  await decidirUna($, ui, w, 'dos', 'descartar')
  await preparar($, ui)
  await decidirUna($, ui, w, 'tres', 'luego')
  await preparar($, ui)

  expect(w.m.borrador).toContain('Antes de eso, revisa el correo.')
  expect(veces(w.m.borrador, '[Texto pegado')).toBe(1)
})

// =====================================================================================================================
// 5. Los cambios preparados
// =====================================================================================================================
const enLlave = async ($: any, w: Mundo) => {
  w.archivos.set(`${CARPETA('2026-12-23')}\\reglas\\n.md`, 'uno')

  return abrirPanel($, 'llave')
}
const YA_NO_SON = 'Lo preparado acaba de cambiar.'

test('[5] si cambian con la pantalla abierta, avisa al terminar el turno y «Aplicar» espera 1.5 segundos', async ($, on) => {
  const w = mundo(on)
  const ui = await enLlave($, w)
  w.archivos.set(`${CARPETA('2026-12-23')}\\reglas\\n.md`, 'dos')
  await finDeTurno($)
  expect(await textos(ui)).toContain(YA_NO_SON)

  await w.reloj.advance(1499)
  await ui.press({ key: 'aplicar-2026-12-23' })
  expect(aplicaciones(w)).toEqual([])
  await w.reloj.advance(1)
  await ui.press({ key: 'aplicar-2026-12-23' })
  expect(aplicaciones(w)).toEqual([argvAplicar(BASE, '2026-12-23')])
})

test('[5] una carpeta preparada que aparece con la pantalla abierta también es un cambio: avisa y «Aplicar» espera', async ($, on) => {
  const w = mundo(on)
  const ui = await enLlave($, w)
  w.archivos.set(`${CARPETA('2026-12-24')}\\reglas\\otra.md`, 'nueva')
  await finDeTurno($)

  expect(await textos(ui)).toContain(YA_NO_SON)
  await ui.press({ key: 'aplicar-2026-12-24' })
  expect(aplicaciones(w)).toEqual([])
})

test('[5] una carpeta ya aplicada que vuelve a cambiar con la pantalla abierta también avisa y «Aplicar» espera', async ($, on) => {
  const w = mundo(on)
  aplicadas(w, '2026-12-23')
  const ui = await abrirPanel($, 'llave')
  w.archivos.set(`${CARPETA('2026-12-23')}\\reglas\\2026-12-23.md`, 'otra cosa')
  await finDeTurno($)

  expect(await textos(ui)).toContain(YA_NO_SON)
  await ui.press({ key: 'aplicar-2026-12-23' })
  expect(aplicaciones(w)).toEqual([])
})

test('[5] «Copiar el comando» de una carpeta que cambió no copia y avisa', async ($, on) => {
  const w = mundo(on)
  const ui = await enLlave($, w)
  w.archivos.set(`${CARPETA('2026-12-23')}\\reglas\\n.md`, 'dos')
  await ui.press({ key: 'copiar-2026-12-23' })

  expect(w.m.copiados).toEqual([])
  expect(await textos(ui)).toContain(YA_NO_SON)

  // Pulsar otra vez enseguida tampoco copia: taparía el aviso sin que lo haya leído.
  await w.reloj.advance(1499)
  await ui.press({ key: 'copiar-2026-12-23' })
  expect(w.m.copiados).toEqual([])
  expect(await textos(ui)).toContain(YA_NO_SON)
  await w.reloj.advance(1)
  await ui.press({ key: 'copiar-2026-12-23' })
  expect(w.m.copiados).toHaveLength(1)
})

test('[5] un archivo preparado con un carácter invisible en el nombre no ofrece «Aplicar»', async ($, on) => {
  const w = mundo(on)
  w.archivos.set(`${CARPETA('2026-12-23')}\\reglas\\n\u200B.md`, 'uno')
  const ui = await abrirPanel($, 'llave')

  expect(await textos(ui)).toContain('Alguno no se puede ver completo')
  expect(await ui.find({ key: 'aplicar-2026-12-23' })).toBeUndefined()
})

// =====================================================================================================================
// 6. No se pudo guardar qué se mandó
// =====================================================================================================================
const NO_ANOTE = 'Ya lo mandaste, pero no pude anotarlo.'

/** Manda las tres decisiones cuando lo mandado ya no se deja guardar. */
const mandarSinPoderAnotar = async ($: any, w: Mundo) => {
  buzon(w)
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  w.m.noGuarda.add('enviado')
  await enviar($, w)

  return ui
}

test('[6] si no se puede guardar qué se mandó, se le dice y ahí mismo figura como mandado', async ($, on) => {
  const ui = await mandarSinPoderAnotar($, mundo(on))

  expect(await textos(ui)).toContain(NO_ANOTE)
  expect(await textos(ui)).toContain('Ya lo mandaste')
})

test('[6] aunque termine un turno, en esa ventana no se le vuelven a pedir las decisiones', async ($, on) => {
  const ui = await mandarSinPoderAnotar($, mundo(on))
  await finDeTurno($)
  await alResumen($, ui)
  expect(await textos(ui)).toContain('Ya lo mandaste')
  expect(await ui.find({ key: 'mandar' })).toBeUndefined()
})

test('[6] lo mismo con lo del gasto: en esa ventana no se le vuelve a pedir', async ($, on) => {
  const w = mundo(on)
  w.archivos.set(TAREAS, tarea('demo'))
  const ui = await abrirPanel($, 'gasto')
  await ui.press({ key: 'ir-valorar' })
  await ui.press({ key: 'valor-demo-si' })
  await ui.press({ key: 'mandar-valores' })
  w.m.noGuarda.add('valores')
  await enviar($, w)
  expect(await textos(ui)).toContain(NO_ANOTE)

  await finDeTurno($)
  expect(await textos(ui)).toContain('Ya lo mandaste')
  expect(await ui.find({ key: 'mandar-valores' })).toBeUndefined()
})

// =====================================================================================================================
// 7. valio verdadero o falso
// =====================================================================================================================
test('[7] de las tareas con valio true o false no se vuelve a preguntar', async ($, on) => {
  const w = mundo(on)
  w.archivos.set(TAREAS, [tarea('con-si', { valio: true }), tarea('con-no', { valio: false }), tarea('falta', { valio: '' })].join('\n'))
  const ui = await abrirPanel($, 'gasto')
  expect(await textos(ui)).toContain('¿Valió la pena? Falta 1 proyecto.')

  await ui.press({ key: 'ir-valorar' })
  expect(await ui.find({ key: 'valor-falta-si' })).toBeDefined()
  expect(await ui.find({ key: 'valor-con-si-si' })).toBeUndefined()
  expect(await ui.find({ key: 'valor-con-no-si' })).toBeUndefined()
})

// =====================================================================================================================
// 8. «Luego» y el repaso rehecho
// =====================================================================================================================
const conLuego = async ($: any, w: Mundo) => {
  buzon(w)
  const ui = await abrirPanel($)
  await decidirUna($, ui, w, 'dos', 'luego')

  return ui
}

test('[8] si el repaso se rehace el mismo día con el mismo nombre, el «Luego» se vuelve a preguntar', async ($, on) => {
  const w = mundo(on)
  const ui = await conLuego($, w)
  rehacer(w, { tres: { motivo: 'Lo pensé mejor.' } })
  await finDeTurno($)

  await abrir($, ui, 'dos')
  expect(await textos(ui)).toContain('La dejaste para luego.')
  expect(await textos(ui)).not.toContain('Para luego')
})

test('[8] si el repaso rehecho es idéntico, el «Luego» sigue', async ($, on) => {
  const w = mundo(on)
  const ui = await conLuego($, w)
  rehacer(w, {})
  await finDeTurno($)

  await abrir($, ui, 'dos')
  expect(await textos(ui)).toContain('Para luego')
  expect(await textos(ui)).not.toContain('La dejaste para luego.')
})

// =====================================================================================================================
// 9. Un mensaje en el cuadro y el siguiente solo copiado
// =====================================================================================================================
test('[9] mandar el viejo del cuadro anota lo que decía el viejo', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  await decidirUna($, ui, w, 'dos', 'descartar')
  w.m.llenado = false
  await preparar($, ui)
  expect(w.m.copiados).toHaveLength(1)

  await enviar($, w)
  w.m.llenado = true
  await alResumen($, ui)
  expect(await textos(ui)).toContain('la cambiaste')
  await ui.press({ key: 'mandar' })
  expect(w.m.borrador).toContain('Cambio mis decisiones sobre el buzón de «Atlas»: 1 descartada.')
  expect(w.m.borrador).toContain('Las otras 2 que ya te mandé siguen igual.')
})

// =====================================================================================================================
// 10. El gasto contestado en otra ventana
// =====================================================================================================================
test('[10] va en el mensaje lo que se contestó en otra ventana, no lo que esta recordaba', async ($, on) => {
  const w = mundo(on)
  w.archivos.set(TAREAS, [tarea('demo'), tarea('otro')].join('\n'))
  const ui = await abrirPanel($, 'gasto')
  await ui.press({ key: 'ir-valorar' })
  await ui.press({ key: 'valor-demo-si' })
  await ui.press({ key: 'valor-otro-si' })
  const mios = w.almacen.get('valores') as Record<string, object>
  w.otraVentana('valores', { ...mios, demo: { ...mios.demo, valor: 'no' } })
  await ui.press({ key: 'mandar-valores' })

  expect(w.m.borrador).toContain('- `demo`: no valió la pena')
  expect(w.m.borrador).toContain('- `otro`: sí valió la pena')
})

// =====================================================================================================================
// 11. Borra un renglón y corrige la cuenta a mano
// =====================================================================================================================
const sinElDos = (texto: string) => texto.replace(/- `dos` · \w+\n/, '').replace('sin abrir cada una (3):', 'sin abrir cada una (2):')

test('[11] los demás renglones cuentan como mandados y el borrado no', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  w.m.borrador = sinElDos(w.m.borrador)
  expect(w.m.borrador).toContain('(2):\n- `uno`')
  await enviar($, w)

  await preparar($, ui)
  expect(w.m.borrador).toContain('- `dos` · ')
  expect(w.m.borrador).not.toContain('- `uno`')
  expect(w.m.borrador).not.toContain('- `tres`')
})

// =====================================================================================================================
// 12. El portapapeles truena
// =====================================================================================================================
const NO_COPIE = 'no pude copiar. Cópialo tú'

test('[12] copiar un comando con el portapapeles roto lo dice y enseña el comando', async ($, on) => {
  const w = mundo(on)
  const ui = await enLlave($, w)
  w.m.portapapelesTruena = true

  await ui.press({ key: 'copiar-2026-12-23' })
  expect(await textos(ui)).toContain(NO_COPIE)
  expect(await textos(ui)).toContain(comandoWinR(BASE, 'Aplicar', '2026-12-23')!)
  await ui.press({ key: 'copiar-abrir' })
  expect(await textos(ui)).toContain(comandoWinR(BASE, 'Abrir')!)
})

// =====================================================================================================================
// 13. «Aprobar» y «Con cambio»
// =====================================================================================================================
test('[13] el botón cambia tras 400 ms sin teclear, no se dibuja antes, y al borrar todo regresa', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'c')
  await w.reloj.advance(300)
  await teclear(ui, 'dos', 'co')
  await w.reloj.advance(399)
  // El campo tampoco se redibujó: un dibujo a media palabra le borraría letras.
  expect([await etiqueta(ui), (await campo(ui))[1]]).toEqual(['Aprobar', ''])
  await w.reloj.advance(1)
  expect([await etiqueta(ui), (await campo(ui))[1]]).toEqual(['Con cambio', 'co'])

  await teclear(ui, 'dos', 'con')
  await w.reloj.advance(400)
  expect((await campo(ui))[1]).toBe('co')
  await teclear(ui, 'dos', '')
  await w.reloj.advance(399)
  expect(await etiqueta(ui)).toBe('Con cambio')
  await w.reloj.advance(1)
  expect(await etiqueta(ui)).toBe('Aprobar')
})

// =====================================================================================================================
// 14. Antes de tiempo
// =====================================================================================================================
const ACABA_DE_CAMBIAR = 'Esto acaba de cambiar.'

test('[14] la primera pulsación antes de tiempo no dice nada, la segunda lo explica, y ninguna decide', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await decidirUna($, ui, w, 'uno', 'aprobar')

  await pulsarVoto(ui, 'aprobar')
  expect(await textos(ui)).not.toContain(ACABA_DE_CAMBIAR)
  await pulsarVoto(ui, 'aprobar')
  expect(await textos(ui)).toContain(ACABA_DE_CAMBIAR)
  expect(Object.keys(guardadas(w))).toEqual(['uno'])
})

// =====================================================================================================================
// 15. Pedir que se cierren los cambios aplicados
// =====================================================================================================================
const pedirCierre = async ($: any, ui: any, w: Mundo) => {
  await bt($, 'inicio')
  await ui.press({ key: 'siguiente' })

  return enviar($, w)
}
const ME_TOCA = 'ya me pediste cerrar los cambios aplicados. Me toca comprobarlos y ordenar el buzón.'

test('[15] tras mandar el cierre, el inicio deja de pedirlo y dice que le toca a Claude', async ($, on) => {
  const w = mundo(on)
  aplicadas(w, '2026-12-23')
  const ui = await abrirPanel($, 'inicio')
  expect((await ui.find({ key: 'siguiente' }))?.props.label).toBe('Pedirlo')
  await pedirCierre($, ui, w)

  expect(await textos(ui)).toContain(ME_TOCA)
  expect((await ui.find({ key: 'siguiente' }))?.props.label).not.toBe('Pedirlo')
})

test('[15] con dos carpetas aplicadas, pedidas las dos, no vuelve a pedir la primera', async ($, on) => {
  const w = mundo(on)
  aplicadas(w, '2026-12-22', '2026-12-23')
  const ui = await abrirPanel($, 'inicio')
  expect(await pedirCierre($, ui, w)).toContain('`2026-12-23`')
  expect(await pedirCierre($, ui, w)).toContain('`2026-12-22`')

  await bt($, 'inicio')
  expect((await ui.find({ key: 'siguiente' }))?.props.label).not.toBe('Pedirlo')
  expect(await textos(ui)).toContain(ME_TOCA)
})

// =====================================================================================================================
// 16. Combinadas
// =====================================================================================================================
test('[16] otra ventana, «Deshacer» y nota escrita: queda lo de la otra y su texto vuelve al campo', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'con un ejemplo')
  await votar(ui, w, 'aprobar')
  const suya = { ...guardadas(w).dos, voto: 'descartar', huella: null, nota: '' }
  w.otraVentana('decisiones', { dos: suya })
  await ui.press({ key: 'deshacer' })

  expect(guardadas(w)).toEqual({ dos: suya })
  expect(await campo(ui)).toEqual(['nota-dos', 'con un ejemplo'])
  await ui.press({ key: 'volver' })
  expect(guardadas(w)).toEqual({ dos: suya })
})

test('[16] repaso rehecho y «Aceptar las N» sobre la lista vieja: la que cambió se vuelve a preguntar y no se manda', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await ui.press({ key: 'grupo-solucion' })
  rehacer(w, { dos: { texto: SOL('dos, ahora dice otra cosa') } })
  await ui.press({ key: 'aceptar-solucion' })
  await finDeTurno($)

  await preparar($, ui)
  expect(w.m.borrador).toContain('- `uno` · ')
  expect(w.m.borrador).toContain('- `tres` · ')
  expect(w.m.borrador).not.toContain('- `dos`')
  await abrir($, ui, 'dos')
  expect(await textos(ui)).toContain('El texto cambió desde que la aprobaste.')
})

test('[16] mensaje encogido y corrección posterior: el segundo lleva solo lo cambiado y queda anotado', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  w.m.encoge = true
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  await enviar($, w)
  await decidirUna($, ui, w, 'dos', 'descartar')
  await preparar($, ui)
  const salio = await enviar($, w)

  expect(salio).toContain('Cambio mis decisiones sobre el buzón de «Atlas»: 1 descartada.')
  expect(salio).not.toContain('- `uno`')
  await alResumen($, ui)
  expect(await textos(ui)).toContain('Ya lo mandaste')
})

test('[16] gemela con nota, «Aceptar las N» y «Deshacer»: nada queda decidido y la nota sigue', async ($, on) => {
  const w = mundo(on)
  buzon(w, { uno: SOL('igual'), dos: SOL('igual'), tres: SOL('tres'), cuatro: SOL('cuatro') })
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'esta va distinta')
  await ui.press({ key: 'volver' })
  await ui.press({ key: 'aceptar-solucion' })
  expect(Object.keys(guardadas(w)).sort()).toEqual(['cuatro', 'tres', 'uno'])

  await ui.press({ key: 'deshacer' })
  expect(guardadas(w)).toEqual({})
  await abrir($, ui, 'dos')
  expect(await campo(ui)).toEqual(['nota-dos', 'esta va distinta'])
})

test('[16] renglón borrado, cuenta corregida y el siguiente solo copiado: del viejo se anota lo que iba', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  w.m.borrador = sinElDos(w.m.borrador)
  await decidirUna($, ui, w, 'tres', 'descartar')
  w.m.llenado = false
  await preparar($, ui)
  await enviar($, w)

  w.m.llenado = true
  await preparar($, ui)
  expect(w.m.borrador).toContain('- `dos` · ')
  expect(w.m.borrador).toContain('- `tres`')
  expect(w.m.borrador).not.toContain('- `uno`')
})

test('[16] aprobada y ya mandada, cambio escrito y salida con /panel: sale como corrección y con su cambio', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  await enviar($, w)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'mejor con ejemplo')
  await bt($, 'gasto')

  await preparar($, ui)
  expect(w.m.borrador).toContain('Cambio mis decisiones')
  expect(w.m.borrador).toContain('- `dos`: «mejor con ejemplo»')
  expect(w.m.borrador).not.toContain('APRUEBO')
})

// =====================================================================================================================
// 17. Dos propuestas con el mismo texto
// =====================================================================================================================
const JUNTAS = 'las decides juntas'

test('[17] si en la otra dejó algo escrito, no dice que se deciden juntas', async ($, on) => {
  const w = mundo(on)
  buzon(w, GEMELAS)
  const ui = await abrirPanel($)
  await abrir($, ui, 'uno')
  expect(await textos(ui)).toContain(JUNTAS)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'en esta sí cambia')
  await ui.press({ key: 'anterior' })
  expect(await textos(ui)).not.toContain(JUNTAS)
})

test('[17] un cambio en una no toca la otra, que ya aprobó aparte', async ($, on) => {
  const w = mundo(on)
  buzon(w, GEMELAS)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'en esta sí cambia')
  await ui.press({ key: 'anterior' })
  await votar(ui, w, 'aprobar')
  expect([guardadas(w).uno?.nota, guardadas(w).dos]).toEqual(['', undefined])

  await votar(ui, w, 'aprobar')
  expect([guardadas(w).uno?.nota, guardadas(w).dos?.nota]).toEqual(['', 'en esta sí cambia'])
  await abrir($, ui, 'uno')
  await teclear(ui, 'uno', 'cambio de uno')
  await ui.press({ key: 'volver' })
  expect([guardadas(w).uno?.nota, guardadas(w).dos?.nota]).toEqual(['cambio de uno', 'en esta sí cambia'])
})

test('[17] escribir y borrar en una no quita después el cambio que pidió en la otra', async ($, on) => {
  const w = mundo(on)
  buzon(w, GEMELAS)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'x')
  await teclear(ui, 'dos', '')
  await ui.press({ key: 'anterior' })
  await teclear(ui, 'uno', 'ponle fecha')
  await votar(ui, w, 'aprobar')
  expect([guardadas(w).uno?.nota, guardadas(w).dos?.nota]).toEqual(['ponle fecha', 'ponle fecha'])

  await abrir($, ui, 'dos')
  expect(await campo(ui)).toEqual(['nota-dos', 'ponle fecha'])
  await ui.press({ key: 'volver' })
  expect([guardadas(w).uno?.nota, guardadas(w).dos?.nota]).toEqual(['ponle fecha', 'ponle fecha'])
})

// =====================================================================================================================
// 18. Lo que queda a medias en el campo
// =====================================================================================================================
const SIN_GUARDAR = 'En «DOS» dejaste un cambio sin guardar.'

test('[18] escribir y borrar en una sin decidir no quita lo que después pidió en otra ventana', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'x')
  await teclear(ui, 'dos', '')
  await ui.press({ key: 'volver' })
  w.otraVentana('decisiones', { dos: { voto: 'aprobar', huella: huella(TRES.dos), nota: 'ponle fecha', enBloque: false, repaso: null } })
  await finDeTurno($)

  await abrir($, ui, 'dos')
  expect(await campo(ui)).toEqual(['nota-dos', 'ponle fecha'])
  await ui.press({ key: 'volver' })
  expect(guardadas(w).dos?.nota).toBe('ponle fecha')
})

test('[18] borrado su cambio, cuando el botón ya dice «Aprobar», pulsarlo aprueba', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await w.reloj.advance(ESPERA_LARGA)
  await conEnter(ui, 'dos', 'con la fecha')
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', '')
  await w.reloj.advance(ESPERA_LARGA)
  expect(await etiqueta(ui)).toBe('Aprobar')
  await votar(ui, w, 'aprobar')
  expect([guardadas(w).dos?.voto, guardadas(w).dos?.nota]).toEqual(['aprobar', ''])
})

test('[18] si el botón todavía dice «Con cambio», pulsarlo quita el cambio y no aprueba', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await w.reloj.advance(ESPERA_LARGA)
  await conEnter(ui, 'dos', 'con la fecha')
  await abrir($, ui, 'dos')
  await w.reloj.advance(ESPERA_LARGA)
  await teclear(ui, 'dos', '')
  await pulsarVoto(ui, 'aprobar')
  expect(guardadas(w)).toEqual({})
  // Y si insiste enseguida, tampoco: que mire cómo quedó.
  await pulsarVoto(ui, 'aprobar')
  expect(await textos(ui)).not.toContain(ACABA_DE_CAMBIAR)
  await pulsarVoto(ui, 'aprobar')
  expect(await textos(ui)).toContain(ACABA_DE_CAMBIAR)
  expect(guardadas(w)).toEqual({})
})

test('[18] lo mismo en una sin decidir: borrar lo escrito y pulsar «Con cambio» no la aprueba; pulsar «Aprobar», sí', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await w.reloj.advance(ESPERA_LARGA)
  await teclear(ui, 'dos', 'ponle')
  await w.reloj.advance(ESPERA_LARGA)
  await teclear(ui, 'dos', '')
  expect(await etiqueta(ui)).toBe('Con cambio')
  await pulsarVoto(ui, 'aprobar')
  expect(guardadas(w)).toEqual({})
  expect(await textos(ui)).toContain(ACABA_DE_CAMBIAR)
  expect(await etiqueta(ui)).toBe('Aprobar')
  await pulsarVoto(ui, 'aprobar')
  expect([guardadas(w).dos?.voto, guardadas(w).dos?.nota]).toEqual(['aprobar', ''])
})

test('[18] dejar lo mismo que ya decía su nota no cuenta como algo a medias', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await w.reloj.advance(ESPERA_LARGA)
  await conEnter(ui, 'dos', 'con la fecha')
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'con la fechaa')
  await teclear(ui, 'dos', 'con la fecha')
  await ui.press({ key: 'volver' })
  expect(await textos(ui)).not.toContain('dejaste algo escrito')
})

test('[18] una nota que no cabe en una ya decidida: al salir se le dice, y el mensaje escrito deja de estar al día', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await decidirUna($, ui, w, 'dos', 'aprobar')
  await preparar($, ui)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'a'.repeat(2001))
  await ui.press({ key: 'volver' })
  expect(await textos(ui)).toContain(SIN_GUARDAR)

  await alResumen($, ui)
  expect(await textos(ui)).toContain('El mensaje de antes ya no está al día')
  expect(await textos(ui)).not.toContain('Léelo y mándalo')
  await bt($, 'inicio')
  expect(await textos(ui)).toContain('Ponlas al día antes de mandar el mensaje.')
})

test('[18] si el almacén no deja guardar al salir, se le dice; cuando vuelve, basta con abrirla y salir', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await decidirUna($, ui, w, 'dos', 'aprobar')
  await preparar($, ui)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'solo en días hábiles')
  w.m.noGuarda.add('decisiones')
  await ui.press({ key: 'volver' })
  expect(await textos(ui)).toContain(SIN_GUARDAR)

  w.m.noGuarda.delete('decisiones')
  await abrir($, ui, 'dos')
  expect(await campo(ui)).toEqual(['nota-dos', 'solo en días hábiles'])
  await ui.press({ key: 'volver' })
  expect(guardadas(w).dos?.nota).toBe('solo en días hábiles')
  expect(await textos(ui)).not.toContain(SIN_GUARDAR)
})

test('[18] si la propuesta sale del buzón y vuelve, lo que tenía escrito sigue', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'algo mío')
  w.archivos.delete('buzon\\dos.md')
  await finDeTurno($)
  await ui.press({ key: 'ver-buzon' })
  w.archivos.set('buzon\\dos.md', propuesta('dos'))
  await abrir($, ui, 'dos')
  expect(await campo(ui)).toEqual(['nota-dos', 'algo mío'])
})

// =====================================================================================================================
// 19. El mensaje que va en camino, y lo que él tenía en su cuadro
// =====================================================================================================================
/** Lo que mande de aquí en adelante no entra hasta que se llame a lo que devuelve. */
const enCamino = ({ m }: Mundo) => {
  let soltar: () => void = () => undefined
  m.puerta = new Promise<void>(listo => {
    soltar = listo
  })

  return () => soltar()
}

test('[19] si un turno termina mientras su mensaje entra, se anota lo que mandó', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const soltar = enCamino(w)
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  const sale = enviar($, w)
  await finDeTurno($)
  soltar()
  await sale
  await alResumen($, ui)
  expect(await textos(ui)).toContain('Ya lo mandaste')
  expect(Object.keys((w.almacen.get('enviado') ?? {}) as object)).toHaveLength(3)
})

test('[19] cambia algo y prepara otro mientras el primero va en camino: al entrar ese, el nuevo sigue en su cuadro', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const soltar = enCamino(w)
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  const sale = enviar($, w)
  await decidirUna($, ui, w, 'dos', 'descartar')
  await preparar($, ui)
  const nuevo = w.m.borrador
  soltar()
  await sale
  await alResumen($, ui)
  expect(await textos(ui)).toContain('El mensaje está en tu cuadro, sin mandar')

  // Escribirlo otra vez lo cambia por el de hoy: no lo pone dos veces.
  await ui.press({ key: 'mandar' })
  expect(w.m.borrador).not.toBe(nuevo)
  expect(w.m.borrador).toContain('Cambio mis decisiones')
  expect(veces(w.m.borrador, 'decisiones sobre el buzón de «Atlas»')).toBe(1)
  await enviar($, w)
  await alResumen($, ui)
  expect(await textos(ui)).toContain('Ya lo mandaste')
})

test('[19] si borró el nuevo y mandó el de antes, el panel no dice que el nuevo sigue en su cuadro', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  const primero = w.m.borrador
  w.m.borrador = ''
  await decidirUna($, ui, w, 'dos', 'descartar')
  await preparar($, ui)
  w.m.borrador = primero
  await enviar($, w)
  await alResumen($, ui)
  expect(await textos(ui)).not.toContain('sin mandar')
  await ui.press({ key: 'mandar' })
  expect(w.m.borrador).toContain('Cambio mis decisiones')
  expect(w.m.borrador).not.toContain('- `uno`')
})

test('[19] quitó todo y el panel ya no tiene nada que decir, pero el mensaje iba en camino: cuenta como mandado', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const soltar = enCamino(w)
  const ui = await abrirPanel($)
  await decidirUna($, ui, w, 'dos', 'aprobar')
  await preparar($, ui)
  const sale = enviar($, w)
  await alResumen($, ui)
  await ui.press({ key: 'deshacer' })
  soltar()
  await sale
  await preparar($, ui)
  expect(w.m.borrador).toContain('retiro 1')
})

test('[19] si él pegó algo largo en su cuadro, no lo reescribe: pone el nuevo debajo y se lo dice', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  w.m.borrador += '\n\nmira esto: [Texto pegado #7 +30 líneas]'
  const antes = w.m.borrador
  await decidirUna($, ui, w, 'dos', 'descartar')
  await preparar($, ui)
  expect(w.m.borrador.startsWith(antes)).toBe(true)
  expect(veces(w.m.borrador, 'decisiones sobre el buzón de «Atlas»')).toBe(2)
  expect(await textos(ui)).toContain('hay algo tuyo que no quise tocar')
})

test('[19] con todo el mensaje encogido y algo suyo debajo, lo cambia sin duplicar', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  w.m.encoge = true
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  w.m.borrador += '\ngracias'
  await decidirUna($, ui, w, 'dos', 'descartar')
  await preparar($, ui)
  expect(w.m.borrador).toMatch(/^\[Texto pegado #\d+\]\ngracias$/)
})

test('[19] decisiones y gasto en un mismo mensaje se anotan los dos', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  w.archivos.set(TAREAS, tarea('demo'))
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  await bt($, 'gasto')
  await ui.press({ key: 'ir-valorar' })
  await ui.press({ key: 'valor-demo-si' })
  await ui.press({ key: 'mandar-valores' })
  await enviar($, w)
  expect((w.almacen.get('valores') as any).demo.mandada).toBe(true)
  expect(Object.keys(w.almacen.get('enviado') as object)).toHaveLength(3)
})

// =====================================================================================================================
// 20. Lo que no se pudo anotar
// =====================================================================================================================
test('[20] un mensaje suyo que no lleva decisiones no repite el aviso', async ($, on) => {
  const w = mundo(on)
  const ui = await mandarSinPoderAnotar($, w)
  await decidirUna($, ui, w, 'dos', 'descartar')
  await alResumen($, ui)
  w.m.borrador = 'oye, qué hora es'
  await enviar($, w)
  expect(await textos(ui)).not.toContain(NO_ANOTE)
})

test('[20] cuando por fin se anota, el aviso se quita', async ($, on) => {
  const w = mundo(on)
  const ui = await mandarSinPoderAnotar($, w)
  w.m.noGuarda.delete('enviado')
  await finDeTurno($)
  expect(Object.keys((w.almacen.get('enviado') ?? {}) as object)).toHaveLength(3)
  expect(await textos(ui)).not.toContain(NO_ANOTE)
})

test('[20] al anotarlo después no pisa lo que otra ventana mandó entre medias', async ($, on) => {
  const w = mundo(on)
  await mandarSinPoderAnotar($, w)
  w.m.noGuarda.delete('enviado')
  w.otraVentana('enviado', { dos: 'clave-de-la-otra' })
  await finDeTurno($)
  const quedo = w.almacen.get('enviado') as Record<string, string>
  expect(quedo.dos).toBe('clave-de-la-otra')
  expect(Object.keys(quedo).sort()).toEqual(['dos', 'tres', 'uno'])
})

// =====================================================================================================================
// 21. «Deshacer» cuando alguna ya salió del buzón
// =====================================================================================================================
for (const sale of ['uno', 'dos']) {
  test(`[21] si «${sale}» salió del buzón, «Deshacer» sigue para las demás y no habla de otra ventana`, async ($, on) => {
    const w = mundo(on)
    buzon(w)
    const ui = await abrirPanel($)
    await aceptarTodas($, ui)
    w.archivos.delete(`buzon\\${sale}.md`)
    await finDeTurno($)
    await bt($)
    expect(await textos(ui)).toContain('Aceptaste 2 propuestas sin abrirlas')
    await ui.press({ key: 'deshacer' })
    expect(guardadas(w)).toEqual({})
    expect(await textos(ui)).not.toContain('En otra ventana')
  })
}

// =====================================================================================================================
// 22. Aplicar lo preparado
// =====================================================================================================================
const LISTO = 'Listo: los cambios ya están en tu base.'

test('[22] si ya la aplicó con el comando copiado, «Aplicar» le dice que está lista', async ($, on) => {
  const w = mundo(on)
  w.archivos.set(`${CARPETA('2026-12-23')}\\reglas\\n.md`, 'uno')
  const ui = await abrirPanel($, 'llave')
  await ui.press({ key: 'copiar-2026-12-23' })
  w.archivos.set('reglas\\n.md', 'uno')
  await ui.press({ key: 'aplicar-2026-12-23' })
  expect(await textos(ui)).toContain(LISTO)
  expect(await textos(ui)).not.toContain(YA_NO_SON)
  expect(aplicaciones(w)).toEqual([])
})

test('[22] si la carpeta ya no está, lo dice y no lanza nada', async ($, on) => {
  const w = mundo(on)
  w.archivos.set(`${CARPETA('2026-12-23')}\\reglas\\n.md`, 'uno')
  const ui = await abrirPanel($, 'llave')
  w.archivos.delete(`${CARPETA('2026-12-23')}\\reglas\\n.md`)
  await ui.press({ key: 'aplicar-2026-12-23' })
  expect(await textos(ui)).toContain('Esos cambios ya no están para aplicar.')
  expect(aplicaciones(w)).toEqual([])
})

test('[22] a medio aplicar no dice que lo preparado cambió, y al terminar dice que está listo', async ($, on) => {
  const w = mundo(on)
  w.archivos.set(`${CARPETA('2026-12-23')}\\reglas\\a.md`, 'a')
  w.archivos.set(`${CARPETA('2026-12-23')}\\reglas\\b.md`, 'b')
  const ui = await abrirPanel($, 'llave')
  await ui.press({ key: 'aplicar-2026-12-23' })
  w.archivos.set('reglas\\a.md', 'a')
  await w.reloj.advance(10_000)
  expect(await textos(ui)).not.toContain(YA_NO_SON)
  w.archivos.set('reglas\\b.md', 'b')
  await w.reloj.advance(10_000)
  expect(await textos(ui)).toContain(LISTO)
})

test('[22] aplicar una más nueva no vuelve a ofrecer la de antes, que la regresaría', async ($, on) => {
  const w = mundo(on)
  w.archivos.set(`${CARPETA('2026-12-22')}\\reglas\\a.md`, 'a')
  w.archivos.set(`${CARPETA('2026-12-22')}\\CAMBIOS.md`, 'v1')
  w.archivos.set('reglas\\a.md', 'a')
  w.archivos.set('CAMBIOS.md', 'v1')
  w.archivos.set(`${CARPETA('2026-12-23')}\\reglas\\b.md`, 'b')
  w.archivos.set(`${CARPETA('2026-12-23')}\\CAMBIOS.md`, 'v1 v2')
  const ui = await abrirPanel($, 'llave')
  await ui.press({ key: 'aplicar-2026-12-23' })
  w.archivos.set('reglas\\b.md', 'b')
  w.archivos.set('CAMBIOS.md', 'v1 v2')
  await w.reloj.advance(10_000)
  expect(await textos(ui)).toContain(LISTO)
  expect(await textos(ui)).not.toContain(YA_NO_SON)
  expect(await ui.find({ key: 'aplicar-2026-12-22' })).toBeUndefined()
  expect(await ui.find({ key: 'copiar-2026-12-22' })).toBeUndefined()
  expect(await textos(ui)).toContain('Aplicarla regresaría lo de antes')
})

test('[22] de dos sin aplicar que traen el mismo archivo solo ofrece la más nueva; si no comparten nada, las dos', async ($, on) => {
  const w = mundo(on)
  w.archivos.set(`${CARPETA('2026-12-22')}\\Reglas\\A.md`, 'a')
  w.archivos.set(`${CARPETA('2026-12-23')}\\reglas\\a.md`, 'a nueva')
  const ui = await abrirPanel($, 'llave')
  expect(await ui.find({ key: 'aplicar-2026-12-22' })).toBeUndefined()
  expect(await ui.find({ key: 'aplicar-2026-12-23' })).toBeDefined()

  w.archivos.delete(`${CARPETA('2026-12-23')}\\reglas\\a.md`)
  w.archivos.set(`${CARPETA('2026-12-23')}\\reglas\\b.md`, 'b')
  await finDeTurno($)
  expect(await ui.find({ key: 'aplicar-2026-12-22' })).toBeDefined()
  expect(await ui.find({ key: 'aplicar-2026-12-23' })).toBeDefined()
})

test('[22] con dos cambios seguidos, la espera cuenta desde el último', async ($, on) => {
  const w = mundo(on)
  const pon = (texto: string) => w.archivos.set(`${CARPETA('2026-12-23')}\\reglas\\n.md`, texto)
  pon('uno')
  const ui = await abrirPanel($, 'llave')
  for (const texto of ['dos', 'tres']) {
    pon(texto)
    await finDeTurno($)
    await w.reloj.advance(1000)
  }
  await ui.press({ key: 'aplicar-2026-12-23' })
  expect(aplicaciones(w)).toEqual([])
  await w.reloj.advance(500)
  await ui.press({ key: 'aplicar-2026-12-23' })
  expect(aplicaciones(w)).toHaveLength(1)
})

test('[22] un cierre pedido se olvida cuando la carpeta se va: otra con el mismo nombre se vuelve a pedir', async ($, on) => {
  const w = mundo(on)
  aplicadas(w, '2026-12-23')
  const ui = await abrirPanel($, 'inicio')
  await pedirCierre($, ui, w)
  w.archivos.delete(`${CARPETA('2026-12-23')}\\reglas\\2026-12-23.md`)
  await finDeTurno($)
  w.archivos.set(`${CARPETA('2026-12-23')}\\reglas\\otra.md`, 'nueva')
  await finDeTurno($)
  w.archivos.set('reglas\\otra.md', 'nueva')
  await finDeTurno($)
  await bt($, 'inicio')
  expect((await ui.find({ key: 'siguiente' }))?.props.label).toBe('Pedirlo')
})

// =====================================================================================================================
// 23. Lo que el panel dice que sigue
// =====================================================================================================================
test('[23] aplicado y pedido el cierre, el inicio no dice que falta preparar lo que mandó', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  await enviar($, w)
  aplicadas(w, '2026-12-23')
  await pedirCierre($, ui, w)
  await bt($, 'inicio')
  expect(await textos(ui)).not.toContain('Me toca preparar')
  expect(await textos(ui)).toContain(ME_TOCA)
})

test('[23] pedido el cierre, si contestó lo del gasto y no lo ha mandado, el inicio le dice eso', async ($, on) => {
  const w = mundo(on)
  aplicadas(w, '2026-12-23')
  w.archivos.set(TAREAS, tarea('demo'))
  const ui = await abrirPanel($, 'inicio')
  await pedirCierre($, ui, w)
  await bt($, 'gasto')
  await ui.press({ key: 'ir-valorar' })
  await ui.press({ key: 'valor-demo-si' })
  await bt($, 'inicio')
  expect(await textos(ui)).toContain('Solo falta mandármelo')
})

test('[23] si solo mandó un cambio suyo, dice que falta enseñarle el texto nuevo, no que ya puede aplicar', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await w.reloj.advance(ESPERA_LARGA)
  await conEnter(ui, 'dos', 'con la fecha')
  await preparar($, ui)
  await enviar($, w)
  expect(await textos(ui)).toContain('Claude escribe el texto nuevo y te lo enseña aquí antes de aplicar nada.')
  expect(await textos(ui)).not.toContain('para que los apliques')
})

// =====================================================================================================================
// 24. Lo que decía el botón, y su cambio borrado
// =====================================================================================================================
const FRANJA = {
  plugin: 'bt-panel',
  component: 'AbovePrompt',
  surface: 'desktop',
  props: { bodyColumns: 80, hasSurvey: false },
} as any
const conCambioGuardado = async ($: any, w: Mundo) => {
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await w.reloj.advance(ESPERA_LARGA)
  await conEnter(ui, 'dos', 'con la fecha')

  return ui
}

test('[24] si solo se redibujó la franja, el botón que todavía dice «Con cambio» no aprueba', async ($, on) => {
  const w = mundo(on)
  const ui = await conCambioGuardado($, w)
  await abrir($, ui, 'dos')
  await w.reloj.advance(ESPERA_LARGA)
  await teclear(ui, 'dos', '')
  await $.ui.mount(FRANJA)
  expect(await etiqueta(ui)).toBe('Con cambio')
  await pulsarVoto(ui, 'aprobar')
  expect(guardadas(w).dos).toBeUndefined()
})

test('[24] aunque se redibuje la franja, el botón cambia de nombre cuando él deja de escribir', async ($, on) => {
  const w = mundo(on)
  const ui = await conCambioGuardado($, w)
  await abrir($, ui, 'dos')
  await w.reloj.advance(ESPERA_LARGA)
  await teclear(ui, 'dos', '')
  await $.ui.mount(FRANJA)
  await w.reloj.advance(ESPERA_LARGA)
  expect(await etiqueta(ui)).toBe('Aprobar')
  await pulsarVoto(ui, 'aprobar')
  expect(guardadas(w).dos).toMatchObject({ voto: 'aprobar', nota: '' })
})

test('[24] borró su cambio y salió, pero no se pudo guardar: se le dice, y ese mensaje no cuenta como al día', async ($, on) => {
  const w = mundo(on)
  const ui = await conCambioGuardado($, w)
  await preparar($, ui)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', '')
  w.m.noGuarda.add('decisiones')
  await ui.press({ key: 'volver' })
  expect(guardadas(w).dos?.nota).toBe('con la fecha')
  expect(await textos(ui)).toContain(SIN_GUARDAR)
  w.m.noGuarda.delete('decisiones')
  await alResumen($, ui)
  expect(w.m.borrador).toContain('«con la fecha»')
  expect(await textos(ui)).toContain('El mensaje de antes ya no está al día')
})

test('[24] borró su cambio, aprobó y lo deshizo: su cambio vuelve y se ve en el campo', async ($, on) => {
  const w = mundo(on)
  const ui = await conCambioGuardado($, w)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', '')
  await votar(ui, w, 'aprobar')
  expect(guardadas(w).dos?.nota).toBe('')
  await ui.press({ key: 'deshacer' })
  expect(guardadas(w).dos?.nota).toBe('con la fecha')
  expect([await campo(ui), await etiqueta(ui)]).toEqual([['nota-dos', 'con la fecha'], 'Con cambio'])
})

// =====================================================================================================================
// 25. A medias aquí, decidida en otra ventana
// =====================================================================================================================
const deOtra = (nota: string, voto: 'aprobar' | 'luego' = 'aprobar') => ({
  dos: { voto, huella: voto === 'aprobar' ? huella(TRES.dos) : null, nota, enBloque: false, repaso: null },
})

for (const nota of ['ponle fecha', '']) {
  const como = nota === '' ? 'tal cual' : 'con un cambio'

  test(`[25] dejó algo a medias y la aprobó ${como} en otra ventana: abrirla y salir no cambia esa decisión`, async ($, on) => {
    const w = mundo(on)
    buzon(w)
    const ui = await abrirPanel($)
    await abrir($, ui, 'dos')
    await teclear(ui, 'dos', 'tal vez')
    await ui.press({ key: 'volver' })
    w.otraVentana('decisiones', deOtra(nota))
    await finDeTurno($)
    await abrir($, ui, 'dos')
    expect((await campo(ui))[1]).toBe(nota)
    await ui.press({ key: 'volver' })
    expect(guardadas(w).dos).toMatchObject({ voto: 'aprobar', nota })
  })

  test(`[25] lo mismo si aquí no ha leído lo de la otra (${como}): al abrirla ya se ve`, async ($, on) => {
    const w = mundo(on)
    buzon(w)
    const ui = await abrirPanel($)
    await abrir($, ui, 'dos')
    await teclear(ui, 'dos', 'tal vez')
    await ui.press({ key: 'volver' })
    w.otraVentana('decisiones', deOtra(nota))
    await abrir($, ui, 'dos')
    expect((await campo(ui))[1]).toBe(nota)
    await ui.press({ key: 'volver' })
    expect(guardadas(w).dos).toMatchObject({ voto: 'aprobar', nota })
  })

  test(`[25] lo mismo si entretanto decide otra aquí (${como}), y puede preparar el mensaje`, async ($, on) => {
    const w = mundo(on)
    buzon(w)
    const ui = await abrirPanel($)
    await abrir($, ui, 'dos')
    await teclear(ui, 'dos', 'tal vez')
    w.otraVentana('decisiones', deOtra(nota))
    await decidirUna($, ui, w, 'uno', 'aprobar')
    await preparar($, ui)
    expect(await textos(ui)).not.toContain(SIN_GUARDAR)
    expect(w.m.borrador).toContain('`dos`')
    expect(w.m.borrador).not.toContain('tal vez')
    expect(guardadas(w).dos).toMatchObject({ voto: 'aprobar', nota })
  })

  test(`[25] con ella abierta, su texto no se le quita; si no sigue escribiendo, al salir queda lo de la otra (${como})`, async ($, on) => {
    const w = mundo(on)
    buzon(w)
    const ui = await abrirPanel($)
    await abrir($, ui, 'dos')
    await teclear(ui, 'dos', 'tal vez')
    w.otraVentana('decisiones', deOtra(nota))
    await finDeTurno($)
    expect((await campo(ui))[1]).toBe('tal vez')
    await ui.press({ key: 'volver' })
    expect(guardadas(w).dos).toMatchObject({ voto: 'aprobar', nota })
  })

  test(`[25] con ella abierta, si sigue escribiendo, eso es lo último y se guarda (${como})`, async ($, on) => {
    const w = mundo(on)
    buzon(w)
    const ui = await abrirPanel($)
    await abrir($, ui, 'dos')
    await teclear(ui, 'dos', 'tal vez')
    w.otraVentana('decisiones', deOtra(nota))
    await finDeTurno($)
    await teclear(ui, 'dos', 'tal vez con fecha')
    await ui.press({ key: 'volver' })
    expect(guardadas(w).dos).toMatchObject({ voto: 'aprobar', nota: 'tal vez con fecha' })
  })
}

test('[25] lo que escribió en una ya decidida se sigue guardando al salir si la otra ventana cambió otra cosa', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await decidirUna($, ui, w, 'uno', 'aprobar')
  await abrir($, ui, 'uno')
  await teclear(ui, 'uno', 'con la fecha')
  w.otraVentana('decisiones', { ...guardadas(w), ...deOtra('') })
  await finDeTurno($)
  await ui.press({ key: 'volver' })
  expect(guardadas(w).uno).toMatchObject({ voto: 'aprobar', nota: 'con la fecha' })
  expect(guardadas(w).dos).toMatchObject({ voto: 'aprobar', nota: '' })
})

// =====================================================================================================================
// 26. En camino, preparado otra vez y luego cambiado
// =====================================================================================================================
const enCaminoYCambiado = async ($: any, w: Mundo) => {
  buzon(w)
  const soltar = enCamino(w)
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  const sale = enviar($, w)
  await preparar($, ui)
  await decidirUna($, ui, w, 'dos', 'descartar')
  await preparar($, ui)
  soltar()
  await sale

  return ui
}

test('[26] se anota todo lo que mandó, y el nuevo sigue contando', async ($, on) => {
  const w = mundo(on)
  const ui = await enCaminoYCambiado($, w)
  expect(Object.keys((w.almacen.get('enviado') ?? {}) as object).sort()).toEqual(['dos', 'tres', 'uno'])
  await alResumen($, ui)
  expect(await textos(ui)).toContain('El mensaje está en tu cuadro, sin mandar')
  expect(veces(w.m.borrador, 'decisiones sobre el buzón de «Atlas»')).toBe(1)
})

test('[26] y al mandar el nuevo, el panel lo da por mandado', async ($, on) => {
  const w = mundo(on)
  const ui = await enCaminoYCambiado($, w)
  await enviar($, w)
  await alResumen($, ui)
  expect(await textos(ui)).toContain('Ya lo mandaste')
})

// =====================================================================================================================
// 27. Una carpeta que quedó vieja
// =====================================================================================================================
/** La 22 y la 23 traen `a.md`; ya se aplicó la 23. Los números son cuándo se escribió cada cosa. */
const dosAplicadas = (w: Mundo) => {
  const pon = (ruta: string, texto: string, cuando: number) => {
    w.archivos.set(ruta, texto)
    w.fechas.set(ruta, cuando)
  }
  pon(`${CARPETA('2026-12-22')}\\reglas\\a.md`, 'a vieja', 100)
  pon(`${CARPETA('2026-12-23')}\\reglas\\a.md`, 'a nueva', 200)
  pon('reglas\\a.md', 'a nueva', 300)
}

test('[27] Claude cierra y quita la más nueva: la vieja sigue sin ofrecerse', async ($, on) => {
  const w = mundo(on)
  dosAplicadas(w)
  const ui = await abrirPanel($, 'llave')
  expect(await ui.find({ key: 'aplicar-2026-12-22' })).toBeUndefined()
  w.archivos.delete(`${CARPETA('2026-12-23')}\\reglas\\a.md`)
  await finDeTurno($)
  expect(await ui.find({ key: 'aplicar-2026-12-22' })).toBeUndefined()
  expect(await ui.find({ key: 'copiar-2026-12-22' })).toBeUndefined()
  expect(await textos(ui)).toContain('Esta ya quedó vieja')
})

test('[27] con aprobaciones mandadas, el inicio no le pide aplicar la vieja', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  dosAplicadas(w)
  const ui = await abrirPanel($)
  await aceptarTodas($, ui)
  await preparar($, ui)
  await enviar($, w)
  await bt($, 'inicio')
  await ui.press({ key: 'siguiente' })
  expect(await enviar($, w)).toContain('`2026-12-23`')
  w.archivos.delete(`${CARPETA('2026-12-23')}\\reglas\\a.md`)
  await finDeTurno($)
  await bt($, 'inicio')
  expect(await textos(ui)).not.toContain('Compáralo con lo que aprobaste')
})

test('[27] si Claude retira la más nueva sin aplicarla, la otra se ofrece, con aviso y espera', async ($, on) => {
  const w = mundo(on)
  w.archivos.set(`${CARPETA('2026-12-22')}\\reglas\\a.md`, 'a')
  w.archivos.set(`${CARPETA('2026-12-23')}\\reglas\\a.md`, 'a de otro modo')
  const ui = await abrirPanel($, 'llave')
  expect(await ui.find({ key: 'aplicar-2026-12-22' })).toBeUndefined()
  w.archivos.delete(`${CARPETA('2026-12-23')}\\reglas\\a.md`)
  await finDeTurno($)
  await ui.press({ key: 'aplicar-2026-12-22' })
  expect(aplicaciones(w)).toEqual([])
  expect(await textos(ui)).toContain(YA_NO_SON)
  await w.reloj.advance(ESPERA_LARGA)
  await ui.press({ key: 'aplicar-2026-12-22' })
  expect(aplicaciones(w)).toHaveLength(1)
})

for (const seSabe of [true, false]) {
  test(`[27] decía «ya está» en un archivo que la nueva acaba de cambiar: «Aplicar» no lo regresa${seSabe ? '' : ', aunque no se sepan las fechas'}`, async ($, on) => {
    const w = mundo(on)
    w.archivos.set(`${CARPETA('2026-12-22')}\\reglas\\a.md`, 'a vieja')
    w.archivos.set(`${CARPETA('2026-12-22')}\\reglas\\b.md`, 'b')
    w.archivos.set('reglas\\a.md', 'a vieja')
    w.archivos.set(`${CARPETA('2026-12-23')}\\reglas\\a.md`, 'a nueva')
    const ui = await abrirPanel($, 'llave')
    expect(await textos(ui)).toContain('ya está')
    await ui.press({ key: 'copiar-2026-12-23' })
    w.archivos.set('reglas\\a.md', 'a nueva')
    if (seSabe) w.fechas.set('reglas\\a.md', 300)
    await ui.press({ key: 'aplicar-2026-12-22' })
    expect(aplicaciones(w)).toEqual([])
    expect(await ui.find({ key: 'aplicar-2026-12-22' })).toBeUndefined()
  })
}

test('[27] si la base cambió después de preparar una y él no ha vuelto a leer, «Aplicar» no la lanza', async ($, on) => {
  const w = mundo(on)
  w.archivos.set(`${CARPETA('2026-12-22')}\\reglas\\a.md`, 'a')
  w.archivos.set('reglas\\a.md', 'a de antes')
  const ui = await abrirPanel($, 'llave')
  w.archivos.set('reglas\\a.md', 'a corregida a mano')
  w.fechas.set('reglas\\a.md', 300)
  await ui.press({ key: 'aplicar-2026-12-22' })
  expect(aplicaciones(w)).toEqual([])
  expect(await textos(ui)).toContain('Esta ya quedó vieja')
})

// =====================================================================================================================
// 28. Dos ventanas, y lo que tiene que seguir igual
// =====================================================================================================================
const nota = async (ui: any) => (await campo(ui))[1]
/** «dos» a medias aquí y él de vuelta en la lista del grupo, sin que nada vuelva a leer. */
const aMediasYEnLaLista = async ($: any, w: Mundo) => {
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'tal vez')
  await ui.press({ key: 'volver' })

  return ui
}

test('[28] la decidió en otra ventana y aquí la abre desde la lista, sin /panel: el campo enseña lo decidido', async ($, on) => {
  const w = mundo(on)
  const ui = await aMediasYEnLaLista($, w)
  w.otraVentana('decisiones', deOtra('ponle fecha'))
  await ui.press({ key: 'ver-dos' })
  expect(await nota(ui)).toBe('ponle fecha')
})

test('[28] y si ahí pulsa «Con cambio», el cambio que pidió en la otra no desaparece sin que lo viera', async ($, on) => {
  const w = mundo(on)
  const ui = await aMediasYEnLaLista($, w)
  w.otraVentana('decisiones', deOtra('ponle fecha'))
  await ui.press({ key: 'ver-dos' })
  const vio = `${await nota(ui)}\n${await textos(ui)}`
  await votar(ui, w, 'aprobar')
  expect([vio.includes('ponle fecha'), guardadas(w).dos.nota]).toEqual([true, 'ponle fecha'])
})

test('[28] lo mismo al llegar con «La siguiente»', async ($, on) => {
  const w = mundo(on)
  const ui = await aMediasYEnLaLista($, w)
  await ui.press({ key: 'ver-uno' })
  w.otraVentana('decisiones', deOtra('ponle fecha'))
  await ui.press({ key: 'siguiente-entrada' })
  expect(await nota(ui)).toBe('ponle fecha')
})

test('[28] la tenía abierta, no siguió escribiendo, salió y la vuelve a abrir: el campo enseña lo decidido', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'tal vez')
  w.otraVentana('decisiones', deOtra('ponle fecha'))
  await finDeTurno($)
  await ui.press({ key: 'volver' })
  await abrir($, ui, 'dos')
  expect(await nota(ui)).toBe('ponle fecha')
})

for (const [como, otra] of [['la dejó sin decidir', {}], ['la dejó para luego', deOtra('', 'luego')]] as const) {
  test(`[28] el botón dice «Con cambio» y en otra ventana ${como}: pulsarlo no la aprueba tal cual`, async ($, on) => {
    const w = mundo(on)
    buzon(w)
    const ui = await abrirPanel($)
    await abrir($, ui, 'dos')
    await w.reloj.advance(ESPERA_LARGA)
    await conEnter(ui, 'dos', 'con la fecha')
    await abrir($, ui, 'dos')
    await w.reloj.advance(ESPERA_LARGA)
    w.otraVentana('decisiones', otra)
    expect([await nota(ui), await etiqueta(ui)]).toEqual(['con la fecha', 'Con cambio'])
    await pulsarVoto(ui, 'aprobar')
    const d = guardadas(w).dos
    expect(d?.voto === 'aprobar' && d.nota === '').toBe(false)
  })
}

test('[28] «Deshacer» no pisa lo que escribió de nuevo, aunque otra ventana la cambiara', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'lo primero')
  await votar(ui, w, 'luego')
  await ui.press({ key: 'anterior' })
  await teclear(ui, 'dos', 'lo segundo, ya pensado')
  w.otraVentana('decisiones', deOtra(''))
  await ui.press({ key: 'deshacer' })
  expect(await nota(ui)).toBe('lo segundo, ya pensado')
})

// ---------- Lo que tiene que seguir bien ----------
test('[28] aceptar un grupo o votar otra aquí no olvida lo escrito en esta', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'tal vez')
  await decidirUna($, ui, w, 'uno', 'aprobar')
  await bt($)
  await ui.press({ key: 'deshacer' })
  await aceptarTodas($, ui)
  await finDeTurno($)
  await abrir($, ui, 'dos')
  expect(await nota(ui)).toBe('tal vez')
  expect(guardadas(w).dos).toBeUndefined()
})

test('[28] con el almacén sin dejar escribir, lo escrito en una decidida sigue después de abrir otras y decidir', async ($, on) => {
  const w = mundo(on)
  buzon(w)
  const ui = await abrirPanel($)
  await decidirUna($, ui, w, 'dos', 'aprobar')
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'con la fecha')
  w.m.noGuarda.add('decisiones')
  await ui.press({ key: 'volver' })
  await decidirUna($, ui, w, 'uno', 'aprobar')
  await finDeTurno($)
  w.m.noGuarda.delete('decisiones')
  await decidirUna($, ui, w, 'uno', 'aprobar')
  await abrir($, ui, 'dos')
  expect(await nota(ui)).toBe('con la fecha')
  await ui.press({ key: 'volver' })
  expect(guardadas(w).dos).toMatchObject({ voto: 'aprobar', nota: 'con la fecha' })
})

test('[28] gemelas: decidir una aquí, y deshacerlo, no olvida lo escrito en la otra', async ($, on) => {
  const w = mundo(on)
  buzon(w, GEMELAS)
  const ui = await abrirPanel($)
  await abrir($, ui, 'dos')
  await teclear(ui, 'dos', 'en esta sí cambia')
  await decidirUna($, ui, w, 'uno', 'aprobar')
  await bt($)
  await ui.press({ key: 'deshacer' })
  await abrir($, ui, 'dos')
  expect(await nota(ui)).toBe('en esta sí cambia')
})

test('[28] pidió cerrar una carpeta y luego otra en el mismo cuadro: solo cuenta la que mandó', async ($, on) => {
  const w = mundo(on)
  aplicadas(w, '2026-12-22', '2026-12-23')
  const ui = await abrirPanel($, 'llave')
  await ui.press({ key: 'cerrar-2026-12-22' })
  await ui.press({ key: 'cerrar-2026-12-23' })
  expect(await enviar($, w)).not.toContain('`2026-12-22`')
  await bt($, 'llave')
  expect((await ui.find({ key: 'cerrar-2026-12-22' }))?.props.label).toBe('Pedir que ordene el buzón')
  expect((await ui.find({ key: 'cerrar-2026-12-23' }))?.props.label).toBe('Pedirlo otra vez')
})

test('[28] carpetas buenas: archivo nuevo, archivo sin cambios en la base y a medio aplicar se siguen ofreciendo', async ($, on) => {
  const w = mundo(on)
  const pon = (ruta: string, texto: string, cuando: number) => {
    w.archivos.set(ruta, texto)
    w.fechas.set(ruta, cuando)
  }
  pon(`${CARPETA('2026-12-23')}\\reglas\\a.md`, 'a nueva', 200)
  pon(`${CARPETA('2026-12-23')}\\reglas\\b.md`, 'b nueva', 200)
  pon(`${CARPETA('2026-12-23')}\\reglas\\c.md`, 'c', 200)
  pon('reglas\\a.md', 'a', 100)
  // Ya aplicado, y tocado después sin cambiar nada.
  pon('reglas\\b.md', 'b nueva', 900)
  const ui = await abrirPanel($, 'llave')
  expect(await ui.find({ key: 'aplicar-2026-12-23' })).toBeDefined()
  await ui.press({ key: 'aplicar-2026-12-23' })
  expect(aplicaciones(w)).toHaveLength(1)
})

test('[28] y no dice «Guardado» debajo de algo que no es lo que está guardado', async ($, on) => {
  const w = mundo(on)
  const ui = await aMediasYEnLaLista($, w)
  w.otraVentana('decisiones', deOtra('ponle fecha'))
  await ui.press({ key: 'ver-dos' })
  const dice = (await textos(ui)).includes('Guardado. Te enseño el texto corregido')
  expect([dice, await nota(ui)]).toEqual([true, 'ponle fecha'])
})
