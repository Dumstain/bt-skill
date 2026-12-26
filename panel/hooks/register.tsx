import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type {
  BtAnunciadas,
  BtArticulo,
  BtBase,
  BtComo,
  BtDatos,
  BtDecision,
  BtEscrito,
  BtGrupo,
  BtLectura,
  BtMensaje,
  BtPantalla,
  BtPuesto,
  BtUbicacion,
  BtUltima,
  BtValor,
  BtValoracion,
  BtVoto,
} from '../types'
import { LOOK } from './aspecto.js'
import { leerBase, leerLectura, leerSaber, leerSkill, leerSkills, mirarCandado, mirarCuracion, repasoVigente } from './base.js'
import type { Lector } from './base.js'
import { DESTILAR, anuncios, celebra, conComo, esElMismoUso, esUso, proyectoDeCarpeta, sabeGuardar, skillDeId, skillLeida, usoNuevo } from './biblioteca.js'
import type { Envio } from './envio.js'
import type { Acciones, Lienzo, Modelo, Tabla } from './contrato.js'
import { escenaFondo } from './emblema.js'
import { cuenta, entreComillas, fechaDeHoy } from './formatos.js'
import {
  aprobadas,
  clavesValores,
  corregidas,
  dejoRastro,
  enCamino,
  envioDe,
  envioRepasoDe,
  envioValoresDe,
  esperados,
  pedidoDeHoy,
  porMandar,
  queLleva,
  sigueEn,
  sumarEnvio,
  traeEntero,
} from './envio.js'
import {
  abierta,
  argvAplicar,
  argvEstado,
  cabeEnWinR,
  comandoWinR,
  contarAgente,
  evaluarRuta,
  limpiar,
  negativa,
  situar,
} from './logica.js'
import type { Entorno, Veredicto } from './logica.js'
import {
  BORRALO,
  COPIADO,
  COPIADO_A_MEDIAS,
  COPIADO_OTRA_VEZ,
  DEL_CUADRO,
  MAX_NOTA,
  NADA,
  NO_PUESTO,
  PUESTO,
  PUESTO_A_MEDIAS,
  PUESTO_DEBAJO,
  QUITADO,
  mensajeAlBuzon,
  mensajeCierre,
  mensajeDecisiones,
  mensajeEmpezar,
  mensajeFalta,
  mensajeGuardar,
  mensajeMejorar,
  mensajeRepaso,
  mensajeRetomar,
  mensajeSolucion,
  mensajeUsar,
  mensajeValores,
  notaLimpia,
} from './mensajes.js'
import type { Donde } from './mensajes.js'
import { buscarBase, rutaConfig } from './sitio.js'
import { buscarEn, idValido, sinAcentos } from './texto.js'
import { ajustes } from './vistas/ajustes.js'
import { skill } from './vistas/biblioteca.js'
import { buzon, entrada, resumen } from './vistas/buzon.js'
import { candado } from './vistas/candado.js'
import { franja, miniatura } from './vistas/franja.js'
import { gasto, valorar } from './vistas/gasto.js'
import { inicio } from './vistas/inicio.js'
import { proyectos } from './vistas/proyectos.js'
import { articulo, saber } from './vistas/saber.js'
import {
  avance,
  conValoracion,
  decisionDe,
  enBloque,
  juntas,
  notaDe,
  ojoDe,
  porAplicar,
  porQueNoCorre,
  principal,
  quedoEn,
  repartir,
  repasoDe,
  sinDecidir,
  yaAplicadas,
} from './voz.js'

const PANE = 'bt-panel'
const MINUTOS_LLAVE = 15
/**
 * Recién abierta una propuesta, los botones de decidir esperan (ms). `abrir`: un doble clic en la lista no la decide. `seguir`: llegó
 * sola tras decidir otra, y una tecla apretada empieza a repetirse al medio segundo. `nota`: quien creyó que Enter era un salto de
 * renglón sigue escribiendo, y un 1 votaría. `repetir`: cada intento a destiempo la alarga esto, así que con la tecla apretada no pasa.
 */
const ESPERA = { abrir: 500, seguir: 700, nota: 1500, repetir: 250 } as const
/** Cuánto tiene que dejar de escribir para que el botón cambie de nombre (ms): un dibujo a media palabra le borraría letras. */
const PAUSA_MS = 400
/** Si el motor no contesta, el panel no se queda sin hacer caso para siempre. */
const TOPE_PULSACION_MS = 10_000
/** Lo más que un mensaje del piloto espera a que se lea la biblioteca (ms). */
const TOPE_BIBLIOTECA_MS = 400
/** Lo más que se espera, cada vez que se comprueba una escritura, a que se resuelvan los enlaces de su ruta (ms). */
const TOPE_RUTA_MS = 2000
/** Después de lanzar la aplicación de los cambios, el panel vuelve a mirar solo a estos segundos: así dice «ya está» sin que se lo pidan. */
const MIRADAS_S = [10, 20, 40, 80, 160]
const AVISO_MODELO = 'Ese agente va a usar el mismo modelo que esta conversación. Si la tarea es sencilla, uno más ligero gasta menos.'
const TOCADAS = { tool: ['Write', 'Edit', 'NotebookEdit', 'Artifact'] } as const
const INICIO: BtPantalla = { en: 'inicio' }

// Estado de la sesión: sobrevive a una recarga del módulo. La etiqueta `shape` cambia si cambian los campos.
const llave = atom({ plugin: 'bt-panel', key: 'llave' } as const, null)
const conteo = atom({ plugin: 'bt-panel', key: 'conteo' } as const, { agentes: 0, sin_modelo: 0 })
const ubicacion = atom({ plugin: 'bt-panel', key: 'ubicacion' } as const, null, { shape: 'ubicacion-1' })
const datosAtom = atom({ plugin: 'bt-panel', key: 'datos' } as const, null, { shape: 'datos-9' })
const aspecto = atom({ plugin: 'bt-panel', key: 'aspecto' } as const, false)
const oculta = atom({ plugin: 'bt-panel', key: 'oculta' } as const, false)
const avisado = atom({ plugin: 'bt-panel', key: 'avisado' } as const, false)
const negado = atom({ plugin: 'bt-panel', key: 'negado' } as const, false)
const enTurno = atom({ plugin: 'bt-panel', key: 'enTurno' } as const, false)
const candadoLineas = atom({ plugin: 'bt-panel', key: 'candadoLineas' } as const, [])
const nota = atom({ plugin: 'bt-panel', key: 'nota' } as const, null)
const pantalla = atom({ plugin: 'bt-panel', key: 'pantalla' } as const, INICIO, { shape: 'pantalla-2' })
const lectura = atom({ plugin: 'bt-panel', key: 'lectura' } as const, null, { shape: 'lectura-4' })
const decisiones = atom({ plugin: 'bt-panel', key: 'decisiones' } as const, {}, { shape: 'decisiones-2' })
const ultima = atom({ plugin: 'bt-panel', key: 'ultima' } as const, null, { shape: 'ultima-3' })
const enviado = atom({ plugin: 'bt-panel', key: 'enviado' } as const, {}, { shape: 'enviado-2' })
const puesto = atom({ plugin: 'bt-panel', key: 'puesto' } as const, {}, { shape: 'puesto-3' })
const tecleo = atom({ plugin: 'bt-panel', key: 'tecleo' } as const, 0)
const cierresPedidos = atom({ plugin: 'bt-panel', key: 'cierresPedidos' } as const, [])
const repasoPedido = atom({ plugin: 'bt-panel', key: 'repasoPedido' } as const, null)
const valores = atom({ plugin: 'bt-panel', key: 'valores' } as const, {}, { shape: 'valores-2' })
const busqueda = atom({ plugin: 'bt-panel', key: 'busqueda' } as const, null, { shape: 'busqueda-3' })
const articuloAtom = atom({ plugin: 'bt-panel', key: 'articulo' } as const, null, { shape: 'articulo-2' })
const uso = atom({ plugin: 'bt-panel', key: 'uso' } as const, null, { shape: 'uso-1' })
const bloqueos = atom({ plugin: 'bt-panel', key: 'bloqueos' } as const, [], { shape: 'bloqueos-1' })
const NADA_ANUNCIADO: BtAnunciadas = { sesion: '', nombres: [] }
const anunciadas = atom({ plugin: 'bt-panel', key: 'anunciadas' } as const, NADA_ANUNCIADO, { shape: 'anunciadas-1' })
const gusto = atom({ plugin: 'bt-panel', key: 'gusto' } as const, false)

type Motor = EngineInterface

// ---------- Encontrar la base ----------
const buscada = async ($: Motor): Promise<BtUbicacion> =>
  buscarBase({
    plataforma: await $.session.info().then(x => x.platform, () => undefined),
    home: await $.env.get('USERPROFILE').catch(() => undefined),
    exists: ruta => $.fs.exists(ruta),
    read: ruta => $.fs.read(ruta),
    real: ruta => $.fs.stat(ruta, { resolve: true }),
  })

/** Vuelve a buscarla: la pudieron crear, mover o renombrar a media sesión. */
const ubicar = async ($: Motor): Promise<BtUbicacion> => {
  const hallada = await buscada($)
  if (!igual(await read($, ubicacion), hallada)) await update($, ubicacion, () => hallada)

  return hallada
}

/** Dónde estaba la última vez que se buscó. Si todavía nadie la busca, aquí no se anota: al dibujar no se puede cambiar el estado. */
const ubicada = async ($: Motor): Promise<BtUbicacion> => (await read($, ubicacion)) ?? (await buscada($))

/** La base que hay que leer y proteger; null si no hay: entonces el panel no hace nada por su cuenta. */
const baseDe = async ($: Motor): Promise<BtBase | null> => {
  const { sitio, base } = await ubicada($)

  return sitio === 'lista' ? base : null
}

/** Para lo que solo se ofrece con una base delante. */
const laBase = async ($: Motor): Promise<BtBase> => {
  const base = await baseDe($)
  if (base === null) throw new Error('no hay una base que leer')

  return base
}
const deQuien = async ($: Motor): Promise<Donde> => ({ base: await laBase($), panel: $.plugin.root })

/** Espera hasta `ms`; si tarda más, o si falla, `siNo`. */
const conTope = async <T,>($: Motor, ms: number, hecho: Promise<T>, siNo: T): Promise<T> => {
  let tope: { cancel: () => void } | undefined
  const tarde = new Promise<T>(listo => {
    tope = $.clock.after(ms, () => listo(siNo))
  })
  try {
    return await Promise.race([hecho.catch(() => siNo), tarde])
  } finally {
    tope?.cancel()
  }
}

// ---------- Leer la base ----------
const lector = async ($: Motor): Promise<Lector> => ({
  base: await laBase($),
  exists: ruta => $.fs.exists(ruta),
  list: ruta => $.fs.list(ruta),
  read: ruta => $.fs.read(ruta),
  stat: ruta => $.fs.stat(ruta),
})

/** Uso del plan según la última respuesta del servicio; sin dato, se queda como estaba. */
const leerUso = async ($: Motor) => {
  try {
    const { rateLimits } = await $.session.usage()
    const ventana = (kind: string) => rateLimits.find(r => r.kind === kind)
    const semana = ventana('seven_day')
    const cinco = ventana('five_hour')
    if (semana === undefined && cinco === undefined) return
    await update($, uso, () => ({
      cincoHoras: cinco?.percentUsed ?? null,
      semana: semana?.percentUsed ?? null,
      semanaRenueva: semana?.resetsAt ?? null,
    }))
  } catch {
    // Sin medidor de uso en esta superficie: la vista de gasto no enseña esa parte.
  }
}

let vuelta = 0
const cargar = async ($: Motor) => {
  // Lo que la base sabe pudo cambiar: la siguiente búsqueda lo vuelve a leer.
  indice = null
  vuelta += 1
  const mia = vuelta
  const { sitio } = await ubicar($)
  const datos = sitio === 'lista' ? await leerBase(await lector($), await $.clock.now()) : null
  // Empezó otra lectura después de esta: la suya es más nueva, y esta olvidaría lo que el piloto decidió entre medias.
  if (mia !== vuelta) return
  const antes = await read($, datosAtom)
  if (!igual(antes, datos)) await update($, datosAtom, () => datos)
  if (datos === null) return
  if ((await read($, pantalla)).en === 'candado' && cambioLoPreparado(antes, datos)) await avisarOtros($)
  // Si la carpeta que pidió cerrar ya no está, o trae otra cosa, eso ya se acabó.
  const cerradas = yaAplicadas({ datos }).map(c => c.nombre)
  if ((await read($, cierresPedidos)).some(c => !cerradas.includes(c))) await update($, cierresPedidos, van => van.filter(c => cerradas.includes(c)))
  await ponerAlDia($, datos)
  await releerAbierta($, datos)
  await mirarCuadro($)
  await leerUso($)
}

/** Algo que se puede aplicar no venía, no se ofrecía o no era igual en la lectura de antes. Si solo cambió por dentro, en la pantalla ni se nota. */
const cambioLoPreparado = (antes: BtDatos | null, ahora: BtDatos): boolean => {
  const vistas = new Map((antes?.curacion ?? []).filter(c => !c.superada).map(c => [c.nombre, c.huella]))

  return antes !== null && porAplicar({ datos: ahora }).some(c => vistas.get(c.nombre) !== c.huella)
}

/** Desde cuándo se puede aplicar lo preparado: recién cambiado, la pulsación que ya venía en camino no cuenta. */
let libreAplicar = 0
const avisarOtros = async ($: Motor) => {
  libreAplicar = (await $.clock.now()) + ESPERA.nota
  await update($, nota, () => 'Lo preparado acaba de cambiar. Lee las diferencias en la ventana de Windows antes de escribir APLICAR.')
}

/** Lo guardado, como está ahora en el disco: otra ventana pudo decidir. Y se olvida lo que ya no tiene de qué ser. */
const ponerAlDia = async ($: Motor, datos: BtDatos) => {
  const estan = datos.enBuzon === null ? null : new Set(datos.enBuzon)
  const siguen = <T,>(guardado: Record<string, T>) =>
    estan === null ? guardado : Object.fromEntries(Object.entries(guardado).filter(([id]) => estan.has(id)))
  // Lo valorado que Claude ya anotó deja de estar pendiente: si después llegan tareas nuevas, se vuelve a preguntar.
  const anotados = new Set((datos.gasto?.todo.proyectos ?? []).filter(p => p.porValorar === 0).map(p => p.nombre))
  await guardarDecisiones($, siguen, 'seguir')
  await guardarEnviado($, siguen, 'seguir')
  await guardarValores($, v => Object.fromEntries(Object.entries(v).filter(([nombre]) => !anotados.has(nombre))), 'seguir')
}

/** Si cambió la propuesta que está a la vista, no se cambia bajo sus ojos: se le dice, y no decide hasta que lea la nueva. */
const releerAbierta = async ($: Motor, datos: BtDatos) => {
  const vista = await read($, lectura)
  const donde = await read($, pantalla)
  if (vista === null || vista.vieja || donde.en !== 'entrada' || donde.id !== vista.id || !datos.buzon.some(e => e.id === vista.id)) return
  const nueva = await leerLectura(await lector($), vista.id, datos.repaso?.archivo ?? null)
  if (nueva === null || igual(nueva, vista)) return
  await update($, lectura, ahora => (ahora?.id === vista.id ? { ...ahora, vieja: true } : ahora))
}

// ---------- Lo que el piloto decide: queda guardado entre sesiones ----------
const VOTOS: readonly string[] = ['aprobar', 'luego', 'descartar']
const esObjeto = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)

/** Lo guardado puede venir de otra versión: solo entra lo que se entiende. */
const decisionesDe = (v: unknown): Record<string, BtDecision> =>
  Object.fromEntries(
    Object.entries(esObjeto(v) ? v : {}).flatMap(([id, d]) =>
      idValido(id) && esObjeto(d) && VOTOS.includes(String(d.voto))
        ? [
            [
              id,
              {
                voto: d.voto as BtVoto,
                huella: typeof d.huella === 'string' ? d.huella : null,
                nota: typeof d.nota === 'string' ? d.nota : '',
                enBloque: d.enBloque === true,
                repaso: typeof d.repaso === 'string' ? d.repaso : null,
              },
            ],
          ]
        : [],
    ),
  )
const valoresDe = (v: unknown): Record<string, BtValoracion> =>
  Object.fromEntries(
    Object.entries(esObjeto(v) ? v : {}).flatMap(([nombre, x]) =>
      esObjeto(x) && ['si', 'parcial', 'no'].includes(String(x.valor)) && typeof x.de === 'string'
        ? [[nombre, { valor: x.valor as BtValor, de: x.de, mandada: x.mandada === true }]]
        : [],
    ),
  )

const enviadoDe = (v: unknown): Record<string, string> =>
  Object.fromEntries(Object.entries(esObjeto(v) ? v : {}).filter((x): x is [string, string] => idValido(x[0]) && typeof x[1] === 'string'))

/** Una fila: un cambio tras otro. Dos a la vez partirían de lo mismo y se perdería uno. */
const formar = () => {
  let ultimo: Promise<unknown> = Promise.resolve()

  return <T,>(hacer: () => Promise<T>): Promise<T> => {
    const turno = ultimo.then(hacer)
    ultimo = turno.catch(() => undefined)

    return turno
  }
}
const enFila = formar()
const enCuadro = formar()
const igual = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

const INTENTOS = 5
/**
 * Si el almacén no se deja escribir: `avisar`, para lo que el piloto acaba de decidir; `seguir`, para lo que solo se pone al día;
 * `insistir`, para lo que ya pasó y no se puede deshacer.
 */
type SiNo = 'avisar' | 'seguir' | 'insistir'
type Notas = Record<string, unknown>
/** Lo que ya pasó y no se dejó anotar: qué había y cómo tenía que quedar. Vale en esta ventana y se intenta con lo siguiente que se guarde. */
const sinAnotar = new Map<string, { hay: Notas; quiere: Notas }>()
const SIN_ANOTAR = 'Ya lo mandaste, pero no pude anotarlo. Si más tarde te lo vuelvo a pedir, no hace falta.'

/** Lo guardado, con lo que faltaba anotar. Lo que otra ventana cambió después se queda: es más nuevo. */
const conLoPendiente = <T extends Notas>(clave: string, v: T): T => {
  const { hay, quiere } = sinAnotar.get(clave) ?? { hay: {}, quiere: {} }
  const van = Object.keys({ ...hay, ...quiere }).filter(k => !igual(hay[k], quiere[k]) && igual(v[k], hay[k]))
  const quedan = Object.entries(v).filter(([k]) => !van.includes(k))

  return Object.fromEntries([...quedan, ...Object.entries(quiere).filter(([k]) => van.includes(k))]) as T
}

/**
 * Cambia lo guardado partiendo del disco, no de lo que esta ventana recuerda: otra pudo cambiarlo. Si alguien escribió entre la
 * lectura y la escritura, se hace otra vez con lo nuevo. Solo escribe si algo cambia.
 */
const guardarCon = async <T,>($: Motor, clave: string, entender: (v: unknown) => T, cambiar: (antes: T) => T): Promise<T> => {
  for (let i = 0; i < INTENTOS; i += 1) {
    const { value, version } = await $.store.get(clave, { isVersioned: true })
    const nuevo = cambiar(entender(value))
    if (igual(nuevo, value ?? {}) || (await $.store.set(clave, nuevo, { ifVersion: version })).isSet) return nuevo
  }

  throw new Error(`no pude guardar ${clave}`)
}

const alDia = <T extends Notas>(
  $: Motor,
  clave: string,
  entender: (v: unknown) => T,
  cambiar: (antes: T) => T,
  siNo: SiNo,
  leer: () => Promise<T>,
  poner: (nuevo: T) => Promise<unknown>,
): Promise<T> =>
  enFila(async () => {
    const todo = (v: T): T => cambiar(conLoPendiente(clave, v))
    const nuevo = await guardarCon($, clave, entender, todo).then(
      async guardado => {
        if (sinAnotar.delete(clave) && sinAnotar.size === 0) await update($, nota, dicho => (dicho === SIN_ANOTAR ? null : dicho))

        return guardado
      },
      async error => {
        if (siNo === 'avisar') throw error
        const leido = await $.store.get(clave).catch(() => null)
        const hay = leido === null ? ((sinAnotar.get(clave)?.hay as T | undefined) ?? (await leer())) : entender(leido)
        const quiere = todo(hay)
        if (siNo === 'insistir') sinAnotar.set(clave, { hay, quiere })

        return quiere
      },
    )
    if (!igual(nuevo, await leer())) await poner(nuevo)

    return nuevo
  })

type Decisiones = Record<string, BtDecision>
type Enviado = Record<string, string>
type Valores = Record<string, BtValoracion>
const guardarDecisiones = ($: Motor, cambiar: (d: Decisiones) => Decisiones, siNo: SiNo = 'avisar') => {
  let hay: Decisiones = {}

  return alDia(
    $,
    'decisiones',
    decisionesDe,
    d => {
      hay = d

      return cambiar(d)
    },
    siNo,
    () => read($, decisiones),
    async nuevo => {
      await soltarAjenas($, await read($, decisiones), hay)
      await update($, decisiones, () => nuevo)
    },
  )
}
const guardarEnviado = ($: Motor, cambiar: (e: Enviado) => Enviado, siNo: SiNo = 'avisar') =>
  alDia($, 'enviado', enviadoDe, cambiar, siNo, () => read($, enviado), n => update($, enviado, () => n))
const guardarValores = ($: Motor, cambiar: (v: Valores) => Valores, siNo: SiNo = 'avisar') =>
  alDia($, 'valores', valoresDe, cambiar, siNo, () => read($, valores), n => update($, valores, () => n))

/** Algo que se guarda: si no se pudo, se le dice. */
const avisando = async ($: Motor, hacer: () => Promise<unknown>) => {
  try {
    await hacer()
  } catch {
    await update($, nota, () => 'No pude guardar eso. Inténtalo otra vez.')
  }
}

let ocupado = false
/**
 * Una pulsación que decide y lleva a otra parte, de una en una: la segunda de un doble clic llegaría antes de que la primera termine,
 * y contaría por su cuenta.
 */
const pulsacion = async ($: Motor, hacer: () => Promise<unknown>) => {
  if (ocupado) return
  ocupado = true
  const tope = $.clock.after(TOPE_PULSACION_MS, () => {
    ocupado = false
  })
  try {
    await avisando($, hacer)
  } finally {
    tope.cancel()
    ocupado = false
  }
}

// ---------- Moverse por el panel ----------
const ir = async ($: Motor, destino: BtPantalla) => {
  const antes = await read($, pantalla)
  const sale = antes.en === 'entrada' && !(destino.en === 'entrada' && destino.id === antes.id)
  if (sale) await guardarEscrito($, antes.id).catch(() => undefined)
  await update($, pantalla, () => destino)
  await update($, nota, () => null)
  if (sale) await avisarSuelta($)
  await mirarCuadro($)
  if (destino.en === 'candado') {
    // Verlo ya es responder: el ojo deja de estar en alerta por la escritura detenida.
    await update($, negado, () => false)
    await comprobarCandado($)
  }
  // Otra pantalla empieza por arriba; abrir o cerrar un detalle de la misma no mueve nada.
  if (antes.en !== destino.en) await $.ui.scroll({ to: 'start', in: PANE }).catch(() => undefined)
}

const abrirPanel = async ($: Motor, destino?: BtPantalla) => {
  await $.ui.open({ id: PANE, title: (await ubicada($)).base?.nombre ?? 'BT' })
  if (destino !== undefined) await ir($, destino)
}

/** Desde cuándo se puede decidir la propuesta abierta. Si el módulo se recarga, ya se tuvo tiempo de leerla. */
let libreEn = 0
/** Las veces que pulsó antes de tiempo en la propuesta abierta. */
let apuros = 0
/**
 * Lo que el piloto lleva tecleado en la nota de cada propuesta. Vive aquí y no en el estado para que cada letra no vuelva a dibujar el
 * panel: un dibujo que llegara tarde le borraría las siguientes.
 */
const borradores = new Map<string, string>()
/** Las que tecleó y todavía no se guardan. Lo que «Deshacer» devuelve al campo no está aquí: no lo acaba de escribir él. */
const sinGuardar = new Set<string>()
/** Las que en otra ventana decidió mientras aquí las tenía abiertas a medias. Si no sigue escribiendo, al salir vale lo de allá. */
const atrasadas = new Set<string>()
/** Las propuestas con algo escrito en la nota que no va en ninguna decisión. */
const conEscrito = (): string[] => [...borradores].flatMap(([id, texto]) => (notaLimpia(texto) === '' ? [] : [id]))

const leerEntrada = async ($: Motor, id: string, espera: number = ESPERA.abrir) => {
  // En otra ventana pudo decidirla ya: se abre con eso a la vista.
  await guardarDecisiones($, d => d, 'seguir')
  await ir($, { en: 'entrada', id, historia: false })
  await update($, lectura, () => null)
  // Claude pudo cambiar el repaso después de la última lectura: el destino y la recomendación que se enseñarían serían los de antes.
  const vigente = await repasoVigente(await lector($), await $.clock.now())
  const suyo = (await read($, datosAtom))?.repaso
  if (vigente?.archivo !== suyo?.archivo || vigente?.clave !== suyo?.clave) await cargar($)
  const leida = idValido(id) ? await leerLectura(await lector($), id, (await read($, datosAtom))?.repaso?.archivo ?? null) : null
  const ahora = await read($, pantalla)
  if (ahora.en !== 'entrada' || ahora.id !== id) return
  if (leida === null) {
    // Claude pudo ordenar el buzón mientras tanto. Si la propuesta sigue ahí, es que no se dejó leer.
    await cargar($)
    if ((await read($, datosAtom))?.buzon.some(e => e.id === id) !== true) return
    await ir($, { en: 'buzon', abierto: null })
    await update($, nota, () => 'No pude leer esa propuesta. Inténtalo otra vez en un momento.')
    return
  }
  libreEn = (await $.clock.now()) + espera
  apuros = 0
  await update($, lectura, () => leida)
  await $.ui.scroll({ to: 'start', in: PANE }).catch(() => undefined)
}

// ---------- Buzón ----------
/** El buzón de ahora: lo decidido que sigue en pie, lo que ya no, y lo que ya se mandó. */
const buzonDe = async ($: Motor) => {
  const datos = await read($, datosAtom)
  const { valen, caducas } = repartir(datos, await read($, decisiones))

  return { datos, decisiones: valen, caducas, enviado: await read($, enviado) }
}

/** La propuesta que el piloto tiene a la vista, si es esta. Solo se decide sobre lo que se está viendo. */
const aLaVista = async ($: Motor, id: string): Promise<BtLectura | null> => {
  const vista = await read($, lectura)
  const donde = await read($, pantalla)

  return donde.en === 'entrada' && donde.id === id && vista?.id === id && !vista.vieja ? vista : null
}

const olvidarEscrito = (id: string) => {
  borradores.delete(id)
  sinGuardar.delete(id)
  atrasadas.delete(id)
}

/**
 * Lo que decidió en otra ventana es más nuevo que lo que aquí dejó a medias: el campo enseña lo decidido. En la que tiene abierta su
 * texto se queda, pero ya no se guarda solo al salir, a menos que siga escribiendo.
 */
const soltarAjenas = async ($: Motor, sabia: Decisiones, hay: Decisiones) => {
  const donde = await read($, pantalla)
  for (const id of [...sinGuardar]) {
    if (igual(decisionDe(sabia, id), decisionDe(hay, id))) continue
    if (donde.en === 'entrada' && donde.id === id) {
      sinGuardar.delete(id)
      atrasadas.add(id)
    } else olvidarEscrito(id)
  }
}

/** Decide sobre la propuesta abierta y sobre las que traen el mismo texto exacto: es una sola decisión, y se deshace junta. */
const decidir = async (
  $: Motor,
  id: string,
  huella: string | null,
  nueva: (antes: BtDecision | null) => Omit<BtDecision, 'repaso'> | null,
) => {
  const datos = await read($, datosAtom)
  const repaso = repasoDe({ datos })
  const escritas = conEscrito()
  let ids: string[] = []
  let antes: BtUltima['antes'] = {}
  const guardadas = await guardarDecisiones($, d => {
    const { valen } = repartir(datos, d)
    ids = juntas({ datos, decisiones: valen, escritas }, id, huella)
    antes = Object.fromEntries(ids.map(x => [x, decisionDe(d, x)]))
    const quedan = Object.entries(d).filter(([x]) => !ids.includes(x))
    const suyas = ids.flatMap((x): [string, BtDecision][] => {
      const n = nueva(decisionDe(valen, x))

      return n === null ? [] : [[x, { ...n, repaso }]]
    })

    return Object.fromEntries([...quedan, ...suyas])
  })
  const puso = Object.fromEntries(ids.map(x => [x, decisionDe(guardadas, x)]))
  // Un campo en blanco no se recuerda: si lo deshace, se ve lo que decía su nota.
  const escrito = borradores.get(id) ?? ''
  await update($, ultima, () => ({ id, antes, puso, escrito: notaLimpia(escrito) === '' ? null : escrito }))
  // En las que van con ella solo podía quedar un campo en blanco.
  ids.forEach(olvidarEscrito)
}

/** La siguiente sin decidir; si ya no queda ninguna, o si corrigió algo que ya había mandado, el resumen: ahí está lo que toca. */
const seguir = async ($: Motor, id: string, espera: number = ESPERA.seguir) => {
  const donde = await read($, pantalla)
  // Si mientras se guardaba se fue a otra pantalla, ahí se queda.
  if (donde.en !== 'entrada' || donde.id !== id) return
  const suyo = await buzonDe($)
  const siguiente = Object.hasOwn(suyo.enviado, id) ? null : sinDecidir(suyo, id)
  if (siguiente === null) await ir($, { en: 'resumen' })
  else await leerEntrada($, siguiente, espera)
}

/** Borrar el cambio que pidió no es aprobarla tal cual: se queda sin decidir, y que él diga. */
const quitarCambio = async ($: Motor, id: string, huella: string | null) => {
  await decidir($, id, huella, () => null)
  libreEn = (await $.clock.now()) + ESPERA.abrir
  apuros = 0
}

/** Una nota que no cabe no se corta a escondidas: se le dice y no se guarda. */
const cabe = async ($: Motor, limpia: string): Promise<boolean> => {
  const sobran = limpia.length - MAX_NOTA
  if (sobran > 0) await update($, nota, () => `Tu nota tiene ${cuenta(sobran, 'letra', 'letras')} de más. No la guardé: acórtala y pulsa Enter otra vez.`)

  return sobran <= 0
}

const pidioCambio = async ($: Motor, id: string): Promise<boolean> => {
  const d = decisionDe((await buzonDe($)).decisiones, id)

  return d !== null && quedoEn(d) === 'cambios'
}

const ACABA_DE_CAMBIAR = 'Esto acaba de cambiar. Míralo un momento y vuelve a pulsar.'

/** `conCambio`: lo que decía el botón que pulsó, que puede no ser lo último que se dibujó. */
const votar = ($: Motor, id: string, voto: BtVoto, conCambio: boolean) =>
  pulsacion($, async () => {
    const vista = await aLaVista($, id)
    if (vista === null) return
    const ahora = await $.clock.now()
    if (ahora < libreEn) {
      libreEn = Math.max(libreEn, ahora + ESPERA.repetir)
      apuros += 1
      // Una vez es un doble clic. Si insiste, que no crea que se trabó.
      if (apuros === 2) await update($, nota, () => ACABA_DE_CAMBIAR)
      return
    }
    const tecleado = borradores.get(id)
    const limpia = tecleado === undefined ? null : notaLimpia(tecleado)
    const suNota = limpia ?? decisionDe((await buzonDe($)).decisiones, id)?.nota ?? ''
    if (voto === 'aprobar' && suNota === '' && conCambio) {
      // Borró su cambio y el botón todavía decía «Con cambio»: esto no puede contar como una aprobación.
      if (await pidioCambio($, id)) await quitarCambio($, id, vista.huella)
      else {
        await update($, tecleo, n => n + 1)
        await update($, nota, () => ACABA_DE_CAMBIAR)
      }
      return
    }
    if (limpia !== null && !(await cabe($, limpia))) return
    // La huella es la del texto que tiene delante. Lo que haya escrito va con el voto: pedir un cambio no es aprobar. Si el botón decía
    // «Con cambio», va el que tenía a la vista, aunque en otra ventana ya lo hubiera quitado.
    await decidir($, id, vista.huella, antes => ({
      voto,
      huella: voto === 'aprobar' ? vista.huella : null,
      nota: limpia ?? (conCambio ? suNota : (antes?.nota ?? '')),
      enBloque: false,
    }))
    await seguir($, id)
  })

/** Una nota sin voto quiere decir «sí, pero con este cambio». `huella`: la del texto del que habla. Contesta si quedó guardada una. */
const guardarNota = async ($: Motor, id: string, huella: string | null, texto: string): Promise<boolean> => {
  borradores.set(id, texto)
  const limpia = notaLimpia(texto)
  const previa = decisionDe((await buzonDe($)).decisiones, id)
  if (limpia === '' && (previa === null || previa.nota === '')) {
    olvidarEscrito(id)
    return false
  }
  if (limpia === '' && (await pidioCambio($, id))) {
    await quitarCambio($, id, huella)
    return false
  }
  if (!(await cabe($, limpia))) return false
  await decidir($, id, huella, antes => {
    const voto = antes?.voto ?? 'aprobar'

    return { voto, huella: voto === 'aprobar' ? huella : null, nota: limpia, enBloque: false }
  })

  return limpia !== ''
}

const anotar = ($: Motor, id: string, texto: string) =>
  pulsacion($, async () => {
    const vista = await aLaVista($, id)
    if (vista !== null && (await guardarNota($, id, vista.huella, texto))) await seguir($, id, ESPERA.nota)
  })

/** ¿Escribió en ella después de decidirla algo que su decisión no dice? */
const leFalta = (d: BtDecision | null, id: string): boolean => d !== null && sinGuardar.has(id) && notaLimpia(borradores.get(id) ?? '') !== d.nota

/**
 * Al salir de una que ya tenía decidida, lo que dejó escrito se guarda como con Enter: si no, se mandaría sin su cambio. Una sin
 * decidir se queda así, con lo escrito en su campo. Vale aunque la historia de la propuesta haya cambiado mientras la leía: si su
 * decisión sigue en pie, el texto exacto es el mismo.
 */
const guardarEscrito = async ($: Motor, id: string) => {
  if (atrasadas.has(id)) return olvidarEscrito(id)
  const suyo = await buzonDe($)
  const d = decisionDe(suyo.decisiones, id)
  const escrito = borradores.get(id) ?? ''
  if (leFalta(d, id)) await guardarNota($, id, notaDe(suyo, id)?.huella ?? null, escrito)
  // Dejó lo mismo que ya decía su decisión: no hay nada a medias.
  else if (d?.nota === notaLimpia(escrito)) olvidarEscrito(id)
}

/** Si un cambio escrito en una ya decidida no se pudo guardar, se le dice en cuál: sin él, se mandaría tal cual. */
const avisarSuelta = async ($: Motor): Promise<boolean> => {
  const { datos, decisiones: suyas } = await buzonDe($)
  const suelta = datos?.buzon.find(e => leFalta(decisionDe(suyas, e.id), e.id))
  if (suelta === undefined) return false
  await update($, nota, () => `En ${entreComillas(suelta.titulo)} dejaste un cambio sin guardar. Ábrela y pulsa Enter antes de mandar.`)

  return true
}

let tecleos = 0
/** La propuesta abierta, como la enseña el panel: si su campo tenía algo, y la nota que ya estaba guardada. */
const comoSeDibuja = ({ pantalla: donde, decisiones: suyas, escrito }: Modelo) => {
  const id = donde.en === 'entrada' ? donde.id : null
  const guardada = (id === null ? null : decisionDe(suyas, id))?.nota ?? ''

  return { id, guardada, conNota: notaLimpia(escrito ?? guardada) !== '' }
}
let dibujada: ReturnType<typeof comoSeDibuja> = { id: null, guardada: '', conNota: false }
const escribir = ($: Motor, id: string, texto: string) => {
  const limpia = notaLimpia(texto)
  tecleos += 1
  const este = tecleos
  atrasadas.delete(id)
  // Un campo en blanco solo dice algo si borra una nota que ya estaba guardada.
  if (limpia === '' && dibujada.guardada === '') olvidarEscrito(id)
  else {
    borradores.set(id, texto)
    sinGuardar.add(id)
  }
  $.clock.after(PAUSA_MS, () => {
    if (este === tecleos && dibujada.id === id && (limpia !== '') !== dibujada.conNota) void update($, tecleo, n => n + 1)
  })
}

const deshacer = ($: Motor) =>
  pulsacion($, async () => {
    const u = await read($, ultima)
    if (u === null) return
    let ajenas = 0
    const estan = (await read($, datosAtom))?.enBuzon ?? null
    // Se mira antes: si en otra ventana la cambió, al guardar se le quita esa marca.
    const escribioOtra = u.id !== null && sinGuardar.has(u.id)
    await guardarDecisiones($, d => {
      const como = { ...d }
      ajenas = 0
      for (const [id, antes] of Object.entries(u.antes)) {
        // La que ya salió del buzón no tiene nada que deshacerle.
        if (estan !== null && !estan.includes(id)) continue
        // En otra ventana decidió después: eso es más nuevo que lo que aquí se deshace.
        if (!igual(decisionDe(d, id), u.puso[id] ?? null)) ajenas += 1
        else if (antes === null) delete como[id]
        else como[id] = antes
      }

      return como
    })
    await update($, ultima, () => null)
    if (u.id !== null) {
      // Lo que tenía escrito vuelve al campo, si no ha escrito ya otra cosa.
      if (u.escrito !== null && !escribioOtra) borradores.set(u.id, u.escrito)
      await leerEntrada($, u.id)
    }
    if (ajenas > 0) await update($, nota, () => `En otra ventana ya habías cambiado ${ajenas === 1 ? 'una' : ajenas} de estas. Eso lo dejé como está.`)
  })

/** Acepta de un golpe lo que falta de un grupo que no da órdenes. Queda marcado como «sin abrir» en lo que se manda. */
const aceptarGrupo = async ($: Motor, grupo: BtGrupo) => {
  const datos = await read($, datosAtom)
  const repaso = repasoDe({ datos })
  let antes: BtUltima['antes'] = {}
  const guardadas = await guardarDecisiones($, d => {
    const { valen, caducas } = repartir(datos, d)
    const nuevas = enBloque({ datos, decisiones: valen, caducas, escritas: conEscrito() }, grupo).flatMap(({ id }): [string, BtDecision][] => {
      const n = notaDe({ datos }, id)

      return n === null
        ? []
        : [[id, { voto: n.recomienda, huella: n.recomienda === 'aprobar' ? n.huella : null, nota: '', enBloque: true, repaso }]]
    })
    antes = Object.fromEntries(nuevas.map(([id]) => [id, decisionDe(d, id)]))

    return { ...d, ...Object.fromEntries(nuevas) }
  })
  const puso = Object.fromEntries(Object.keys(antes).map(id => [id, decisionDe(guardadas, id)]))
  if (Object.keys(antes).length > 0) await update($, ultima, () => ({ id: null, antes, puso, escrito: null }))
  await ir($, { en: 'buzon', abierto: null })
}

// ---------- El cuadro de mensaje ----------
/** Un mensaje que no lleva decisiones: solo su texto, y de qué habla si después hay que saberlo. */
const suelto = (texto: string | null, de?: string): BtEscrito | null =>
  texto === null ? null : { texto, claves: de === undefined ? {} : { [de]: '' } }

/**
 * Cómo se ve el mensaje en el cuadro, si no quedó tal cual: puede encoger uno largo o quitarle lo que no se dibuja. `arriba` y `abajo`:
 * lo que el piloto ya tenía alrededor. Si no se reconoce, null: así nunca se toma por del panel algo que es suyo.
 */
const comoSeVe = (cuadro: string, arriba: string, abajo: string, texto: string): string | null => {
  if (cuadro.includes(texto) || !cuadro.startsWith(arriba) || !cuadro.slice(arriba.length).endsWith(abajo)) return null
  const seVe = cuadro.slice(arriba.length, cuadro.length - abajo.length).trim()

  return seVe === '' ? null : seVe
}

/** Algo largo que el piloto pegó, como se ve en el cuadro. */
const PEGADO = /\[[^[\]\n]*#\d+[^[\]\n]*\]/

const recordarPuesto = ($: Motor, clase: BtMensaje, nuevo: BtPuesto | null) =>
  update($, puesto, p => {
    const { [clase]: _, ...otros } = p

    return nuevo === null ? otros : { ...otros, [clase]: nuevo }
  })

/**
 * Deja un mensaje en el cuadro sin borrar lo que el piloto estaba escribiendo; si aquí no se puede, lo copia para que él lo pegue. Si
 * el anterior de la misma clase sigue ahí, lo cambia por este: dos listas de decisiones se contradirían. No lo manda. Uno tras otro,
 * para que un doble clic no lo escriba dos veces. Devuelve lo que hay que decirle.
 */
const ponerMensaje = ($: Motor, clase: BtMensaje, mensaje: BtEscrito | null, superficie: Lienzo['superficie']): Promise<string> =>
  enCuadro(async () => {
    try {
      const antes = clase === 'buzon' ? undefined : (await read($, puesto))[clase]
      const { text: borrador } = await $.prompt.read()
      const visto = antes?.donde === 'cuadro' ? (antes.seVe ?? antes.texto) : null
      const esta = visto !== null && borrador.includes(visto)
      // Cambiarlo es escribir el cuadro entero: si él pegó algo largo, de eso solo quedaría la marca con la que se ve.
      const intacto = visto !== null && esta && !PEGADO.test(borrador.replace(visto, () => '')) ? visto : null
      const viejos = antes === undefined ? [] : [...antes.previos, { texto: antes.texto, claves: antes.claves }]
      const rastro = intacto === null && (esta || viejos.some(x => dejoRastro(x, borrador)))
      if (mensaje === null && intacto === null) {
        // Lo que él cambió a mano no se le borra: se le dice, y sigue contando hasta que lo quite. Lo que ya no se ve se recuerda, por
        // si lo acaba de mandar.
        if (antes !== undefined && !rastro) await recordarPuesto($, clase, { ...antes, sigue: false })

        return rastro || antes?.donde === 'copiado' ? BORRALO : NADA
      }
      const texto = mensaje?.texto ?? ''
      const sitio = intacto === null ? borrador.length : borrador.indexOf(intacto)
      const arriba = borrador.slice(0, sitio)
      const abajo = borrador.slice(sitio + (intacto?.length ?? 0))
      const { isFilled, text: quedo } = await $.prompt
        .fill(
          intacto !== null
            ? { text: `${arriba}${texto}${abajo}`, mode: 'replace' }
            : { text: borrador.trim() === '' ? texto : `\n\n${texto}`, mode: 'append' },
        )
        .catch(() => ({ isFilled: false, text: '' }))
      const copiado = !isFilled && mensaje !== null && (await $.ui.copy({ text: texto, surface: superficie })).isCopied
      if (!isFilled && !copiado) return NO_PUESTO
      if (clase !== 'buzon') {
        await recordarPuesto(
          $,
          clase,
          mensaje && {
            texto,
            seVe: isFilled ? comoSeVe(quedo, arriba, abajo, texto) : null,
            claves: mensaje.claves,
            donde: copiado ? 'copiado' : 'cuadro',
            sigue: true,
            // El de antes puede seguir en el cuadro, donde lo haya pegado, o ir en camino, aunque aquí se haya cambiado por este: también
            // cuenta si lo manda.
            previos: viejos.filter(x => x.texto !== texto).slice(-5),
          },
        )
      }
      const aMedias = texto.endsWith(': ')
      if (copiado) return antes !== undefined && antes.texto !== texto ? COPIADO_OTRA_VEZ : aMedias ? COPIADO_A_MEDIAS : COPIADO
      if (mensaje === null) return QUITADO

      return rastro ? PUESTO_DEBAJO : aMedias ? PUESTO_A_MEDIAS : PUESTO
    } catch {
      return NO_PUESTO
    }
  })

/** Lo que se dijo del cuadro ya no es cierto. */
const callarCuadro = ($: Motor) => update($, nota, dicho => (DEL_CUADRO.has(dicho) ? null : dicho))

/**
 * ¿Sigue en el cuadro lo que el panel dejó? El piloto pudo borrarlo o cambiarlo a mano. Lo copiado no se puede mirar. El que ya no
 * está se recuerda: puede ser que lo acabe de mandar y todavía no entre en la conversación.
 */
const mirarCuadro = async ($: Motor) => {
  const hay = await read($, puesto)
  if (Object.keys(hay).length === 0) return
  const { text: borrador } = await $.prompt.read()
  const ahora = Object.fromEntries(
    Object.entries(hay).map(([clase, p]) => [clase, p.donde === 'copiado' ? p : { ...p, sigue: sigueEn(p, borrador) }]),
  )
  if (!igual(ahora, hay)) await update($, puesto, () => ahora)
  const queda = Object.values(ahora).some(p => p.donde === 'copiado' || p.sigue || [p, ...p.previos].some(x => dejoRastro(x, borrador)))
  if (!queda) await callarCuadro($)
}

/** El piloto mandó un mensaje: se anota qué decisiones y qué respuestas llevaba. Lo que no iba en él puede seguir en el cuadro. */
const anotarMandado = async ($: Motor, texto: string) => {
  const hay = await read($, puesto)
  const iban = (clase: 'decisiones' | 'valores') => (hay[clase] === undefined ? {} : queLleva(hay[clase], texto))
  const decididas = iban('decisiones')
  const valoradas = iban('valores')
  const conMandadas = (v: Valores): Valores =>
    Object.fromEntries(Object.entries(v).map(([p, x]) => [p, valoradas[p] === `${x.valor}|${x.de}` ? { ...x, mandada: true } : x]))
  if (Object.keys(decididas).length > 0) await guardarEnviado($, e => sumarEnvio(e, decididas), 'insistir')
  if (Object.keys(valoradas).length > 0) await guardarValores($, conMandadas, 'insistir')
  const iba = (x: BtEscrito) => traeEntero(x, texto)
  const queda = (p: BtPuesto): BtPuesto | null => {
    // Este era uno de antes que iba en camino: el de ahora sigue donde estaba.
    if (!iba(p) && p.previos.some(iba)) return { ...p, previos: p.previos.filter(x => !iba(x)) }
    // El mensaje sale entero: con que se reconozca un renglón suyo, aunque él cambiara el resto a mano, ya no está en el cuadro.
    const salio = Object.keys(queLleva(p, texto)).length > 0 || [p, ...p.previos].some(x => dejoRastro(x, texto))

    return salio ? null : p
  }
  const salieron = (clase: 'cierre' | 'repaso'): BtEscrito[] =>
    (hay[clase] === undefined ? [] : [...hay[clase].previos, hay[clase]]).filter(x => dejoRastro(x, texto))
  const cerradas = salieron('cierre').flatMap(x => Object.keys(x.claves))
  if (cerradas.length > 0) await update($, cierresPedidos, van => [...new Set([...van, ...cerradas])])
  if (salieron('repaso').length > 0) {
    const pedido = pedidoDeHoy({ datos: await read($, datosAtom) })
    await update($, repasoPedido, () => pedido)
  }
  const quedan = Object.fromEntries(
    Object.entries(hay).flatMap(([clase, p]) => {
      const suyo = queda(p)

      return suyo === null ? [] : [[clase, suyo]]
    }),
  )
  await update($, puesto, () => quedan)
  if (Object.keys(quedan).length === 0) await callarCuadro($)
  else await mirarCuadro($)
  if (Object.keys({ ...decididas, ...valoradas }).length > 0 && sinAnotar.size > 0) await update($, nota, () => SIN_ANOTAR)
}

/** `superficie`: dónde pulsó el piloto. Si hay que copiar, se copia en ese aparato y no en otro. */
const pedir = async ($: Motor, superficie: Lienzo['superficie'], clase: BtMensaje, mensaje: BtEscrito | null): Promise<string> => {
  const dicho = await ponerMensaje($, clase, mensaje, superficie)
  await update($, nota, () => dicho)

  return dicho
}

/** «Escribirlo otra vez» repite lo que decía el mensaje: si a Claude ya no le falta nada, era el de todas. */
const repite = (envio: Envio, faltan: Record<string, string>): boolean =>
  (envio === 'escrito' || envio === 'copiado') && Object.keys(faltan).length === 0

const mandarDecisiones = async ($: Motor, superficie: Lienzo['superficie'], todas: boolean) => {
  // Lo último guardado manda: en otra ventana pudo cambiar algo que aquí todavía no se ve.
  await guardarDecisiones($, d => d, 'seguir')
  await guardarEnviado($, e => e, 'seguir')
  // Al salir de una propuesta se guarda lo escrito; pero el almacén pudo no dejar, y una nota demasiado larga no se guarda.
  if (await avisarSuelta($)) return
  const suyo = await buzonDe($)
  const otraVez = repite(envioDe(suyo, (await read($, puesto)).decisiones), porMandar(suyo))
  await pedir($, superficie, 'decisiones', mensajeDecisiones(await deQuien($), suyo, todas || otraVez))
}

/** Lo que contestó vale para las tareas que hoy están sin valorar: si después llegan otras, se le vuelve a preguntar. */
const valorar1 = ($: Motor, proyecto: string, valor: BtValor) =>
  avisando($, async () => {
    const p = conValoracion({ datos: await read($, datosAtom) }).find(x => x.nombre === proyecto)
    if (p === undefined) return
    await guardarValores($, v => {
      const antes = v[proyecto]

      return antes?.valor === valor && antes.de === p.pendientes ? v : { ...v, [proyecto]: { valor, de: p.pendientes, mandada: false } }
    })
  })

const mandarValores = async ($: Motor, superficie: Lienzo['superficie'], todas: boolean) => {
  const suyo = { datos: await read($, datosAtom), valores: await guardarValores($, v => v, 'seguir') }
  const otraVez = repite(envioValoresDe(suyo, (await read($, puesto)).valores), clavesValores(suyo, false))
  await pedir($, superficie, 'valores', mensajeValores(await laBase($), suyo, todas || otraVez))
}

// ---------- Lo que la base sabe ----------
// Se arma la primera vez que se busca y se tira al volver a leer la base. Si el módulo se recarga, se arma otra vez.
let indice: Promise<BtArticulo[]> | null = null
const saberDe = ($: Motor) => {
  indice ??= lector($).then(leerSaber).catch(() => {
    indice = null

    return []
  })

  return indice
}

const buscar = async ($: Motor, consulta: string) => {
  const limpia = limpiar(consulta, 120)
  const hallado = sinAcentos(limpia).trim() === '' ? null : buscarEn(await saberDe($), limpia, 20)
  await update($, busqueda, () => hallado)
  if ((await read($, pantalla)).en !== 'saber') await ir($, { en: 'saber' })
}

const leerArticulo = async ($: Motor, id: string) => {
  const hallado = (await saberDe($)).find(x => x.id === id) ?? null
  await update($, articuloAtom, () => hallado)
  const nombre = skillDeId(hallado?.id ?? '')
  await ir($, nombre === null ? { en: 'articulo' } : { en: 'skill', nombre })
}

// ---------- La biblioteca de skills ----------
const usosDe = (base: BtBase): string => `${base.raiz}\\metricas\\skills`

/** Las que Claude ya conoce en esta sesión. */
const yaAnunciadas = async ($: Motor, sesion: string): Promise<string[]> => {
  const suyas = await read($, anunciadas)

  return suyas.sesion === sesion ? suyas.nombres : []
}
const anotarAnunciadas = async ($: Motor, nombres: string[]) => {
  const sesion = await $.session.id()
  await update($, anunciadas, a => ({ sesion, nombres: [...new Set([...(a.sesion === sesion ? a.nombres : []), ...nombres])] }))
}

/** La biblioteca como está ahora: otro hilo pudo aplicar una skill después de la última lectura. Si falla o tarda, la que ya se tenía. */
const bibliotecaDeHoy = async ($: Motor) =>
  (await conTope($, TOPE_BIBLIOTECA_MS, lector($).then(fs => leerSkills(fs)), null)) ?? (await read($, datosAtom))?.biblioteca ?? []

/** Las skills de las que hay que avisarle a Claude con este mensaje. */
const porAnunciar = async ($: Motor, base: BtBase, texto: string) =>
  anuncios(base, texto, await bibliotecaDeHoy($), await yaAnunciadas($, await $.session.id()))

/** De uno en uno: anotar y calificar tocan los mismos archivos. */
const enUsos = formar()

/** Un hilo leyó una skill para seguirla: queda anotado una sola vez por sesión, y lo que el piloto ya contestó no se toca. */
const anotarUso = async ($: Motor, nombre: string) => {
  await anotarAnunciadas($, [nombre]).catch(() => undefined)
  if (nombre === DESTILAR) return
  const fs = await lector($)
  const suya = await leerSkill(fs, nombre)
  if (suya === null) return
  const sesion = await $.session.id()
  const uso = usoNuevo(sesion, {
    fecha: fechaDeHoy(await $.clock.now()),
    skill: nombre,
    version: suya.version,
    proyecto: proyectoDeCarpeta(await $.session.cwd(), (await read($, datosAtom))?.registro ?? []),
  })
  if (uso === null) return
  const usos = usosDe(fs.base)
  const hay = await $.fs.list(usos).catch(() => [])
  const ruta = `${usos}\\${uso.archivo}`
  if (hay.some(f => esElMismoUso(f.name, sesion, nombre)) || (await $.fs.exists(ruta))) return
  await $.fs.write(ruta, uso.contenido)
}

/** Las skills de la biblioteca no se cargan solas: que un hilo la lea es que la va a usar. */
const anotarLeida = async ($: Motor, ruta: string) => {
  const entorno = await entornoDe($)
  const nombre = entorno === null ? null : skillLeida(ruta, await $.session.cwd(), entorno)
  if (nombre !== null) await anotarUso($, nombre)
}

/** Lo que el piloto contesta de un uso va sobre su archivo, como esté ahora en el disco. */
const calificar = ($: Motor, archivo: string, como: BtComo) =>
  enUsos(async () => {
    let falla: string | null = null
    try {
      const ruta = `${usosDe(await laBase($))}\\${archivo}`
      const antes = esUso(archivo) ? await $.fs.read(ruta).catch(() => null) : null
      const nuevo = antes === null ? null : conComo(archivo, antes, como)
      if (antes === null) falla = 'Ese uso ya no está en tu base, así que no anoté nada.'
      else if (nuevo === null) falla = 'No entiendo lo que dice el archivo de ese uso, así que no lo toqué.'
      else await $.fs.write(ruta, nuevo)
    } catch {
      falla = 'No pude anotar eso. Inténtalo otra vez.'
    }
    await cargar($)
    await update($, nota, () => falla)
    // Lo que contesta queda abajo en la pantalla, lejos del aviso.
    if (falla !== null) $.ui.toast(falla)
  })

const guardarComo = async ($: Motor, superficie: Lienzo['superficie']) => {
  // Si no se pudo escribir, el ofrecimiento sigue en pie.
  if ((await pedir($, superficie, 'guardar', suelto(mensajeGuardar(await laBase($))))) !== NO_PUESTO) await update($, gusto, () => false)
}

const mejorarSkill = async ($: Motor, superficie: Lienzo['superficie'], nombre: string) => {
  const dicho = await pedir($, superficie, 'mejorar', suelto(mensajeMejorar(await laBase($), nombre)))
  $.ui.toast(dicho)
}

// ---------- La llave ----------
const abrirLlave = async ($: Motor) => {
  const ms = MINUTOS_LLAVE * 60_000
  const hasta = (await $.clock.now()) + ms
  await update($, llave, () => hasta)
  // Abrirla ya es responder a la escritura detenida: el ojo deja de estar en alerta por eso.
  await update($, negado, () => false)
  // Además de la comprobación en cada llamada, el estado vuelve a "cerrada" al caducar,
  // y se vuelve a escribir 2 minutos antes para que el ojo pase a "alerta".
  $.clock.after(ms - 120_000, () => void update($, llave, v => v))
  $.clock.after(ms + 1000, () => void update($, llave, v => (v !== null && v <= hasta ? null : v)))
}

/** Lo que la guardia protege; null si no hay una base. */
const entornoDe = async ($: Motor): Promise<Entorno | null> => {
  const { sitio, base, home } = await ubicada($)

  return sitio === 'lista' && base !== null ? { home, panel: $.plugin.root, base } : null
}

/** La ruta que la llamada va a escribir; vacía si no hay ninguna que vigilar. */
const rutaDe = (e: {
  tool: string
  file_path?: unknown
  notebook_path?: unknown
  action?: unknown
  out_dir?: unknown
}): string => {
  const ruta =
    e.tool === 'NotebookEdit'
      ? e.notebook_path
      : e.tool === 'Artifact'
        ? e.action === 'read'
          ? e.out_dir
          : undefined
        : e.file_path

  return typeof ruta === 'string' ? ruta : ''
}

/**
 * Lo que es una ruta ya resuelta, con sus enlaces y sus nombres cortos: la suya, o la de su carpeta más cercana que exista. null si no
 * se puede saber.
 */
const verReal = async ($: Motor, ruta: string, cwd: string | undefined, entorno: Entorno): Promise<Veredicto | null> => {
  const lugar = situar(ruta, cwd, entorno.home)
  if (typeof lugar === 'string' || lugar.unidad.startsWith('//')) return null
  for (let n = lugar.tramos.length; n >= 0; n -= 1) {
    try {
      const { realPath } = await $.fs.stat(`${lugar.unidad}\\${lugar.tramos.slice(0, n).join('\\')}`, { resolve: true })

      return realPath === undefined ? null : evaluarRuta([realPath, ...lugar.tramos.slice(n)].join('\\'), undefined, entorno)
    } catch (error) {
      // Solo «no existe» sube a la carpeta de arriba.
      if (!/ENOENT/.test(`${(error as { code?: unknown }).code ?? ''} ${String(error)}`)) return null
    }
  }

  return null
}

const cwdDe = ($: Motor): Promise<string | undefined> => $.session.cwd().catch(() => undefined)

/** null = pasa; si no, el mensaje con que se niega. Lo que no se puede resolver se decide por su texto. */
const revisar = async ($: Motor, ruta: string): Promise<string | null> => {
  const entorno = await entornoDe($)
  if (entorno === null || ruta.trim() === '' || abierta(await read($, llave), await $.clock.now())) return null
  const cwd = await cwdDe($)
  const escrita = evaluarRuta(ruta, cwd, entorno)
  const es = escrita === 'protegida' ? escrita : ((await conTope($, TOPE_RUTA_MS, verReal($, ruta, cwd, entorno), null)) ?? escrita)
  if (es === 'protegida') await update($, negado, () => true).catch(() => undefined)

  return es === 'libre' ? null : negativa(entorno.base, es)
}

/** Si la guardia falla, solo se niega lo que por su texto es, o podría ser, de lo protegido. */
const alFallar = async ($: Motor, ruta: string): Promise<string | null> => {
  const entorno = await entornoDe($).catch(() => null)
  const es = entorno === null ? 'libre' : evaluarRuta(ruta, await cwdDe($), entorno)

  return entorno === null || es === 'libre' ? null : negativa(entorno.base, es)
}

/** Deja constancia de lo que la llave detuvo, para enseñarlo en el panel. Si falla, no pasa nada: la negativa ya se dio. */
const anotarBloqueo = async ($: Motor, ruta: string, dicho: string | undefined) => {
  if (dicho === undefined) return
  try {
    const base = await baseDe($)
    const porque = (['protegida', 'dudosa'] as const).find(x => base !== null && dicho === negativa(base, x))
    if (porque === undefined) return
    const en = await $.clock.now()
    await update($, bloqueos, lista => [{ en, ruta: limpiar(ruta, 200), dudosa: porque === 'dudosa' }, ...lista].slice(0, 10))
  } catch {
    // Solo es una lista para enseñar.
  }
}

// ---------- Candado de Windows ----------
/** Pregunta cómo está. Solo corre el script si es uno publicado: aquí no va como administrador, pero sigue siendo un programa. */
const comprobarCandado = async ($: Motor) => {
  const base = await baseDe($)
  if (base === null) return
  let lineas = ['Piloto, no pude comprobar el candado.']
  try {
    if (['bueno', 'anterior'].includes(await mirarCandado(await lector($)))) {
      const hecho = await $.process.run(argvEstado(base), { timeoutMs: 20_000 })
      const utiles = hecho.stdout
        .split(/\r?\n/)
        .filter(l => /^(veredicto|skill instalado):/i.test(l.trim()))
        .map(l => limpiar(l, 120))
      if (utiles.length > 0) lineas = utiles
    }
  } catch {
    // Queda dicho en el panel que no se pudo comprobar.
  }
  await update($, candadoLineas, () => lineas)
}

/** El script va a correr como administrador: se vuelve a mirar justo antes, y si no es el que se publica, se dice por qué no. */
const candadoListo = async ($: Motor): Promise<boolean> => {
  const cual = await mirarCandado(await lector($))
  if (cual === 'bueno') return true
  if ((await read($, datosAtom))?.candado !== cual) await cargar($)
  await update($, nota, () => porQueNoCorre(cual))

  return false
}

const APLICADA = 'Listo: los cambios ya están en tu base.'

/** Lo que se aplica es lo que él tuvo delante: ni lo que acaba de cambiar, ni lo que no se ve completo. Se vuelve a leer justo antes. */
const sigueIgual = async ($: Motor, nombre: string): Promise<boolean> => {
  if ((await $.clock.now()) < libreAplicar) return false
  const carpeta = porAplicar({ datos: await read($, datosAtom) }).find(x => x.nombre === nombre)
  if (carpeta === undefined || carpeta.ilegible) return false
  const ahora = await mirarCuracion(await lector($), nombre)
  // Si le falta más que lo que él vio, otra más nueva ya se aplicó: esta regresaría algo que en la pantalla dice «ya está».
  if (ahora.huella === carpeta.huella && ahora.faltan > 0 && ahora.faltan <= carpeta.faltan && !ahora.superada) return true
  await cargar($)
  const datos = await read($, datosAtom)
  const esa = (c: { nombre: string }) => c.nombre === nombre
  if (porAplicar({ datos }).some(esa)) await avisarOtros($)
  else await update($, nota, () => (yaAplicadas({ datos }).some(esa) ? APLICADA : 'Esos cambios ya no están para aplicar.'))

  return false
}

const NO_CABE = 'La ruta de tu base no cabe en Win+R: el comando saldría cortado o cambiado, así que no lo copié.'

const copiarComando = async ($: Motor, accion: Parameters<Acciones['copiarComando']>[0], nombre: string | undefined, surface: Lienzo['superficie']) => {
  const comando = comandoWinR(await laBase($), accion, nombre)
  if (comando === null || (nombre !== undefined && !(await sigueIgual($, nombre))) || !(await candadoListo($))) return
  if (!cabeEnWinR(comando)) {
    await update($, nota, () => (accion === 'Aplicar' ? `${NO_CABE} Usa el botón «Aplicar».` : `${NO_CABE} En una carpeta con una ruta más corta sí cabe.`))
    return
  }
  const { isCopied: copiado } = await $.ui.copy({ text: comando, surface }).catch(() => ({ isCopied: false }))
  const aviso = copiado
    ? 'Comando copiado. Pulsa Win+R, pégalo y lánzalo con Ctrl+Mayús+Enter.'
    : `Piloto, no pude copiar. Cópialo tú, pulsa Win+R, pégalo y lánzalo con Ctrl+Mayús+Enter: ${comando}`
  await update($, nota, () => aviso)
  $.ui.toast(copiado ? aviso : 'Piloto, no pude copiar el comando; lo dejé escrito en el panel.')
}

const PIDE_PERMISO = 'Piloto, Windows te va a pedir permiso. Revisa las diferencias y escribe APLICAR.'

let aplicando = false
/** De una en una: dos clics abrirían dos permisos de Windows. */
const aplicarCarpeta = async ($: Motor, nombre: string) => {
  if (aplicando) return
  aplicando = true
  try {
    await lanzarAplicar($, nombre)
  } finally {
    aplicando = false
  }
}

const lanzarAplicar = async ($: Motor, nombre: string) => {
  const argv = argvAplicar(await laBase($), nombre)
  if (argv === null || !(await sigueIgual($, nombre)) || !(await candadoListo($))) return
  let aviso = PIDE_PERMISO
  try {
    if ((await $.process.run(argv, { timeoutMs: 120_000 })).exitCode !== 0) aviso = 'Piloto, no se lanzó la aplicación.'
    else for (const s of MIRADAS_S) $.clock.after(s * 1000, () => void mirarAplicada($, nombre).catch(() => undefined))
  } catch {
    aviso = 'Piloto, no pude lanzar la aplicación.'
  }
  await update($, nota, () => aviso)
  $.ui.toast(aviso)
}

/** Vuelve a leer la base y, si la carpeta ya quedó aplicada, cambia el aviso del permiso por ese. */
const mirarAplicada = async ($: Motor, nombre: string) => {
  await cargar($)
  if (!yaAplicadas({ datos: await read($, datosAtom) }).some(x => x.nombre === nombre)) return
  await update($, nota, dicho => (dicho === PIDE_PERMISO ? APLICADA : dicho))
}

// ---------- Aspecto ----------
const aplicarAspecto = async ($: Motor, activar: boolean) => {
  try {
    if (activar) {
      const puesto = await $.theme.set(LOOK)
      if (!puesto.isDrawn) $.ui.toast('Piloto, el aspecto no se dibuja en esta pantalla.')
    } else {
      await $.theme.clear()
    }
    await $.store.set('aspecto', activar)
    await update($, aspecto, () => activar)
  } catch {
    $.ui.toast('Piloto, no pude cambiar el aspecto.')
  }
}

/** Desde la franja se oculta por esta sesión; desde Ajustes, hasta que él la vuelva a pedir. */
const ponerFranja = async ($: Motor, visible: boolean, paraSiempre: boolean) => {
  if (paraSiempre) await $.store.set('sinFranja', !visible).catch(() => undefined)
  await update($, oculta, () => !visible)
  if (!visible) await update($, gusto, () => false)
}

// ---------- Lo que reciben las vistas ----------
const modelo = async ($: Motor): Promise<Modelo> => {
  const { sitio, base, home } = await ubicada($)
  const datos = await read($, datosAtom)
  const ahora = await $.clock.now()
  const vence = await read($, llave)
  const hasta = abierta(vence, ahora) ? vence : null
  const suyo = await buzonDe($)
  const enElCuadro = await read($, puesto)
  const contestado = await read($, valores)
  const cambiadas = corregidas(suyo)
  const v = avance(suyo)
  const huboNegado = await read($, negado)
  const huboSinModelo = await read($, avisado)
  const vista = await read($, pantalla)
  const abiertaId = vista.en === 'entrada' ? vista.id : null
  const escrito = abiertaId === null ? null : (borradores.get(abiertaId) ?? null)
  // Leerlo hace que se dibuje otra vez cuando él deja de escribir.
  await read($, tecleo)
  const dice = envioDe(suyo, enElCuadro.decisiones)
  // Un cambio que no se pudo guardar tampoco está en el mensaje. El de la que está abierta se guarda al salir.
  const suelta = datos?.buzon.some(e => e.id !== abiertaId && leFalta(decisionDe(suyo.decisiones, e.id), e.id)) === true
  const envio = suelta && (dice === 'escrito' || dice === 'copiado') ? 'cambio' : dice

  return {
    sitio,
    base,
    config: home === '' ? '' : rutaConfig(home),
    datos,
    pantalla: vista,
    ojo: ojoDe({
      sinEnlace: sitio !== 'lista',
      alerta: huboSinModelo || huboNegado,
      menosDe2Min: hasta !== null && hasta - ahora <= 120_000,
      enTurno: await read($, enTurno),
      llaveAbierta: hasta !== null,
      terminado: v.total > 0 && v.faltan === 0 && envio === 'nada' && cambiadas.length === 0,
      pendiente:
        v.faltan > 0 || ['escrito', 'copiado', 'cambio'].includes(envio) || cambiadas.length > 0 || [...porAplicar(suyo), ...yaAplicadas(suyo)].length > 0,
    }),
    ahora,
    hasta,
    decisiones: suyo.decisiones,
    caducas: suyo.caducas,
    ultima: await read($, ultima),
    envio,
    corregidas: cambiadas,
    envioRepaso: envioRepasoDe(suyo, await read($, repasoPedido), enElCuadro.repaso),
    enCamino: enCamino(suyo),
    aprobadas: aprobadas(suyo),
    esperados: esperados(suyo),
    escrito,
    escritas: conEscrito(),
    cierresPedidos: await read($, cierresPedidos),
    valores: contestado,
    envioValores: envioValoresDe({ datos, valores: contestado }, enElCuadro.valores),
    lectura: await read($, lectura),
    busqueda: await read($, busqueda),
    articulo: await read($, articuloAtom),
    uso: await read($, uso),
    bloqueos: await read($, bloqueos),
    alerta: huboNegado ? 'escritura' : huboSinModelo ? 'modelo' : null,
    gusto: (await read($, gusto)) && sabeGuardar(datos),
    sesion: await read($, conteo),
    candadoLineas: await read($, candadoLineas),
    nota: await read($, nota),
    aspecto: await read($, aspecto),
    franjaOculta: await read($, oculta),
  }
}

const acciones = ($: Motor, superficie: Lienzo['superficie']): Acciones => ({
  ir: destino => ir($, destino),
  actualizar: () => cargar($),
  pedirBase: async () => pedir($, superficie, 'configurar', suelto(mensajeFalta(await ubicada($)))),
  leerEntrada: id => leerEntrada($, id),
  votar: (id, voto, conCambio) => votar($, id, voto, conCambio),
  anotar: (id, texto) => anotar($, id, texto),
  escribir: (id, texto) => escribir($, id, texto),
  deshacer: () => deshacer($),
  aceptarGrupo: grupo => pulsacion($, () => aceptarGrupo($, grupo)),
  pedirRepaso: async () => pedir($, superficie, 'repaso', suelto(mensajeRepaso(await deQuien($)))),
  mandarDecisiones: (todas = false) => mandarDecisiones($, superficie, todas),
  cerrarCuracion: async carpeta => pedir($, superficie, 'cierre', suelto(mensajeCierre(await laBase($), carpeta), carpeta)),
  valorar: (proyecto, valor) => valorar1($, proyecto, valor),
  mandarValores: (todas = false) => mandarValores($, superficie, todas),
  empezar: async () => pedir($, superficie, 'empezar', suelto(mensajeEmpezar(await laBase($)))),
  retomar: async proyecto => pedir($, superficie, 'retomar', suelto(mensajeRetomar(await laBase($), proyecto))),
  buscar: consulta => buscar($, consulta),
  leerArticulo: id => leerArticulo($, id),
  pedirSolucion: async id => pedir($, superficie, 'solucion', suelto(mensajeSolucion(await laBase($), id))),
  usarSkill: async nombre => pedir($, superficie, 'usar', suelto(mensajeUsar(await laBase($), nombre))),
  guardarComo: () => guardarComo($, superficie),
  mejorarSkill: nombre => mejorarSkill($, superficie, nombre),
  calificar: (archivo, como) => calificar($, archivo, como),
  abrirLlave: () => abrirLlave($),
  cerrarLlave: () => update($, llave, () => null),
  comprobarCandado: () => comprobarCandado($),
  copiarComando: (accion, nombre) => copiarComando($, accion, nombre, superficie),
  aplicarCarpeta: nombre => aplicarCarpeta($, nombre),
  ponerAspecto: activar => aplicarAspecto($, activar),
  ponerFranja: (visible, paraSiempre = false) => ponerFranja($, visible, paraSiempre),
})

const VISTAS: Record<BtPantalla['en'], typeof inicio> = {
  inicio,
  buzon,
  entrada,
  resumen,
  proyectos,
  gasto,
  valorar,
  saber,
  articulo,
  skill,
  candado,
  ajustes,
}

/** `/panel` y lo que siga: una pantalla por su nombre; cualquier otra cosa se busca. */
const DESTINOS: Record<string, BtPantalla> = {
  '': INICIO,
  inicio: INICIO,
  buzon: { en: 'buzon', abierto: null },
  proyectos: { en: 'proyectos', abierto: null },
  gasto: { en: 'gasto', rango: 'dias30', abierto: null },
  llave: { en: 'candado' },
  candado: { en: 'candado' },
  ajustes: { en: 'ajustes' },
  buscar: { en: 'saber' },
  saber: { en: 'saber' },
  biblioteca: { en: 'saber' },
  skills: { en: 'saber' },
}

/** Lo que sí manda el piloto: desde la terminal, desde el teléfono o desde la aplicación de escritorio. Lo que no se sepa, no cuenta. */
const DEL_PILOTO: ReadonlySet<string> = new Set(['composer', 'bridge', 'sdk'])

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'panel',
      description: 'Abre el panel de tu base, o busca en lo que sabe',
      argumentHint: '[buzón | biblioteca | proyectos | gasto | llave | buscar …]',
      immediate: true,
    })
    const { sitio } = await ubicar($)
    if (sitio === 'lista') {
      // Si el almacén no contesta, el panel arranca igual: solo no recuerda el aspecto ni la franja.
      const guardado = (await $.store.get('aspecto').catch(() => undefined)) === true
      await update($, aspecto, () => guardado)
      if (guardado) {
        const puesto = await $.theme.set(LOOK)
        if (!puesto.isDrawn) $.ui.status('El aspecto del panel no se dibuja en esta pantalla.')
      }
      if ((await $.store.get('sinFranja').catch(() => undefined)) === true) await update($, oculta, () => true)
    }
    await cargar($)
    const base = await baseDe($)
    if (base !== null) $.ui.toast(`Piloto, aquí ${base.nombre}. ${principal(await modelo($)).corta}.`)

    return next(e)
  })

  // El ojo pasa a "trabajando" mientras dura un turno del hilo principal.
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await update($, enTurno, () => true)

    return next(e)
  })

  // Al terminar el turno principal: se apagan las alertas del turno, se refresca el buzón.
  on('turn.complete', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    const hecho = await next(e)
    if (await read($, enTurno)) await update($, enTurno, () => false)
    if (await read($, avisado)) await update($, avisado, () => false)
    if (await read($, negado)) await update($, negado, () => false)
    await cargar($)

    return hecho
  })

  // Cuando el piloto manda un mensaje: de bajada se le avisa a Claude de las skills que vienen al caso; de subida se anota qué
  // decisiones llevaba y si celebraba algo. Nunca toca el texto ni lo detiene.
  on('prompt.submit', async ($, e, next) => {
    const esDelPiloto = DEL_PILOTO.has(e.origin.kind)
    const dicePiloto = esDelPiloto && e.command === undefined
    const base = await baseDe($).catch(() => null)
    const avisos = dicePiloto && base !== null ? await porAnunciar($, base, e.text).catch(() => []) : []
    const hecho = await next(avisos.length === 0 ? e : { ...e, context: [...(e.context ?? []), ...avisos.map(x => x.aviso)] })
    if (hecho.drop !== undefined || !esDelPiloto) return hecho
    if (avisos.length > 0) await anotarAnunciadas($, avisos.map(x => x.nombre)).catch(() => undefined)
    if (base !== null) await update($, gusto, () => dicePiloto && celebra(hecho.text)).catch(() => undefined)
    if (dicePiloto) await anotarMandado($, hecho.text).catch(() => undefined)

    return hecho
  })

  // Cada skill de la biblioteca que lee el hilo principal queda anotada. Va por su cuenta: nadie espera a que se escriba.
  on('tool.call', { tool: 'Read' }, async ($, e, next) => {
    const hecho = await next(e)
    const laLeyo = e.agentId === undefined && hecho.deny === undefined && hecho.isError !== true
    if (laLeyo && typeof e.file_path === 'string' && /SKILL\.md$/i.test(e.file_path)) {
      void enUsos(() => anotarLeida($, e.file_path)).catch(() => undefined)
    }

    return hecho
  })

  on('command.run', { command: 'panel' }, async ($, e) => {
    const pedido = sinAcentos(e.args).trim()
    await cargar($)
    const base = await baseDe($)
    if (base === null) {
      await abrirPanel($, INICIO)

      return { text: principal(await modelo($)).frase }
    }
    const destino = Object.hasOwn(DESTINOS, pedido) ? DESTINOS[pedido] : undefined
    if (destino !== undefined) {
      // La biblioteca se abre por sus skills, no por lo último que buscó.
      if (destino.en === 'saber') await update($, busqueda, () => null)
      await abrirPanel($, destino)
    } else {
      await abrirPanel($)
      await buscar($, e.args.trim().replace(/^buscar\s+/i, ''))
    }

    return { text: `Piloto, el panel de «${base.nombre}» está abierto.` }
  })

  // Observan lo que la llave detiene para enseñarlo en el panel. Van por fuera de la guardia y devuelven su respuesta tal cual.
  on('tool.call', TOCADAS, async ($, e, next) => {
    const hecho = await next(e)
    await anotarBloqueo($, rutaDe(e), hecho.deny)

    return hecho
  })
  on('tool.run', TOCADAS, async ($, e, next) => {
    const hecho = await next(e)
    await anotarBloqueo($, rutaDe(e), hecho.deny)

    return hecho
  })

  // La llave: una edición por ruta dentro de lo protegido solo pasa con la llave abierta.
  // Se vigila en tool.call y otra vez en tool.run, por si un hook de ajustes cambia la ruta entre medias.
  on('tool.call', TOCADAS, async ($, e, next) => {
    const motivo = await revisar($, rutaDe(e))

    return motivo === null ? next(e) : { deny: motivo }
  }).catch(async ($, e, next) => {
    const motivo = next.called ? null : await alFallar($, rutaDe(e))

    return motivo === null ? next(e) : { deny: motivo }
  })

  on('tool.run', TOCADAS, async ($, e, next) => {
    const motivo = await revisar($, rutaDe(e))

    return motivo === null ? next(e) : { deny: motivo }
  }).catch(async ($, e, next) => {
    const motivo = next.called ? null : await alFallar($, rutaDe(e))

    return motivo === null ? next(e) : { deny: motivo }
  })

  // El gasto: cuenta cada agente lanzado y avisa, una vez por turno, si va a heredar el modelo del padre.
  on('agent.spawn', async ($, e, next) => {
    if (e.resume !== undefined || (await baseDe($)) === null) return next(e)
    const hecho = await next(e)
    if (hecho.deny !== undefined) return hecho
    const sinModelo = !e.fork && e.model === undefined
    await update($, conteo, c => contarAgente(c, !sinModelo))
    if (sinModelo && hecho.model === e.parentModel) {
      let esElPrimero = false
      await update($, avisado, ya => {
        esElPrimero = !ya

        return true
      })
      if (esElPrimero) $.ui.toast(AVISO_MODELO)
    }

    return hecho
  })

  // La franja sobre el cuadro de texto: lo siguiente que conviene hacer, en una línea y con su botón.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || (await read($, oculta)) || (await baseDe($)) === null) return next(e)
    const l: Lienzo = { ui: $.ui.resolve(e) as unknown as Tabla, superficie: e.surface, columnas: e.props.bodyColumns }

    return franja(l, await modelo($), acciones($, e.surface), () => abrirPanel($))
  })

  // Con el aspecto del panel, el fondo en calma: el emblema quieto y tenue abajo a la derecha, lejos del texto.
  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.plugin !== 'bt-panel') return next(e)

    const { Svg } = $.ui.resolve(e)

    return <Svg source={escenaFondo((await modelo($)).ojo.color)} alt="Emblema del panel, tenue al fondo" isInteractive />
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const l: Lienzo = { ui: $.ui.resolve(e) as unknown as Tabla, superficie: e.surface, columnas: e.props.bodyColumns }
    const m = await modelo($)
    if (e.props.placement === 'widget') return miniatura(l, m)
    // Solo aquí: la franja y el fondo también leen el modelo, y no enseñan la propuesta.
    dibujada = comoSeDibuja(m)

    // Sin una base que leer, las demás pantallas no tienen nada que enseñar.
    return VISTAS[m.sitio === 'lista' ? m.pantalla.en : 'inicio'](l, m, acciones($, e.surface))
  })

  // Clic derecho sobre un texto seleccionado: dejarlo en el buzón. Solo lo escribe en el cuadro de mensaje.
  on('ui.render', { component: 'ContextMenu' }, async ($, e, next) => {
    const elegido = e.props.selection?.text
    const base = await baseDe($)
    if (base === null || elegido === undefined || elegido.trim() === '') return next(e)
    const { Button } = $.ui.resolve(e)

    return (
      <Button
        key="al-buzon"
        label={`Dejar en el buzón de «${base.nombre}»`}
        onPress={async () => {
          $.ui.toast(await ponerMensaje($, 'buzon', suelto(mensajeAlBuzon(base, elegido)), e.surface))
        }}
      />
    )
  })
}
