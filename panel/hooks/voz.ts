// La voz del panel y su criterio: qué es lo siguiente que conviene hacer. Una sola cosa a la vez, y el ojo dice lo mismo.
import type { BtCandado, BtDatos, BtDecision, BtEntrada, BtGrupo, BtGrupoGasto, BtNota, BtValoracion, BtVoto } from '../types'
import { DESTILAR } from './biblioteca.js'
import type { Acciones, Modelo, Ojo } from './contrato.js'
import { FORMAS } from './emblema.js'
import type { FormaOjo } from './emblema.js'
import { cuenta } from './formatos.js'
import { horaLocal } from './logica.js'
import { nombreValido } from './texto.js'

export type Siguiente = {
  /** Lo que el panel le dice al piloto, en primera persona. */
  frase: string
  /** Lo mismo en pocas palabras, para la franja. */
  corta: string
  accion: { etiqueta: string; corta: string; hacer: (a: Acciones) => Promise<unknown> }
}

type Buzon = { datos: BtDatos | null; decisiones: Record<string, BtDecision> }

/** La decisión de una propuesta, si ya la hay. */
export const decisionDe = (decisiones: Record<string, BtDecision>, id: string): BtDecision | null =>
  Object.hasOwn(decisiones, id) ? (decisiones[id] ?? null) : null

/** Lo que Claude recomienda para una propuesta; null si no la ha repasado. */
export const notaDe = (m: Pick<Modelo, 'datos'>, id: string): BtNota | null => {
  const notas = m.datos?.repaso?.notas

  return notas !== undefined && Object.hasOwn(notas, id) ? (notas[id] ?? null) : null
}

/** En qué quedó una propuesta. Con una nota pidió un cambio; sin un texto exacto delante solo dijo que le interesa. Ninguna aprueba. */
export type Quedo = BtVoto | 'cambios' | 'interesa'
export const quedoEn = (d: BtDecision): Quedo => {
  if (d.voto !== 'aprobar') return d.voto
  if (d.nota !== '') return 'cambios'

  return d.huella === null ? 'interesa' : 'aprobar'
}

/** El repaso que el piloto tuvo delante. Con su clave: el del mismo día se puede rehacer con el mismo nombre. */
export const repasoDe = (m: Pick<Modelo, 'datos'>): string | null => {
  const r = m.datos?.repaso ?? null

  return r === null ? null : `${r.archivo} · ${r.clave}`
}

/** Una decisión vale mientras siga en pie lo que el piloto vio: el mismo texto si aprobó, el mismo repaso si la dejó para luego. */
const vale = (datos: BtDatos | null, id: string, d: BtDecision): boolean => {
  if (d.voto === 'aprobar') return d.huella === (notaDe({ datos }, id)?.huella ?? null)

  return d.voto === 'descartar' || d.repaso === repasoDe({ datos })
}

/** Lo guardado, en dos: lo que vale hoy y lo que hay que volver a preguntar. */
export const repartir = (datos: BtDatos | null, todas: Record<string, BtDecision>) => {
  const lista = Object.entries(todas)

  return {
    valen: Object.fromEntries(lista.filter(([id, d]) => vale(datos, id, d))),
    caducas: Object.fromEntries(lista.filter(([id, d]) => !vale(datos, id, d))),
  }
}

/**
 * Las propuestas que se deciden juntas porque entraría el mismo texto exacto: primero la pedida. Una que ya decidió de otra manera, o
 * donde dejó algo escrito, se decide aparte.
 */
export const juntas = (m: Buzon & Pick<Modelo, 'escritas'>, id: string, huella: string | null): string[] => {
  const suya = decisionDe(m.decisiones, id)
  const vaConEsta = (x: string): boolean => {
    const otra = decisionDe(m.decisiones, x)

    return !m.escritas.includes(x) && (otra === null || (otra.voto === suya?.voto && otra.nota === suya.nota))
  }

  return [
    id,
    ...(huella === null ? [] : (m.datos?.buzon ?? []).map(e => e.id).filter(x => x !== id && notaDe(m, x)?.huella === huella && vaConEsta(x))),
  ]
}

/** Solo lo que no da órdenes se puede aceptar sin abrirlo. Las reglas y las preferencias se leen una por una. */
export const seAceptaEnBloque = (grupo: BtGrupo): boolean => grupo === 'solucion' || grupo === 'leccion'

/** Cuántas de las que faltan por decidir ya trae el repaso. Si ninguna, lo que toca es pedirlo. */
export const leidas = (m: Buzon): number =>
  (m.datos?.buzon ?? []).filter(e => e.grupo !== 'nueva' && decisionDe(m.decisiones, e.id) === null).length

/** Hay más de un repaso del mismo día: no se sabe cuál es el que el piloto pidió. */
export const repasoDudoso = (m: Pick<Modelo, 'datos'>): boolean => (m.datos?.repaso?.otros ?? 0) > 0

/**
 * Las de un grupo que se pueden aceptar de un golpe: con un repaso que no se duda, sin nombrar nada que pida cuidado, y que el
 * piloto no haya decidido nunca ni tenga a medio escribir. Si ya dijo algo y el texto cambió, la tiene que abrir: puede que haya
 * pedido justo ese cambio.
 */
export const enBloque = (m: Buzon & Pick<Modelo, 'caducas' | 'escritas'>, grupo: BtGrupo): BtEntrada[] =>
  seAceptaEnBloque(grupo) && !repasoDudoso(m)
    ? (m.datos?.buzon ?? []).filter(
        e =>
          e.grupo === grupo &&
          e.aparte === null &&
          notaDe(m, e.id) !== null &&
          decisionDe(m.decisiones, e.id) === null &&
          decisionDe(m.caducas, e.id) === null &&
          !m.escritas.includes(e.id),
      )
    : []

export const contarVotos = (lista: BtDecision[]): Record<Quedo, number> => {
  const votos: Record<Quedo, number> = { aprobar: 0, cambios: 0, interesa: 0, luego: 0, descartar: 0 }
  for (const d of lista) votos[quedoEn(d)] += 1

  return votos
}

/** Cómo va la revisión del buzón. Solo cuentan las decisiones sobre propuestas que siguen ahí. */
export const avance = (m: Buzon) => {
  const buzon = m.datos?.buzon ?? []
  const suyas = buzon.flatMap(e => decisionDe(m.decisiones, e.id) ?? [])

  return { total: buzon.length, decididas: suyas.length, faltan: buzon.length - suyas.length, votos: contarVotos(suyas) }
}

/** La siguiente propuesta sin decidir después de `id`, dando la vuelta; null si ya no queda ninguna. */
export const sinDecidir = (m: Buzon, id: string | null): string | null => {
  const ids = (m.datos?.buzon ?? []).map(e => e.id)
  const desde = id === null ? 0 : ids.indexOf(id) + 1
  const orden = [...ids.slice(desde), ...ids.slice(0, desde)]

  return orden.find(x => x !== id && decisionDe(m.decisiones, x) === null) ?? null
}

/** «28 aprobadas, 3 para luego y 5 descartadas»: solo lo que hay. */
export const enPalabras = (votos: Record<Quedo, number>): string => {
  const partes = [
    votos.aprobar > 0 ? cuenta(votos.aprobar, 'aprobada', 'aprobadas') : '',
    votos.cambios > 0 ? `${votos.cambios} con cambios` : '',
    votos.interesa > 0 ? `${votos.interesa} por preparar` : '',
    votos.luego > 0 ? `${votos.luego} para luego` : '',
    votos.descartar > 0 ? cuenta(votos.descartar, 'descartada', 'descartadas') : '',
  ].filter(p => p !== '')
  const ultima = partes.pop() ?? 'ninguna'

  return partes.length === 0 ? ultima : `${partes.join(', ')} y ${ultima}`
}

/** Lo que el piloto contestó del gasto de un proyecto, si las tareas sin valorar siguen siendo las mismas de las que hablaba. */
export const valoracionDe = (m: Pick<Modelo, 'valores'>, p: Pick<BtGrupoGasto, 'nombre' | 'pendientes'>): BtValoracion | null => {
  const v = Object.hasOwn(m.valores, p.nombre) ? m.valores[p.nombre] : undefined

  return v !== undefined && v.de === p.pendientes ? v : null
}

/** Proyectos con tareas sin valorar y un nombre que se puede citar: por esos se pregunta. */
export const conValoracion = (m: Pick<Modelo, 'datos'>): BtGrupoGasto[] =>
  (m.datos?.gasto?.todo.proyectos ?? []).filter(p => p.porValorar > 0 && nombreValido(p.nombre))

/** Los que el piloto no ha contestado. */
export const porValorar = (m: Pick<Modelo, 'datos' | 'valores'>) => conValoracion(m).filter(p => valoracionDe(m, p) === null)

/** Los que contestó y Claude todavía no sabe. */
export const sinContarle = (m: Pick<Modelo, 'datos' | 'valores'>) => conValoracion(m).filter(p => valoracionDe(m, p)?.mandada === false)

/** Carpetas de cambios preparados que la base todavía no tiene. Las escribió un agente: que estén ahí no quiere decir que estén aprobadas. */
export const porAplicar = (m: Pick<Modelo, 'datos'>) => (m.datos?.curacion ?? []).filter(c => c.valido && c.faltan > 0 && !c.superada)

/** Carpetas que la base ya tiene iguales: solo falta que Claude ordene el buzón y las quite. */
export const yaAplicadas = (m: Pick<Modelo, 'datos'>) =>
  (m.datos?.curacion ?? []).filter(c => c.valido && c.total > 0 && c.faltan === 0)

/** El nombre de la base, que es también el del panel. */
export const nombreDe = (m: Pick<Modelo, 'base'>): string => m.base?.nombre ?? 'BT'

/** Qué pasó con el repaso que pidió para `cuantas` propuestas; null si toca pedirlo. */
export const repasoPedido = (m: Pick<Modelo, 'envioRepaso'>, cuantas: number): string | null => {
  const las = cuantas === 1 ? 'la' : 'las'
  if (m.envioRepaso === 'escrito') return `El mensaje para que ${las} lea ya está en tu cuadro. Mándalo cuando quieras.`
  if (m.envioRepaso === 'copiado') return `Ya copié el mensaje para que ${las} lea. Pégalo con Ctrl+V y mándalo.`

  return m.envioRepaso === 'mandado' ? `Ya me lo pediste: cuando ${las} lea, aquí te digo qué haría.` : null
}

/** Lo que no se pudo leer del buzón: una propuesta que no se ve no es lo mismo que ninguna. */
export const sinLeerDelBuzon = (m: Pick<Modelo, 'datos'>): string[] => (m.datos?.avisos ?? []).filter(x => /buz[oó]n|propuesta/i.test(x))

/** Una base recién creada: se leyó bien y todavía no hay nada de nadie. */
export const esNueva = ({ datos: d }: Pick<Modelo, 'datos'>): boolean =>
  d !== null &&
  d.avisos.length + d.rotos.length + d.buzon.length + d.registro.length + d.curacion.length === 0 &&
  d.gasto?.todo.calculo.tareas === 0 &&
  d.soluciones === 0 &&
  d.biblioteca.every(s => s.nombre === DESTILAR)

/** Por qué no se ofrece correr el candado como administrador; null si es el que se publica con este panel. */
export const porQueNoCorre = (candado: BtCandado): string | null => {
  if (candado === 'bueno') return null
  if (candado === 'anterior') {
    return 'El candado de tu base es el de la versión 1.0, que no te enseña completo lo que va a entrar. Primero baja la versión nueva de BT, como dice «Actualizar desde la 1.0» en github.com/Dumstain/bt-skill. Dile a Claude «Actualiza mi base» cuando esté, y vuelve.'
  }

  return candado === 'falta'
    ? 'No encuentro el candado de tu base (herramientas\\candado.ps1). Dile a Claude «Actualiza mi base» y vuelve.'
    : 'El candado de tu base (herramientas\\candado.ps1) no es el que conozco: alguien lo cambió, o es de otra versión. Corre como administrador, así que no lo lanzo. Dile a Claude «Actualiza mi base» y que te diga en qué cambia.'
}

/** Qué falta para tener una base que leer, y qué hacer. */
const sinBase = (m: Modelo): Siguiente => {
  const escribir: Siguiente['accion'] = { etiqueta: 'Escribirlo en mi mensaje', corta: 'Escribir', hacer: a => a.pedirBase() }
  if (m.sitio === 'sin-skill') {
    return { frase: 'Piloto, falta la skill BT: es la que crea tu base. Pídele a Claude que la instale.', corta: 'Falta la skill BT', accion: escribir }
  }
  if (m.sitio === 'sin-base') {
    return { frase: 'Piloto, todavía no tienes una base. Dile a Claude «Configura mi BT» y la crean juntos.', corta: 'Falta crear tu base', accion: escribir }
  }
  if (m.sitio === 'config-rota') {
    return {
      frase: `Piloto, no entiendo el archivo que dice dónde está tu base: ${m.config}. Dile a Claude «Mueve mi base».`,
      corta: 'No sé dónde está tu base',
      accion: escribir,
    }
  }
  if (m.sitio === 'sin-carpeta') {
    return {
      frase: `Piloto, no encuentro la carpeta de tu base: ${m.base?.raiz ?? ''}. Si la moviste, dile a Claude «Mueve mi base».`,
      corta: 'No encuentro tu base',
      accion: escribir,
    }
  }

  return {
    frase: 'Piloto, este panel por ahora solo funciona en Windows. Tu base sigue sirviendo igual en la conversación.',
    corta: 'Solo funciona en Windows',
    accion: { etiqueta: 'Volver a mirar', corta: 'Mirar', hacer: a => a.actualizar() },
  }
}

/** Lo siguiente que conviene hacer: la primera que se cumpla. */
export const principal = (m: Modelo): Siguiente => {
  if (m.sitio !== 'lista') return sinBase(m)
  const d = m.datos
  if (d === null) {
    return {
      frase: 'Piloto, todavía no leo tu base.',
      corta: 'Sin leer todavía',
      accion: { etiqueta: 'Leer ahora', corta: 'Leer', hacer: a => a.actualizar() },
    }
  }
  if (m.hasta !== null) {
    const hora = horaLocal(m.hasta)

    return {
      frase: `Piloto, la llave está abierta hasta las ${hora}. Ciérrala cuando termines.`,
      corta: `Llave abierta hasta las ${hora}`,
      accion: { etiqueta: 'Cerrar la llave', corta: 'Cerrar', hacer: a => a.cerrarLlave() },
    }
  }
  if (m.alerta === 'escritura') {
    return {
      frase: 'Piloto, un agente quiso escribir donde no debe y lo detuve.',
      corta: 'Detuve una escritura protegida',
      accion: { etiqueta: 'Ver qué pasó', corta: 'Ver', hacer: a => a.ir({ en: 'candado' }) },
    }
  }
  if (m.alerta === 'modelo') {
    return {
      frase: 'Piloto, un agente salió con el mismo modelo que esta conversación, sin que nadie lo eligiera. Si la tarea es sencilla, uno más ligero gasta menos.',
      corta: 'Un agente salió con el modelo de esta conversación',
      accion: { etiqueta: 'Ver el gasto', corta: 'Ver', hacer: a => a.ir({ en: 'gasto', rango: 'dias7', abierto: null }) },
    }
  }
  if (m.gusto) {
    return {
      frase: 'Piloto, eso te gustó. ¿Guardo cómo se hizo? Así sale igual de bien en las demás.',
      corta: 'Eso te gustó. ¿Guardo cómo se hizo?',
      accion: { etiqueta: 'Guardar cómo se hizo', corta: 'Guardar', hacer: a => a.guardarComo() },
    }
  }
  if (m.envio === 'escrito') {
    return {
      frase: 'Piloto, tus decisiones ya están escritas en tu mensaje. Mándalo y las preparo.',
      corta: 'Tus decisiones están en el mensaje, sin mandar',
      accion: { etiqueta: 'Ver mis decisiones', corta: 'Ver', hacer: a => a.ir({ en: 'resumen' }) },
    }
  }
  if (m.envio === 'copiado') {
    return {
      frase: 'Piloto, ya copié tus decisiones. Pégalas en tu mensaje con Ctrl+V, mándalo y las preparo.',
      corta: 'Tus decisiones están copiadas, falta pegarlas y mandarlas',
      accion: { etiqueta: 'Ver mis decisiones', corta: 'Ver', hacer: a => a.ir({ en: 'resumen' }) },
    }
  }
  if (m.envio === 'cambio') {
    return {
      frase: 'Piloto, cambiaste algo después de escribir tus decisiones. Ponlas al día antes de mandar el mensaje.',
      corta: 'El mensaje ya no dice lo que decidiste',
      accion: { etiqueta: 'Ponerlo al día', corta: 'Ver', hacer: a => a.ir({ en: 'resumen' }) },
    }
  }
  const v = avance(m)
  if (m.corregidas.length > 0) {
    const una = m.corregidas.length === 1

    return {
      frase: `Piloto, cambiaste ${cuenta(m.corregidas.length, 'decisión', 'decisiones')} que ya me habías mandado. Dímelo, para no aplicar lo de antes.`,
      corta: `${cuenta(m.corregidas.length, 'decisión cambió', 'decisiones cambiaron')} después de mandarla${una ? '' : 's'}`,
      accion: { etiqueta: 'Ver y mandar', corta: 'Mandar', hacer: a => a.ir({ en: 'resumen' }) },
    }
  }
  if (v.total > 0 && v.faltan === 0 && m.envio === 'nada') {
    return {
      frase: `Piloto, terminaste: ${enPalabras(v.votos)}. Solo falta mandar${v.total === 1 ? 'la' : 'las'}.`,
      corta: `${cuenta(v.total, 'decisión lista', 'decisiones listas')}`,
      accion: { etiqueta: 'Ver y mandar', corta: 'Mandar', hacer: a => a.ir({ en: 'resumen' }) },
    }
  }
  const listas = porAplicar(m)
  if (listas.some(c => c.ilegible)) {
    return {
      frase: 'Piloto, en los cambios preparados hay algo que no se puede ver completo. No los apliques todavía.',
      corta: 'Hay cambios preparados que no se ven completos',
      accion: { etiqueta: 'Ver cuáles', corta: 'Ver', hacer: a => a.ir({ en: 'candado' }) },
    }
  }
  const archivos = listas.reduce((n, c) => n + c.faltan, 0)
  const que = cuenta(archivos, 'archivo preparado', 'archivos preparados')
  // Sin una aprobación suya mandada, los cambios preparados no son lo siguiente: van después de lo que le toca decidir.
  const conPermiso = m.aprobadas > 0
  if (archivos > 0 && conPermiso && d.candado !== 'bueno') {
    return {
      frase: `Piloto, hay ${que}, pero todavía no se ${archivos === 1 ? 'puede' : 'pueden'} aplicar.`,
      corta: 'Falta algo para aplicar los cambios',
      accion: { etiqueta: 'Ver qué falta', corta: 'Ver', hacer: a => a.ir({ en: 'candado' }) },
    }
  }
  if (archivos > 0 && conPermiso) {
    return {
      frase: `Piloto, hay ${que}. Compáralo${archivos === 1 ? '' : 's'} con lo que aprobaste: Windows te enseña cada diferencia antes de aplicar.`,
      corta: `${que} por aplicar`,
      accion: { etiqueta: 'Ver y aplicar', corta: 'Ver', hacer: a => a.ir({ en: 'candado' }) },
    }
  }
  // Lo que ya pidió cerrar no se le vuelve a pedir: sigue lo demás, y al final se dice que falta de mi parte.
  const aplicada = yaAplicadas(m).find(c => !m.cierresPedidos.includes(c.nombre))
  const cerrar = (nombre: string): Siguiente => ({
    frase: 'Piloto, los cambios preparados ya están en tu base. Pídeme que lo compruebe, ordene el buzón y terminamos.',
    corta: 'Cambios aplicados. Falta ordenar el buzón',
    accion: { etiqueta: 'Pedirlo', corta: 'Pedir', hacer: a => a.cerrarCuracion(nombre) },
  })
  if (aplicada !== undefined && conPermiso) return cerrar(aplicada.nombre)
  const primera = sinDecidir(m, null)
  if (primera !== null) {
    const cuantas = cuenta(v.faltan, 'propuesta', 'propuestas')
    const yaLeidas = leidas(m)
    const pedido = repasoPedido(m, v.faltan)
    if (yaLeidas === 0 && pedido !== null) {
      return {
        frase: `Piloto, hay ${cuantas} sin repasar. ${pedido}`,
        corta: m.envioRepaso === 'mandado' ? `Me toca leer ${cuantas}` : 'Falta mandar el mensaje del repaso',
        accion: { etiqueta: 'Ver el Buzón', corta: 'Ver', hacer: a => a.ir({ en: 'buzon', abierto: null }) },
      }
    }
    if (yaLeidas === 0) {
      return {
        frase: `Piloto, hay ${cuantas} sin repasar. Pídeme que ${v.faltan === 1 ? 'la lea y te digo qué haría.' : 'las lea y te digo qué haría con cada una.'}`,
        corta: `${cuantas} por repasar`,
        accion: { etiqueta: 'Pedir el repaso', corta: 'Pedir', hacer: a => a.pedirRepaso() },
      }
    }

    return {
      frase:
        v.decididas > 0
          ? `Piloto, llevas ${v.decididas} de ${v.total}. Seguimos donde te quedaste.`
          : v.faltan === 1
            ? 'Piloto, hay 1 propuesta en el buzón. Ya la leí y te digo qué haría.'
            : `Piloto, hay ${cuantas} en el buzón. Ya ${yaLeidas === v.faltan ? 'las leí' : `leí ${yaLeidas}`} y te digo qué haría con cada una.`,
      corta: `${cuantas} por revisar`,
      accion: {
        etiqueta: v.decididas > 0 ? 'Seguir revisando' : v.faltan === 1 ? 'Revisarla' : 'Revisar una por una',
        corta: 'Revisar',
        hacer: a => a.leerEntrada(primera),
      },
    }
  }
  if (archivos > 0) {
    return {
      frase: `Piloto, hay ${que}, pero no veo que ${archivos === 1 ? 'lo' : 'los'} hayas aprobado aquí. Si no ${archivos === 1 ? 'lo reconoces, no lo' : 'los reconoces, no los'} apliques.`,
      corta: `${que} sin aprobar aquí`,
      accion: { etiqueta: archivos === 1 ? 'Ver cuál' : 'Ver cuáles', corta: 'Ver', hacer: a => a.ir({ en: 'candado' }) },
    }
  }
  // Lo que mandó ya se preparó y se aplicó, y pidió cerrarlo: de mi parte no falta preparar nada.
  const cerrando = aplicada === undefined && yaAplicadas(m).length > 0
  if (m.enCamino > 0 && !cerrando) {
    return {
      frase: `Piloto, ya tengo tus decisiones. Me toca preparar ${cuenta(m.enCamino, 'cambio', 'cambios')} y enseñártelo${m.enCamino === 1 ? '' : 's'}.`,
      corta: `Me toca preparar ${cuenta(m.enCamino, 'cambio', 'cambios')}`,
      accion: { etiqueta: 'Ver mis decisiones', corta: 'Ver', hacer: a => a.ir({ en: 'resumen' }) },
    }
  }
  if (aplicada !== undefined) return cerrar(aplicada.nombre)
  if (m.envioValores === 'escrito' || m.envioValores === 'copiado') {
    return {
      frase:
        m.envioValores === 'escrito'
          ? 'Piloto, lo que contestaste del gasto ya está en tu mensaje. Mándalo y lo anoto.'
          : 'Piloto, ya copié lo que contestaste del gasto. Pégalo en tu mensaje con Ctrl+V y mándalo.',
      corta: 'Falta mandar lo que contestaste del gasto',
      accion: { etiqueta: 'Ver mis respuestas', corta: 'Ver', hacer: a => a.ir({ en: 'valorar' }) },
    }
  }
  const contestados = sinContarle(m).length
  if (contestados > 0) {
    return {
      frase: `Piloto, ya contestaste lo del gasto de ${cuenta(contestados, 'proyecto', 'proyectos')}. Solo falta mandármelo.`,
      corta: 'Falta mandar lo que contestaste del gasto',
      accion: { etiqueta: 'Ver y mandar', corta: 'Mandar', hacer: a => a.ir({ en: 'valorar' }) },
    }
  }
  if (cerrando) {
    return {
      frase: 'Piloto, ya me pediste cerrar los cambios aplicados. Me toca comprobarlos y ordenar el buzón.',
      corta: 'Me toca ordenar el buzón',
      accion: { etiqueta: 'Ver los cambios', corta: 'Ver', hacer: a => a.ir({ en: 'candado' }) },
    }
  }
  if (d.avisos.length + d.rotos.length > 0) {
    return {
      frase: 'Piloto, en tu base hay algo que no pude leer.',
      corta: 'Hay algo que no pude leer',
      accion: { etiqueta: 'Ver qué es', corta: 'Ver', hacer: a => a.ir({ en: 'ajustes' }) },
    }
  }
  const pendientes = porValorar(m).length
  if (pendientes > 0) {
    return {
      frase: `Piloto, todo en orden. Cuando quieras, dime si valió la pena lo gastado en ${cuenta(pendientes, 'proyecto', 'proyectos')}.`,
      corta: 'En guardia',
      accion: { etiqueta: 'Valorar', corta: 'Abrir', hacer: a => a.ir({ en: 'valorar' }) },
    }
  }

  if (esNueva(m)) {
    return {
      frase: 'Piloto, tu base ya está lista. Empieza tu primer proyecto con ella.',
      corta: 'Tu base está lista',
      accion: { etiqueta: 'Empezar un proyecto', corta: 'Empezar', hacer: a => a.empezar() },
    }
  }

  return {
    frase: 'Piloto, todo en orden. Sigo de guardia.',
    corta: 'En guardia',
    accion: { etiqueta: 'Buscar en lo que sé', corta: 'Abrir', hacer: a => a.ir({ en: 'saber' }) },
  }
}

export type EstadoOjo = {
  /** No hay una base que leer. */
  sinEnlace: boolean
  /** Este turno hubo un agente sin modelo o se negó una escritura protegida. */
  alerta: boolean
  /** A la llave abierta le quedan menos de 2 minutos. */
  menosDe2Min: boolean
  /** Hay un turno del hilo principal en curso. */
  enTurno: boolean
  llaveAbierta: boolean
  /** Todo decidido y sin mandar. */
  terminado: boolean
  /** Hay propuestas sin decidir o cambios por aplicar. */
  pendiente: boolean
}

/** La primera que se cumpla: sin enlace, alerta, trabajando, llave, contento, atento, sereno. */
export function formaDelOjo(s: EstadoOjo): FormaOjo {
  if (s.sinEnlace) return 'sin_enlace'
  if (s.alerta || s.menosDe2Min) return 'alerta'
  if (s.enTurno) return 'trabajando'
  if (s.llaveAbierta) return 'llave'
  if (s.terminado) return 'contento'

  return s.pendiente ? 'atento' : 'sereno'
}

/** La forma, su color (trabajando toma el de la forma que habría debajo), su glifo y su nombre. */
export function ojoDe(s: EstadoOjo): Ojo {
  const forma = formaDelOjo(s)
  const debajo = formaDelOjo({ ...s, sinEnlace: false, alerta: false, menosDe2Min: false, enTurno: false })

  return { forma, color: FORMAS[forma === 'trabajando' ? debajo : forma].color, glifo: FORMAS[forma].glifo, nombre: FORMAS[forma].nombre }
}
