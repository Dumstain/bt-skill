// Ajustes: lo poco que se puede cambiar del panel, los atajos y lo que no se pudo leer.
import type { RenderElement, RenderNode } from 'claude-code'

import type { Acciones, Lienzo, Modelo } from '../contrato.js'
import { cuenta } from '../formatos.js'
import { cabecera, seccion, tarjeta } from '../piezas.js'
import { nombreDe } from '../voz.js'
import { noEntiendo } from './gasto.js'

const ATAJOS: readonly (readonly [string, string])[] = [
  ['/panel', 'Abre el panel.'],
  ['/panel buzón', 'Abre el buzón.'],
  ['/panel biblioteca', 'Abre tus skills y el buscador.'],
  ['/panel proyectos', 'Abre los proyectos.'],
  ['/panel gasto', 'Abre el gasto.'],
  ['/panel llave', 'Abre la llave y el candado.'],
  ['/panel contraseñas', 'Busca esa palabra en tu base.'],
  ['1, 2 y 3', 'Aprueban, dejan para luego o descartan.'],
  ['Z', 'Deshace lo último que decidiste.'],
]

const renglon = (l: Lienzo, titulo: string, linea: string, boton?: RenderNode): RenderElement => {
  const { Box, Text } = l.ui

  return (
    <Box justifyContent="space-between" alignItems="center" gap="sm">
      <Box flexDirection="column" flexShrink={1}>
        <Text weight="medium">{titulo}</Text>
        <Text size="footnote" dimColor>
          {linea}
        </Text>
      </Box>
      {boton !== undefined && <Box flexShrink={0}>{boton}</Box>}
    </Box>
  )
}

export const ajustes = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box, Button, Text } = l.ui
  const avisos = m.datos?.avisos ?? []
  const rotos = m.datos?.rotos ?? []
  const sinLeer = [...avisos, ...(rotos.length > 0 ? [noEntiendo(rotos)] : [])]
  const version = m.datos?.version ?? null
  const sinModelo = m.datos?.gasto?.todo.sinModelo ?? 0

  return (
    <Box flexDirection="column" gap="lg">
      {cabecera(l, { volver: 'Inicio', alVolver: () => a.ir({ en: 'inicio' }), titulo: 'Ajustes', detalle: `${nombreDe(m)} está en ${m.base?.raiz ?? ''}${version === null ? '' : `. Versión ${version} de tu base.`}` })}
      {sinLeer.length > 0 &&
        tarjeta(l, 'atento', <Text weight="semibold">No pude leer todo</Text>, ...sinLeer.map(x => <Text size="footnote">{x}</Text>))}
      <Box flexDirection="column" gap="sm">
        {renglon(
          l,
          'Aspecto del panel',
          'Colores en calma y el emblema al fondo.',
          <Button key="aspecto" label={m.aspecto ? 'Quitar' : 'Poner'} onPress={() => a.ponerAspecto(!m.aspecto)} />,
        )}
        {renglon(
          l,
          'Franja sobre el mensaje',
          'Una línea con lo que te espera.',
          <Button key="franja" label={m.franjaOculta ? 'Mostrar' : 'Ocultar'} onPress={() => a.ponerFranja(m.franjaOculta, true)} />,
        )}
        {renglon(
          l,
          'Agentes de esta sesión',
          m.sesion.agentes === 0
            ? 'Ninguno todavía. Aquí se cuentan los que Claude lance.'
            : `${cuenta(m.sesion.agentes, 'lanzado', 'lanzados')}, ${m.sesion.sin_modelo === 0 ? 'todos con su modelo fijado' : `${m.sesion.sin_modelo} sin modelo fijado`}`,
        )}
      </Box>
      {seccion(
        l,
        'Atajos',
        ...ATAJOS.map(([atajo, hace]) => (
          <Box gap="sm" flexWrap="wrap">
            <Text mono>{atajo}</Text>
            <Text size="footnote" dimColor>
              {hace}
            </Text>
          </Box>
        )),
      )}
      {sinModelo > 0 &&
        seccion(
          l,
          'Lo que no entra en las cuentas del gasto',
          <Text size="footnote" dimColor>
            {cuenta(
              sinModelo,
              'tarea no dice qué modelo usó, junta varios o usó uno que no conozco.',
              'tareas no dicen qué modelo usaron, juntan varios o usaron uno que no conozco.',
            )}
          </Text>,
        )}
    </Box>
  )
}
