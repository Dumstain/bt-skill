// Qué sabe ya Claude de lo que el piloto decidió. El panel solo dice «mandado» de lo que salió en un mensaje suyo: escribirlo en
// el cuadro no es mandarlo, y quitar una decisión que ya se mandó también hay que decirlo.
import type { BtDatos, BtDecision, BtEscrito, BtPuesto, BtRepasoPedido } from '../types'
import type { Modelo } from './contrato.js'
import { huella } from './texto.js'
import { conValoracion, decisionDe, quedoEn, repasoDe, valoracionDe } from './voz.js'

export type Decidido = {
  datos: BtDatos | null
  decisiones: Record<string, BtDecision>
  caducas: Record<string, BtDecision>
  /** La clave de cada decisión que el piloto ya mandó. */
  enviado: Record<string, string>
}

/**
 * `escrito`: está en el cuadro, sin mandar. `copiado`: no se pudo escribir ahí y el piloto lo tiene para pegarlo. `cambio`: lo que
 * se escribió o se copió ya no es lo decidido.
 */
export type Envio = 'nada' | 'escrito' | 'copiado' | 'cambio' | 'mandado'

/** La clave de una decisión que se quitó. */
export const RETIRADA = ''

/** Cambia si cambia cualquier cosa de la decisión. */
const claveDe = (id: string, d: BtDecision): string =>
  huella([id, d.voto, d.huella ?? '-', d.nota, d.enBloque ? 'bloque' : 'una'].join('|'))

/** La clave de hoy de cada propuesta decidida, y de las que el piloto ya había mandado y luego dejó sin decidir. */
export const clavesDeHoy = (m: Decidido): Record<string, string> =>
  Object.fromEntries(
    (m.datos?.buzon ?? []).flatMap(({ id }): [string, string][] => {
      const d = decisionDe(m.decisiones, id)
      if (d !== null) return [[id, claveDe(id, d)]]
      // Si solo caducó no la retiró él: cambió el texto, y se le vuelve a preguntar.
      return Object.hasOwn(m.enviado, id) && decisionDe(m.caducas, id) === null ? [[id, RETIRADA]] : []
    }),
  )

/** Lo que Claude todavía no sabe. */
export const porMandar = (m: Decidido): Record<string, string> =>
  Object.fromEntries(Object.entries(clavesDeHoy(m)).filter(([id, clave]) => (m.enviado[id] ?? RETIRADA) !== clave))

/** Las que Claude tiene mal: el piloto ya las había mandado y después las cambió o las quitó. */
export const corregidas = (m: Decidido): string[] => Object.keys(porMandar(m)).filter(id => Object.hasOwn(m.enviado, id))

/** Cómo va un mensaje. `hoy`: todo lo que diría; `faltan`: lo que Claude no sabe; `viven`: de lo que todavía se puede hablar. */
const comoVa = (
  hoy: Record<string, string>,
  faltan: Record<string, string>,
  viven: ReadonlySet<string>,
  puesto: BtPuesto | undefined,
): Envio => {
  if (puesto?.sigue === true) {
    const llevaTodo = Object.entries(faltan).every(([id, clave]) => puesto.claves[id] === clave)
    const sigueIgual = Object.entries(puesto.claves).every(([id, clave]) => !viven.has(id) || (hoy[id] ?? RETIRADA) === clave)

    return !llevaTodo || !sigueIgual ? 'cambio' : puesto.donde === 'copiado' ? 'copiado' : 'escrito'
  }

  return Object.keys(hoy).length > 0 && Object.keys(faltan).length === 0 ? 'mandado' : 'nada'
}

export const envioDe = (m: Decidido, puesto: BtPuesto | undefined): Envio =>
  comoVa(clavesDeHoy(m), porMandar(m), new Set((m.datos?.buzon ?? []).map(e => e.id)), puesto)

/** Las que el piloto ya mandó tal como están y siguen en el buzón. */
const mandadas = (m: Decidido): [string, BtDecision][] =>
  Object.entries(clavesDeHoy(m)).flatMap(([id, clave]): [string, BtDecision][] => {
    const d = decisionDe(m.decisiones, id)

    return d !== null && m.enviado[id] === clave ? [[id, d]] : []
  })

/** Las que quiere: aprobadas, con un cambio suyo o que le interesan. A Claude le toca prepararlas. */
export const enCamino = (m: Decidido): number => mandadas(m).filter(([, d]) => d.voto === 'aprobar').length

const aprobo = (m: Decidido): string[] => mandadas(m).flatMap(([id, d]) => (quedoEn(d) === 'aprobar' ? [id] : []))

/** Solo las que aprobó con su texto exacto delante: lo único que autoriza a aplicar algo. */
export const aprobadas = (m: Decidido): number => aprobo(m).length

/** Los archivos que cambian con esas aprobaciones. Uno preparado que no esté aquí no sale de lo que él aprobó en el panel. */
export const esperados = (m: Decidido): string[] => {
  const ids = new Set(aprobo(m))

  return [...new Set((m.datos?.buzon ?? []).filter(e => ids.has(e.id)).flatMap(e => e.va))]
}

// ---------- El repaso que pidió ----------
/** Lo que hay cuando lo pide: el repaso de ese momento y las propuestas que nadie ha leído. */
export const pedidoDeHoy = (m: Pick<Modelo, 'datos'>): BtRepasoPedido => ({
  repaso: repasoDe(m),
  cuales: (m.datos?.buzon ?? []).filter(e => e.grupo === 'nueva').map(e => e.id),
})

/** Lo pedido sigue en camino mientras no llegue otro repaso y quede alguna de las que pidió leer; null si no lo ha pedido. */
export const envioRepasoDe = (m: Pick<Modelo, 'datos'>, pedido: BtRepasoPedido | null, puesto: BtPuesto | undefined): Envio => {
  if (puesto?.sigue === true) return puesto.donde === 'copiado' ? 'copiado' : 'escrito'
  const { repaso, cuales } = pedidoDeHoy(m)

  return pedido !== null && pedido.repaso === repaso && pedido.cuales.some(id => cuales.includes(id)) ? 'mandado' : 'nada'
}

// ---------- Lo que contestó del gasto ----------
type Valorado = Pick<Modelo, 'datos' | 'valores'>

/** La clave de cada respuesta que sigue en pie; con `todas`, también de las que ya mandó. */
export const clavesValores = (m: Valorado, todas: boolean): Record<string, string> =>
  Object.fromEntries(
    conValoracion(m).flatMap((p): [string, string][] => {
      const v = valoracionDe(m, p)

      return v !== null && (todas || !v.mandada) ? [[p.nombre, `${v.valor}|${v.de}`]] : []
    }),
  )

export const envioValoresDe = (m: Valorado, puesto: BtPuesto | undefined): Envio =>
  comoVa(clavesValores(m, true), clavesValores(m, false), new Set(conValoracion(m).map(p => p.nombre)), puesto)

// ---------- Lo que llevaba un mensaje ----------
/** El cuadro puede quitar lo que no se dibuja y cambiar los saltos: nada de eso cambia lo que el piloto dijo. */
const plano = (s: string): string => s.replace(/\r\n?/g, '\n').replace(/[\u200D\uFE0F]/g, '')

/** Cada renglón de un mensaje del panel junto con el título bajo el que va, sin su cuenta: si quitó un renglón, pudo corregirla. */
const renglones = (texto: string): { id: string; todo: string }[] =>
  plano(texto)
    .split(/\n[^\S\n]*\n/)
    .flatMap(bloque => {
      const [primero = '', ...suyos] = bloque.split('\n').map(r => r.trim())
      const titulo = primero.replace(/ \(\d+\)/, '')

      return suyos.flatMap(r => {
        const id = /^- `([^`]+)`/.exec(r)?.[1]

        return id === undefined ? [] : [{ id, todo: `${titulo}\n${r}` }]
      })
    })

const lleva = (escrito: BtEscrito, van: ReadonlySet<string>): [string, string][] =>
  renglones(escrito.texto).flatMap(({ id, todo }): [string, string][] => {
    const clave = escrito.claves[id]

    return clave !== undefined && van.has(todo) ? [[id, clave]] : []
  })

/**
 * De lo que el panel escribió, lo que va en `texto`. Un renglón que el piloto borró o cambió a mano no cuenta. Si dejó también un
 * mensaje de antes, lo que solo iba en ese también salió; de lo que iba en los dos, vale el último.
 */
export const queLleva = (puesto: Pick<BtPuesto, 'texto' | 'claves' | 'previos'>, texto: string): Record<string, string> => {
  const van = new Set(renglones(texto).map(r => r.todo))

  return Object.fromEntries([...puesto.previos, puesto].flatMap(escrito => lleva(escrito, van)))
}

/** ¿Está ahí el mensaje, de principio a fin? */
export const traeEntero = (escrito: Pick<BtEscrito, 'texto'>, texto: string): boolean => plano(texto).includes(plano(escrito.texto))

/** ¿El mensaje sigue ahí tal como se escribió? Vale también si el piloto agregó algo alrededor. */
export const sigueEn = (puesto: BtEscrito & Partial<Pick<BtPuesto, 'seVe'>>, texto: string): boolean => {
  if ([puesto.texto, puesto.seVe ?? puesto.texto].some(x => traeEntero({ texto: x }, texto))) return true
  const cuantas = Object.keys(puesto.claves).length

  return cuantas > 0 && lleva(puesto, new Set(renglones(texto).map(r => r.todo))).length === cuantas
}

/** ¿Queda algo suyo, aunque el piloto lo haya cambiado a mano? Un renglón entero basta; los muy cortos los puede escribir él. */
export const dejoRastro = (escrito: BtEscrito, texto: string): boolean =>
  plano(escrito.texto)
    .split('\n')
    .some(r => r.trim().length >= 20 && plano(texto).includes(r.trim()))

/** Lo enviado, después de mandar esto otro. */
export const sumarEnvio = (enviado: Record<string, string>, nuevo: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries({ ...enviado, ...nuevo }).filter(([, clave]) => clave !== RETIRADA))
