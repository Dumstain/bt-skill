// Las skills: lo que ya salió excepcional una vez, listo para usarse en cualquier conversación.
import type { RenderElement } from 'claude-code'

import type { BtComo, BtUsoSkill } from '../../types'
import { DESTILAR, apartados, enElBuzon, enTitulo, idDeSkill, sabeGuardar, usosALaVista } from '../biblioteca.js'
import type { Acciones, Lienzo, Modelo } from '../contrato.js'
import { cuenta, fechaCorta, unir } from '../formatos.js'
import type { NombreObjeto } from '../iconos.js'
import { cabecera, fichas, rejilla, respuesta, seccion, vacio } from '../piezas.js'
import { EN_RENGLON } from './gasto.js'

/** Las que tienen dibujo propio. Las demás llevan el de todas, aunque se llamen como otro objeto. */
const objetoDe = (nombre: string): NombreObjeto =>
  nombre === 'video' || nombre === 'interfaz' || nombre === 'destilar' ? nombre : 'skill'

const porFila = (columnas: number): number => (columnas >= 84 ? 4 : columnas >= 60 ? 3 : 2)

const COMO: readonly { valor: BtComo; nombre: string }[] = [
  { valor: 'mejor', nombre: 'Mejor' },
  { valor: 'igual', nombre: 'Igual' },
  { valor: 'peor', nombre: 'Peor' },
]

/** Las skills como los canales de un menú, y cómo guardar otra. */
export const estante = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box, Button, Text } = l.ui
  const skills = m.datos?.biblioteca ?? []
  const buzon = enElBuzon(m.datos)

  return (
    <Box flexDirection="column" gap="lg">
      {m.datos === null ? (
        <Text dimColor>Leyendo…</Text>
      ) : skills.length === 0 && buzon > 0 ? (
        vacio(l, 'Todavía no hay skills', buzon === 1 ? 'Hay una en el Buzón. Entra cuando tú la apruebes.' : `Hay ${buzon} en el Buzón. Entran cuando tú las apruebes.`, {
          clave: 'ir-buzon',
          etiqueta: 'Ver el Buzón',
          alPulsar: () => a.ir({ en: 'buzon', abierto: null }),
        })
      ) : skills.length === 0 ? (
        vacio(l, 'Todavía no hay skills', 'Cuando apruebes la primera, la usaré en todas tus conversaciones.')
      ) : (
        rejilla(
          l,
          porFila(l.columnas),
          skills.map(s => ({
            clave: idDeSkill(s.nombre),
            objeto: objetoDe(s.nombre),
            nombre: enTitulo(s.nombre),
            dato: s.nombre === DESTILAR ? 'Enseña a guardar otras' : unir(`v${s.version}`, s.usos.length === 0 ? 'sin usar' : cuenta(s.usos.length, 'uso', 'usos')),
            alPulsar: () => a.leerArticulo(idDeSkill(s.nombre)),
          })),
        )
      )}
      {sabeGuardar(m.datos) && (
        <Box flexDirection="column" gap="xs" alignItems="flex-start">
          <Button key="guardar-como" label="Guardar cómo se hizo" onPress={() => a.guardarComo()} />
          <Text size="footnote" dimColor>
            {skills.some(s => s.nombre !== DESTILAR)
              ? 'Cuando algo de esta conversación te quede excepcional.'
              : 'Púlsalo cuando algo de una conversación te quede excepcional. De ahí sale tu primera skill, y Claude la usará en las demás.'}
          </Text>
        </Box>
      )}
      {respuesta(l, m.nota)}
    </Box>
  )
}

/** Un uso y cómo quedó. Puede cambiar de opinión pulsando otra. */
const uso = (l: Lienzo, a: Acciones, u: BtUsoSkill): RenderElement => {
  const { Box, Text } = l.ui
  const ancho = l.columnas >= EN_RENGLON

  return (
    <Box flexDirection={ancho ? 'row' : 'column'} justifyContent="space-between" alignItems={ancho ? 'center' : undefined} gap="sm">
      <Box flexDirection="column" flexShrink={1}>
        <Text weight="medium">{u.proyecto}</Text>
        <Text size="footnote" dimColor>
          {fechaCorta(u.fecha)}
        </Text>
        {u.como === null && <Text size="footnote">¿Cómo quedó, frente al original?</Text>}
      </Box>
      {fichas<BtComo | ''>(
        l,
        `como-${u.archivo}`,
        COMO,
        u.como ?? '',
        valor => (valor === '' ? Promise.resolve() : a.calificar(u.archivo, valor)),
        true,
      )}
    </Box>
  )
}

export const skill = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box, Button, Markdown, Text } = l.ui
  const nombre = m.pantalla.en === 'skill' ? m.pantalla.nombre : ''
  const s = m.datos?.biblioteca.find(x => x.nombre === nombre)
  const volver = () => a.ir({ en: 'saber' })

  if (s === undefined)
    return vacio(l, 'Esa skill ya no está', 'Vuelve a la Biblioteca y elige otra.', {
      clave: 'volver',
      etiqueta: 'Volver a la Biblioteca',
      alPulsar: volver,
    })

  const guarda = s.nombre === DESTILAR
  const usos = usosALaVista(s.usos)
  // Lo que dice Destilar es para Claude: al piloto le basta para qué es y su botón.
  const partes = !guarda && m.articulo?.id === idDeSkill(s.nombre) ? apartados(m.articulo.texto) : []

  return (
    <Box flexDirection="column" gap="lg">
      {cabecera(l, {
        volver: 'Biblioteca',
        alVolver: volver,
        titulo: enTitulo(s.nombre),
        detalle: unir(`Versión ${s.version}`, s.de.length === 0 ? '' : `de ${s.de.join(', ').replace(/, ([^,]*)$/, ' y $1')}`),
      })}
      <Text>{s.para}</Text>
      <Box flexDirection="column" gap="sm" alignItems="flex-start">
        {guarda ? (
          <Button key="guardar-como" variant="primary" label="Guardar cómo se hizo" onPress={() => a.guardarComo()} />
        ) : (
          <Button key="usar-skill" variant="primary" label="Usarla aquí" onPress={() => a.usarSkill(s.nombre)} />
        )}
        <Text size="footnote" dimColor>
          Te dejo el mensaje listo: tú lo completas y lo mandas.
        </Text>
      </Box>
      {respuesta(l, m.nota)}
      {partes.map(p => seccion(l, p.titulo === 'La vara' ? 'Cómo se sabe que quedó bien' : p.titulo, <Markdown text={p.texto} />))}
      {!guarda &&
        seccion(
          l,
          'Cómo ha salido',
          usos.length === 0 && <Text dimColor>Todavía no se usa en ninguna conversación.</Text>,
          ...usos.map(u => uso(l, a, u)),
          s.usos.length > usos.length && <Text dimColor>{`Y ${s.usos.length - usos.length} más`}</Text>,
        )}
      {sabeGuardar(m.datos) && (
        <Box>
          <Button key="mejorar-skill" label="Mejorarla con lo de aquí" onPress={() => a.mejorarSkill(s.nombre)} />
        </Box>
      )}
    </Box>
  )
}
