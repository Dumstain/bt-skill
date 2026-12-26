// El inicio: el ojo, una frase, una acción; y cuatro puertas. Como un menú en calma: nada compite con lo siguiente.
import type { RenderElement } from 'claude-code'

import { porCalificar } from '../biblioteca.js'
import type { Acciones, Lienzo, Modelo } from '../contrato.js'
import { emblema } from '../emblema.js'
import { cuenta } from '../formatos.js'
import { OBJETOS } from '../iconos.js'
import { abreviar, horaLocal, pct } from '../logica.js'
import { dibujo, fila, pasos, rejilla, respuesta } from '../piezas.js'
import { TIENDA } from '../mensajes.js'
import { avance, esNueva, nombreDe, principal, sinLeerDelBuzon } from '../voz.js'
import { loQueDeja } from './candado.js'

const ANGOSTO = 40
/** Desde aquí las cuatro puertas caben en una fila. */
const ANCHO = 84

/** El ojo a la izquierda y lo que dice a la derecha: el panel habla, y mira hacia la acción. */
const saludo = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box, Button, Text } = l.ui
  const s = principal(m)
  const angosto = l.columnas < ANGOSTO

  return (
    <Box flexDirection={angosto ? 'column' : 'row'} gap="lg" alignItems={angosto ? 'flex-start' : 'center'}>
      <Box flexShrink={0}>
        {dibujo(l, emblema(m.ojo.forma, m.ojo.color), `${nombreDe(m)}: ${m.ojo.nombre}`, angosto ? 104 : 132) ?? (
          <Text weight="bold" color={m.ojo.color}>{`${m.ojo.glifo} ${nombreDe(m)}`}</Text>
        )}
      </Box>
      <Box flexDirection="column" gap="sm" flexShrink={1}>
        <Text size="footnote" dimColor>{`${nombreDe(m)} · ${m.ojo.nombre}`}</Text>
        <Text size="heading">{s.frase}</Text>
        {m.sitio !== 'no-es-windows' && (
          <Box>
            <Button key="siguiente" variant="primary" autoFocus label={s.accion.etiqueta} onPress={() => s.accion.hacer(a)} />
          </Box>
        )}
      </Box>
    </Box>
  )
}

/** Qué va a pasar con una base recién creada. */
const primerosPasos = (nombre: string) => [
  { titulo: 'Trabaja como siempre', detalle: `Al empezar un proyecto, di «usa ${nombre}».` },
  { titulo: 'Los agentes proponen', detalle: 'Lo que aprenden y lo que les corriges llega al Buzón.' },
  { titulo: 'Tú decides', detalle: 'Aquí lees cada propuesta. Solo entra a tu base lo que apruebes.' },
]

export const inicio = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box, Button, Link, Text } = l.ui
  if (m.sitio !== 'lista') {
    return (
      <Box flexDirection="column" gap="lg">
        {saludo(l, m, a)}
        {respuesta(l, m.nota)}
        {(m.sitio === 'sin-skill' || m.sitio === 'sin-base') && (
          <Text dimColor>BT es una carpeta tuya donde tus agentes van dejando lo que aprenden en cada proyecto. Tú decides qué se queda.</Text>
        )}
        {m.sitio === 'sin-skill' && <Link href={TIENDA}>{TIENDA}</Link>}
        {m.sitio !== 'no-es-windows' && (
          <Box>
            <Button key="actualizar" label="Volver a buscar" onPress={() => a.actualizar()} />
          </Box>
        )}
      </Box>
    )
  }
  const d = m.datos
  const v = avance(m)
  const proyectos = d?.registro ?? []
  const enMarcha = proyectos.filter(p => p.grupo === 'activo').length
  const mes = d?.gasto?.dias30.calculo.tokens ?? 0
  const anotado = (d?.gasto?.todo.calculo.tareas ?? 0) > 0
  const semana = m.uso?.semana ?? null
  const skills = d?.biblioteca.length ?? 0
  const calificar = porCalificar(d)
  const puertas = [
    {
      clave: 'ir-buzon',
      objeto: 'buzon' as const,
      nombre: 'Buzón',
      dato: v.faltan > 0 ? `${v.faltan} por revisar` : v.total > 0 ? 'Todo decidido' : d === null ? 'Sin leer' : sinLeerDelBuzon(m).length > 0 ? 'No pude leer todo' : 'Sin propuestas',
      alPulsar: () => a.ir({ en: 'buzon', abierto: null }),
    },
    {
      clave: 'ir-biblioteca',
      objeto: 'biblioteca' as const,
      nombre: 'Biblioteca',
      dato: calificar > 0 ? `${calificar} por calificar` : skills > 0 ? cuenta(skills, 'skill', 'skills') : 'Buscar',
      // Buscar nada: se entra por las skills, no por lo último que buscó.
      alPulsar: () => a.buscar(''),
    },
    {
      clave: 'ir-proyectos',
      objeto: 'proyectos' as const,
      nombre: 'Proyectos',
      dato: d === null ? 'Sin leer' : enMarcha > 0 ? `${enMarcha} en marcha` : proyectos.length > 0 ? 'Ninguno en marcha' : 'Ninguno todavía',
      alPulsar: () => a.ir({ en: 'proyectos', abierto: null }),
    },
    {
      clave: 'ir-gasto',
      objeto: 'gasto' as const,
      nombre: 'Gasto',
      dato: semana !== null ? `${pct(semana)} de tu semana` : !anotado ? ((d?.rotos.length ?? 0) > 0 ? 'No pude leerlo' : 'Nada anotado') : mes > 0 ? `${abreviar(mes)} en 30 días` : 'Nada en 30 días',
      alPulsar: () => a.ir({ en: 'gasto', rango: 'dias30', abierto: null }),
    },
  ]

  return (
    <Box flexDirection="column" gap="lg">
      {saludo(l, m, a)}
      {respuesta(l, m.nota)}
      {esNueva(m) && pasos(l, l.columnas >= ANCHO, primerosPasos(nombreDe(m)))}
      {rejilla(l, l.columnas >= ANCHO ? 4 : 2, puertas)}
      {fila(l, {
        clave: 'ir-candado',
        dibujo: dibujo(l, OBJETOS[m.hasta === null ? 'candado' : 'llave'], m.hasta === null ? 'Candado' : 'Llave', 32),
        titulo: m.hasta === null ? 'Llave cerrada' : `Llave abierta hasta las ${horaLocal(m.hasta)}`,
        detalle: loQueDeja(m),
        lineas: 3,
        alPulsar: () => a.ir({ en: 'candado' }),
      })}
      <Box justifyContent="space-between" alignItems="center" gap="sm">
        <Box flexShrink={1}>
          <Text size="caption" dimColor>{nombreDe(m)}</Text>
        </Box>
        <Box gap="xs" flexShrink={0}>
          <Button key="actualizar" label="Volver a leer" onPress={() => a.actualizar()} />
          <Button key="ir-ajustes" label="Ajustes" onPress={() => a.ir({ en: 'ajustes' })} />
        </Box>
      </Box>
    </Box>
  )
}
