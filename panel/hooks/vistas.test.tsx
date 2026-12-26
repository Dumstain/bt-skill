// Lo que dicen las pantallas en los casos que a cualquiera le tocan: la primera propuesta, algo que no se pudo leer, otro candado.
import { expect, test } from 'claude-code/testing'

import type { Acciones, Lienzo, Modelo } from './contrato.js'
import { RAIZ, disco } from './pruebas.js'
import { leerBase } from './base.js'
import { COLOR_MODELO, TINTA } from './tokens.js'
import { ajustes } from './vistas/ajustes.js'
import { skill } from './vistas/biblioteca.js'
import { buzon, entrada } from './vistas/buzon.js'
import { candado } from './vistas/candado.js'
import { colorDe, gasto, valorar } from './vistas/gasto.js'
import { inicio } from './vistas/inicio.js'
import { proyectos } from './vistas/proyectos.js'
import { esNueva, porQueNoCorre, principal } from './voz.js'
import type { BtBase, BtCuracion, BtDatos, BtEntrada, BtLectura, BtPantalla } from '../types'

const AHORA = new Date(2026, 11, 24, 12).getTime()
const BASE: BtBase = { nombre: 'Atlas', slug: 'atlas', raiz: RAIZ, raizReal: RAIZ }

/** Una base que se leyó bien y no tiene nada, con lo que cada prueba le cambie. */
const conDatos = async (o: Partial<BtDatos> = {}): Promise<BtDatos> => ({ ...(await leerBase(disco({}), AHORA)), avisos: [], candado: 'bueno', ...o })
const modelo = (datos: BtDatos, o: Partial<Modelo> = {}): Modelo =>
  ({
    sitio: 'lista',
    base: BASE,
    config: '',
    datos,
    pantalla: { en: 'inicio' },
    ojo: { forma: 'sereno', color: TINTA.calma, glifo: 'o', nombre: 'Sereno' },
    ahora: AHORA,
    hasta: null,
    decisiones: {},
    caducas: {},
    ultima: null,
    envio: 'nada',
    corregidas: [],
    envioRepaso: 'nada',
    enCamino: 0,
    aprobadas: 0,
    esperados: [],
    escrito: null,
    escritas: [],
    cierresPedidos: [],
    valores: {},
    envioValores: 'nada',
    lectura: null,
    busqueda: null,
    articulo: null,
    uso: null,
    bloqueos: [],
    alerta: null,
    gusto: false,
    sesion: { agentes: 0, sin_modelo: 0 },
    candadoLineas: [],
    nota: null,
    aspecto: false,
    franjaOculta: false,
    ...o,
  }) as Modelo

const nadie = {} as Acciones
const propuesta = (id: string, o: Partial<BtEntrada> = {}): BtEntrada => ({
  id, titulo: id, fecha: '2026-12-24', proyecto: 'p', tipo: 'lección', grupo: 'nueva', aparte: null, va: [], ...o,
})

/** Lo que se lee en una vista, de arriba a abajo: textos, botones y el nombre de cada dibujo, uno por renglón. */
const leer = (vista: (l: Lienzo, m: Modelo, a: Acciones) => unknown, m: Modelo): string => {
  const ui = Object.fromEntries(['Box', 'Text', 'Button', 'Input', 'Select', 'Markdown', 'Link', 'Svg'].map(x => [x, x]))
  const hijosDe = (n: any): any[] => [n.children ?? n.props?.children ?? []].flat(9)
  const junto = (n: any): string => (n === null || typeof n === 'boolean' ? '' : typeof n === 'object' ? hijosDe(n).map(junto).join('') : String(n))
  const andar = (n: any): string[] => {
    if (n === null || typeof n !== 'object') return []
    if (n.type === 'Text') return [junto(n)]
    const suyo = n.props?.label ?? n.props?.alt ?? n.props?.text

    return [...(typeof suyo === 'string' ? [suyo] : []), ...hijosDe(n).flatMap(andar)]
  }

  return andar(vista({ ui, superficie: 'desktop', columnas: 80 } as unknown as Lienzo, m, nadie)).join('\n')
}
const en = (pantalla: BtPantalla): Partial<Modelo> => ({ pantalla })
const BUZON: BtPantalla = { en: 'buzon', abierto: null }
const GASTO: BtPantalla = { en: 'gasto', rango: 'dias30', abierto: null }

// ---------- La primera propuesta ----------
test('con una sola propuesta, el buzón y el inicio hablan de una', async () => {
  const una = modelo(await conDatos({ buzon: [propuesta('a')] }), en({ en: 'buzon', abierto: 'nueva' }))
  const visto = leer(buzon, una)
  expect(visto).toContain('Todavía no la leo.')
  expect(visto).toContain('para que Claude la lea y te recomiende qué hacer.')
  expect(visto).toContain('Revisarla')
  expect(visto).not.toMatch(/una por una|las lea|cada una/)
  expect(principal(modelo(await conDatos({ buzon: [propuesta('a', { grupo: 'regla' })] }))).accion.etiqueta).toBe('Revisarla')

  const dos = leer(buzon, modelo(await conDatos({ buzon: [propuesta('a'), propuesta('b')] }), en({ en: 'buzon', abierto: 'nueva' })))
  for (const t of ['Todavía no las leo.', 'las lea y te recomiende qué hacer con cada una.', 'Revisar una por una']) expect(dos).toContain(t)
})

test('antes del primer repaso se dice que hace falta Python; después ya no', async () => {
  const nuevas = await conDatos({ buzon: [propuesta('a')] })
  expect(leer(buzon, modelo(nuevas, en(BUZON)))).toContain('Necesita Python')
  const repaso = { archivo: '2026-12-24.json', clave: '12345678', otros: 0, notas: {} }
  expect(leer(buzon, modelo({ ...nuevas, repaso }, en(BUZON)))).not.toContain('Python')
})

test('el repaso ya pedido no se vuelve a pedir como si nada', async () => {
  const datos = await conDatos({ buzon: [propuesta('a'), propuesta('b')] })
  const con = (envioRepaso: Modelo['envioRepaso']) => modelo(datos, { ...en(BUZON), envioRepaso })
  expect(principal(con('nada')).accion.etiqueta).toBe('Pedir el repaso')
  for (const [envio, dice] of [
    ['escrito', 'ya está en tu cuadro'],
    ['copiado', 'Ctrl+V'],
    ['mandado', 'Ya me lo pediste: cuando las lea, aquí te digo qué haría.'],
  ] as const) {
    const visto = leer(buzon, con(envio))
    expect(visto, envio).toContain(dice)
    expect(visto, envio).toContain('Pedirlo otra vez')
    expect(visto, envio).not.toContain('Pedir el repaso')
    expect(principal(con(envio)).frase, envio).toContain(dice)
    expect(principal(con(envio)).accion.etiqueta, envio).toBe('Ver el Buzón')
  }
  // Recién escrito, el aviso ya lo dice: no sale dos veces.
  expect(leer(buzon, { ...con('escrito'), nota: 'Quedó en tu cuadro de mensaje.' })).not.toContain('ya está en tu cuadro')
  // Con otras ya leídas, el botón vive dentro de «Sin repasar».
  const mezcla = await conDatos({ buzon: [propuesta('a', { grupo: 'regla' }), propuesta('b')] })
  const visto = leer(buzon, modelo(mezcla, { ...en({ en: 'buzon', abierto: 'nueva' }), envioRepaso: 'mandado' }))
  expect(visto).toContain('Ya me lo pediste: cuando la lea, aquí te digo qué haría.')
  expect(visto).toContain('Pedirlo otra vez')
})

test('una propuesta sin «Qué propongo» no se da por relato: manda a leerla', async () => {
  const lectura: BtLectura = {
    id: 'a', secciones: [{ titulo: 'Propuesta', texto: 'Guardar en UTF-8.' }], exacto: null, aviso: null, huella: null, nombres: [], masNombres: 0, vieja: false,
  }
  const visto = leer(entrada, modelo(await conDatos({ buzon: [propuesta('a')] }), { ...en({ en: 'entrada', id: 'a', historia: false }), lectura }))
  expect(visto).toContain('No trae el apartado «Qué propongo». Lee la historia completa antes de decidir.')
  expect(visto).not.toContain('es un relato')
})

// ---------- Lo que no se pudo leer ----------
const SIN_NOMBRE = 'Una propuesta tiene un nombre de archivo que no puedo usar: mi tienda.md.'

test('una propuesta que no se pudo leer se dice en el buzón, haya otras o no', async () => {
  const vacio = leer(buzon, modelo(await conDatos({ avisos: [SIN_NOMBRE] }), en(BUZON)))
  expect(vacio).toContain(SIN_NOMBRE)
  expect(vacio).not.toContain('El buzón está vacío')
  expect(leer(buzon, modelo(await conDatos({ avisos: [SIN_NOMBRE], buzon: [propuesta('a')] }), en(BUZON)))).toContain(SIN_NOMBRE)
  // Lo de otros archivos no es del buzón.
  expect(leer(buzon, modelo(await conDatos({ avisos: ['No pude leer CAMBIOS.md.'] }), en(BUZON)))).toContain('El buzón está vacío')
})

test('si no se entiende ningún renglón del gasto, no se dice que no hay tareas', async () => {
  const datos = await conDatos({ gasto: (await leerBase(disco({ 'metricas\\tareas.jsonl': '{\n}' }), AHORA)).gasto, rotos: [1, 2] })
  for (const [vista, pantalla] of [[gasto, GASTO], [valorar, { en: 'valorar' }]] as const) {
    const visto = leer(vista, modelo(datos, en(pantalla)))
    expect(visto).toContain('No entiendo los renglones 1, 2 de tareas.jsonl.')
    expect(visto).not.toContain('Todavía no hay tareas anotadas')
  }
})

const tareas = (...suyas: (readonly [modelo: string, tokens: number])[]): string =>
  suyas.map(([modelo, tokens]) => JSON.stringify({ fecha: '2026-12-20', proyecto: 'demo', modelo, tokens, resultado: 'aceptado' })).join('\n')

test('un modelo que alguien agregó a los pesos de su base se ve en la barra, en la leyenda y en el detalle', async () => {
  const con = async (pesos: string, ...suyas: (readonly [string, number])[]) => {
    const suya = disco({ 'metricas\\tareas.jsonl': tareas(...suyas), 'herramientas\\resumen.js': `const PESOS = ${pesos};` })
    const { gasto: g } = await leerBase(suya, AHORA)

    return leer(gasto, modelo(await conDatos({ gasto: g }), en({ en: 'gasto', rango: 'dias30', abierto: 'demo' }))).split('\n')
  }
  const caro = await con('{ haiku: 1, sonnet: 20, opus: 40, fable: 80, mimodelo: 100, alfa: 5 }', ['mimodelo', 900_000], ['fable', 9_000], ['alfa', 900_000])
  expect(caro).toContain('del gasto fue de mimodelo, el más caro que se usó')
  // Primero los de siempre, del más barato al más caro, y luego los suyos.
  expect(caro).toContain('demo: 100 % del gasto; fable menos de 1 %, alfa 5 %, mimodelo 95 %')
  const leyenda = caro.indexOf('En qué se fue') + 1
  expect(caro.slice(leyenda, leyenda + 3)).toEqual(['fable', 'alfa', 'mimodelo'])
  expect(caro.join('\n')).toContain('mimodelo\n95 % de su gasto')
  expect([colorDe('fable'), colorDe('mimodelo'), colorDe('constructor')]).toEqual([COLOR_MODELO.fable, TINTA.gris, TINTA.gris])

  const solo = await con('{ sonnet: 20, mimodelo: 10 }', ['mimodelo', 900_000])
  expect(solo).toContain('demo: 100 % del gasto; mimodelo 100 %')
})

test('si solo algunos renglones no se entienden, el gasto dice que no están contados', async () => {
  const con = async (contenido: string) => {
    const { gasto: g, rotos } = await leerBase(disco({ 'metricas\\tareas.jsonl': contenido }), AHORA)

    return leer(gasto, modelo(await conDatos({ gasto: g, rotos }), en(GASTO)))
  }
  expect(await con(`${tareas(['sonnet', 10])}\n{`)).toContain('No entiendo el renglón 2 de tareas.jsonl. Su gasto no está contado aquí.')
  expect(await con(tareas(['sonnet', 10]))).not.toContain('No entiendo')
})

test('con algo sin leer, el inicio no dice «todo en orden» y lleva a donde está', async () => {
  for (const o of [{ avisos: [SIN_NOMBRE] }, { rotos: [3] }]) {
    const m = modelo(await conDatos(o))
    expect(principal(m).frase).toBe('Piloto, en tu base hay algo que no pude leer.')
    let fue: unknown = null
    await principal(m).accion.hacer({ ir: async (p: BtPantalla) => { fue = p } } as unknown as Acciones)
    expect(fue).toEqual({ en: 'ajustes' })
  }
  const visto = leer(inicio, modelo(await conDatos({ avisos: [SIN_NOMBRE], rotos: [3] })))
  for (const t of ['Sin propuestas', 'Nada anotado']) expect(visto).not.toContain(t)
  const { gasto: g } = await leerBase(disco({ 'metricas\\tareas.jsonl': '' }), AHORA)
  expect(esNueva({ datos: await conDatos({ gasto: g, soluciones: 0 }) })).toBe(true)
  expect(esNueva({ datos: await conDatos({ gasto: g, soluciones: 0, rotos: [1] }) })).toBe(false)
})

test('en Ajustes, lo que no se pudo leer va antes que los atajos', async () => {
  const visto = leer(ajustes, modelo(await conDatos({ avisos: [SIN_NOMBRE], rotos: [3] }), en({ en: 'ajustes' })))
  for (const t of [SIN_NOMBRE, 'No entiendo el renglón 3 de tareas.jsonl.']) {
    expect(visto).toContain(t)
    expect(visto.indexOf(t)).toBeLessThan(visto.indexOf('Atajos'))
  }
})

// ---------- El candado y los cambios preparados ----------
const CARPETA: BtCuracion = {
  nombre: '2026-12-24', valido: true, total: 1, faltan: 1, ilegible: false, superada: false,
  archivos: [{ ruta: 'biblioteca\\video\\SKILL.md', nuevo: true, aplicado: false }],
} as BtCuracion

test('si el candado no se puede correr, se dice donde iría «Aplicar» y el inicio no promete aplicar', async () => {
  const porque = porQueNoCorre('anterior') ?? ''
  const m = modelo(await conDatos({ curacion: [CARPETA], candado: 'anterior' }), { ...en({ en: 'candado' }), aprobadas: 1 })
  const visto = leer(candado, m)
  // Una sola vez: el texto y el nombre de su marca.
  expect(visto.split('\n').filter(x => x === porque)).toHaveLength(2)
  expect(visto.indexOf(porque)).toBeLessThan(visto.indexOf('Llave cerrada'))
  expect(visto).not.toContain('Windows te pide permiso')
  expect(visto).toContain('Los escribió un agente. Todavía no se pueden aplicar.')
  expect(principal(m).accion.etiqueta).toBe('Ver qué falta')
  expect(principal(m).frase).toBe('Piloto, hay 1 archivo preparado, pero todavía no se puede aplicar.')
  // Sin nada por aplicar, se dice en su sección.
  expect(leer(candado, modelo(await conDatos({ candado: 'anterior' }), en({ en: 'candado' })))).toContain(porque)
  const bueno = modelo({ ...m.datos!, candado: 'bueno' }, { ...en({ en: 'candado' }), aprobadas: 1 })
  expect(principal(bueno).accion.etiqueta).toBe('Ver y aplicar')
  expect(leer(candado, bueno)).toContain('Windows te pide permiso')
})

test('con el candado de la 1.0 se dice que primero hay que bajar la versión nueva', () => {
  expect(porQueNoCorre('anterior')).toContain('github.com/Dumstain/bt-skill')
})

test('los archivos de una skill aprobada se esperan; los de otra, no', async () => {
  const datos = await conDatos({ curacion: [CARPETA] })
  const con = (esperados: string[]) => leer(candado, modelo(datos, { ...en({ en: 'candado' }), aprobadas: 1, esperados }))
  expect(con(['biblioteca\\Video\\'])).not.toContain('no lo esperaba')
  expect(con(['biblioteca\\vid\\'])).toContain('nuevo, no lo esperaba')
  expect(con(['biblioteca\\video'])).toContain('nuevo, no lo esperaba')
})

test('si la skill instalada no es la de la base, se dice qué pasa y qué hacer', async () => {
  const con = async (dice: string) =>
    leer(candado, modelo(await conDatos(), { ...en({ en: 'candado' }), candadoLineas: ['  VEREDICTO: CANDADO ABIERTO  ', `Skill instalado: ${dice}`] }))
  for (const dice of ['DISTINTO de la fuente', 'DISTINTO de la fuente (no existe la fuente)']) {
    expect(await con(dice)).toContain('no es igual a la que guarda tu base. Si no la cambiaste tú, pídele a Claude que te enseñe la diferencia.')
    expect(await con(dice)).not.toContain('DISTINTO')
  }
  expect(await con('no instalado')).toContain('Falta instalar la skill')
  expect(await con('igual a la fuente')).toContain('está al día')
})

// ---------- Lo que se entiende sin ser del oficio ----------
test('al pie del inicio, el botón dice que vuelve a leer y no se confunde la versión de la base con la de la skill', async () => {
  const datos = await conDatos({ version: '1.0' })
  const visto = leer(inicio, modelo(datos))
  expect(visto).toContain('Volver a leer')
  expect(visto).not.toMatch(/Actualizar|versión/)
  expect(leer(ajustes, modelo(datos, en({ en: 'ajustes' })))).toContain('Versión 1.0 de tu base.')
})

test('las ideas de fábrica no salen como algo que se está probando hasta que una tenga datos', async () => {
  const idea = (n: number, estado: string) => ({ n, hipotesis: 'h', decide: 'd', estado })
  const con = async (...experimentos: BtDatos['experimentos']) => leer(proyectos, modelo(await conDatos({ experimentos }), en({ en: 'proyectos', abierto: null })))
  expect(await con(idea(1, 'Sin datos'), idea(2, 'Sin datos.'))).not.toContain('Lo que estoy probando')
  expect(await con(idea(1, 'Sin datos'), idea(2, '3 de 10'))).toContain('Lo que estoy probando')
})

test('una skill se explica al piloto: «La vara» con otras palabras, y de Destilar solo para qué es', async () => {
  const MD = '# X\n\n## La vara\n\nSe entiende sin sonido.\n'
  const con = async (nombre: string) => {
    const biblioteca = [{ nombre, version: 1, fecha: '', para: 'Para algo.', palabras: [], de: [], usos: [] }]
    const articulo = { id: `skill:${nombre}`, clase: 'skill', titulo: nombre, fuente: '', texto: MD } as Modelo['articulo']

    return leer(skill, modelo(await conDatos({ biblioteca }), { ...en({ en: 'skill', nombre }), articulo }))
  }
  const video = await con('video')
  expect(video).toContain('Cómo se sabe que quedó bien\nSe entiende sin sonido.')
  expect(video).not.toContain('La vara')
  expect(await con('destilar')).not.toContain('Se entiende sin sonido.')
})
