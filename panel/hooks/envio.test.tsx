// El ciclo de envío: qué sabe Claude de lo que el piloto decidió.
import { expect, mock, test } from 'claude-code/testing'
import type { On, PromptOrigin } from 'claude-code'

import type { BtDecision, BtPuesto } from '../types'
import { RETIRADA, clavesDeHoy, corregidas, enCamino, envioDe, porMandar, queLleva, sumarEnvio } from './envio.js'
import type { Decidido } from './envio.js'
import { ESPERA_LARGA, GUIA, HOME, RAIZ, loDeSiempre, miraRaiz, pulsarVoto } from './pruebas.js'

// =====================================================================================================================
// Lo que hay debajo del mod
// =====================================================================================================================
const HOY = new Date(2026, 11, 24, 12).getTime()
const NO_EXISTE = 'ENOENT: no such file or directory'

const entorno = (on: On, { guardado = {} as Record<string, unknown> } = {}) => {
  const reloj = mock.clock(on, { now: HOY })
  const disco = {
    existe: (_ruta: string): boolean => false,
    lista: (_ruta: string): object[] => [],
    lee: (_ruta: string): string => {
      throw new Error('no existe')
    },
  }
  const motor = {
    almacen: new Map<string, unknown>(Object.entries(guardado)),
    /** Lo que hay ahora en el cuadro de mensaje: `prompt.fill` lo cambia, como el de verdad. */
    borrador: '',
    llenado: 'si' as 'si' | 'no' | 'falla',
    cuadro: [] as { text: string; mode: string }[],
    /** Si aquí se puede copiar, y lo que se copió. */
    copiar: 'no' as 'si' | 'no',
    copias: [] as string[],
    avisos: [] as string[],
    /** Lo que llegó al final de la cadena de `prompt.submit`. */
    recibidos: [] as any[],
    /** Si tiene texto, alguien por debajo detiene el mensaje. */
    detener: null as string | null,
    falla: { guardar: false, leer: false, estadoLeer: false, estadoEscribir: false },
    /** Cuántas llamadas se rechazaron por esas fallas: para saber que la falla de verdad ocurrió. */
    rechazos: 0,
  }
  const rechazar = (por: string) => {
    motor.rechazos += 1

    return { deny: por } as never
  }
  mock.env(on, { USERPROFILE: HOME, SystemRoot: 'C:\\otra' })
  on('session.cwd', () => ({ value: 'C:\\trabajo' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { rateLimits: [] } as never }))
  on('fs.exists', (_, e) => ({ value: disco.existe(e.path) }))
  on('fs.stat', (_, e) => ({ ...(miraRaiz(e.path) === null ? { deny: NO_EXISTE } : { value: miraRaiz(e.path) }) }) as never)
  on('fs.list', (_, e) => ({ value: disco.lista(e.path) as never }))
  on('fs.read', (_, e) => ({ value: loDeSiempre(e.path) ?? disco.lee(e.path) }))
  const version = new Map<string, number>()
  on('store.get', (_, e) =>
    motor.falla.leer
      ? rechazar('no se pudo leer el almacén')
      : ({ value: motor.almacen.get(e.key), version: version.get(e.key) ?? 0 } as never),
  )
  on('store.set', (_, e) => {
    if (motor.falla.guardar) return rechazar('disco lleno')
    motor.almacen.set(e.key, e.value)
    version.set(e.key, (version.get(e.key) ?? 0) + 1)

    return { value: e.ifVersion === undefined ? undefined : { isSet: true, version: version.get(e.key) } } as never
  })
  on('state.get', (_, e, next) => (motor.falla.estadoLeer ? rechazar('sin estado') : next(e)))
  on('state.set', (_, e, next) => (motor.falla.estadoEscribir ? rechazar('sin estado') : next(e)))
  on('command.register', () => ({ value: { command: 'panel' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.scroll', () => ({}) as never)
  on('ui.toast', (_, e) => {
    motor.avisos.push(e.text)

    return { value: undefined }
  })
  on('ui.status', () => ({ value: undefined }))
  on('prompt.read', () => ({ value: { text: motor.borrador, cursor: motor.borrador.length } as never }))
  on('prompt.fill', (_, e) => {
    if (motor.llenado === 'falla') throw new Error('hay un aviso abierto')
    if (motor.llenado === 'si') {
      motor.cuadro.push({ text: e.text, mode: String(e.mode) })
      motor.borrador = String(e.mode) === 'append' ? motor.borrador + e.text : e.text
    }

    return { isFilled: motor.llenado === 'si', text: motor.borrador, cursor: motor.borrador.length } as never
  })
  on('ui.copy', (_, e) => {
    if (motor.copiar === 'no') return { value: { isCopied: false, reason: 'refused' } } as never
    motor.copias.push(e.text)

    return { value: { isCopied: true } } as never
  })
  on('prompt.submit', (_, e) => {
    motor.recibidos.push(e)
    if (motor.detener !== null) return { drop: motor.detener }

    return { text: e.text, context: ['lo que puso otro'], origin: e.origin }
  })
  on('turn.complete', () => ({ text: '' }))

  return { reloj, disco, motor }
}

type Mundo = ReturnType<typeof entorno>

// ---------- Un buzón con cuatro propuestas, una por grupo que manda ----------
const ALFA = '2026-12-20-alfa'
const BETA = '2026-12-20-beta'
const GAMA = '2026-12-21-gama'
const ZETA = '2026-12-22-zeta'
const T_ALFA = 'En `piloto\\preferencias.md`, añade:\n\nResponder en español de México.'
const T_ALFA_2 = `${T_ALFA}\n\nY sin signos de admiración.`
const T_BETA = 'En `reglas\\agentes.md`, añade:\n\nFijar el modelo al lanzar un agente.'
const T_GAMA = 'En `soluciones\\CATALOGO.md`, añade:\n\n**S-30 · Acentos rotos.** Guardar en UTF-8.'
const T_ZETA = 'Archivo nuevo `lecciones\\2026-12-reloj.md`:\n\nEl reloj falso no avanza solo.'
// Los 32 primeros dígitos del SHA-256 de cada texto, calculados fuera del mod (crypto de node).
const H_ALFA = 'b6ed9ed03fdcad4c687032c96314feee'
const H_ALFA_2 = '4d9d6e512ff9a9802b431c4a2488298b'
const H_BETA = '6b554f48c44157b04c45d93d198c04bd'
const H_GAMA = '36262cb71781a9e9286e534c60ba27cc'

const REPASO = 'buzon\\_revision\\2026-12-23.json'
const propuesta = (titulo: string) =>
  `# ${titulo}\n\n- Fecha: 2026-12-20\n- Proyecto: demo\n- Tipo: lección\n\n## Qué pasó\n\nAlgo pasó.\n\n## Qué propongo\n\nUn cambio.\n`
const repasoJson = (textos: Record<string, string>) =>
  JSON.stringify({
    entradas: Object.fromEntries(
      Object.entries(textos).map(([id, texto]) => [id, { destino: 'A las reglas', motivo: 'Porque sirve.', recomienda: 'aprobar', texto }]),
    ),
  })
const TEXTOS = { [ALFA]: T_ALFA, [BETA]: T_BETA, [GAMA]: T_GAMA, [ZETA]: T_ZETA }

/** Disco en memoria bajo la raíz de BT. Cambiar el mapa cambia lo que el mod lee. */
const buzonDePrueba = (disco: Mundo['disco']) => {
  const archivos = new Map<string, string>(Object.keys(TEXTOS).map(id => [`buzon\\${id}.md`, propuesta(`Propuesta ${id}`)]))
  archivos.set(REPASO, repasoJson(TEXTOS))
  const rutas = () => [...archivos.keys()].map(k => `${RAIZ}\\${k}`)
  disco.existe = ruta => ruta === RAIZ || rutas().some(r => r === ruta || r.startsWith(`${ruta}\\`))
  disco.lista = ruta => {
    const hijos = new Map<string, 'file' | 'dir'>()
    for (const r of rutas()) {
      if (!r.startsWith(`${ruta}\\`)) continue
      const partes = r.slice(ruta.length + 1).split('\\')
      hijos.set(partes[0] ?? '', partes.length > 1 ? 'dir' : 'file')
    }

    return [...hijos].map(([name, kind]) => ({ name, kind, size: 1, mtimeMs: 1, isLink: false }))
  }
  disco.lee = ruta => {
    const v = archivos.get(ruta.slice(RAIZ.length + 1))
    if (v === undefined) throw new Error('no existe')

    return v
  }

  return archivos
}

// ---------- Ayudantes del panel ----------
const PANE = {
  plugin: 'bt-panel',
  component: 'Pane',
  requestId: 'bt-panel',
  surface: 'desktop',
  props: { title: 'Atlas', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

const bt = ($: any, args = '') => $.command.run({ command: 'panel', args })
const textos = async (ui: any): Promise<string> =>
  [...(await ui.findAll({ type: 'Text' })), ...(await ui.findAll({ type: 'Markdown' }))].map((t: any) => t.text).join('\n')
type Voto = 'aprobar' | 'luego' | 'descartar'
const votar = async (ui: any, mundo: Mundo, voto: Voto) => {
  await mundo.reloj.advance(ESPERA_LARGA)
  await pulsarVoto(ui, voto)
}
/** Abre el resumen, releyendo la base como hace `/panel`. */
const alResumen = async ($: any, ui: any) => {
  await bt($, 'buzón')
  await ui.press({ key: 'ver-y-mandar' })
}
/** Decide en orden alfa, beta, gama y zeta los votos dados, y deja el resumen a la vista. */
const conDecisiones = async ($: any, mundo: Mundo, votos: Voto[]) => {
  const archivos = buzonDePrueba(mundo.disco)
  await bt($, 'buzón')
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'revisar' })
  for (const v of votos) await votar(ui, mundo, v)
  // Sin ninguna decisión todavía no hay resumen que abrir.
  if (votos.length > 0) await alResumen($, ui)

  return { ui, archivos }
}
const poner = async (ui: any) => ui.press({ key: 'mandar' })
/** Vuelve al buzón y abre la primera sin decidir. */
const revisar = async ($: any, ui: any) => {
  await bt($, 'buzón')
  await ui.press({ key: 'revisar' })
}
/** El piloto manda: sin `texto`, lo que hay en el cuadro, que queda vacío. */
const enviar = async ($: any, motor: Mundo['motor'], { texto, origen }: { texto?: string; origen?: PromptOrigin } = {}) => {
  const dicho = texto ?? motor.borrador
  if (texto === undefined) motor.borrador = ''

  return $.prompt.submit({ text: dicho, origin: origen ?? { kind: 'composer' }, wait: false })
}
const SIN_MANDAR = 'El mensaje está en tu cuadro, sin mandar'
const COPIADO_SIN_MANDAR = 'El mensaje está copiado, sin mandar'
/** En cuál de los cinco estados dice el resumen (o «¿Valió la pena?») que está; 'otro' si no es exactamente ninguno. */
const estadoVisto = async (ui: any, clave = 'mandar', claveOtra = 'mandar-otra-vez'): Promise<string> => {
  const mandar = await ui.find({ key: clave })
  const otra = await ui.find({ key: claveOtra })
  const todo = await textos(ui)
  const sinMandar = todo.includes(SIN_MANDAR)
  const copiado = todo.includes(COPIADO_SIN_MANDAR)
  const yaMandadas = todo.includes('Ya lo mandaste')
  if (copiado) return !sinMandar && !yaMandadas && otra === undefined && mandar?.props.label === 'Copiarlo otra vez' ? 'copiado' : 'otro'
  if (yaMandadas && otra?.props.label === 'Prepararlo otra vez' && mandar === undefined && !sinMandar) return 'mandado'
  if (sinMandar && mandar?.props.label === 'Escribirlo otra vez' && mandar.props.variant !== 'primary' && otra === undefined && !yaMandadas) return 'escrito'
  if (!sinMandar && !yaMandadas && otra === undefined && mandar?.props.label === 'Poner al día el mensaje') return 'cambio'
  if (!sinMandar && !yaMandadas && otra === undefined && mandar?.props.label === 'Preparar el mensaje') return 'nada'

  return 'otro'
}
const enviadas = (motor: Mundo['motor']) => (motor.almacen.get('enviado') ?? {}) as Record<string, string>
const idsEnviados = (motor: Mundo['motor']) => Object.keys(enviadas(motor)).sort()
const escrito = (motor: Mundo['motor']): string => motor.cuadro[motor.cuadro.length - 1]?.text ?? ''

// ---------- Los textos que se esperan, palabra por palabra ----------
const PIE = `Para Claude: sigue ${GUIA}.`
// La clave de cada repaso: los 8 primeros dígitos del SHA-256 de su contenido, calculados fuera del mod (crypto de node).
const CLAVE = '23b1762d'
const CLAVE_2 = '92a7efa0'
const pieApruebaCon = (clave: string) =>
  `${PIE} Comprueba cada huella con el \`texto\` del repaso \`2026-12-23.json\` (clave ${clave}) y usa solo ese \`texto\`: lo demás del repaso no lo vi, así que no está aprobado. Deja los archivos en \`buzon\\_curacion\\\` y yo los aplico con el candado.`
const PIE_APRUEBA = pieApruebaCon(CLAVE)
const CABEZA = 'Mis decisiones sobre el buzón de «Atlas»:'
/** Cuando ya había mandado otras, y cuando corrige alguna de las que mandó. */
const MAS = 'Más decisiones sobre el buzón de «Atlas»:'
const CAMBIO = 'Cambio mis decisiones sobre el buzón de «Atlas»:'
const apruebo = (...filas: string[]) => `APRUEBO TAL CUAL, leí el texto exacto (${filas.length}):\n${filas.join('\n')}`
const fila = (id: string, huella: string) => `- \`${id}\` · ${huella}`
const PUESTO = 'Quedó en tu cuadro de mensaje. Léelo y mándalo cuando quieras.'
const PUESTO_DEBAJO =
  'En tu cuadro hay algo tuyo que no quise tocar, así que puse el mensaje nuevo debajo del de antes. Quédate solo con uno.'
const QUITADO = 'Ya no había nada que decir: quité el mensaje de tu cuadro.'
const NADA = 'No hay nada que poner en el mensaje.'
const NO_PUESTO = 'No pude escribir en tu cuadro de mensaje ni copiarlo. Si hay un aviso abierto, ciérralo e inténtalo otra vez.'
const COPIADO = 'No puedo escribir en tu cuadro de mensaje desde aquí, así que lo copié. Pégalo con Ctrl+V y mándalo.'
const COPIADO_OTRA_VEZ = 'Copié el nuevo. Si ya habías pegado el de antes, bórralo, y pega este con Ctrl+V.'

// =====================================================================================================================
// 1. Las funciones puras de envio.ts
// =====================================================================================================================
const dec = (voto: Voto, extra: Partial<BtDecision> = {}): BtDecision => ({
  voto,
  huella: voto === 'aprobar' ? 'h1' : null,
  nota: '',
  enBloque: false,
  repaso: 'r1',
  ...extra,
})
const modelo = (ids: string[], resto: Partial<Decidido> = {}): Decidido => ({
  datos: { buzon: ids.map(id => ({ id })) } as never,
  decisiones: {},
  caducas: {},
  enviado: {},
  ...resto,
})
const claveDe = (id: string, d: BtDecision): string => clavesDeHoy(modelo([id], { decisiones: { [id]: d } }))[id] ?? 'SIN CLAVE'

test('clavesDeHoy: la clave cambia si cambia el voto, la huella, la nota o el «sin abrir», y no por el repaso', () => {
  const base = claveDe('a', dec('aprobar'))
  const variantes = [
    claveDe('a', dec('luego')),
    claveDe('a', dec('aprobar', { huella: 'h2' })),
    claveDe('a', dec('aprobar', { huella: null })),
    claveDe('a', dec('aprobar', { nota: 'otra' })),
    claveDe('a', dec('aprobar', { enBloque: true })),
    claveDe('b', dec('aprobar')),
  ]
  expect(new Set([base, ...variantes]).size).toBe(7)
  expect(base).not.toBe(RETIRADA)
  expect(claveDe('a', dec('aprobar', { repaso: 'otro' }))).toBe(base)
})

test('clavesDeHoy: solo propuestas del buzón; la quitada vale RETIRADA; la que solo caducó no aparece', () => {
  const m = modelo(['decidida', 'quitada', 'caducada', 'nunca'], {
    decisiones: { decidida: dec('aprobar'), fuera: dec('aprobar') },
    caducas: { caducada: dec('aprobar') },
    enviado: { quitada: 'vieja', caducada: 'vieja', fuera: 'vieja' },
  })

  expect(clavesDeHoy(m)).toEqual({ decidida: claveDe('decidida', dec('aprobar')), quitada: RETIRADA })
})

test('porMandar y corregidas: lo nuevo, lo cambiado y lo quitado faltan; lo igual no; «corregidas» son solo las ya mandadas', () => {
  const igual = claveDe('igual', dec('aprobar'))
  const m = modelo(['igual', 'cambiada', 'nueva', 'quitada'], {
    decisiones: { igual: dec('aprobar'), cambiada: dec('descartar'), nueva: dec('luego') },
    enviado: { igual, cambiada: claveDe('cambiada', dec('aprobar')), quitada: 'vieja' },
  })

  expect(Object.keys(porMandar(m)).sort()).toEqual(['cambiada', 'nueva', 'quitada'])
  expect(corregidas(m).sort()).toEqual(['cambiada', 'quitada'])
})

test('envioDe: los cinco estados y las condiciones de cada paso', () => {
  const d = dec('aprobar')
  const c = claveDe('a', d)
  const puesto = (claves: Record<string, string>, sigue = true, donde: 'cuadro' | 'copiado' = 'cuadro'): BtPuesto => ({
    texto: 'x',
    claves,
    donde,
    sigue,
    seVe: null,
    previos: [],
  })
  const decidida = modelo(['a'], { decisiones: { a: d } })

  expect(envioDe(modelo(['a']), undefined)).toBe('nada')
  expect(envioDe(decidida, undefined)).toBe('nada')
  expect(envioDe(decidida, puesto({ a: c }))).toBe('escrito')
  // Lo mismo, pero copiado: no está en el cuadro.
  expect(envioDe(decidida, puesto({ a: c }, true, 'copiado'))).toBe('copiado')
  expect(envioDe(modelo(['a'], { decisiones: { a: dec('descartar') } }), puesto({ a: c }, true, 'copiado'))).toBe('cambio')
  // Lo del cuadro dice otra cosa, o le falta una decisión, o trae una que ya no está en pie.
  expect(envioDe(modelo(['a'], { decisiones: { a: dec('descartar') } }), puesto({ a: c }))).toBe('cambio')
  expect(envioDe(modelo(['a', 'b'], { decisiones: { a: d, b: dec('luego') } }), puesto({ a: c }))).toBe('cambio')
  expect(envioDe(modelo(['a']), puesto({ a: c }))).toBe('cambio')
  // Si ya no sigue en el cuadro no está «escrito».
  expect(envioDe(decidida, puesto({ a: c }, false))).toBe('nada')
  const mandada = modelo(['a'], { decisiones: { a: d }, enviado: { a: c } })
  expect(envioDe(mandada, undefined)).toBe('mandado')
  expect(envioDe(mandada, puesto({ a: c }, false))).toBe('mandado')
  // Una decisión nueva después de mandar.
  expect(envioDe({ ...mandada, decisiones: { a: dec('luego') } }, undefined)).toBe('nada')
  // Una propuesta del mensaje que salió del buzón no lo vuelve viejo.
  expect(envioDe(decidida, puesto({ a: c, ida: 'k' }))).toBe('escrito')
})

test('enCamino: solo las aprobadas cuya decisión de hoy es la que se mandó', () => {
  const m = modelo(['mandada', 'cambiada', 'sinMandar', 'descartada'], {
    decisiones: {
      mandada: dec('aprobar'),
      cambiada: dec('aprobar', { huella: 'h9' }),
      sinMandar: dec('aprobar'),
      descartada: dec('descartar'),
    },
    enviado: {
      mandada: claveDe('mandada', dec('aprobar')),
      cambiada: claveDe('cambiada', dec('aprobar')),
      descartada: claveDe('descartada', dec('descartar')),
    },
  })

  expect(enCamino(m)).toBe(1)
})

const EN_PIE: BtPuesto = {
  texto: 'Cabeza.\n\nAPRUEBO (2):\n- `a` · h1\n- `b` · h2\n\nDESCARTO (1):\n- `c`\n\nPara Claude: sigue.',
  claves: { a: 'ka', b: 'kb', c: 'kc' },
  donde: 'cuadro',
  sigue: true,
  seVe: null,
  previos: [],
}
const TODAS = { a: 'ka', b: 'kb', c: 'kc' }
const casos: [string, (t: string) => string, Record<string, string>][] = [
  ['el mensaje intacto lleva todas', t => t, TODAS],
  ['con saltos de Windows lleva todas', t => t.replace(/\n/g, '\r\n'), TODAS],
  ['con texto del piloto antes y después lleva todas', t => `oye\n\n${t}\n\ny otra cosa`, TODAS],
  ['un renglón borrado no cuenta', t => t.replace('- `a` · h1\n', ''), { b: 'kb', c: 'kc' }],
  ['un renglón movido bajo otro título no cuenta', t => t.replace('\n- `b` · h2', '').replace('- `c`', '- `c`\n- `b` · h2'), { a: 'ka', c: 'kc' }],
  ['una huella cambiada no cuenta', t => t.replace('- `b` · h2', '- `b` · h3'), { a: 'ka', c: 'kc' }],
  ['un título cambiado deja sin contar sus renglones', t => t.replace('DESCARTO (1):', 'PARA LUEGO (1):'), { a: 'ka', b: 'kb' }],
  ['dos copias pegadas cuentan una vez', t => `${t}\n\n${t}`, TODAS],
  ['nombrar un id en una frase no cuenta', () => 'aprueba `a` · h1, por favor', {}],
  ['un mensaje sin nada del panel no lleva nada', () => 'gracias', {}],
]
for (const [nombre, cambiar, esperado] of casos) {
  test(`queLleva: ${nombre}`, () => {
    expect(queLleva(EN_PIE, cambiar(EN_PIE.texto))).toEqual(esperado)
  })
}

test('queLleva: con un mensaje de antes, cuenta lo que solo iba en él, y de lo que iba en los dos vale el último', () => {
  const nuevo = { texto: 'Cabeza.\n\nDESCARTO (1):\n- `a`', claves: { a: 'ka2' } }
  const puesto: BtPuesto = { ...EN_PIE, ...nuevo, previos: [{ texto: EN_PIE.texto, claves: EN_PIE.claves }] }

  expect(queLleva(puesto, `${EN_PIE.texto}\n\n${nuevo.texto}`)).toEqual({ a: 'ka2', b: 'kb', c: 'kc' })
  expect(queLleva(puesto, nuevo.texto)).toEqual({ a: 'ka2' })
  expect(queLleva(puesto, EN_PIE.texto)).toEqual(TODAS)
})

test('sumarEnvio: conserva lo de antes, sustituye lo cambiado y borra lo retirado', () => {
  expect(sumarEnvio({ a: '1', b: '2', c: '3' }, { b: '22', c: RETIRADA, d: '4', e: RETIRADA })).toEqual({ a: '1', b: '22', d: '4' })
})

// =====================================================================================================================
// 2. Los cuatro estados, en el panel
// =====================================================================================================================
test('nada → escrito → mandado: ponerlo en el cuadro no es mandarlo, y el mensaje dice exactamente lo decidido', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  expect(await estadoVisto(ui)).toBe('nada')

  await poner(ui)
  expect(await estadoVisto(ui)).toBe('escrito')
  expect(mundo.motor.almacen.get('enviado')).toBeUndefined()
  expect(mundo.motor.recibidos).toHaveLength(0)
  expect(mundo.motor.cuadro).toEqual([
    {
      // Sin un mensaje anterior que cambiar, se agrega al final: lo que él tuviera escrito no se toca.
      mode: 'append',
      text: [`${CABEZA} 1 aprobada. Me faltan 3 por decidir.`, apruebo(fila(ALFA, H_ALFA)), PIE_APRUEBA].join('\n\n'),
    },
  ])

  await enviar($, mundo.motor)
  expect(await estadoVisto(ui)).toBe('mandado')
  expect(idsEnviados(mundo.motor)).toEqual([ALFA])
  await ui.unmount()
})

test('escrito → cambio → escrito → mandado: cambiar un voto avisa, y ponerlo al día sustituye el mensaje', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  await ui.press({ key: `ver-${ALFA}` })
  await votar(ui, mundo, 'descartar')
  await alResumen($, ui)
  expect(await estadoVisto(ui)).toBe('cambio')

  await poner(ui)
  expect(await estadoVisto(ui)).toBe('escrito')
  const esperado = [`${CABEZA} 1 descartada. Me faltan 3 por decidir.`, `DESCARTO, van a la carpeta de descartadas (1):\n- \`${ALFA}\``, PIE].join('\n\n')
  expect(mundo.motor.borrador).toBe(esperado)
  await enviar($, mundo.motor)
  expect(await estadoVisto(ui)).toBe('mandado')
  await ui.unmount()
})

test('escrito → cambio si decido otra que el mensaje no lleva', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  await revisar($, ui)
  await votar(ui, mundo, 'luego')
  await alResumen($, ui)
  expect(await estadoVisto(ui)).toBe('cambio')
  await ui.unmount()
})

test('mandado → nada al decidir algo nuevo, y el siguiente mensaje lleva solo lo nuevo', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  await enviar($, mundo.motor)
  await revisar($, ui)
  await votar(ui, mundo, 'aprobar')
  await alResumen($, ui)
  expect(await estadoVisto(ui)).toBe('nada')

  await poner(ui)
  expect(escrito(mundo.motor)).toBe(
    [`${MAS} 1 aprobada. La otra que ya te mandé sigue igual. Me faltan 2 por decidir.`, apruebo(fila(BETA, H_BETA)), PIE_APRUEBA].join('\n\n'),
  )
  await enviar($, mundo.motor)
  expect(await estadoVisto(ui)).toBe('mandado')
  expect(idsEnviados(mundo.motor)).toEqual([ALFA, BETA])
  await ui.unmount()
})

test('escrito → nada si borro el mensaje del cuadro, y mandar otra cosa no da nada por mandado', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  mundo.motor.borrador = ''
  await alResumen($, ui)
  expect(await estadoVisto(ui)).toBe('nada')

  await enviar($, mundo.motor, { texto: 'mejor otra cosa' })
  expect(mundo.motor.almacen.get('enviado')).toBeUndefined()
  expect(await estadoVisto(ui)).toBe('nada')
  await ui.unmount()
})

test('mandado se conserva entre sesiones', async ($, on) => {
  const guardada = dec('aprobar', { huella: H_ALFA, repaso: '2026-12-23.json' })
  const mundo = entorno(on, { guardado: { decisiones: { [ALFA]: guardada }, enviado: { [ALFA]: claveDe(ALFA, guardada) } } })
  buzonDePrueba(mundo.disco)
  await bt($, 'buzón')
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'ver-y-mandar' })
  expect(await estadoVisto(ui)).toBe('mandado')
  await ui.unmount()
})

// Son muchos pasos: con el equipo ocupado pasan de los 5 s de siempre.
test('la frase del inicio sigue al estado: escritas sin mandar, ya no dice lo decidido, cambiadas tras mandar y por preparar', { timeoutMs: 30_000 }, async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar', 'aprobar', 'aprobar', 'aprobar'])
  const inicio = async () => {
    await bt($, 'inicio')

    return textos(ui)
  }
  expect(await inicio()).toContain('Piloto, terminaste: 4 aprobadas. Solo falta mandarlas.')

  await alResumen($, ui)
  await poner(ui)
  expect(await inicio()).toContain('Piloto, tus decisiones ya están escritas en tu mensaje. Mándalo y las preparo.')

  await alResumen($, ui)
  await ui.press({ key: `ver-${ALFA}` })
  await votar(ui, mundo, 'descartar')
  expect(await inicio()).toContain('Piloto, cambiaste algo después de escribir tus decisiones.')

  await alResumen($, ui)
  await poner(ui)
  await enviar($, mundo.motor)
  expect(await inicio()).toContain('Me toca preparar 3 cambios')

  await alResumen($, ui)
  await ui.press({ key: `ver-${BETA}` })
  await votar(ui, mundo, 'luego')
  expect(await inicio()).toContain('Piloto, cambiaste 1 decisión que ya me habías mandado.')
  await ui.unmount()
})

// =====================================================================================================================
// 3. Solo cuenta lo que de verdad iba en el mensaje
// =====================================================================================================================
/** Aprueba alfa y beta, descarta gama, y deja el mensaje en el cuadro. */
const tresEnElCuadro = async ($: any, mundo: Mundo) => {
  const hecho = await conDecisiones($, mundo, ['aprobar', 'aprobar', 'descartar'])
  await poner(hecho.ui)

  return hecho
}
const ediciones: [string, (t: string) => string, string[]][] = [
  ['borró un renglón', t => t.replace(`${fila(ALFA, H_ALFA)}\n`, ''), [BETA, GAMA]],
  ['cambió una de título', t => t.replace(`- \`${GAMA}\``, '').replace(fila(BETA, H_BETA), `${fila(BETA, H_BETA)}\n- \`${GAMA}\``), [ALFA, BETA]],
  ['cambió una huella', t => t.replace(H_BETA, H_GAMA), [ALFA, GAMA]],
  ['borró el grupo de descartadas', t => t.replace(/DESCARTO[^\n]*\n- [^\n]*\n\n/, ''), [ALFA, BETA]],
  ['escribió antes y después', t => `mira esto\n\n${t}\n\ny avísame`, [ALFA, BETA, GAMA]],
]
for (const [nombre, editar, esperadas] of ediciones) {
  test(`al mandar, si ${nombre}: cuenta solo lo que iba`, async ($, on) => {
    const mundo = entorno(on)
    const { ui } = await tresEnElCuadro($, mundo)
    const antes = mundo.motor.borrador
    mundo.motor.borrador = editar(antes)
    expect(mundo.motor.borrador).not.toBe(antes)

    await enviar($, mundo.motor)
    expect(idsEnviados(mundo.motor)).toEqual(esperadas)
    expect(await estadoVisto(ui)).toBe(esperadas.length === 3 ? 'mandado' : 'nada')
    await ui.unmount()
  })
}

test('la que borré del mensaje sigue pendiente: es la única que lleva el siguiente', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await tresEnElCuadro($, mundo)
  mundo.motor.borrador = mundo.motor.borrador.replace(`${fila(ALFA, H_ALFA)}\n`, '')
  await enviar($, mundo.motor)
  await poner(ui)

  expect(escrito(mundo.motor)).toBe(
    [`${MAS} 1 aprobada. Las otras 2 que ya te mandé siguen igual. Me falta 1 por decidir.`, apruebo(fila(ALFA, H_ALFA)), PIE_APRUEBA].join('\n\n'),
  )
  await ui.unmount()
})

test('si cambié a mano la nota dentro del mensaje, esa decisión no se da por mandada', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, [])
  await revisar($, ui)
  await ui.input({ key: `nota-${ALFA}`, text: 'que diga siempre' })
  await alResumen($, ui)
  await poner(ui)
  expect(mundo.motor.borrador).toContain(`- \`${ALFA}\`: «que diga siempre»`)
  mundo.motor.borrador = mundo.motor.borrador.replace('que diga siempre', 'que diga nunca')

  await enviar($, mundo.motor)
  expect(mundo.motor.almacen.get('enviado')).toBeUndefined()
  expect(await estadoVisto(ui)).toBe('nada')
  await ui.unmount()
})

test('si pegué dos mensajes y mando los dos, cuenta lo del último que escribió el panel', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  const primero = mundo.motor.borrador
  mundo.motor.borrador = primero.replace('Para Claude: sigue', 'Para Claude: por favor sigue')
  await ui.press({ key: `ver-${ALFA}` })
  await votar(ui, mundo, 'descartar')
  await alResumen($, ui)
  await poner(ui)
  expect(await textos(ui)).toContain(PUESTO_DEBAJO)
  expect(mundo.motor.borrador.split(CABEZA)).toHaveLength(3)

  await enviar($, mundo.motor)
  expect(await estadoVisto(ui)).toBe('mandado')
  expect(enviadas(mundo.motor)).toEqual({ [ALFA]: claveDe(ALFA, DESCARTADA_ALFA) })
  await ui.unmount()
})

test('si pegué dos mensajes, lo que solo iba en el primero también salió en mi mensaje y queda anotado', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar', 'aprobar'])
  await poner(ui)
  mundo.motor.borrador = mundo.motor.borrador.replace('Para Claude: sigue', 'Para Claude: por favor sigue')
  // Quito la decisión de beta: el mensaje nuevo ya no la lleva, el viejo sí.
  await ui.press({ key: 'deshacer' })
  await alResumen($, ui)
  await poner(ui)
  expect(mundo.motor.borrador).toContain(fila(BETA, H_BETA))

  await enviar($, mundo.motor)
  // `enviado` guarda la clave de cada decisión que salió en un mensaje del piloto.
  expect(idsEnviados(mundo.motor)).toEqual([ALFA, BETA])
  await ui.unmount()
})

test('un mensaje mandado desde el teléfono, con el panel todavía en el cuadro, no hace olvidar lo que hay escrito', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  // El teléfono manda otra cosa: el cuadro de la computadora no se toca.
  await enviar($, mundo.motor, { texto: 'voy para allá', origen: { kind: 'bridge' } })
  expect(mundo.motor.borrador).toContain(fila(ALFA, H_ALFA))

  await enviar($, mundo.motor)
  expect(idsEnviados(mundo.motor)).toEqual([ALFA])
  expect(await estadoVisto(ui)).toBe('mandado')
  await ui.unmount()
})

// =====================================================================================================================
// 4. Solo lo que mandó él. Todos los valores de origin.kind que declaran los tipos (si aparece otro, tsc falla aquí).
// =====================================================================================================================
const ES_SUYO: Record<PromptOrigin['kind'], boolean> = {
  composer: true,
  bridge: true,
  // La aplicación de escritorio es un anfitrión del SDK: sus mensajes son del piloto.
  sdk: true,
  'task-notification': false,
  'scheduled-trigger': false,
  peer: false,
  'peer-send-message': false,
  'projects-relay': false,
  channel: false,
  coordinator: false,
  observer: false,
  'observer-activity': false,
  'auto-continuation': false,
  // Sin procedencia que el motor pueda atestiguar («the engine frames that shape as a non-user source»): no consta que sea él.
  unclassified: false,
  'slack-ping': false,
  plugin: false,
}
const origenDe = (kind: PromptOrigin['kind']): PromptOrigin =>
  kind === 'channel' ? { kind, server: 'slack' } : kind === 'plugin' ? { kind, name: 'otro' } : { kind }
const ORIGENES: [string, PromptOrigin, boolean][] = [
  ...(Object.keys(ES_SUYO) as PromptOrigin['kind'][]).map((k): [string, PromptOrigin, boolean] => [k, origenDe(k), ES_SUYO[k]]),
  ['plugin con asUser', { kind: 'plugin', name: 'otro', asUser: true }, false],
  // Uno que los tipos no declaran: lo que no se sepa qué es, no cuenta.
  ['inventado', { kind: 'inventado' } as never, false],
]
for (const [nombre, origen, suyo] of ORIGENES) {
  test(`origen ${nombre}: ${suyo ? 'cuenta como mandado por él' : 'no cuenta, y lo del cuadro sigue pendiente'}`, async ($, on) => {
    const mundo = entorno(on)
    const { ui } = await conDecisiones($, mundo, ['aprobar'])
    await poner(ui)
    const texto = mundo.motor.borrador
    // El mismo texto del panel, llegado por este origen.
    if (suyo) mundo.motor.borrador = ''
    const hecho = await enviar($, mundo.motor, { texto, origen })

    expect(hecho.text).toBe(texto)
    expect(idsEnviados(mundo.motor)).toEqual(suyo ? [ALFA] : [])
    expect(await estadoVisto(ui)).toBe(suyo ? 'mandado' : 'escrito')
    // Que está en el cuadro lo dice el estado, una sola vez: el aviso no lo repite debajo.
    expect((await textos(ui)).includes(SIN_MANDAR)).toBe(!suyo)
    expect(await textos(ui)).not.toContain(PUESTO)
    await ui.unmount()
  })
}

test('después de un aviso de tarea, mi envío del cuadro sigue contando', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  await enviar($, mundo.motor, { texto: 'terminó la tarea', origen: { kind: 'task-notification' } })
  await enviar($, mundo.motor)

  expect(idsEnviados(mundo.motor)).toEqual([ALFA])
  await ui.unmount()
})

test('un comando con diagonal no cuenta, aunque lleve el mensaje como argumento', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  const texto = mundo.motor.borrador
  await $.prompt.submit({
    text: `/loop ${texto}`,
    command: { name: 'loop', args: texto },
    origin: { kind: 'composer' },
    wait: false,
  })

  expect(mundo.motor.almacen.get('enviado')).toBeUndefined()
  expect(await estadoVisto(ui)).toBe('escrito')
  await ui.unmount()
})

test('un mensaje que otro detiene (drop) no cuenta, el drop llega igual y el aviso se queda', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  mundo.motor.detener = 'lo detuvo otro complemento'
  const hecho = await enviar($, mundo.motor, { texto: mundo.motor.borrador })

  expect(hecho).toEqual({ drop: 'lo detuvo otro complemento' })
  expect(mundo.motor.almacen.get('enviado')).toBeUndefined()
  expect(await estadoVisto(ui)).toBe('escrito')
  expect(await textos(ui)).toContain(SIN_MANDAR)

  mundo.motor.detener = null
  await enviar($, mundo.motor)
  expect(idsEnviados(mundo.motor)).toEqual([ALFA])
  await ui.unmount()
})

// =====================================================================================================================
// 5. El gancho nunca cambia ni detiene el mensaje
// =====================================================================================================================
const comprobarIntacto = (mundo: Mundo, hecho: any, texto: string) => {
  expect(mundo.motor.recibidos).toHaveLength(1)
  expect(mundo.motor.recibidos[0].text).toBe(texto)
  expect(mundo.motor.recibidos[0].origin).toEqual({ kind: 'composer' })
  expect(mundo.motor.recibidos[0].context).toBeUndefined()
  expect(hecho).toEqual({ text: texto, context: ['lo que puso otro'], origin: { kind: 'composer' } })
}

test('el mensaje baja y vuelve tal cual: ni el texto, ni el contexto, ni el origen cambian', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  const texto = `  ${mundo.motor.borrador}\r\n\r\ny gracias  `
  const hecho = await enviar($, mundo.motor, { texto })

  comprobarIntacto(mundo, hecho, texto)
  expect(idsEnviados(mundo.motor)).toEqual([ALFA])
  await ui.unmount()
})

const FALLOS: [keyof Mundo['motor']['falla'], string][] = [
  ['guardar', 'no se puede escribir el almacén'],
  ['leer', 'no se puede leer el almacén'],
  ['estadoLeer', 'no se puede leer el estado'],
  ['estadoEscribir', 'no se puede escribir el estado'],
]
for (const [cual, nombre] of FALLOS) {
  test(`si ${nombre}, el mensaje pasa igual`, async ($, on) => {
    const mundo = entorno(on)
    const { ui } = await conDecisiones($, mundo, ['aprobar'])
    await poner(ui)
    const texto = mundo.motor.borrador
    mundo.motor.falla[cual] = true
    const hecho = await enviar($, mundo.motor)
    mundo.motor.falla[cual] = false

    expect(mundo.motor.rechazos).toBeGreaterThan(0)
    comprobarIntacto(mundo, hecho, texto)
    await ui.unmount()
  })
}

test('si no se pudo guardar lo mandado, en esta ventana cuenta como mandado y se anota en cuanto se puede', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  mundo.motor.falla.guardar = true
  await enviar($, mundo.motor)
  await alResumen($, ui)
  expect(mundo.motor.almacen.get('enviado')).toBeUndefined()
  expect(await estadoVisto(ui)).toBe('mandado')

  mundo.motor.falla.guardar = false
  await alResumen($, ui)
  expect(idsEnviados(mundo.motor)).toEqual([ALFA])
  expect(await estadoVisto(ui)).toBe('mandado')
  await ui.unmount()
})

// =====================================================================================================================
// 6. El aviso del cuadro
// =====================================================================================================================
test('tras mandar desaparece «Quedó en tu cuadro de mensaje…»', async ($, on) => {
  const mundo = entorno(on)
  const { ui, archivos } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  // En el resumen lo dice el estado, y el aviso no lo repite.
  expect(await textos(ui)).toContain(SIN_MANDAR)
  expect(await textos(ui)).not.toContain(PUESTO)
  await enviar($, mundo.motor)
  expect(await textos(ui)).not.toContain('Quedó en tu cuadro de mensaje')
  expect(await textos(ui)).not.toContain(SIN_MANDAR)

  // Donde no hay estado que lo diga, el aviso sale entero, y al mandar se quita.
  archivos.set('buzon\\2026-12-23-eta.md', propuesta('Eta sin repasar'))
  await bt($, 'buzón')
  await ui.press({ key: 'grupo-nueva' })
  await ui.press({ key: 'pedir-repaso' })
  expect(await textos(ui)).toContain(PUESTO)
  await enviar($, mundo.motor)
  expect(await textos(ui)).not.toContain('Quedó en tu cuadro de mensaje')
  await ui.unmount()
})

test('el repaso que ya pidió queda pedido hasta que llega uno nuevo', async ($, on) => {
  const mundo = entorno(on)
  const archivos = buzonDePrueba(mundo.disco)
  archivos.delete(REPASO)
  await bt($, 'buzón')
  const ui = await $.ui.mount(PANE)
  const boton = async () => (await ui.find({ key: 'pedir-repaso' }))?.props
  expect(await boton()).toMatchObject({ label: 'Pedir el repaso', variant: 'primary' })
  await ui.press({ key: 'pedir-repaso' })
  // En su cuadro todavía no es pedido: si lo borra y manda otra cosa, sigue tocando pedirlo.
  const mensaje = mundo.motor.borrador
  mundo.motor.borrador = ''
  await enviar($, mundo.motor, { texto: 'hola' })
  await bt($, 'buzón')
  expect(await boton()).toMatchObject({ label: 'Pedir el repaso', variant: 'primary' })
  await ui.press({ key: 'pedir-repaso' })
  expect(mundo.motor.borrador).toBe(mensaje)
  await enviar($, mundo.motor)
  // Cerrar y volver a abrir, o releer la base, no lo olvida.
  await bt($, 'buzón')
  expect(await textos(ui)).toContain('Ya me lo pediste')
  expect((await boton())?.label).toBe('Pedirlo otra vez')
  expect((await boton())?.variant).not.toBe('primary')

  archivos.set(REPASO, repasoJson({ [ALFA]: T_ALFA }))
  await bt($, 'buzón')
  expect(await textos(ui)).not.toContain('Ya me lo pediste')
  // Las que ese repaso no leyó se piden otra vez.
  await ui.press({ key: 'grupo-nueva' })
  expect((await boton())?.label).toBe('Pedir el repaso')
  await ui.unmount()
})

test('si lo que pidió leer se resolvió en la conversación, una propuesta nueva no sale como ya pedida', async ($, on) => {
  const mundo = entorno(on)
  const archivos = buzonDePrueba(mundo.disco)
  archivos.delete(REPASO)
  await bt($, 'buzón')
  const ui = await $.ui.mount(PANE)
  const boton = async () => (await ui.find({ key: 'pedir-repaso' }))?.props.label
  await ui.press({ key: 'pedir-repaso' })
  await enviar($, mundo.motor)
  // Mientras quede una de las que pidió, sigue pedido, aunque hayan llegado otras.
  for (const id of [BETA, GAMA, ZETA]) archivos.delete(`buzon\\${id}.md`)
  archivos.set('buzon\\2026-12-24-nueva.md', propuesta('Una nueva'))
  await bt($, 'buzón')
  expect(await boton()).toBe('Pedirlo otra vez')

  archivos.delete(`buzon\\${ALFA}.md`)
  await bt($, 'buzón')
  expect(await boton()).toBe('Pedir el repaso')
  expect(await textos(ui)).not.toContain('Ya me lo pediste')
  await ui.unmount()
})

test('tras mandar también desaparece «No pude escribir en tu cuadro…»', async ($, on) => {
  const mundo = entorno(on)
  mundo.motor.llenado = 'no'
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  expect(await textos(ui)).toContain(NO_PUESTO)
  await enviar($, mundo.motor, { texto: 'hola' })
  expect(await textos(ui)).not.toContain(NO_PUESTO)
  await ui.unmount()
})

test('un aviso que no habla del cuadro no se borra al mandar un mensaje', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, [])
  await revisar($, ui)
  await ui.input({ key: `nota-${ALFA}`, text: 'a'.repeat(2001) })
  const dicho = 'Tu nota tiene 1 letra de más.'
  expect(await textos(ui)).toContain(dicho)

  await enviar($, mundo.motor, { texto: 'hola' })
  expect(await textos(ui)).toContain(dicho)
  await ui.unmount()
})

// =====================================================================================================================
// 7. «YA NO» y «Prepararlo otra vez»
// =====================================================================================================================
const YA_NO = (id: string) => `YA NO, olvida lo que te había dicho de estas (1):\n- \`${id}\``
const RETIRO = [`${CAMBIO} retiro 1. La otra que ya te mandé sigue igual. Me faltan 3 por decidir.`, YA_NO(BETA), PIE]

test('deshacer una ya mandada: el mensaje dice «YA NO», y al mandarlo se olvida', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar', 'aprobar'])
  await poner(ui)
  await enviar($, mundo.motor)
  await ui.press({ key: 'deshacer' })
  await alResumen($, ui)
  expect(await estadoVisto(ui)).toBe('nada')
  expect(await textos(ui)).toContain('Retiras lo que ya habías mandado (1)')

  await poner(ui)
  expect(escrito(mundo.motor)).toBe(RETIRO.join('\n\n'))
  expect(await estadoVisto(ui)).toBe('escrito')
  await enviar($, mundo.motor)
  expect(idsEnviados(mundo.motor)).toEqual([ALFA])
  expect(await textos(ui)).not.toContain('Retiras lo que ya habías mandado')
  expect(await estadoVisto(ui)).toBe('mandado')
  await ui.unmount()
})

test('borrar el cambio que ya había mandado también es un «YA NO»', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, [])
  await revisar($, ui)
  await ui.input({ key: `nota-${ALFA}`, text: 'que diga siempre' })
  await alResumen($, ui)
  await poner(ui)
  await enviar($, mundo.motor)
  await ui.press({ key: `ver-${ALFA}` })
  await ui.input({ key: `nota-${ALFA}`, text: '' })
  await alResumen($, ui)
  await poner(ui)

  expect(escrito(mundo.motor)).toBe(
    [`${CAMBIO} retiro 1. Me faltan 4 por decidir.`, YA_NO(ALFA), PIE].join('\n\n'),
  )
  await ui.unmount()
})

test('si borro el renglón del «YA NO» antes de mandar, la retirada sigue pendiente', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar', 'aprobar'])
  await poner(ui)
  await enviar($, mundo.motor)
  await ui.press({ key: 'deshacer' })
  await alResumen($, ui)
  await poner(ui)
  expect(mundo.motor.borrador).toBe(RETIRO.join('\n\n'))
  mundo.motor.borrador = mundo.motor.borrador.replace(`\n- \`${BETA}\``, '')
  await enviar($, mundo.motor)

  expect(idsEnviados(mundo.motor)).toEqual([ALFA, BETA])
  await alResumen($, ui)
  expect(await textos(ui)).toContain('Retiras lo que ya habías mandado (1)')
  expect(await estadoVisto(ui)).toBe('nada')
  await ui.unmount()
})

test('«Prepararlo otra vez» lleva todas las mandadas, queda «escrito» y al mandarlo vuelve a «mandado»', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  await enviar($, mundo.motor)
  await revisar($, ui)
  await votar(ui, mundo, 'aprobar')
  await alResumen($, ui)
  await poner(ui)
  await enviar($, mundo.motor)

  await ui.press({ key: 'mandar-otra-vez' })
  expect(escrito(mundo.motor)).toBe(
    [`${CABEZA} 2 aprobadas. Me faltan 2 por decidir.`, apruebo(fila(ALFA, H_ALFA), fila(BETA, H_BETA)), PIE_APRUEBA].join('\n\n'),
  )
  expect(await estadoVisto(ui)).toBe('escrito')
  await enviar($, mundo.motor)
  expect(await estadoVisto(ui)).toBe('mandado')
  expect(idsEnviados(mundo.motor)).toEqual([ALFA, BETA])
  await ui.unmount()
})

test('si borro del cuadro lo de «Prepararlo otra vez», siguen como mandadas', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  await enviar($, mundo.motor)
  await ui.press({ key: 'mandar-otra-vez' })
  mundo.motor.borrador = ''
  await alResumen($, ui)
  expect(await estadoVisto(ui)).toBe('mandado')
  await ui.unmount()
})

// =====================================================================================================================
// 8. Un segundo mensaje
// =====================================================================================================================
const cambiarAlfaADescartar = async ($: any, ui: any, mundo: Mundo) => {
  await ui.press({ key: `ver-${ALFA}` })
  await votar(ui, mundo, 'descartar')
  await alResumen($, ui)
}
const DESCARTA_ALFA = [`${CABEZA} 1 descartada. Me faltan 3 por decidir.`, `DESCARTO, van a la carpeta de descartadas (1):\n- \`${ALFA}\``, PIE].join('\n\n')

test('el segundo mensaje sustituye al primero y respeta letra por letra lo que yo escribí antes y después', async ($, on) => {
  const mundo = entorno(on)
  mundo.motor.borrador = 'ojo con esto  '
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  expect(mundo.motor.cuadro[0]?.mode).toBe('append')
  mundo.motor.borrador = `${mundo.motor.borrador}\ny además: ¿qué hora es?`
  await cambiarAlfaADescartar($, ui, mundo)
  await poner(ui)

  expect(mundo.motor.cuadro[1]?.mode).toBe('replace')
  expect(mundo.motor.borrador).toBe(`ojo con esto  \n\n${DESCARTA_ALFA}\ny además: ¿qué hora es?`)
  // Se cambió el de antes por el nuevo: no quedaron dos, y no se le dice que sí.
  expect(await estadoVisto(ui)).toBe('escrito')
  expect(await textos(ui)).not.toContain(PUESTO_DEBAJO)
  await ui.unmount()
})

const AMANO: [string, (t: string) => string][] = [
  ['cambié un renglón', t => t.replace(H_ALFA, 'otra cosa')],
  ['quité «Me faltan 3 por decidir» de la primera línea', t => t.replace(' Me faltan 3 por decidir.', '')],
  ['borré la primera línea entera', t => t.slice(t.indexOf('APRUEBO'))],
]
for (const [nombre, editar] of AMANO) {
  test(`si ${nombre} a mano, el mensaje nuevo va debajo y se me dice`, async ($, on) => {
    const mundo = entorno(on)
    const { ui } = await conDecisiones($, mundo, ['aprobar'])
    await poner(ui)
    const editado = editar(mundo.motor.borrador)
    mundo.motor.borrador = editado
    await cambiarAlfaADescartar($, ui, mundo)
    await poner(ui)

    expect(mundo.motor.borrador).toBe(`${editado}\n\n${DESCARTA_ALFA}`)
    expect(await textos(ui)).toContain(PUESTO_DEBAJO)
    await ui.unmount()
  })
}

test('si deshago lo único que decidí, «Poner al día» quita el mensaje y deja lo demás', async ($, on) => {
  const mundo = entorno(on)
  mundo.motor.borrador = 'antes'
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  await ui.press({ key: 'deshacer' })
  // Sin decisiones no hay «Ver mis decisiones»: se llega por lo siguiente del inicio.
  await bt($, 'inicio')
  await ui.press({ key: 'siguiente' })
  await poner(ui)

  expect(mundo.motor.borrador).toBe('antes\n\n')
  expect(await textos(ui)).toContain(QUITADO)
  await ui.unmount()
})

test('si el mensaje viejo lo cambié a mano y ya no hay nada que decir, no me dice que no hay nada mientras el cuadro aún aprueba', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  mundo.motor.borrador = mundo.motor.borrador.replace('Para Claude: sigue', 'Para Claude: por favor sigue')
  await ui.press({ key: 'deshacer' })
  await bt($, 'inicio')
  await ui.press({ key: 'siguiente' })
  expect(await estadoVisto(ui)).toBe('cambio')
  await poner(ui)

  expect(mundo.motor.borrador).toContain(fila(ALFA, H_ALFA))
  expect(await textos(ui)).not.toContain(NADA)
  await ui.unmount()
})

test('«Retomar» y «Pedir el repaso» no sustituyen al mensaje de decisiones', async ($, on) => {
  const mundo = entorno(on)
  const { ui, archivos } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  const decisiones = mundo.motor.borrador
  archivos.set(`buzon\\2026-12-23-eta.md`, propuesta('Eta sin repasar'))
  await bt($, 'buzón')
  await ui.press({ key: 'grupo-nueva' })
  await ui.press({ key: 'pedir-repaso' })

  expect(mundo.motor.cuadro[1]?.mode).toBe('append')
  expect(mundo.motor.borrador.startsWith(`${decisiones}\n\nRepasa el buzón de «Atlas» (`)).toBe(true)
  await ui.press({ key: 'pedir-repaso' })
  expect(mundo.motor.borrador.split('Repasa el buzón de «Atlas»')).toHaveLength(2)
  expect(mundo.motor.borrador.startsWith(decisiones)).toBe(true)
  await enviar($, mundo.motor)
  expect(idsEnviados(mundo.motor)).toEqual([ALFA])
  await ui.unmount()
})

test('lo que se manda «al buzón» con clic derecho siempre se agrega', async ($, on) => {
  const mundo = entorno(on)
  const menu = await $.ui.mount({
    plugin: 'bt-panel',
    component: 'ContextMenu',
    surface: 'desktop',
    props: { selection: { text: 'algo que vi' } } as never,
  })
  await menu.press({ key: 'al-buzon' })
  await menu.press({ key: 'al-buzon' })

  expect(mundo.motor.cuadro).toHaveLength(2)
  expect(mundo.motor.cuadro[1]?.mode).toBe('append')
  expect(mundo.motor.borrador.split('> algo que vi')).toHaveLength(3)
  await menu.unmount()
})

// =====================================================================================================================
// 9. Con el cuadro bloqueado
// =====================================================================================================================
for (const caso of ['no', 'falla'] as const) {
  const como = caso === 'no' ? 'contesta isFilled false' : 'falla'
  test(`si el cuadro ${como}, no dice que lo escribió ni lo da por mandado`, async ($, on) => {
    const mundo = entorno(on)
    mundo.motor.llenado = caso
    const { ui } = await conDecisiones($, mundo, ['aprobar'])
    await poner(ui)

    const visto = await textos(ui)
    expect(visto).toContain(NO_PUESTO)
    expect(visto).not.toContain('Quedó en tu cuadro')
    expect(visto).not.toContain('Ya están en tu mensaje')
    expect(await estadoVisto(ui)).toBe('nada')
    expect(mundo.motor.cuadro).toHaveLength(0)
    await enviar($, mundo.motor, { texto: 'hola' })
    expect(mundo.motor.almacen.get('enviado')).toBeUndefined()
    await ui.unmount()
  })

  test(`si el cuadro ${como} al ponerlo al día, sigue en «cambio», y mandar el viejo anota lo viejo`, async ($, on) => {
    const mundo = entorno(on)
    const { ui } = await conDecisiones($, mundo, ['aprobar'])
    await poner(ui)
    await cambiarAlfaADescartar($, ui, mundo)
    mundo.motor.llenado = caso
    await poner(ui)

    expect(await textos(ui)).toContain(NO_PUESTO)
    expect(await textos(ui)).not.toContain('Quedó en tu cuadro')
    expect(await estadoVisto(ui)).toBe('cambio')
    await enviar($, mundo.motor)
    expect(enviadas(mundo.motor)[ALFA]).toBe(claveDe(ALFA, dec('aprobar', { huella: H_ALFA })))
    await alResumen($, ui)
    await bt($, 'inicio')
    expect(await textos(ui)).toContain('Piloto, cambiaste 1 decisión que ya me habías mandado.')
    await ui.unmount()
  })
}

// =====================================================================================================================
// 10. Dos ventanas a la vez: el almacén cambia entre medias
// =====================================================================================================================
const APROBADA_ALFA = dec('aprobar', { huella: H_ALFA, repaso: '2026-12-23.json' })
const DESCARTADA_ALFA = dec('descartar', { repaso: '2026-12-23.json' })

test('si otra ventana cambió una decisión, el mensaje lleva la guardada y no la que esta recordaba', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  mundo.motor.almacen.set('decisiones', { [ALFA]: DESCARTADA_ALFA })
  await poner(ui)

  expect(escrito(mundo.motor)).toBe(DESCARTA_ALFA)
  await ui.unmount()
})

test('si otra ventana ya las mandó, esta no las escribe de nuevo', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  mundo.motor.almacen.set('enviado', { [ALFA]: claveDe(ALFA, APROBADA_ALFA) })
  await poner(ui)

  expect(mundo.motor.cuadro).toHaveLength(0)
  expect(await textos(ui)).toContain(NADA)
  expect(await estadoVisto(ui)).toBe('mandado')
  await ui.unmount()
})

test('mandar en esta ventana no borra lo que otra anotó como mandado entre medias', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  mundo.motor.almacen.set('enviado', { [BETA]: 'lo de la otra' })
  await enviar($, mundo.motor)

  expect(enviadas(mundo.motor)).toEqual({ [BETA]: 'lo de la otra', [ALFA]: claveDe(ALFA, APROBADA_ALFA) })
  await ui.unmount()
})

test('si otra ventana cambió la decisión y mando el mensaje viejo, se anota lo que iba y se me avisa', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  mundo.motor.almacen.set('decisiones', { [ALFA]: DESCARTADA_ALFA })
  await enviar($, mundo.motor)
  expect(enviadas(mundo.motor)).toEqual({ [ALFA]: claveDe(ALFA, APROBADA_ALFA) })

  await alResumen($, ui)
  expect(await estadoVisto(ui)).toBe('nada')
  await bt($, 'inicio')
  expect(await textos(ui)).toContain('Piloto, cambiaste 1 decisión que ya me habías mandado.')
  await ui.unmount()
})

// =====================================================================================================================
// 11. Decisiones que caducan después de mandadas
// =====================================================================================================================
test('si el texto cambia después de mandada, no es un «YA NO»: se vuelve a preguntar y la nueva se manda corregida', async ($, on) => {
  const mundo = entorno(on)
  const { ui, archivos } = await conDecisiones($, mundo, ['aprobar', 'descartar'])
  await poner(ui)
  await enviar($, mundo.motor)
  archivos.set(REPASO, repasoJson({ ...TEXTOS, [ALFA]: T_ALFA_2 }))
  await alResumen($, ui)

  expect(await textos(ui)).not.toContain('Retiras lo que ya habías mandado')
  // Solo queda la descartada, que ya se mandó.
  expect(await estadoVisto(ui)).toBe('mandado')
  await ui.press({ key: 'mandar-otra-vez' })
  expect(mundo.motor.borrador).not.toContain('YA NO')
  expect(mundo.motor.borrador).not.toContain(ALFA)
  mundo.motor.borrador = ''

  await alResumen($, ui)
  await revisar($, ui)
  await votar(ui, mundo, 'aprobar')
  await alResumen($, ui)
  await poner(ui)
  expect(escrito(mundo.motor)).toBe(
    [
      `${CAMBIO} 1 aprobada. La otra que ya te mandé sigue igual. Me faltan 2 por decidir.`,
      apruebo(fila(ALFA, H_ALFA_2)),
      // El repaso ya es otro, así que su clave también.
      pieApruebaCon(CLAVE_2),
    ].join('\n\n'),
  )
  await ui.unmount()
})

test('si caduca con el mensaje todavía en el cuadro, pasa a «cambio» y ponerlo al día lo quita', async ($, on) => {
  const mundo = entorno(on)
  const { ui, archivos } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)
  archivos.set(REPASO, repasoJson({ ...TEXTOS, [ALFA]: T_ALFA_2 }))
  await bt($, 'inicio')
  expect(await textos(ui)).toContain('Piloto, cambiaste algo después de escribir tus decisiones.')
  await ui.press({ key: 'siguiente' })
  expect(await estadoVisto(ui)).toBe('cambio')
  await poner(ui)

  expect(mundo.motor.borrador).toBe('')
  expect(await textos(ui)).toContain(QUITADO)
  await ui.unmount()
})

// =====================================================================================================================
// 12. Propuestas que salen del buzón
// =====================================================================================================================
test('una mandada que sale del buzón se olvida; las demás siguen «mandado»', async ($, on) => {
  const mundo = entorno(on)
  const { ui, archivos } = await conDecisiones($, mundo, ['aprobar', 'aprobar'])
  await poner(ui)
  await enviar($, mundo.motor)
  archivos.delete(`buzon\\${ALFA}.md`)
  await alResumen($, ui)

  expect(idsEnviados(mundo.motor)).toEqual([BETA])
  expect(await estadoVisto(ui)).toBe('mandado')
  expect(await textos(ui)).not.toContain('Retiras lo que ya habías mandado')
  await ui.unmount()
})

test('si una no se pudo leer, no se olvida lo mandado de ella', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conDecisiones($, mundo, ['aprobar', 'aprobar'])
  await poner(ui)
  await enviar($, mundo.motor)
  const lee = mundo.disco.lee
  mundo.disco.lee = ruta => {
    if (ruta.endsWith(`${ALFA}.md`)) throw new Error('ocupado')

    return lee(ruta)
  }
  await alResumen($, ui)

  expect(idsEnviados(mundo.motor)).toEqual([ALFA, BETA])
  await ui.unmount()
})

test('si una sale del buzón con el mensaje en el cuadro, sigue «escrito» y las demás se anotan al mandar', async ($, on) => {
  const mundo = entorno(on)
  const { ui, archivos } = await conDecisiones($, mundo, ['aprobar', 'aprobar'])
  await poner(ui)
  archivos.delete(`buzon\\${ALFA}.md`)
  await alResumen($, ui)
  expect(await estadoVisto(ui)).toBe('escrito')

  await enviar($, mundo.motor)
  await alResumen($, ui)
  expect(idsEnviados(mundo.motor)).toEqual([BETA])
  expect(await estadoVisto(ui)).toBe('mandado')
  await ui.unmount()
})

// =====================================================================================================================
// 13. Copiar cuando el cuadro no se deja escribir
// =====================================================================================================================
const APROBADA_ALFA_SOLA = [`${CABEZA} 1 aprobada. Me faltan 3 por decidir.`, apruebo(fila(ALFA, H_ALFA)), PIE_APRUEBA].join('\n\n')
/** Con el cuadro bloqueado y el portapapeles libre, decide y prepara el mensaje: queda copiado. */
const conCopiado = async ($: any, mundo: Mundo, votos: Voto[]) => {
  mundo.motor.llenado = 'no'
  mundo.motor.copiar = 'si'
  const hecho = await conDecisiones($, mundo, votos)
  await poner(hecho.ui)

  return hecho
}
const ultimaCopia = (mundo: Mundo): string => mundo.motor.copias[mundo.motor.copias.length - 1] ?? ''

test('si el cuadro no se deja escribir, el mensaje se copia, queda «copiado» y se dice cómo pegarlo', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conCopiado($, mundo, ['aprobar'])

  expect(mundo.motor.copias).toEqual([APROBADA_ALFA_SOLA])
  expect(mundo.motor.cuadro).toHaveLength(0)
  expect(mundo.motor.borrador).toBe('')
  expect(await estadoVisto(ui)).toBe('copiado')
  expect(await textos(ui)).toContain('Pégalo en tu cuadro de mensaje con Ctrl+V y mándalo.')
  // El estado ya lo dice: el aviso no lo repite.
  expect(await textos(ui)).not.toContain(COPIADO)
  expect(await textos(ui)).not.toContain(NO_PUESTO)
  expect(mundo.motor.almacen.get('enviado')).toBeUndefined()

  await bt($, 'inicio')
  expect(await textos(ui)).toContain('Piloto, ya copié tus decisiones. Pégalas en tu mensaje con Ctrl+V, mándalo y las preparo.')
  await ui.unmount()
})

test('lo copiado sigue «copiado» al volver a leer la base y si mando otra cosa', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conCopiado($, mundo, ['aprobar'])
  await enviar($, mundo.motor, { texto: 'antes de eso, dime la hora' })
  await alResumen($, ui)

  expect(await estadoVisto(ui)).toBe('copiado')
  expect(mundo.motor.almacen.get('enviado')).toBeUndefined()
  await ui.unmount()
})

const PEGADOS: [string, (t: string) => string][] = [
  ['tal cual', t => t],
  ['con saltos de Windows', t => t.replace(/\n/g, '\r\n')],
  ['con texto mío antes y después', t => `oye, va\n\n${t}\n\ny avísame`],
  ['con saltos de Windows y texto mío antes y después', t => `oye, va\n\n${t}\n\ny avísame`.replace(/\n/g, '\r\n')],
]
for (const [nombre, pegar] of PEGADOS) {
  test(`si pego lo copiado ${nombre} y lo mando, queda «mandado»`, async ($, on) => {
    const mundo = entorno(on)
    const { ui } = await conCopiado($, mundo, ['aprobar'])
    await enviar($, mundo.motor, { texto: pegar(ultimaCopia(mundo)) })

    expect(enviadas(mundo.motor)).toEqual({ [ALFA]: claveDe(ALFA, APROBADA_ALFA) })
    expect(await estadoVisto(ui)).toBe('mandado')
    expect(await textos(ui)).not.toContain(COPIADO_SIN_MANDAR)
    await ui.unmount()
  })
}

test('si cambio una decisión después de copiar queda «cambio», y al prepararlo otra vez se copia el nuevo', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conCopiado($, mundo, ['aprobar'])
  await cambiarAlfaADescartar($, ui, mundo)
  expect(await estadoVisto(ui)).toBe('cambio')

  await poner(ui)
  expect(mundo.motor.copias).toEqual([APROBADA_ALFA_SOLA, DESCARTA_ALFA])
  expect(await estadoVisto(ui)).toBe('copiado')
  expect(await textos(ui)).toContain(COPIADO_OTRA_VEZ)
  await ui.unmount()
})

test('si pegué el viejo y el nuevo y los mando juntos, de cada propuesta vale lo último', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conCopiado($, mundo, ['aprobar', 'aprobar'])
  const viejo = ultimaCopia(mundo)
  // Quito la de beta y descarto alfa: el nuevo ya no lleva a beta.
  await ui.press({ key: 'deshacer' })
  await alResumen($, ui)
  await cambiarAlfaADescartar($, ui, mundo)
  await poner(ui)
  const nuevo = ultimaCopia(mundo)
  expect(nuevo).toBe(DESCARTA_ALFA)

  await enviar($, mundo.motor, { texto: `${viejo}\n\n${nuevo}` })
  expect(enviadas(mundo.motor)).toEqual({
    [ALFA]: claveDe(ALFA, DESCARTADA_ALFA),
    [BETA]: claveDe(BETA, dec('aprobar', { huella: H_BETA })),
  })
  await ui.unmount()
})

test('si tampoco se puede copiar, se dice y no se da por puesto ni aunque yo mande ese mismo texto', async ($, on) => {
  const mundo = entorno(on)
  mundo.motor.llenado = 'no'
  const { ui } = await conDecisiones($, mundo, ['aprobar'])
  await poner(ui)

  expect(await textos(ui)).toContain(NO_PUESTO)
  expect(mundo.motor.copias).toHaveLength(0)
  expect(await estadoVisto(ui)).toBe('nada')
  await enviar($, mundo.motor, { texto: APROBADA_ALFA_SOLA })
  expect(mundo.motor.almacen.get('enviado')).toBeUndefined()
  expect(await estadoVisto(ui)).toBe('nada')
  await ui.unmount()
})

// =====================================================================================================================
// 14. Un mensaje mandado con un renglón cambiado a mano
// =====================================================================================================================
test('si cambio a mano un renglón y mando, esa no cuenta, las demás sí, y ya no dice que siga en el cuadro', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await tresEnElCuadro($, mundo)
  mundo.motor.borrador = mundo.motor.borrador.replace(fila(BETA, H_BETA), `- \`${BETA}\` · mejor mañana`)
  await enviar($, mundo.motor)

  expect(idsEnviados(mundo.motor)).toEqual([ALFA, GAMA])
  expect(await estadoVisto(ui)).toBe('nada')
  expect(await textos(ui)).not.toContain(SIN_MANDAR)
  await bt($, 'inicio')
  expect(await textos(ui)).not.toContain('ya están escritas en tu mensaje')
  expect(await textos(ui)).not.toContain('cambiaste algo después de escribir')
  await ui.unmount()
})

// =====================================================================================================================
// 15. Lo del gasto: el mismo camino
// =====================================================================================================================
const TAREAS = 'metricas\\tareas.jsonl'
const tarea = (proyecto: string, tokens = 5) =>
  JSON.stringify({ fecha: '2026-12-24', proyecto, modelo: 'sonnet', tokens, segundos: 1, resultado: 'aceptado' })
const VALORACION = [
  'Mi valoración de lo gastado, para `C:\\Atlas\\metricas\\tareas.jsonl`:\n- `uno`: sí valió la pena (1 tarea sin valorar)',
  'Anota `valio` (`si`, `parcial` o `no`) solo en los renglones de esos proyectos que lo tienen vacío. En los que valieron a medias o no valieron, dime qué causa pondrías antes de escribirla. Los demás proyectos quedan para después.',
].join('\n\n')
const guardadoDeUno = (mundo: Mundo) => (mundo.motor.almacen.get('valores') as Record<string, { valor: string; mandada: boolean }>).uno
/** Dos proyectos sin valorar, «uno» contestado que sí, en «¿Valió la pena?». */
const conValorado = async ($: any, mundo: Mundo) => {
  const archivos = buzonDePrueba(mundo.disco)
  archivos.set(TAREAS, [tarea('uno', 50), tarea('dos')].join('\n'))
  await bt($, 'gasto')
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'ir-valorar' })
  await ui.press({ key: 'valor-uno-si' })

  return { ui, archivos }
}
const aValorar = async ($: any, ui: any) => {
  await bt($, 'gasto')
  await ui.press({ key: 'ir-valorar' })
}
const estadoGasto = (ui: any) => estadoVisto(ui, 'mandar-valores', 'valores-otra-vez')

test('el gasto: escrito no es mandado; al mandarlo queda «mandado», y «valores-otra-vez» lo vuelve a escribir', async ($, on) => {
  const mundo = entorno(on)
  const { ui } = await conValorado($, mundo)
  expect(await estadoGasto(ui)).toBe('nada')

  await ui.press({ key: 'mandar-valores' })
  expect(mundo.motor.borrador).toBe(VALORACION)
  expect(await estadoGasto(ui)).toBe('escrito')
  expect(await textos(ui)).not.toContain(PUESTO)
  expect(guardadoDeUno(mundo)).toMatchObject({ valor: 'si', mandada: false })

  await enviar($, mundo.motor)
  expect(guardadoDeUno(mundo)).toMatchObject({ valor: 'si', mandada: true })
  expect(await estadoGasto(ui)).toBe('mandado')

  await ui.press({ key: 'valores-otra-vez' })
  expect(mundo.motor.borrador).toBe(VALORACION)
  expect(await estadoGasto(ui)).toBe('escrito')
  await ui.unmount()
})

test('el gasto: si el cuadro no se deja, se copia, queda «copiado», y al pegarlo y mandarlo queda «mandado»', async ($, on) => {
  const mundo = entorno(on)
  mundo.motor.llenado = 'no'
  mundo.motor.copiar = 'si'
  const { ui } = await conValorado($, mundo)
  await ui.press({ key: 'mandar-valores' })

  expect(mundo.motor.copias).toEqual([VALORACION])
  expect(await estadoGasto(ui)).toBe('copiado')
  expect(await textos(ui)).not.toContain(COPIADO)
  expect(guardadoDeUno(mundo)).toMatchObject({ mandada: false })
  await bt($, 'inicio')
  await aValorar($, ui)
  expect(await estadoGasto(ui)).toBe('copiado')

  await enviar($, mundo.motor, { texto: `va\r\n\r\n${VALORACION.replace(/\n/g, '\r\n')}` })
  expect(guardadoDeUno(mundo)).toMatchObject({ valor: 'si', mandada: true })
  expect(await estadoGasto(ui)).toBe('mandado')
  await ui.unmount()
})

test('el gasto: si llegan tareas nuevas de ese proyecto, lo contestado y mandado deja de valer y se vuelve a preguntar', async ($, on) => {
  const mundo = entorno(on)
  const { ui, archivos } = await conValorado($, mundo)
  await ui.press({ key: 'mandar-valores' })
  await enviar($, mundo.motor)
  // La elegida lo dice en su nombre, además de su redondel lleno.
  const nombreDe = async (v: string) => (await ui.find({ key: `valor-uno-${v}` }))?.props.label
  expect(await nombreDe('si')).toBe('Sí, elegida')

  archivos.set(TAREAS, [tarea('uno', 50), tarea('uno', 7), tarea('dos')].join('\n'))
  await aValorar($, ui)
  expect([await nombreDe('si'), await nombreDe('parcial'), await nombreDe('no')]).toEqual(['Sí', 'A medias', 'No'])
  expect(await textos(ui)).not.toContain('Ya lo mandaste')
  await bt($, 'gasto')
  expect(await textos(ui)).toContain('¿Valió la pena? Faltan 2 proyectos.')

  // Contestado otra vez, ya habla de las dos tareas.
  await ui.press({ key: 'ir-valorar' })
  await ui.press({ key: 'valor-uno-si' })
  await ui.press({ key: 'mandar-valores' })
  expect(mundo.motor.borrador).toBe(VALORACION.replace('(1 tarea sin valorar)', '(2 tareas sin valorar)'))
  await ui.unmount()
})
