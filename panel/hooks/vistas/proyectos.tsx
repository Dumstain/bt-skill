// Los proyectos, por cómo van. Se pulsa uno para ver su siguiente paso y retomarlo.
import type { RenderElement } from 'claude-code'

import type { BtProyecto } from '../../types'
import type { Acciones, Lienzo, Modelo } from '../contrato.js'
import { cuenta, haceCuanto } from '../formatos.js'
import type { NombreMarca } from '../iconos.js'
import { abreviar } from '../logica.js'
import { nombreValido } from '../texto.js'
import { nombreDe } from '../voz.js'
import { cabecera, conMarcas, fila, marca, respuesta, seccion, tarjeta, vacio } from '../piezas.js'

type Grupo = BtProyecto['grupo']
/** Lo que ocupa el sitio del proyecto abierto cuando lo abierto es la lista de experimentos. Ningún proyecto se llama así. */
const PROBANDO = '*'

/** En el orden en que salen. `resumen` es cómo se cuentan en la cabecera; los terminados no se cuentan. */
const GRUPOS: readonly { grupo: Grupo; titulo: string; marca: NombreMarca; resumen: string | null }[] = [
  { grupo: 'activo', titulo: 'En marcha', marca: 'marcha', resumen: 'en marcha' },
  { grupo: 'esperando', titulo: 'Esperando a alguien', marca: 'espera', resumen: 'esperando' },
  { grupo: 'pausa', titulo: 'En pausa', marca: 'pausa', resumen: 'en pausa' },
  { grupo: 'terminado', titulo: 'Terminados', marca: 'bien', resumen: null },
]

/** Lo que se ve al abrir un proyecto: el siguiente paso completo y el botón para retomarlo. */
const detalleDe = (l: Lienzo, m: Modelo, a: Acciones, p: BtProyecto): RenderElement => {
  const { Box, Button, Text } = l.ui
  const gasto = m.datos?.gasto?.todo.proyectos.find(g => g.nombre === p.nombre)

  return tarjeta(
    l,
    'neutro',
    <Box flexDirection="column" gap="xs">
      <Text weight="semibold">Siguiente paso</Text>
      <Text>{p.siguiente}</Text>
    </Box>,
    <Box flexDirection="column" gap="xs">
      <Text size="footnote" dimColor>
        {p.tipo}
      </Text>
      <Text size="footnote" dimColor mono>
        {p.carpeta}
      </Text>
      {gasto !== undefined && (
        <Text size="footnote" dimColor>
          {`${abreviar(gasto.calculo.tokens)} tokens en ${cuenta(gasto.calculo.tareas, 'tarea', 'tareas')}`}
        </Text>
      )}
    </Box>,
    nombreValido(p.nombre) ? (
      <Box flexDirection="column" gap="xs" alignItems="flex-start">
        <Button key={`retomar-${p.nombre}`} variant="primary" label="Retomar" onPress={() => a.retomar(p.nombre)} />
        <Text size="footnote" dimColor>
          Te dejo el mensaje listo y tú lo mandas.
        </Text>
      </Box>
    ) : (
      <Text size="footnote">Su nombre lleva espacios o signos que no puedo citar. Para retomarlo, pídemelo tú en el mensaje.</Text>
    ),
    respuesta(l, m.nota),
  )
}

export const proyectos = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box, Text } = l.ui
  const abierto = m.pantalla.en === 'proyectos' ? m.pantalla.abierto : null
  const registro = m.datos?.registro ?? []
  // Las que trae la base al crearla nacen sin datos: mientras ninguna los tenga, no se está probando nada.
  const ideas = m.datos?.experimentos ?? []
  const experimentos = ideas.every(e => /^sin datos/i.test(e.estado)) ? [] : ideas
  const grupos = GRUPOS.map(g => ({
    ...g,
    lista: registro.filter(p => p.grupo === g.grupo).sort((x, y) => y.actualizado.localeCompare(x.actualizado)),
  })).filter(g => g.lista.length > 0)

  return (
    <Box flexDirection="column" gap="lg">
      {cabecera(l, {
        volver: 'Inicio',
        alVolver: () => a.ir({ en: 'inicio' }),
        titulo: 'Proyectos',
        detalle: grupos.flatMap(g => (g.resumen === null ? [] : [`${g.lista.length} ${g.resumen}`])).join(' · '),
      })}
      {grupos.map(g =>
        seccion(
          l,
          g.titulo,
          ...g.lista.map(p => (
            <Box flexDirection="column" gap="sm">
              {fila(l, {
                clave: `proyecto-${p.nombre}`,
                dibujo: marca(l, g.marca, g.titulo),
                titulo: p.nombre,
                detalle: [haceCuanto(p.actualizado, m.ahora), p.siguiente].filter(t => t !== '').join(' · '),
                lineas: 1,
                abierta: abierto === p.nombre,
                alPulsar: () => a.ir({ en: 'proyectos', abierto: abierto === p.nombre ? null : p.nombre }),
              })}
              {abierto === p.nombre && detalleDe(l, m, a, p)}
            </Box>
          )),
        ),
      )}
      {registro.length === 0 &&
        (m.datos === null ? <Text dimColor>Leyendo…</Text> : vacio(l, 'Todavía no hay proyectos', `Al empezar uno, di «usa ${nombreDe(m)}»: Claude lo anota aquí, y otro día lo retomas donde quedó.`, {
          clave: 'empezar',
          etiqueta: 'Empezar un proyecto',
          alPulsar: () => a.empezar(),
        }))}
      {registro.length === 0 && respuesta(l, m.nota)}
      {experimentos.length > 0 && (
        <Box flexDirection="column" gap="md">
          {fila(l, {
            clave: 'experimentos',
            titulo: 'Lo que estoy probando',
            detalle: `${cuenta(experimentos.length, 'idea', 'ideas')} para gastar menos o trabajar mejor. Todavía no son reglas.`,
            abierta: abierto === PROBANDO,
            alPulsar: () => a.ir({ en: 'proyectos', abierto: abierto === PROBANDO ? null : PROBANDO }),
          })}
          {abierto === PROBANDO &&
            experimentos.map(e => (
              <Box flexDirection="column" gap="xs" paddingX="md">
                <Text weight="semibold">{conMarcas(l, e.hipotesis)}</Text>
                <Text size="footnote" dimColor>
                  {conMarcas(l, `Se decide cuando: ${e.decide}`)}
                </Text>
                <Text size="footnote" dimColor>
                  {conMarcas(l, e.estado)}
                </Text>
              </Box>
            ))}
        </Box>
      )}
    </Box>
  )
}
