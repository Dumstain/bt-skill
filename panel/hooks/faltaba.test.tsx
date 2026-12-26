// Lo que ninguna otra prueba notaba al meter fallas a propósito en el código.
import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { argvAplicar } from './logica.js'
import { BASE, ESPERA_LARGA, HOME, RAIZ, botonVoto, loDeSiempre, miraRaiz, pulsarVoto } from './pruebas.js'

const HOY = new Date(2026, 11, 24, 12).getTime()

/** Un disco en memoria bajo la raíz de BT y lo mínimo que hay debajo del mod. Cambiar `archivos` cambia lo que lee. */
const entorno = (on: On) => {
  const reloj = mock.clock(on, { now: HOY })
  const archivos = new Map<string, string>()
  const motor = {
    almacen: new Map<string, unknown>(),
    lanzados: [] as string[][],
    /** Lo que hay en el cuadro de mensaje. */
    borrador: '',
    /** Con un motivo, otro detiene el mensaje que se manda. */
    detener: null as string | null,
    estadoCandado: '',
  }
  const rutas = () => [...archivos.keys()].map(k => `${RAIZ}\\${k}`)
  mock.env(on, { USERPROFILE: HOME })
  on('session.cwd', () => ({ value: 'C:\\trabajo' }))
  on('session.usage', () => ({ value: { rateLimits: [] } as never }))
  on('fs.exists', (_, e) => ({ value: e.path === RAIZ || rutas().some(r => r === e.path || r.startsWith(`${e.path}\\`)) }))
  on('fs.stat', (_, e) => (miraRaiz(e.path) === null ? { deny: 'ENOENT' } : { value: miraRaiz(e.path) }) as never)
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
  const version = new Map<string, number>()
  on('store.get', (_, e) => ({ value: motor.almacen.get(e.key), version: version.get(e.key) ?? 0 }) as never)
  on('store.set', (_, e) => {
    motor.almacen.set(e.key, e.value)
    version.set(e.key, (version.get(e.key) ?? 0) + 1)

    return { value: e.ifVersion === undefined ? undefined : { isSet: true, version: version.get(e.key) } } as never
  })
  on('command.register', () => ({ value: { command: 'panel' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.scroll', () => ({}) as never)
  on('ui.toast', () => ({ value: undefined }))
  on('prompt.read', () => ({ value: { text: motor.borrador, cursor: motor.borrador.length } as never }))
  on('prompt.fill', (_, e) => {
    motor.borrador = String(e.mode) === 'append' ? motor.borrador + e.text : e.text

    return { isFilled: true, text: motor.borrador, cursor: motor.borrador.length } as never
  })
  on('prompt.submit', (_, e) => (motor.detener !== null ? { drop: motor.detener } : { text: e.text, origin: e.origin }))
  on('turn.complete', () => ({ text: '' }))
  on('tool.call', () => ({ result: {} }))
  on('process.run', (_, e) => {
    motor.lanzados.push([...e.argv])

    return { value: { exitCode: 0, stdout: motor.estadoCandado, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  return { reloj, archivos, motor }
}

const PANE = {
  plugin: 'bt-panel',
  component: 'Pane',
  requestId: 'bt-panel',
  surface: 'desktop',
  props: { title: 'Atlas', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

const bt = ($: any, args: string) => $.command.run({ command: 'panel', args })
const textos = async (ui: any): Promise<string> => (await ui.findAll({ type: 'Text' })).map((t: any) => t.text).join('\n')

const propuesta = (titulo: string) => `# ${titulo}\n\n- Fecha: 2026-12-20\n- Proyecto: demo\n- Tipo: lección\n`
const repasoCon = (textosExactos: Record<string, string>) =>
  JSON.stringify({
    entradas: Object.fromEntries(Object.entries(textosExactos).map(([id, texto]) => [id, { recomienda: 'aprobar', texto }])),
  })
const REPASO = 'buzon\\_revision\\2026-12-23.json'
const CABEZA = 'En `reglas\\x.md`, añade:\n\n'

test('«Deshacer» devuelve al campo lo que había tecleado sin pulsar Enter', async ($, on) => {
  const { reloj, archivos, motor } = entorno(on)
  const ALFA = '2026-12-20-alfa'
  const BETA = '2026-12-20-beta'
  archivos.set(`buzon\\${ALFA}.md`, propuesta('Alfa'))
  archivos.set(`buzon\\${BETA}.md`, propuesta('Beta'))
  archivos.set(REPASO, repasoCon({ [ALFA]: `${CABEZA}uno`, [BETA]: `${CABEZA}dos` }))
  await bt($, 'buzón')
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'revisar' })
  await ui.input({ key: `nota-${ALFA}`, text: 'solo en días hábiles', kind: 'change' })
  await reloj.advance(ESPERA_LARGA)
  await pulsarVoto(ui, 'luego')
  expect((await ui.find({ type: 'Input' }))?.key).toBe(`nota-${BETA}`)

  await ui.press({ key: 'deshacer' })
  const campo = await ui.find({ type: 'Input' })
  expect([campo?.key, campo?.props.value]).toEqual([`nota-${ALFA}`, 'solo en días hábiles'])
  expect(motor.almacen.get('decisiones')).toEqual({})
  await ui.unmount()
})

test('una carpeta preparada con algo que no se ve no ofrece «Aplicar» ni copiar el comando', async ($, on) => {
  const { archivos } = entorno(on)
  archivos.set('buzon\\_curacion\\2026-12-24\\reglas\\n.md', 'uno\u200Bdos')
  await bt($, 'llave')
  const ui = await $.ui.mount(PANE)

  expect(await textos(ui)).toContain('Alguno no se puede ver completo, así que no lo ofrezco. No lo apliques: pídeme que lo revise.')
  expect(await ui.find({ key: 'aplicar-2026-12-24' })).toBeUndefined()
  expect(await ui.find({ key: 'copiar-2026-12-24' })).toBeUndefined()
  await ui.unmount()
})

test('si la carpeta dejó de verse completa con «Aplicar» todavía dibujado, pulsarlo no lanza nada', async ($, on) => {
  const { archivos, motor } = entorno(on)
  // Lo leído cambia sin que el panel se vuelva a dibujar: así queda un botón viejo en pantalla.
  let ilegible = false
  on('state.get', async (_, e, next) => {
    const hecho: any = await next(e)
    if (!ilegible || (e as { key?: string }).key !== 'datos') return hecho

    // Lo guardado viene envuelto: la respuesta, la lectura y la forma con su valor.
    const leido = hecho.value
    const guardado = leido.value
    const curacion = guardado.value.curacion.map((c: object) => ({ ...c, ilegible: true }))

    return { ...hecho, value: { ...leido, value: { ...guardado, value: { ...guardado.value, curacion } } } }
  })
  archivos.set('buzon\\_curacion\\2026-12-24\\reglas\\n.md', 'uno')
  await bt($, 'llave')
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ key: 'aplicar-2026-12-24' })).toBeDefined()

  motor.lanzados.length = 0
  ilegible = true
  await ui.press({ key: 'aplicar-2026-12-24' })
  expect(motor.lanzados).toEqual([])

  // Control: con lo leído sano, el mismo botón sí lanza la aplicación.
  ilegible = false
  await bt($, 'llave')
  motor.lanzados.length = 0
  await ui.press({ key: 'aplicar-2026-12-24' })
  expect(motor.lanzados).toEqual([argvAplicar(BASE, '2026-12-24')])
  await ui.unmount()
})

test('«Valorar» no ofrece respuestas para un proyecto que no se puede citar, y dice por qué', async ($, on) => {
  const { archivos } = entorno(on)
  const tarea = (proyecto: string) =>
    JSON.stringify({ fecha: '2026-12-23', proyecto, modelo: 'sonnet', tokens: 1000, resultado: 'aceptado' })
  archivos.set('metricas\\tareas.jsonl', `${tarea('demo')}\n${tarea('agenda de citas')}`)
  await bt($, 'gasto')
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'ir-valorar' })

  expect(await ui.find({ key: 'valor-demo-si' })).toBeDefined()
  for (const v of ['si', 'parcial', 'no']) expect(await ui.find({ key: `valor-agenda de citas-${v}` }), v).toBeUndefined()
  expect(await textos(ui)).toContain('agenda de citas')
  expect(await textos(ui)).toContain('Su nombre lleva espacios o signos que no puedo citar. Dímelo tú en el mensaje.')
  await ui.unmount()
})

test('pasados 12 renglones o 700 letras lo dice y repite los botones; con 12 y con 700, no', async ($, on) => {
  const { archivos } = entorno(on)
  const ID = '2026-12-20-alfa'
  archivos.set(`buzon\\${ID}.md`, propuesta('Alfa'))
  // CABEZA ya trae dos renglones.
  const renglones = (n: number) => CABEZA + Array.from({ length: n - 2 }, (_, i) => `r${i}`).join('\n')
  const letras = (n: number) => CABEZA + 'a'.repeat(n - CABEZA.length)
  const ui = await $.ui.mount(PANE)
  const visto: [string, boolean, boolean][] = []
  for (const [caso, texto] of [
    ['12 renglones', renglones(12)],
    ['13 renglones', renglones(13)],
    ['700 letras', letras(700)],
    ['701 letras', letras(701)],
  ] as const) {
    archivos.set(REPASO, repasoCon({ [ID]: texto }))
    await bt($, 'buzón')
    await ui.press({ key: 'grupo-regla' })
    await ui.press({ key: `ver-${ID}` })
    visto.push([
      caso,
      (await botonVoto(ui, 'aprobar', true)) !== undefined,
      (await textos(ui)).includes(
        'Es largo: léelo hasta el final. Ahí están otra vez los botones.',
      ),
    ])
  }
  expect(visto).toEqual([
    ['12 renglones', false, false],
    ['13 renglones', true, true],
    ['700 letras', false, false],
    ['701 letras', true, true],
  ])
  await ui.unmount()
})

test('un mensaje que otro detiene no cuenta como mandado: la lista puesta sigue siendo la que se sustituye', async ($, on) => {
  const { archivos, motor } = entorno(on)
  archivos.set(
    'metricas\\tareas.jsonl',
    JSON.stringify({ fecha: '2026-12-23', proyecto: 'demo', modelo: 'sonnet', tokens: 1000, resultado: 'aceptado' }),
  )
  await bt($, 'gasto')
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'ir-valorar' })
  await ui.press({ key: 'valor-demo-parcial' })
  await ui.press({ key: 'mandar-valores' })

  motor.detener = 'lo detuvo otro complemento'
  await $.prompt.submit({ text: motor.borrador, origin: { kind: 'composer' }, wait: false })
  expect(await textos(ui)).toContain('El mensaje está en tu cuadro, sin mandar')
  expect(await textos(ui)).not.toContain('Ya lo mandaste')

  await ui.press({ key: 'valor-demo-si' })
  await ui.press({ key: 'mandar-valores' })
  expect(motor.borrador.split('- `demo`:').length - 1).toBe(1)
  await ui.unmount()
})

// ---------- El ojo, ante una escritura detenida ----------
const detenida = async ($: any) => {
  const hecho = await $.tool.call({ tool: 'Write', file_path: `${RAIZ}\\reglas\\x.md`, content: 'x' })
  expect(typeof hecho.deny).toBe('string')
}
const ojo = async (ui: any) => (await ui.find({ type: 'Svg' }))?.props.alt

test('entrar a «Llave y candado» ya es responder a la escritura detenida: el ojo deja la alerta', async ($, on) => {
  entorno(on)
  await bt($, '')
  const ui = await $.ui.mount(PANE)
  await detenida($)
  expect(await ojo(ui)).toBe('Atlas: Alerta')

  await bt($, 'llave')
  await bt($, '')
  expect(await ojo(ui)).not.toBe('Atlas: Alerta')
  await ui.unmount()
})

test('abrir la llave apaga la alerta de lo detenido mientras el piloto estaba en esa pantalla', async ($, on) => {
  entorno(on)
  await bt($, 'llave')
  const ui = await $.ui.mount(PANE)
  await detenida($)
  await ui.press({ key: 'abrir-llave' })
  await bt($, '')
  expect(await ojo(ui)).toBe('Atlas: Llave abierta')
  await ui.unmount()
})

test('al terminar el turno se apaga la alerta de la escritura detenida', async ($, on) => {
  entorno(on)
  await bt($, '')
  const ui = await $.ui.mount(PANE)
  await detenida($)
  expect(await ojo(ui)).toBe('Atlas: Alerta')

  await $.turn.complete({ answer: 'listo', durationMs: 1, isAborted: false, reason: 'answer', turnId: 't1' })
  expect(await ojo(ui)).not.toBe('Atlas: Alerta')
  await ui.unmount()
})

test('con la llave abierta se dice si las reglas siguen bajo el candado de Windows o no', async ($, on) => {
  const { motor } = entorno(on)
  motor.estadoCandado = 'VEREDICTO: CANDADO PUESTO\n'
  await bt($, 'llave')
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'abrir-llave' })
  expect(await textos(ui)).toContain('Claude puede cambiar este panel. Tus reglas siguen bajo el candado de Windows.')

  motor.estadoCandado = 'VEREDICTO: CANDADO QUITADO\n'
  await bt($, 'llave')
  expect(await textos(ui)).toContain('Claude puede cambiar este panel y tus reglas.')
  expect(await textos(ui)).not.toContain('siguen bajo el candado')
  await ui.unmount()
})

test('de una lección que nombra un lugar que sí manda se dice por qué se lee aparte', async ($, on) => {
  const { archivos } = entorno(on)
  const APARTE = '2026-12-20-alfa'
  const COMUN = '2026-12-20-beta'
  archivos.set(`buzon\\${APARTE}.md`, propuesta('Alfa'))
  archivos.set(`buzon\\${COMUN}.md`, propuesta('Beta'))
  const en = 'En `lecciones\\2026-12-demo.md`, añade:\n\n'
  archivos.set(REPASO, repasoCon({ [APARTE]: `${en}- Antes de tocar settings.json, haz copia.`, [COMUN]: `${en}- Haz copia antes.` }))
  await bt($, 'buzón')
  const ui = await $.ui.mount(PANE)
  const aviso = { type: 'Text', text: 'Nombra settings.json: por eso se abre y se lee, y no entra con las que se aceptan juntas.' }

  await ui.press({ key: 'grupo-leccion' })
  await ui.press({ key: `ver-${APARTE}` })
  expect((await ui.find(aviso))?.text).toBe(aviso.text)

  await bt($, 'buzón')
  await ui.press({ key: 'grupo-leccion' })
  await ui.press({ key: `ver-${COMUN}` })
  expect(await ui.find(aviso)).toBeUndefined()
  await ui.unmount()
})

test('teclas 1, 2 y 3 para decidir y Z para deshacer; los botones repetidos al final no toman teclas', async ($, on) => {
  const { reloj, archivos, motor } = entorno(on)
  const ID = '2026-12-20-alfa'
  archivos.set(`buzon\\${ID}.md`, propuesta('Alfa'))
  archivos.set(`buzon\\2026-12-20-beta.md`, propuesta('Beta'))
  archivos.set(REPASO, repasoCon({ [ID]: CABEZA + Array.from({ length: 20 }, (_, i) => `r${i}`).join('\n') }))
  await bt($, 'buzón')
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'revisar' })
  const tecla = async (key: string) => (await ui.find({ key }))?.props.hotkey

  // La clave lleva la propuesta: el botón de la siguiente es otro.
  expect([await tecla(`votar-aprobar-${ID}`), await tecla(`votar-luego-${ID}`), await tecla(`votar-descartar-${ID}`)]).toEqual([
    '1',
    '2',
    '3',
  ])
  for (const v of ['aprobar', 'luego', 'descartar']) {
    expect(await ui.find({ key: `votar-${v}-abajo-${ID}` }), v).toBeDefined()
    expect(await tecla(`votar-${v}-abajo-${ID}`), v).toBeUndefined()
  }
  await reloj.advance(ESPERA_LARGA)
  // Los de abajo deciden igual que los de arriba.
  await pulsarVoto(ui, 'luego', true)
  expect((motor.almacen.get('decisiones') as Record<string, { voto: string }>)[ID]?.voto).toBe('luego')
  expect(await tecla('deshacer')).toBe('z')
  await ui.unmount()
})

test('«Pedir que la use aquí» nombra en el mensaje la solución que está abierta', async ($, on) => {
  const { archivos, motor } = entorno(on)
  archivos.set(
    'soluciones\\CATALOGO.md',
    '| Id | S |\n|---|---|\n| S-01 | los acentos salen rotos |\n\n**S-01 · los acentos salen rotos.** Guardar en UTF-8.\n',
  )
  await bt($, 'buscar acentos')
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'hallazgo-S-01' })
  await ui.press({ key: 'pedir-solucion' })
  expect(motor.borrador).toContain('S-01')
  await ui.unmount()
})

const TAREA = (proyecto: string, tokens: number) =>
  JSON.stringify({ fecha: '2026-12-23', proyecto, modelo: 'sonnet', tokens, resultado: 'aceptado' })

test('el largo de la barra de cada proyecto es su parte del gasto total', async ($, on) => {
  const { archivos } = entorno(on)
  archivos.set('metricas\\tareas.jsonl', `${TAREA('demo', 3000)}\n${TAREA('otro', 1000)}`)
  await bt($, 'gasto')
  const ui = await $.ui.mount(PANE)
  const barras = (await ui.findAll({ type: 'Svg' })).map((s: any) => s.props).filter((p: any) => /^(demo|otro): /.test(p.alt))
  const parte = (p: any) => {
    const completo = Number(/<svg [^>]*?width="([\d.]+)"/.exec(p.source)?.[1])
    const suyo = Number(/<g class="t"><rect x="0" y="0" width="([\d.]+)"/.exec(p.source)?.[1])

    return `${p.alt.split(':')[0]} ${Math.round((suyo / completo) * 100)}`
  }
  expect(barras.map(parte)).toEqual(['demo 75', 'otro 25'])
  await ui.unmount()
})

test('Ajustes dice qué renglones de tareas.jsonl no entiende', async ($, on) => {
  const { archivos } = entorno(on)
  archivos.set('metricas\\tareas.jsonl', `${TAREA('demo', 3000)}\nesto no es un renglón`)
  await bt($, 'ajustes')
  const ui = await $.ui.mount(PANE)
  expect(await textos(ui)).toContain('No entiendo el renglón 2 de tareas.jsonl.')
  await ui.unmount()
})
