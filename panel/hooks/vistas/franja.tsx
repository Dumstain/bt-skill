// Lo mínimo del panel: la franja sobre el mensaje y la miniatura del panel minimizado.
import type { RenderElement } from 'claude-code'

import type { Acciones, Lienzo, Modelo } from '../contrato.js'
import { emblema } from '../emblema.js'
import { dibujo } from '../piezas.js'
import { nombreDe, principal } from '../voz.js'

export const franja = (l: Lienzo, m: Modelo, a: Acciones, abrir: () => Promise<unknown>): RenderElement => {
  const { Box, Button, Text } = l.ui
  const s = principal(m)

  return (
    <Box gap="sm" alignItems="center">
      <Text color={m.ojo.color}>{m.ojo.glifo}</Text>
      <Box flexShrink={1}>
        <Text wrap="truncate-end">{s.corta}</Text>
      </Box>
      <Button
        key="franja-accion"
        label={s.accion.corta}
        onPress={async () => {
          // Cerrar la llave no necesita el panel delante.
          if (s.accion.corta !== 'Cerrar') await abrir()
          await s.accion.hacer(a)
        }}
      />
      <Button key="ocultar" role="dismiss" label="Ocultar" onPress={() => a.ponerFranja(false)} />
    </Box>
  )
}

export const miniatura = (l: Lienzo, m: Modelo): RenderElement => {
  const { Box, Text } = l.ui

  return (
    <Box gap="sm" alignItems="center">
      <Box flexShrink={0}>
        {dibujo(l, emblema(m.ojo.forma, m.ojo.color), `${nombreDe(m)}: ${m.ojo.nombre}`, 56) ?? (
          <Text weight="bold" color={m.ojo.color}>{`${m.ojo.glifo} ${nombreDe(m)}`}</Text>
        )}
      </Box>
      <Box flexShrink={1}>
        <Text maxLines={2}>{principal(m).corta}</Text>
      </Box>
    </Box>
  )
}
