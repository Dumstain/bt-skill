// Llave y candado: los dos seguros para que nadie cambie las reglas sin el piloto, y los cambios que esperan su permiso.
import type { RenderElement } from 'claude-code'

import type { BtCuracion } from '../../types'
import type { Acciones, Lienzo, Modelo } from '../contrato.js'
import { cuenta } from '../formatos.js'
import { aro } from '../graficas.js'
import { OBJETOS } from '../iconos.js'
import type { NombreMarca } from '../iconos.js'
import { horaLocal } from '../logica.js'
import { cabecera, dibujo, estado, marca, respuesta, seccion, tarjeta } from '../piezas.js'
import { porAplicar, porQueNoCorre } from '../voz.js'
import { lugar } from './buzon.js'

/** Lo que dura la llave abierta, para dibujar el aro. */
const LLAVE_MS = 900000
/** Cuántos archivos de una carpeta se nombran; de los demás se dice cuántos son. */
const NOMBRADOS = 20
/** Donde se anota cada curación: cambian siempre, sin que ninguna propuesta los nombre. */
const BITACORA: ReadonlySet<string> = new Set(['cambios.md', 'crecimiento.md'])
const ABIERTO = 'El candado está abierto'
/** Lo que el script puede decir además de «CANDADO PUESTO», en palabras. */
const EN_PALABRAS: readonly (readonly [string, string])[] = [
  ['CANDADO ABIERTO', ABIERTO],
  ['ESTADO MIXTO', 'Hay archivos sin candado'],
]

/** Lo que dice el script de la copia instalada de la skill, comparada con la de la base, en palabras. */
const SKILL: readonly (readonly [string, NombreMarca | null, string])[] = [
  ['Skill instalado: igual', null, 'La skill con la que Claude usa tu base está al día.'],
  [
    'Skill instalado: DISTINTO',
    'alerta',
    'La skill con la que Claude usa tu base no es igual a la que guarda tu base. Si no la cambiaste tú, pídele a Claude que te enseñe la diferencia.',
  ],
  ['Skill instalado: no instalado', 'alerta', 'Falta instalar la skill con la que Claude usa tu base. Pídeselo a Claude.'],
]

const lineaSkill = (lineas: readonly string[]): string => lineas.find(x => x.startsWith('Skill instalado:')) ?? ''

export const leerVeredicto = (lineas: readonly string[]): { puesto: boolean; veredicto: string; skill: string } | null => {
  for (const linea of lineas) {
    const hallado = /^\s*VEREDICTO:(.*)$/i.exec(linea)
    if (hallado === null) continue
    const resto = (hallado[1] ?? '').trim()
    const veredicto = EN_PALABRAS.find(([dicho]) => resto.startsWith(dicho))?.[1] ?? resto

    return { puesto: resto.startsWith('CANDADO PUESTO'), veredicto, skill: lineaSkill(lineas) }
  }

  return null
}

/** Qué deja pasar la llave: abierta, depende de si el otro seguro sigue puesto. La misma frase aquí y en el inicio. */
export const loQueDeja = (m: Modelo): string => {
  if (m.hasta === null) return 'Si un agente quiere escribir en tus reglas o en este panel, lo detengo.'
  const v = leerVeredicto(m.candadoLineas)
  if (v === null) return 'Claude puede cambiar este panel. Falta comprobar si el candado de Windows guarda tus reglas.'

  return v.puesto
    ? 'Claude puede cambiar este panel. Tus reglas siguen bajo el candado de Windows.'
    : 'Claude puede cambiar este panel y tus reglas.'
}

const llave = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box, Button, Text } = l.ui
  const hasta = m.hasta

  return tarjeta(
    l,
    hasta === null ? 'neutro' : 'llave',
    <Box gap="lg" alignItems="center">
      <Box flexShrink={0}>
        {hasta === null
          ? dibujo(l, OBJETOS.candado, 'Candado', 64)
          : dibujo(l, aro(hasta, m.ahora, LLAVE_MS), 'Tiempo que le queda a la llave', 64)}
      </Box>
      <Box flexDirection="column" gap="sm" flexShrink={1}>
        <Text size="heading">{hasta === null ? 'Llave cerrada' : `Llave abierta hasta las ${horaLocal(hasta)}`}</Text>
        <Text>{loQueDeja(m)}</Text>
        <Box>
          {hasta === null ? (
            <Button key="abrir-llave" label="Abrir 15 minutos" onPress={() => a.abrirLlave()} />
          ) : (
            <Button key="cerrar-llave" variant="primary" label="Cerrar la llave" onPress={() => a.cerrarLlave()} />
          )}
        </Box>
        {hasta === null && <Text size="footnote">Ábrela cuando quieras que Claude cambie eso. Es un recordatorio: no detiene lo que corre en la terminal.</Text>}
      </Box>
    </Box>,
  )
}

/** Los archivos de una carpeta, con lo que le pasaría a cada uno y si sale de algo que el piloto aprobó. */
const archivos = (l: Lienzo, m: Modelo, c: BtCuracion): RenderElement => {
  const { Box, Text } = l.ui
  const primeros = c.archivos.slice(0, NOMBRADOS)
  const aprobados = m.esperados.map(ruta => ruta.toLowerCase())
  // Una skill se aprueba entera: lo que anuncia es su carpeta, que termina en «\».
  const loAprobo = (ruta: string) => aprobados.some(x => x === ruta || (x.endsWith('\\') && ruta.startsWith(x)))
  // Sin aprobaciones mandadas no se sabe cuáles tocan: eso ya se dice una vez, para toda la carpeta.
  const deMas = (ruta: string) => m.aprobadas > 0 && !loAprobo(ruta.toLowerCase()) && !BITACORA.has(ruta.toLowerCase())

  return (
    <Box flexDirection="column" gap="xs">
      {primeros.map(f => (
        <Box justifyContent="space-between" gap="sm">
          <Box flexShrink={1}>
            <Text size="footnote">{lugar(f.ruta)}</Text>
          </Box>
          <Box flexShrink={0}>
            <Text size="footnote" dimColor>
              {f.aplicado ? 'ya está' : `${f.nuevo ? 'nuevo' : 'cambia'}${deMas(f.ruta) ? ', no lo esperaba' : ''}`}
            </Text>
          </Box>
        </Box>
      ))}
      {c.total > primeros.length && <Text size="footnote" dimColor>{`y ${c.total - primeros.length} más`}</Text>}
    </Box>
  )
}

/** Una carpeta de cambios preparados. `principal`: su botón es lo siguiente que toca. */
const carpeta = (l: Lienzo, m: Modelo, a: Acciones, c: BtCuracion, principal: boolean): RenderElement => {
  const { Box, Button, Text } = l.ui
  if (!c.valido) return estado(l, 'alerta', `${c.nombre}: no se llama como una fecha, así que no la uso`)
  if (c.total === 0) return estado(l, 'dato', `${c.nombre}: está vacía`)
  if (c.faltan === 0) {
    const pedida = m.cierresPedidos.includes(c.nombre)

    return (
      <Box gap="sm" alignItems="center" flexWrap="wrap">
        <Text weight="medium">{c.nombre}</Text>
        {estado(l, 'bien', 'Ya está en tu base')}
        {pedida && <Text size="footnote">Ya me lo pediste: me toca ordenar el buzón.</Text>}
        <Button
          key={`cerrar-${c.nombre}`}
          variant={pedida ? 'secondary' : undefined}
          label={pedida ? 'Pedirlo otra vez' : 'Pedir que ordene el buzón'}
          onPress={() => a.cerrarCuracion(c.nombre)}
        />
      </Box>
    )
  }
  const seOfrece = !c.ilegible && !c.superada
  const corre = m.datos?.candado === 'bueno'

  return tarjeta(
    l,
    seOfrece ? 'neutro' : 'alerta',
    <Box justifyContent="space-between" gap="sm">
      <Text weight="semibold">{c.nombre}</Text>
      <Text size="footnote" dimColor>
        {c.faltan < c.total ? `faltan ${c.faltan} de ${c.total}` : cuenta(c.total, 'archivo', 'archivos')}
      </Text>
    </Box>,
    archivos(l, m, c),
    c.superada ? (
      <Text>Esta ya quedó vieja: alguno de sus archivos cambió después, o viene en otra más nueva. Aplicarla regresaría lo de antes. Pídeme que la revise.</Text>
    ) : (
      c.ilegible && <Text>Alguno no se puede ver completo, así que no lo ofrezco. No lo apliques: pídeme que lo revise.</Text>
    ),
    seOfrece && m.aprobadas === 0 && (
      <Text size="footnote">No veo que hayas mandado aprobaciones desde este panel. Si no reconoces estos cambios, no los apliques.</Text>
    ),
    seOfrece && corre && (
      <Box gap="xs" flexWrap="wrap">
        <Button
          key={`aplicar-${c.nombre}`}
          variant={principal ? 'primary' : 'secondary'}
          label="Aplicar"
          onPress={() => a.aplicarCarpeta(c.nombre)}
        />
        <Button key={`copiar-${c.nombre}`} label="Copiar el comando" onPress={() => a.copiarComando('Aplicar', c.nombre)} />
      </Box>
    ),
  )
}

const preparados = (l: Lienzo, m: Modelo, a: Acciones): RenderElement | null => {
  const { Box, Button, Text } = l.ui
  const carpetas = m.datos?.curacion ?? []
  if (carpetas.length === 0) return null
  // Un solo botón principal: con la llave abierta ya lo es «Cerrar la llave». Y sin aprobaciones suyas, aplicar no es lo que toca.
  const primera = m.hasta === null && m.aprobadas > 0 ? porAplicar(m).find(c => !c.ilegible) : undefined
  const noCorre = porQueNoCorre(m.datos?.candado ?? 'falta')

  return seccion(
    l,
    'Cambios preparados',
    porAplicar(m).length > 0 && (
      <Box gap="sm" alignItems="center" flexWrap="wrap">
        <Box flexShrink={1}>
          <Text size="footnote">
            {noCorre === null
              ? `Los escribió un agente. ${m.aprobadas > 0 ? 'Compáralos con lo que aprobaste: ' : ''}Windows te pide permiso y te enseña cada diferencia antes de copiar. No hace falta abrir la llave.`
              : 'Los escribió un agente. Todavía no se pueden aplicar.'}
          </Text>
        </Box>
        {m.aprobadas > 0 && <Button key="ver-decisiones" label="Ver mis decisiones" onPress={() => a.ir({ en: 'resumen' })} />}
      </Box>
    ),
    noCorre !== null && porAplicar(m).length > 0 && estado(l, 'alerta', noCorre),
    ...carpetas.map(c => carpeta(l, m, a, c, c === primera)),
  )
}

const candadoDeWindows = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box, Button, Text } = l.ui
  const v = leerVeredicto(m.candadoLineas)
  const [, marcaSkill = null, skill = ''] = SKILL.find(([dicho]) => lineaSkill(m.candadoLineas).startsWith(dicho)) ?? []
  const noCorre = porQueNoCorre(m.datos?.candado ?? 'falta')

  return seccion(
    l,
    'El candado de Windows',
    <Text size="footnote" dimColor>
      La barrera de verdad, y es opcional: con él puesto, nada cambia tus reglas sin permiso de administrador.
    </Text>,
    m.candadoLineas.length === 0 && <Text size="footnote">Comprobando…</Text>,
    v !== null && v.puesto && estado(l, 'bien', 'Candado puesto'),
    // Abierto es como nace: no es una alarma. A medias, sí.
    v !== null && !v.puesto && estado(l, v.veredicto === ABIERTO ? 'dato' : 'alerta', v.veredicto),
    v === null && noCorre === null && m.candadoLineas.length > 0 && estado(l, 'alerta', 'No pude comprobarlo'),
    // Con cambios por aplicar ya se dijo arriba, junto a ellos.
    noCorre !== null && porAplicar(m).length === 0 && estado(l, 'alerta', noCorre),
    skill !== '' && (marcaSkill === null ? <Text size="footnote">{skill}</Text> : estado(l, marcaSkill, skill)),
    <Box gap="xs" flexWrap="wrap">
      {v !== null && !v.puesto && noCorre === null && (
        <Button
          key="copiar-cerrar"
          label="Copiar el comando para cerrarlo"
          onPress={() => a.copiarComando('Cerrar')}
        />
      )}
      <Button key="comprobar" label="Comprobar otra vez" onPress={() => a.comprobarCandado()} />
      {v !== null && v.puesto && noCorre === null && (
        <Button key="copiar-abrir" label="Copiar el comando para abrirlo" onPress={() => a.copiarComando('Abrir')} />
      )}
      {v !== null && v.puesto && noCorre === null && (
        <Text size="footnote" dimColor>
          Casi nunca hace falta: para aplicar cambios no tienes que abrirlo.
        </Text>
      )}
    </Box>,
  )
}

/** Lo que se detuvo. Va arriba y empieza por lo que importa: no pasó nada y no hay nada que hacer. */
const detenido = (l: Lienzo, m: Modelo): RenderElement | null => {
  const { Box, Text } = l.ui
  if (m.bloqueos.length === 0) return null
  const ultimos = [...m.bloqueos].sort((x, y) => y.en - x.en).slice(0, 10)

  return tarjeta(
    l,
    'neutro',
    <Text weight="semibold">{`Detuve ${cuenta(m.bloqueos.length, 'escritura', 'escrituras')} en esta sesión`}</Text>,
    <Text>No se cambió nada y no tienes que hacer nada.</Text>,
    ...ultimos.map(b => (
      <Box flexDirection="column" gap="xs">
        <Box gap="sm" alignItems="center">
          {marca(l, 'alerta', 'Detenido', 16)}
          <Box flexGrow={1} flexShrink={1}>
            <Text size="footnote" mono>
              {b.ruta}
            </Text>
          </Box>
          <Box flexShrink={0}>
            <Text size="footnote" dimColor>
              {horaLocal(b.en)}
            </Text>
          </Box>
        </Box>
        {b.dudosa && <Text size="footnote">No pude comprobar la ruta, así que no pasó.</Text>}
      </Box>
    )),
  )
}

export const candado = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box } = l.ui
  const cambios = preparados(l, m, a)
  const seguro = llave(l, m, a)
  // Con cambios por aplicar y la llave cerrada, lo que toca son ellos: la llave no hace falta.
  const primeroCambios = m.hasta === null && porAplicar(m).length > 0

  return (
    <Box flexDirection="column" gap="lg">
      {cabecera(l, {
        volver: 'Inicio',
        alVolver: () => a.ir({ en: 'inicio' }),
        titulo: 'Llave y candado',
        detalle: 'Dos seguros para que nadie cambie tus reglas sin ti.',
      })}
      {detenido(l, m)}
      {!primeroCambios && seguro}
      {cambios}
      {respuesta(l, m.nota)}
      {primeroCambios && seguro}
      {candadoDeWindows(l, m, a)}
    </Box>
  )
}
