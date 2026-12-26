// El gasto: tu plan, tres cifras y en qué proyecto se fue. Y aparte, preguntar si valió la pena.
import type { RenderElement } from 'claude-code'

import type { BtCalculo, BtGrupoGasto, BtRango, BtValor } from '../../types'
import type { Acciones, Lienzo, Modelo } from '../contrato.js'
import { cuenta } from '../formatos.js'
import { barra } from '../graficas.js'
import { abreviar, horaLocal, pct } from '../logica.js'
import { anchoDe, cabecera, cifra, dibujoAncho, fichas, recado, seccion, tarjeta, vacio } from '../piezas.js'
import { nombreValido } from '../texto.js'
import { ACENTO, BORDE, COLOR_MODELO, ORDEN_MODELOS, TINTA, VELO_ENCIMA } from '../tokens.js'
import { porValorar, sinContarle, valoracionDe } from '../voz.js'

const RANGOS: readonly { valor: BtRango; nombre: string }[] = [
  { valor: 'dias7', nombre: '7 días' },
  { valor: 'dias30', nombre: '30 días' },
  { valor: 'todo', nombre: 'Todo' },
]
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const VALORES: readonly { valor: BtValor; nombre: string }[] = [
  { valor: 'si', nombre: 'Sí' },
  { valor: 'parcial', nombre: 'A medias' },
  { valor: 'no', nombre: 'No' },
]
/** Cuánto espera cada barra a la anterior, y lo más que espera una (ms). */
const PASO_BARRA = 40
const TOPE_BARRA = 240

/** Las causas de `metricas\LEEME.md`, dichas como se dicen. */
const CAUSAS: Record<string, string> = {
  encargo_impreciso: 'El encargo no era claro',
  decision_cambio: 'Cambió la decisión a medio camino',
  modelo_sobrado: 'El modelo era demasiado para la tarea',
  modelo_insuficiente: 'El modelo se quedó corto',
  duplicado: 'Se hizo dos veces',
  sin_criterio: 'No había con qué medir si quedó',
  interrumpido: 'Se interrumpió',
  exploracion_no_usada: 'Se exploró algo que no se usó',
  otro: 'Otra cosa',
}
const causaDicha = (causa: string): string => {
  const texto = Object.hasOwn(CAUSAS, causa) ? (CAUSAS[causa] ?? causa) : causa.split('_').join(' ')

  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/** «45 min» o «71 h»: nadie piensa en cuatro mil minutos. */
const tiempo = (minutos: number): string => (minutos < 90 ? `${Math.round(minutos)} min` : `${Math.round(minutos / 60)} h`)

/** Los que se usaron, siempre en el orden de ORDEN_MODELOS. Los que alguien agregó a los pesos de su base van al final, en gris. */
const ordenados = (modelos: string[]): string[] => [
  ...ORDEN_MODELOS.filter(x => modelos.includes(x)),
  ...[...new Set(modelos)].filter(x => !Object.hasOwn(COLOR_MODELO, x)).sort(),
]
export const colorDe = (modelo: string): string => (Object.hasOwn(COLOR_MODELO, modelo) ? (COLOR_MODELO[modelo] ?? TINTA.gris) : TINTA.gris)

/** Lo que pesó cada modelo, en ese mismo orden. */
const enOrden = (porModelo: { modelo: string; peso: number }[]) => {
  const conPeso = new Map(porModelo.filter(x => x.peso > 0).map(x => [x.modelo, x.peso]))

  return ordenados([...conPeso.keys()]).map(modelo => ({ modelo, peso: conPeso.get(modelo) ?? 0 }))
}

/** «Se renueva el jueves 09:00», en hora local; null si no es una fecha. */
const renueva = (fecha: string | null): string | null => {
  const ms = fecha === null ? Number.NaN : Date.parse(fecha)

  return Number.isNaN(ms) ? null : `Se renueva el ${DIAS[new Date(ms).getDay()]} ${horaLocal(ms)}`
}

/** Cuánto va usado de cada ventana del plan. */
const plan = (l: Lienzo, m: Modelo): RenderElement | null => {
  const { Box, Text } = l.ui
  const u = m.uso
  if (u === null || (u.semana === null && u.cincoHoras === null)) return null
  const ventanas = [
    { nombre: 'Esta semana', usado: u.semana, pie: renueva(u.semanaRenueva) },
    { nombre: 'Últimas 5 horas', usado: u.cincoHoras, pie: null },
  ]

  return seccion(
    l,
    'Tu plan',
    ...ventanas.map(({ nombre, usado, pie }) => {
      if (usado === null) return null
      const color = usado >= 90 ? TINTA.alerta : usado >= 70 ? TINTA.atento : TINTA.calma

      return (
        <Box flexDirection="column" gap="xs">
          <Box justifyContent="space-between" gap="sm">
            <Text>{nombre}</Text>
            <Text>{`${pct(usado)} usado`}</Text>
          </Box>
          {dibujoAncho(l, barra([{ pct: usado, color }], { alto: 9, ancho: anchoDe(l) }), `${nombre}: ${pct(usado)} usado`)}
          {pie !== null && (
            <Text size="footnote" dimColor>
              {pie}
            </Text>
          )}
        </Box>
      )
    }),
  )
}

/** Una parte del gasto: lo que redondeado daría 0 no es nada. */
const parteDe = (n: number): string => (n > 0 && n < 1 ? 'menos de 1 %' : pct(n))

const primera = (c: BtCalculo): string => (c.pctPrimera === null ? 'sin resultados todavía' : `${pct(c.pctPrimera)} a la primera`)

/** Las líneas de un proyecto abierto. */
const detalleDe = (l: Lienzo, p: BtGrupoGasto): RenderElement => {
  const { Box, Text } = l.ui
  const c = p.calculo
  const modelos = enOrden(c.porModelo)
  const total = modelos.reduce((n, x) => n + x.peso, 0)

  return tarjeta(
    l,
    'neutro',
    ...modelos.map(x => (
      <Box justifyContent="space-between" gap="sm">
        <Text>{x.modelo}</Text>
        <Text>{`${parteDe((x.peso / total) * 100)} de su gasto`}</Text>
      </Box>
    )),
    <Box flexDirection="column" gap="xs">
      <Text size="footnote">
        {`${abreviar(c.tokens)} tokens · ${cuenta(c.tareas, 'tarea', 'tareas')} · ${cuenta(c.agentes, 'agente', 'agentes')} · ${tiempo(c.minutos)}`}
      </Text>
      <Text size="footnote">{primera(c)}</Text>
      {p.sinModelo > 0 && <Text size="footnote">{`${p.sinModelo} sin modelo claro`}</Text>}
    </Box>,
  )
}

/** La leyenda y un renglón por proyecto: la barra y el número son lo mismo, su parte de todo el peso. */
const porProyecto = (
  l: Lienzo,
  a: Acciones,
  rango: BtRango,
  abierto: string | null,
  lista: BtGrupoGasto[],
): RenderElement => {
  const { Box, Button, Text } = l.ui
  const todo = lista.reduce((n, p) => n + p.calculo.peso, 0)
  const presentes = ordenados(lista.flatMap(p => enOrden(p.calculo.porModelo).map(x => x.modelo)))

  return seccion(
    l,
    'En qué se fue',
    <Box gap="md" flexWrap="wrap">
      {presentes.map(modelo => (
        <Box gap="xs" alignItems="center">
          <Box width={1} height={0.5} backgroundColor={colorDe(modelo)} />
          <Text size="footnote">{modelo}</Text>
        </Box>
      ))}
    </Box>,
    ...lista.map((p, i) => {
      const clave = `gasto-${p.nombre}`
      const modelos = enOrden(p.calculo.porModelo)
      const total = modelos.reduce((n, x) => n + x.peso, 0)
      const reparto = modelos.map(x => `${x.modelo} ${parteDe((x.peso / total) * 100)}`)
      const suya = todo === 0 ? 0 : (p.calculo.peso / todo) * 100
      const parte = parteDe(suya)
      const alt = `${p.nombre}: ${parte} del gasto${reparto.length > 0 ? `; ${reparto.join(', ')}` : ''}`
      const partes = modelos.map(x => ({ pct: (x.peso / todo) * 100, color: colorDe(x.modelo) }))
      const dibujada = dibujoAncho(
        l,
        barra(partes, { alto: 14, ancho: anchoDe(l), retraso: Math.min(TOPE_BARRA, i * PASO_BARRA) }),
        alt,
      )

      return (
        <Box flexDirection="column" gap="sm">
          <Button key={clave} plain label={alt} onPress={() => a.ir({ en: 'gasto', rango, abierto: abierto === p.nombre ? null : p.nombre })}>
            <Box
              key={`${clave}-caja`}
              flexDirection="column"
              width="100%"
              gap="xs"
              paddingX="md"
              paddingY="sm"
              borderStyle="round"
              borderColor={BORDE}
              hover={{ backgroundColor: VELO_ENCIMA, borderColor: ACENTO }}
            >
              <Box justifyContent="space-between" gap="sm">
                <Text weight="semibold">{p.nombre}</Text>
                <Text>{parte}</Text>
              </Box>
              {dibujada ?? (
                <Text size="footnote" dimColor>
                  {reparto.join(' · ')}
                </Text>
              )}
            </Box>
          </Button>
          {abierto === p.nombre && detalleDe(l, p)}
        </Box>
      )
    }),
  )
}

/** Los renglones de tareas.jsonl que no se pudieron leer. */
export const noEntiendo = (rotos: readonly number[]): string =>
  `No entiendo ${rotos.length === 1 ? 'el renglón' : 'los renglones'} ${rotos.slice(0, 8).join(', ')}${rotos.length > 8 ? ' y otros' : ''} de tareas.jsonl.`

/** Sin tareas que contar: porque no hay ninguna, o porque lo anotado no se entiende. */
const sinTareas = (l: Lienzo, m: Modelo, detalle: string): RenderElement => {
  const rotos = m.datos?.rotos ?? []

  return rotos.length > 0
    ? vacio(l, 'No pude leer lo que está anotado', `${noEntiendo(rotos)} Está en metricas, en tu base. Pídele a Claude que lo revise.`)
    : vacio(l, 'Todavía no hay tareas anotadas', detalle)
}

export const gasto = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box, Button, Text } = l.ui
  const rango = m.pantalla.en === 'gasto' ? m.pantalla.rango : 'dias30'
  const abierto = m.pantalla.en === 'gasto' ? m.pantalla.abierto : null
  const g = m.datos?.gasto?.[rango]
  const rotos = m.datos?.rotos ?? []
  const anotado = (m.datos?.gasto?.todo.calculo.tareas ?? 0) > 0
  const pendientes = porValorar(m).length
  const contestados = sinContarle(m).length
  const quedan = pendientes === 1 ? 'Falta 1 proyecto.' : `Faltan ${pendientes} proyectos.`
  const invita =
    contestados === 0
      ? `¿Valió la pena? ${quedan}`
      : `Contestaste ${cuenta(contestados, 'proyecto', 'proyectos')} y falta mandarlo.${pendientes > 0 ? ` ${quedan}` : ''}`

  return (
    <Box flexDirection="column" gap="lg">
      {cabecera(l, { volver: 'Inicio', alVolver: () => a.ir({ en: 'inicio' }), titulo: 'Gasto' })}
      {plan(l, m)}
      {(pendientes > 0 || contestados > 0) &&
        tarjeta(
          l,
          'neutro',
          <Box justifyContent="space-between" alignItems="center" gap="sm" flexWrap="wrap">
            <Box flexShrink={1}>
              <Text>{invita}</Text>
            </Box>
            <Button key="ir-valorar" label={contestados > 0 ? 'Ver y mandar' : 'Valorar'} onPress={() => a.ir({ en: 'valorar' })} />
          </Box>,
        )}
      {anotado && fichas(l, 'rango', RANGOS, rango, valor => a.ir({ en: 'gasto', rango: valor, abierto: null }))}
      {m.datos === null ? (
        <Text dimColor>Leyendo…</Text>
      ) : m.datos.gasto === null ? (
        vacio(l, 'No pude leer lo que gastaron los agentes', 'Se anota en metricas\\tareas.jsonl, en tu base. Pídele a Claude que lo revise.')
      ) : !anotado ? (
        sinTareas(l, m, 'Cuando Claude le pase una tarea a un agente, aquí verás cuánto gastó, con qué modelo y si salió bien.')
      ) : g === undefined || g.calculo.tareas === 0 ? (
        vacio(l, 'Sin tareas en estos días', 'Prueba con todo lo anotado.', {
          clave: 'ver-todo',
          etiqueta: 'Ver todo',
          alPulsar: () => a.ir({ en: 'gasto', rango: 'todo', abierto: null }),
        })
      ) : (
        <Box flexDirection="column" gap="lg">
          <Box gap="lg" flexWrap="wrap">
            {cifra(l, abreviar(g.calculo.tokens), `tokens en ${cuenta(g.calculo.agentes, 'agente', 'agentes')}`)}
            {g.calculo.pctPrimera !== null && cifra(l, pct(g.calculo.pctPrimera), 'salió bien a la primera')}
            {g.calculo.modeloCaro !== null &&
              cifra(l, pct(g.calculo.pctModeloCaro), `del gasto fue de ${g.calculo.modeloCaro}, el más caro que se usó`)}
          </Box>
          {porProyecto(l, a, rango, abierto, g.proyectos)}
          {g.causas.length > 0 &&
            seccion(
              l,
              'Qué salió mal',
              ...g.causas.slice(0, 4).map(c => (
                <Box justifyContent="space-between" gap="sm">
                  <Box flexShrink={1}>
                    <Text>{causaDicha(c.causa)}</Text>
                  </Box>
                  <Box flexShrink={0}>
                    <Text>{cuenta(c.tareas, 'tarea', 'tareas')}</Text>
                  </Box>
                </Box>
              )),
            )}
        </Box>
      )}
      {g !== undefined && g.calculo.tareas > 0 && (
        <Text size="footnote" dimColor>
          Cada modelo pesa según lo que cuesta. Sirve para comparar, no es dinero.
        </Text>
      )}
      {anotado && rotos.length > 0 && (
        <Text size="footnote" dimColor>
          {`${noEntiendo(rotos)} Su gasto no está contado aquí.`}
        </Text>
      )}
    </Box>
  )
}

/** Desde aquí un proyecto y sus respuestas caben en un renglón: se contesta de arriba a abajo sin mover la mano. */
export const EN_RENGLON = 72

export const valorar = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box, Text } = l.ui
  const lista = (m.datos?.gasto?.todo.proyectos ?? []).filter(p => p.porValorar > 0)
  const ancho = l.columnas >= EN_RENGLON

  return (
    <Box flexDirection="column" gap="lg">
      {cabecera(l, {
        volver: 'Gasto',
        alVolver: () => a.ir({ en: 'gasto', rango: 'dias30', abierto: null }),
        titulo: '¿Valió la pena?',
        detalle: `Una respuesta por proyecto. Con eso sé qué repetir.${lista.length === 0 ? '' : ' Cuenta todo lo anotado, no solo 30 días.'}`,
      })}
      {lista.map(p => (
        <Box flexDirection={ancho ? 'row' : 'column'} justifyContent="space-between" alignItems={ancho ? 'center' : undefined} gap="sm">
          <Box flexDirection="column" gap="xs" flexShrink={1}>
            <Text weight="semibold">{p.nombre}</Text>
            <Text size="footnote" dimColor>
              {`${cuenta(p.calculo.tareas, 'tarea', 'tareas')}${p.porValorar < p.calculo.tareas ? ` (${p.porValorar} sin valorar)` : ''} · ${abreviar(p.calculo.tokens)} tokens · ${primera(p.calculo)}`}
            </Text>
          </Box>
          {nombreValido(p.nombre) ? (
            fichas<BtValor | ''>(
              l,
              `valor-${p.nombre}`,
              VALORES,
              valoracionDe(m, p)?.valor ?? '',
              valor => (valor === '' ? Promise.resolve() : a.valorar(p.nombre, valor)),
              true,
            )
          ) : (
            <Text size="footnote">Su nombre lleva espacios o signos que no puedo citar. Dímelo tú en el mensaje.</Text>
          )}
        </Box>
      ))}
      {(m.envioValores !== 'nada' || sinContarle(m).length > 0) &&
        recado(l, {
          envio: m.envioValores,
          dicho: m.nota,
          clave: 'mandar-valores',
          claveOtra: 'valores-otra-vez',
          alPreparar: todas => a.mandarValores(todas),
        })}
      {lista.length === 0 &&
        ((m.datos?.gasto?.todo.calculo.tareas ?? 0) > 0
          ? vacio(l, 'Todo valorado', 'Cuando haya tareas nuevas te pregunto otra vez.')
          : sinTareas(l, m, 'Cuando las haya, aquí dices si valió la pena lo que gastaron.'))}
    </Box>
  )
}
