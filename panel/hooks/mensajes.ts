// Lo que el panel deja escrito en el cuadro de mensaje. El piloto lo lee y lo manda: así su decisión queda dicha en la
// conversación, que es lo único que vale como aprobación.
// Aquí solo entran nombres de archivo comprobados, huellas y palabras del propio piloto. Nunca texto escrito por agentes:
// si entrara, alguien podría hablar con la voz del piloto.
import type { BtBase, BtDecision, BtEscrito, BtUbicacion, BtValor } from '../types'
import { DESTILAR, nombreSkillValido, rutaDeSkill } from './biblioteca.js'
import type { Modelo } from './contrato.js'
import { RETIRADA, clavesDeHoy, clavesValores, porMandar } from './envio.js'
import type { Decidido } from './envio.js'
import { citada, cuenta } from './formatos.js'
import { nombreCuracionValido } from './logica.js'
import type { Entorno } from './logica.js'
import { rutaConfig } from './sitio.js'
import { ID_SOLUCION, nombreValido, sinInvisibles } from './texto.js'
import { avance, conValoracion, contarVotos, decisionDe, enPalabras, porValorar, quedoEn, valoracionDe } from './voz.js'
import type { Quedo } from './voz.js'

/** Lo más largo que puede ser una nota del piloto. Una que se pase no se corta: se le dice, y no se guarda. */
export const MAX_NOTA = 2000
/** De quién es el mensaje: su base, y dónde está el panel, que trae las instrucciones para preparar cambios. */
export type Donde = Pick<Entorno, 'base' | 'panel'>
const guia = ({ panel }: Donde): string => citada(`${panel}\\REPASO.md`)

/** Lo que el piloto escribió, en un renglón y sin nada que no se vea. */
export const notaLimpia = (texto: string): string => sinInvisibles(texto).replace(/\s+/g, ' ').trim()

// ---------- Lo que se le dice de su cuadro de mensaje ----------
export const PUESTO = 'Quedó en tu cuadro de mensaje. Léelo y mándalo cuando quieras.'
/** Lo mismo cuando el mensaje se queda en «: » porque lo que falta lo dice él: si lo manda tal cual, sale una frase cortada. */
export const PUESTO_A_MEDIAS = 'Quedó en tu cuadro de mensaje. Termina la frase y mándalo.'
export const PUESTO_DEBAJO = 'En tu cuadro hay algo tuyo que no quise tocar, así que puse el mensaje nuevo debajo del de antes. Quédate solo con uno.'
export const COPIADO = 'No puedo escribir en tu cuadro de mensaje desde aquí, así que lo copié. Pégalo con Ctrl+V y mándalo.'
export const COPIADO_A_MEDIAS = 'No puedo escribir en tu cuadro de mensaje desde aquí, así que lo copié. Pégalo con Ctrl+V, termina la frase y mándalo.'
export const COPIADO_OTRA_VEZ = 'Copié el nuevo. Si ya habías pegado el de antes, bórralo, y pega este con Ctrl+V.'
export const QUITADO = 'Ya no había nada que decir: quité el mensaje de tu cuadro.'
export const BORRALO = 'Ya no hay nada que decir. Si el mensaje de antes sigue en tu cuadro, bórralo: ya no dice lo que decidiste.'
export const NADA = 'No hay nada que poner en el mensaje.'
export const NO_PUESTO = 'No pude escribir en tu cuadro de mensaje ni copiarlo. Si hay un aviso abierto, ciérralo e inténtalo otra vez.'
/** Todo eso deja de ser cierto en cuanto el piloto manda el mensaje. */
export const DEL_CUADRO: ReadonlySet<string | null> = new Set([
  PUESTO,
  PUESTO_A_MEDIAS,
  PUESTO_DEBAJO,
  COPIADO,
  COPIADO_A_MEDIAS,
  COPIADO_OTRA_VEZ,
  QUITADO,
  BORRALO,
  NO_PUESTO,
])

type Fila = { id: string; d: BtDecision; quedo: Quedo }

const grupo = (titulo: string, filas: string[]): string =>
  filas.length === 0 ? '' : `${titulo} (${filas.length}):\n${filas.map(f => `- ${f}`).join('\n')}`

/**
 * Las decisiones que Claude todavía no sabe, listas para que el piloto las mande; con `todas`, también las que ya mandó.
 * null si no hay nada que decir. `claves` dice qué lleva el texto, para saber luego qué se mandó.
 */
export const mensajeDecisiones = (donde: Donde, m: Decidido, todas = false): BtEscrito | null => {
  const claves = todas ? clavesDeHoy(m) : porMandar(m)
  const ids = Object.keys(claves)
  if (ids.length === 0) return null
  const lista = ids.flatMap((id): Fila[] => {
    const d = decisionDe(m.decisiones, id)

    return d === null ? [] : [{ id, d, quedo: quedoEn(d) }]
  })
  const retiradas = ids.filter(id => claves[id] === RETIRADA)
  const de = (quedo: Quedo) => lista.filter(x => x.quedo === quedo)
  const conHuella = (x: Fila) => `\`${x.id}\` · ${x.d.huella ?? ''}`
  const conNota = (x: Fila) => `\`${x.id}\`${x.d.nota === '' ? '' : `: «${notaLimpia(x.d.nota)}»`}`
  const aprobadas = de('aprobar')
  const { faltan } = avance(m)
  const corrige = retiradas.length > 0 || lista.some(x => Object.hasOwn(m.enviado, x.id) && m.enviado[x.id] !== claves[x.id])
  // Las que Claude ya sabe y este mensaje no repite: sin decirlo, parecería que se perdieron.
  const iguales = Object.entries(clavesDeHoy(m)).filter(([id, clave]) => m.enviado[id] === clave && !Object.hasOwn(claves, id)).length
  const repaso = m.datos?.repaso ?? null
  const cuantas = [
    lista.length > 0 ? enPalabras(contarVotos(lista.map(x => x.d))) : '',
    retiradas.length > 0 ? `retiro ${retiradas.length}` : '',
  ].filter(x => x !== '')
  const bloques = [
    [
      `${corrige ? 'Cambio mis decisiones sobre' : iguales > 0 ? 'Más decisiones sobre' : 'Mis decisiones sobre'} el buzón de «${donde.base.nombre}»: ${cuantas.join('; ')}.`,
      iguales === 0 ? '' : iguales === 1 ? 'La otra que ya te mandé sigue igual.' : `Las otras ${iguales} que ya te mandé siguen igual.`,
      faltan === 0 ? '' : faltan === 1 ? 'Me falta 1 por decidir.' : `Me faltan ${faltan} por decidir.`,
    ]
      .filter(x => x !== '')
      .join(' '),
    grupo('APRUEBO TAL CUAL, leí el texto exacto', aprobadas.filter(x => !x.d.enBloque).map(conHuella)),
    grupo('APRUEBO LO QUE ME RECOMENDASTE, sin abrir cada una', aprobadas.filter(x => x.d.enBloque).map(conHuella)),
    grupo('CON CAMBIOS, enséñame el texto corregido antes de aplicar', de('cambios').map(conNota)),
    grupo('ME INTERESAN, pero no vi un texto exacto. Prepáralo y enséñamelo', de('interesa').map(conNota)),
    grupo('PARA LUEGO, se quedan en el buzón', de('luego').map(conNota)),
    grupo('DESCARTO, van a la carpeta de descartadas', de('descartar').map(conNota)),
    grupo('YA NO, olvida lo que te había dicho de estas', retiradas.map(id => `\`${id}\``)),
    `Para Claude: sigue ${guia(donde)}.${
      aprobadas.length === 0
        ? ''
        : ` Comprueba cada huella con el \`texto\` del repaso${repaso === null ? '' : ` \`${repaso.archivo}\` (clave ${repaso.clave})`} y usa solo ese \`texto\`: lo demás del repaso no lo vi, así que no está aprobado. Deja los archivos en \`buzon\\_curacion\\\` y yo los aplico con el candado.`
    }`,
  ]

  return { texto: bloques.filter(b => b !== '').join('\n\n'), claves }
}

/** Para que Claude lea lo que llegó nuevo y el piloto pueda decidir con una recomendación delante. */
export const mensajeRepaso = (donde: Donde): string =>
  `Repasa el buzón de «${donde.base.nombre}» (${citada(`${donde.base.raiz}\\buzon`)}): lee las propuestas que no tienen repaso y dime qué harías con cada una, con el texto exacto de cada cambio. En ${guia(donde)} está cómo se escribe. No promuevas nada: yo decido en el panel.`

/** Cuando lo aprobado parece estar ya en la base; null si el nombre de la carpeta no se puede citar. */
export const mensajeCierre = (base: BtBase, carpeta: string): string | null =>
  nombreCuracionValido(carpeta)
    ? `Revisa si la curación \`${carpeta}\` ya quedó en «${base.nombre}»: compara cada archivo con lo que aprobé. Si todo está igual, ciérrala como dice \`plantillas\\curacion.md\`, enséñame antes lo que vayas a escribir y al final quita esa carpeta de \`buzon\\_curacion\`. Lo que dejé para luego se queda en el buzón. Si queda otra carpeta más vieja, dime si trae algo que haya que rescatar; si no, quítala.`
    : null

const VALOR: Record<BtValor, string> = { si: 'sí valió la pena', parcial: 'valió a medias', no: 'no valió la pena' }

/** Lo que el piloto dijo del gasto de cada proyecto y Claude no sabe; con `todas`, todo. null si no hay nada que decir. */
export const mensajeValores = (base: BtBase, m: Pick<Modelo, 'datos' | 'valores'>, todas = false): BtEscrito | null => {
  const claves = clavesValores(m, todas)
  const filas = conValoracion(m).flatMap(p => {
    const v = valoracionDe(m, p)

    return v !== null && Object.hasOwn(claves, p.nombre)
      ? [`- \`${p.nombre}\`: ${VALOR[v.valor]} (${cuenta(p.porValorar, 'tarea', 'tareas')} sin valorar)`]
      : []
  })
  if (filas.length === 0) return null
  const faltan = porValorar(m).length

  return {
    texto: [
      `Mi valoración de lo gastado, para ${citada(`${base.raiz}\\metricas\\tareas.jsonl`)}:\n${filas.join('\n')}`,
      `Anota \`valio\` (\`si\`, \`parcial\` o \`no\`) solo en los renglones de esos proyectos que lo tienen vacío. En los que valieron a medias o no valieron, dime qué causa pondrías antes de escribirla.${faltan > 0 ? ' Los demás proyectos quedan para después.' : ''}`,
    ].join('\n\n'),
    claves,
  }
}

/** Para empezar un proyecto con la base delante: él completa la frase. */
export const mensajeEmpezar = (base: BtBase): string => `Usa ${base.nombre} en esta conversación. Vamos a empezar un proyecto: `

/** Retomar un proyecto; null si su nombre no se puede citar. */
export const mensajeRetomar = (base: BtBase, nombre: string): string | null =>
  nombreValido(nombre)
    ? `Retomemos el proyecto «${nombre}». Trae su contexto de «${base.nombre}», lee su plan y dime en dos líneas en qué quedó y qué sigue. No cambies nada todavía.`
    : null

/** Usar aquí una solución del catálogo; null si no es una. */
export const mensajeSolucion = (base: BtBase, id: string): string | null =>
  ID_SOLUCION.test(id)
    ? `Creo que aquí nos pasa lo de la solución ${id} de «${base.nombre}» (${citada(`${base.raiz}\\soluciones\\CATALOGO.md`)}). Dime primero si de verdad es el mismo problema y qué cambiarías. Si lo es, aplícala y comprueba que quedó.`
    : null

const skillDeLa = (base: BtBase, nombre: string): string => citada(rutaDeSkill(base, nombre))

/** Usar una skill en lo que el piloto va a pedir: él completa la frase. null si su nombre no se puede citar. */
export const mensajeUsar = (base: BtBase, nombre: string): string | null =>
  nombreSkillValido(nombre) ? `Lee la skill ${skillDeLa(base, nombre)} y síguela para esto: ` : null

/** Guardar en la biblioteca cómo se hizo lo de esta conversación. Lo que más le gustó lo escribe él. */
export const mensajeGuardar = (base: BtBase): string =>
  `Lo que hicimos en esta conversación quedó excepcional. Sácalo en limpio para la biblioteca de «${base.nombre}» siguiendo la skill ${skillDeLa(base, DESTILAR)}, para que salga igual de bien en cualquier otra. Lo que más me gustó: `

/** Sumarle a una skill lo que salió mejor aquí; null si su nombre no se puede citar. */
export const mensajeMejorar = (base: BtBase, nombre: string): string | null =>
  nombreSkillValido(nombre)
    ? `Mejora la skill ${skillDeLa(base, nombre)} con lo que aprendimos en esta conversación, siguiendo ${skillDeLa(base, DESTILAR)}. Enséñame qué cambia, antes y después. Lo que quedó mejor: `
    : null

/** Lo que el piloto seleccionó, para dejarlo en el buzón. */
export const mensajeAlBuzon = (base: BtBase, seleccion: string): string =>
  `Deja esto en el buzón de «${base.nombre}» (${citada(`${base.raiz}\\buzon`)}), con su plantilla:\n\n${sinInvisibles(seleccion).trim().replace(/^/gm, '> ')}\n`

// ---------- Cuando todavía no hay base ----------
/** Dónde se consigue la skill que crea la base. */
export const TIENDA = 'https://github.com/Dumstain/bt-skill'

/** Lo que hay que pedirle a Claude para tener una base que leer; null si no falta nada, o si aquí no se puede. */
export const mensajeFalta = ({ sitio, base, home }: BtUbicacion): string | null => {
  if (sitio === 'sin-skill') return `Instala la skill BT desde ${TIENDA}, como dice su README, y configura mi BT. Dime antes qué vas a copiar y a dónde.`
  if (sitio === 'sin-base') return 'Configura mi BT.'
  if (sitio === 'config-rota') return `Mueve mi base. No se entiende ${citada(rutaConfig(home))}: dime qué tiene mal y enséñame antes cómo quedaría.`

  return sitio === 'sin-carpeta' && base !== null
    ? `Mueve mi base. «${base.nombre}» ya no está en ${citada(base.raiz)}: pregúntame en qué carpeta quedó.`
    : null
}
