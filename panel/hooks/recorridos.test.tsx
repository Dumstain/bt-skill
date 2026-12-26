// Recorridos del piloto por el panel: lo que ve y puede hacer en cada pantalla.
import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { ESPERA_LARGA, HOME, RAIZ, loDeSiempre, miraRaiz, pulsarVoto } from './pruebas.js'
import { buscarEn } from './texto.js'

const HOY = new Date(2026, 11, 24, 12).getTime()
const CWD = 'C:\\trabajo'

const panel = (surface: 'desktop' | 'terminal' = 'desktop', bodyColumns = 80) =>
  ({
    plugin: 'bt-panel',
    component: 'Pane',
    requestId: 'bt-panel',
    surface,
    props: { title: 'Atlas', isFocused: false, bodyColumns, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  }) as const

/** Un disco en memoria bajo la raíz de BT y el cuadro de mensaje: lo que estos recorridos tocan. */
const entorno = (on: On) => {
  const reloj = mock.clock(on, { now: HOY })
  const archivos = new Map<string, string>()
  const almacen = new Map<string, unknown>()
  const version = new Map<string, number>()
  const cuadro = { borrador: '' }
  const rutas = () => [...archivos.keys()].map(k => `${RAIZ}\\${k}`)

  mock.env(on, { USERPROFILE: HOME })
  on('session.cwd', () => ({ value: CWD }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { rateLimits: [{ kind: 'seven_day', percentUsed: 30, resetsAt: null }] } as never }))
  on('fs.exists', (_, e) => ({ value: e.path === RAIZ || rutas().some(r => r === e.path || r.startsWith(`${e.path}\\`)) }))
  on('fs.stat', (_, e) => ({ ...(miraRaiz(e.path) === null ? { deny: 'ENOENT: no such file or directory' } : { value: miraRaiz(e.path) }) }) as never)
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
    if (v === undefined) throw new Error('no existe')

    return { value: v }
  })
  on('store.get', (_, e) => ({ value: almacen.get(e.key), version: version.get(e.key) ?? 0 }) as never)
  on('store.set', (_, e) => {
    almacen.set(e.key, e.value)
    version.set(e.key, (version.get(e.key) ?? 0) + 1)

    return { value: e.ifVersion === undefined ? undefined : { isSet: true, version: version.get(e.key) } } as never
  })
  on('command.register', () => ({ value: { command: 'panel' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.scroll', () => ({}) as never)
  on('ui.toast', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.copy', () => ({ value: { isCopied: true } as never }))
  on('prompt.read', () => ({ value: { text: cuadro.borrador, cursor: cuadro.borrador.length } as never }))
  on('prompt.fill', (_, e) => {
    cuadro.borrador = e.mode === 'append' ? cuadro.borrador + e.text : e.text

    return { isFilled: true, text: e.text, cursor: e.text.length } as never
  })
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('process.run', () => ({
    value: { exitCode: 0, stdout: 'Veredicto: CANDADO PUESTO\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))

  return { reloj, archivos, cuadro }
}

type Mundo = ReturnType<typeof entorno>

const bt = ($: any, args = '') => $.command.run({ command: 'panel', args })
/** El piloto manda lo que hay en el cuadro. */
const enviar = async ($: any, cuadro: Mundo['cuadro']) => {
  const text = cuadro.borrador
  cuadro.borrador = ''
  await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
}
const junto = (n: any): string => (typeof n === 'string' ? n : (n.children ?? []).map(junto).join(''))
const textos = async (ui: any): Promise<string> => (await ui.findAll({ type: 'Text' })).map((t: any) => t.text).join('\n')
/** Cada texto y cada botón (por su clave), en el orden en que se dibujan. */
const enOrden = async (ui: any): Promise<string[]> => {
  const salida: string[] = []
  const andar = (n: any) => {
    if (typeof n === 'string') return
    if (n.type === 'Button') salida.push(`[${n.key ?? n.props.key}]`)
    else if (n.type === 'Text') salida.push(junto(n))
    else for (const hijo of n.children ?? []) andar(hijo)
  }
  andar(await ui.drawn())

  return salida
}
const dentroDe = async (ui: any, clave: string): Promise<string> => {
  const buscar = (n: any): any => {
    if (typeof n === 'string') return undefined
    if ((n.key ?? n.props?.key) === clave) return n

    return (n.children ?? []).map(buscar).find((x: any) => x !== undefined)
  }
  const hallado = buscar(await ui.drawn())

  return hallado === undefined ? '' : junto(hallado)
}

const ID = '2026-12-20-alfa'
/** Una sola propuesta con su repaso: al votarla, el panel pasa al resumen. */
const unaPropuesta = (
  archivos: Mundo['archivos'],
  texto = 'En `reglas\\agentes.md`, añade:\n\nFijar el modelo.',
  { titulo = 'Alfa fija el modelo', motivo = 'Porque sirve.' } = {},
) => {
  archivos.set(
    `buzon\\${ID}.md`,
    `# ${titulo}\n\n- Fecha: 2026-12-20\n- Proyecto: demo\n- Tipo: lección\n\n## Qué propongo\n\nUn cambio.\n`,
  )
  archivos.set('buzon\\_revision\\2026-12-23.json', JSON.stringify({ entradas: { [ID]: { recomienda: 'aprobar', motivo, texto } } }))
}
/** Vota la única propuesta, deja el mensaje en el cuadro y queda en el resumen. */
const decidirYPreparar = async ($: any, { reloj }: Mundo, voto: 'aprobar' | 'luego', grupo = 'regla') => {
  await bt($, 'buzón')
  const ui = await $.ui.mount(panel())
  await ui.press({ key: `grupo-${grupo}` })
  await ui.press({ key: `ver-${ID}` })
  await reloj.advance(ESPERA_LARGA)
  await pulsarVoto(ui, voto)
  await ui.press({ key: 'mandar' })

  return ui
}

const PREPARAN = 'Claude prepara los archivos y te aviso aquí para que los apliques.'

test('si cambio algo que ya había mandado, el resumen pide mandarlo pronto', async ($, on) => {
  const mundo = entorno(on)
  unaPropuesta(mundo.archivos)
  const ui = await decidirYPreparar($, mundo, 'aprobar')
  await enviar($, mundo.cuadro)
  await ui.press({ key: `ver-${ID}` })
  await mundo.reloj.advance(ESPERA_LARGA)
  await pulsarVoto(ui, 'descartar')

  const visto = await textos(ui)
  expect(visto).toContain('Mándalo pronto: Claude todavía tiene lo de antes.')
  expect(visto).not.toContain('Nada cambia en tu base hasta entonces.')
  await ui.unmount()
})

test('al mandar una aprobación el resumen dice que Claude prepara los archivos', async ($, on) => {
  const mundo = entorno(on)
  unaPropuesta(mundo.archivos)
  const ui = await decidirYPreparar($, mundo, 'aprobar')
  // Escrito no es mandado.
  expect(await textos(ui)).not.toContain(PREPARAN)
  await enviar($, mundo.cuadro)

  expect(await textos(ui)).toContain(PREPARAN)
  // Con los archivos ya preparados sería mentira.
  mundo.archivos.set('buzon\\_curacion\\2026-12-24\\reglas\\agentes.md', 'Fijar el modelo.')
  await bt($, 'buzón')
  await ui.press({ key: 'ver-y-mandar' })
  expect(await textos(ui)).toContain('Ya lo mandaste')
  expect(await textos(ui)).not.toContain(PREPARAN)
  await ui.unmount()
})

test('si todo quedó para luego no hay nada que preparar, y se dice que se volverá a preguntar', async ($, on) => {
  const mundo = entorno(on)
  unaPropuesta(mundo.archivos)
  const ui = await decidirYPreparar($, mundo, 'luego')
  await enviar($, mundo.cuadro)

  const visto = await textos(ui)
  expect(visto).not.toContain(PREPARAN)
  expect(visto).toContain('Te las vuelvo a preguntar en el siguiente repaso.')
  await ui.unmount()
})

test('si borré el mensaje del cuadro, «Escribirlo otra vez» lo vuelve a poner', async ($, on) => {
  const mundo = entorno(on)
  unaPropuesta(mundo.archivos)
  const ui = await decidirYPreparar($, mundo, 'aprobar')
  const antes = mundo.cuadro.borrador
  mundo.cuadro.borrador = ''

  expect((await ui.find({ key: 'mandar' }))?.props.label).toBe('Escribirlo otra vez')
  await ui.press({ key: 'mandar' })
  expect(mundo.cuadro.borrador).toBe(antes)
  await ui.unmount()
})

test('«Escribirlo otra vez» también repone el mensaje que repite lo que ya había mandado', async ($, on) => {
  const mundo = entorno(on)
  unaPropuesta(mundo.archivos)
  const ui = await decidirYPreparar($, mundo, 'aprobar')
  await enviar($, mundo.cuadro)
  await ui.press({ key: 'mandar-otra-vez' })
  const antes = mundo.cuadro.borrador
  expect(antes).toContain(ID)

  mundo.cuadro.borrador = ''
  await ui.press({ key: 'mandar' })
  expect(mundo.cuadro.borrador).toBe(antes)
  await ui.unmount()
})

test('lo que dejé para luego con una nota la enseña cuando se vuelve a preguntar', async ($, on) => {
  const mundo = entorno(on)
  unaPropuesta(mundo.archivos)
  await bt($, 'buzón')
  const ui = await $.ui.mount(panel())
  await ui.press({ key: 'grupo-regla' })
  await ui.press({ key: `ver-${ID}` })
  await mundo.reloj.advance(ESPERA_LARGA)
  await ui.input({ key: `nota-${ID}`, text: 'cuando acabe la tienda', kind: 'change' })
  await pulsarVoto(ui, 'luego')
  // Claude rehace el repaso: otra recomendación, el mismo texto.
  unaPropuesta(mundo.archivos, undefined, { motivo: 'Ya la comprobé.' })
  await bt($, 'buzón')
  await ui.press({ key: 'grupo-regla' })
  await ui.press({ key: `ver-${ID}` })

  expect(await textos(ui)).toContain('La dejaste para luego: «cuando acabe la tienda».')
  await ui.unmount()
})

test('en el gasto, «Escribirlo otra vez» de un mensaje que lo llevaba todo lo repone en vez de quitarlo', async ($, on) => {
  const mundo = entorno(on)
  mundo.archivos.set(
    'metricas\\tareas.jsonl',
    JSON.stringify({ fecha: '2026-12-23', proyecto: 'demo', modelo: 'sonnet', tokens: 1000, resultado: 'aceptado' }),
  )
  await bt($, 'gasto')
  const ui = await $.ui.mount(panel())
  await ui.press({ key: 'ir-valorar' })
  await ui.press({ key: 'valor-demo-si' })
  await ui.press({ key: 'mandar-valores' })
  await enviar($, mundo.cuadro)
  await ui.press({ key: 'valores-otra-vez' })
  const antes = mundo.cuadro.borrador

  await ui.press({ key: 'mandar-valores' })
  expect(antes).toContain('demo')
  expect(mundo.cuadro.borrador).toBe(antes)
  await ui.unmount()
})

test('el buzón señala la propuesta donde dejé algo escrito sin guardarlo', async ($, on) => {
  const { archivos } = entorno(on)
  unaPropuesta(archivos)
  await bt($, 'buzón')
  const ui = await $.ui.mount(panel())
  await ui.press({ key: 'grupo-regla' })
  expect(await dentroDe(ui, `ver-${ID}`)).not.toContain('dejaste algo escrito')

  await ui.press({ key: `ver-${ID}` })
  await ui.input({ key: `nota-${ID}`, text: 'solo en días hábiles', kind: 'change' })
  await bt($, 'buzón')
  await ui.press({ key: 'grupo-regla' })
  expect(await dentroDe(ui, `ver-${ID}`)).toContain('· dejaste algo escrito')
  await ui.unmount()
})

test('una lección que menciona algo de fuera lo dice así, sin repetir la orden en la recomendación', async ($, on) => {
  const { archivos } = entorno(on)
  unaPropuesta(archivos, 'En `lecciones\\2026-12-demo.md`, añade:\n\nSe arregla con npm install algo')
  await bt($, 'buzón')
  const ui = await $.ui.mount(panel())
  await ui.press({ key: 'grupo-leccion' })
  await ui.press({ key: `ver-${ID}` })

  const visto = await textos(ui)
  expect(visto).toContain('Menciona algo de fuera, que te enseño abajo: por eso se lee aparte.')
  expect(visto).not.toContain('Nombra npm')
  await ui.unmount()
})

const PREPARADO = 'buzon\\_curacion\\2026-12-24\\reglas\\agentes.md'

test('con cambios por aplicar y la llave cerrada van antes que la llave; con ella abierta, después', async ($, on) => {
  const { archivos } = entorno(on)
  archivos.set(PREPARADO, 'texto nuevo')
  await bt($, 'llave')
  const ui = await $.ui.mount(panel())
  const lugarDe = async (forma: RegExp) => (await enOrden(ui)).findIndex(t => forma.test(t))

  expect(await lugarDe(/^Cambios preparados$/)).toBeLessThan(await lugarDe(/^Llave cerrada$/))
  expect(await textos(ui)).toContain('No hace falta abrir la llave.')

  await ui.press({ key: 'abrir-llave' })
  expect(await lugarDe(/^Llave abierta/)).toBeLessThan(await lugarDe(/^Cambios preparados$/))
  await ui.unmount()
})

test('solo con aprobaciones mandadas se pide comparar, y de ahí se llega a mis decisiones', async ($, on) => {
  const mundo = entorno(on)
  unaPropuesta(mundo.archivos)
  mundo.archivos.set(PREPARADO, 'texto nuevo')
  await bt($, 'llave')
  const ui = await $.ui.mount(panel())
  expect(await textos(ui)).toContain('No veo que hayas mandado aprobaciones')
  expect(await textos(ui)).not.toContain('Compáralos con lo que aprobaste')
  expect(await ui.find({ key: 'ver-decisiones' })).toBeUndefined()
  await ui.unmount()

  const resumen = await decidirYPreparar($, mundo, 'aprobar')
  await enviar($, mundo.cuadro)
  await resumen.unmount()
  await bt($, 'llave')
  const despues = await $.ui.mount(panel())
  expect(await textos(despues)).toContain('Compáralos con lo que aprobaste')
  expect(await textos(despues)).not.toContain('No veo que hayas mandado aprobaciones')

  await despues.press({ key: 'ver-decisiones' })
  expect(await textos(despues)).toContain('Tus decisiones')
  await despues.unmount()
})

test('de una carpeta aplicada que ya pedí ordenar se dice, y pedirlo otra vez queda en segundo plano', async ($, on) => {
  const { archivos } = entorno(on)
  archivos.set('buzon\\_curacion\\2026-12-02\\reglas\\z.md', 'ya está')
  archivos.set('reglas\\z.md', 'ya está')
  // Se imita el estado: así la pantalla se prueba sola, sin depender de cuándo se anota.
  on('state.get', async (_, e, next) => {
    const hecho: any = await next(e)
    if ((e as { key?: string }).key !== 'cierresPedidos') return hecho

    return { ...hecho, value: { ...hecho.value, value: ['2026-12-02'] } }
  })
  await bt($, 'llave')
  const ui = await $.ui.mount(panel())

  expect(await textos(ui)).toContain('Ya me lo pediste: me toca ordenar el buzón.')
  const boton = await ui.find({ key: 'cerrar-2026-12-02' })
  expect([boton?.props.label, boton?.props.variant]).toEqual(['Pedirlo otra vez', 'secondary'])
  await ui.unmount()
})

test('en el gasto los rangos van justo encima de las cifras que cambian con ellos', async ($, on) => {
  const { archivos } = entorno(on)
  archivos.set(
    'metricas\\tareas.jsonl',
    JSON.stringify({ fecha: '2026-12-23', proyecto: 'demo', modelo: 'sonnet', tokens: 1000, resultado: 'aceptado' }),
  )
  await $.session.start({ cwd: CWD, surface: 'desktop', isInteractive: true })
  await bt($, 'gasto')
  const ui = await $.ui.mount(panel())
  const visto = await enOrden(ui)
  const lugar = (t: string) => visto.indexOf(t)

  expect(lugar('Tu plan')).toBeGreaterThan(-1)
  expect(lugar('Tu plan')).toBeLessThan(lugar('[ir-valorar]'))
  expect(lugar('[ir-valorar]')).toBeLessThan(lugar('[rango-dias7]'))
  expect(lugar('[rango-todo]')).toBeLessThan(lugar('salió bien a la primera'))
  // Sonnet es el más caro de lo usado, no el más caro que hay.
  expect(visto).toContain('del gasto fue de sonnet, el más caro que se usó')
  await ui.unmount()
})

const CATALOGO = '| id | síntoma |\n|---|---|\n| S-1 | los acentos salen rotos |\n\n**S-1 · Acentos rotos.** Guardar en UTF-8.\n'

test('cada resultado empieza por de dónde sale; en angosto sobra la palabra que ya dice el dibujo', async ($, on) => {
  const { archivos } = entorno(on)
  archivos.set('soluciones\\CATALOGO.md', CATALOGO)
  await bt($, 'saber')
  const ancho = await $.ui.mount(panel())
  await ancho.input({ key: 'consulta', text: 'acentos' })
  expect(await dentroDe(ancho, 'hallazgo-S-1')).toContain('Catálogo, S-1 · ')
  expect(await dentroDe(ancho, 'hallazgo-S-1')).toContain('Solución')
  await ancho.unmount()

  const angosto = await $.ui.mount(panel('desktop', 36))
  expect(await dentroDe(angosto, 'hallazgo-S-1')).not.toContain('Solución')
  await angosto.unmount()
  // En la terminal no hay dibujo: la palabra es lo único que lo dice.
  const terminal = await $.ui.mount(panel('terminal', 36))
  expect(await dentroDe(terminal, 'hallazgo-S-1')).toContain('Solución')
  await terminal.unmount()
})

test('si un resultado se llama igual que de donde sale, no se dice dos veces', async ($, on) => {
  const { archivos } = entorno(on)
  archivos.set('encargos\\revision.md', '# Revisión\n\nPedir la causa raíz antes de corregir.\n')
  await bt($, 'saber')
  const ui = await $.ui.mount(panel())
  await ui.input({ key: 'consulta', text: 'causa raíz' })

  const visto = await textos(ui)
  expect(visto.split('\n').filter(t => t === 'Revisión' || t.startsWith('Revisión · '))).toEqual(['Revisión'])
  await ui.unmount()
})

test('lo que sé avisa de lo que está en el buzón, solo si dice todo lo buscado', async ($, on) => {
  const { archivos } = entorno(on)
  unaPropuesta(archivos, undefined, { motivo: 'Evita que un agente herede el modelo caro.' })
  await bt($, 'saber')
  const ui = await $.ui.mount(panel())
  const buscar = (text: string) => ui.input({ key: 'consulta', text })

  await buscar('herede zanahoria')
  expect(await textos(ui)).not.toContain('Son propuestas: todavía no son parte de tu base.')
  expect(await textos(ui)).toContain('Prueba con otras palabras, o pregúntaselo a Claude.')

  // Una palabra está en el título y la otra solo en el motivo de la recomendación.
  await buscar('alfa herede')
  expect(await textos(ui)).toContain('Son propuestas: todavía no son parte de tu base.')
  expect(await dentroDe(ui, `ver-${ID}`)).toContain('Alfa fija el modelo')

  await ui.press({ key: `ver-${ID}` })
  expect(await ui.find({ key: `nota-${ID}` })).toBeDefined()
  await ui.unmount()
})

test('buscar el gasto no trae lo que habla de un token de acceso', () => {
  const credencial = { id: 'a', clase: 'solucion' as const, titulo: 'El token de acceso caducó', fuente: '', texto: 'Pide otro.' }
  expect(buscarEn([credencial], 'gasto', 5).total).toBe(0)
  expect(buscarEn([credencial], 'token', 5).total).toBe(1)
})
