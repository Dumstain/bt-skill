// La biblioteca: arriba las skills; debajo, buscar en lo aprendido por el síntoma y leer el resultado completo.
import type { RenderElement } from 'claude-code'

import type { BtClase } from '../../types'
import type { Acciones, Lienzo, Modelo } from '../contrato.js'
import { cuenta, unir } from '../formatos.js'
import { OBJETOS } from '../iconos.js'
import type { NombreObjeto } from '../iconos.js'
import { cabecera, dibujo, fichas, fila, respuesta, seccion, tarjeta, vacio } from '../piezas.js'
import { buscarEn } from '../texto.js'
import { notaDe } from '../voz.js'
import { estante } from './biblioteca.js'

const CLASE: Record<BtClase, string> = {
  skill: 'Skill',
  solucion: 'Solución',
  regla: 'Regla',
  leccion: 'Lección',
  preferencia: 'Preferencia tuya',
  ficha: 'Ficha',
  encargo: 'Encargo',
}
/** El mismo objeto que lleva su grupo en el buzón: de un vistazo se sabe cuánto manda. */
const OBJETO: Record<BtClase, NombreObjeto> = {
  skill: 'skill',
  solucion: 'solucion',
  regla: 'regla',
  leccion: 'saber',
  preferencia: 'preferencia',
  ficha: 'saber',
  encargo: 'proyectos',
}
/** Con una base recién creada, todas encuentran algo en las reglas que trae. */
const EJEMPLOS = ['contraseñas', 'datos de clientes', 'contraste', 'prueba que falla a veces']
const ANGOSTO = 40

/** Lo que habla de lo buscado y todavía está en el buzón. Solo coincidencias exactas: lo que apenas se parece estorba. */
const enElBuzon = (l: Lienzo, m: Modelo, a: Acciones, consulta: string): RenderElement | null => {
  const { Box, Text } = l.ui
  const propuestas = (m.datos?.buzon ?? []).map(e => ({
    id: e.id,
    clase: 'leccion' as const,
    titulo: e.titulo,
    fuente: '',
    texto: notaDe(m, e.id)?.motivo ?? '',
  }))
  const b = buscarEn(propuestas, consulta, 3)
  if (!b.exacta) return null

  return tarjeta(
    l,
    'neutro',
    <Text weight="semibold">En tu buzón</Text>,
    <Text size="footnote">Son propuestas: todavía no son parte de tu base.</Text>,
    <Box flexDirection="column">
      {b.hallazgos.map(h => fila(l, { clave: `ver-${h.id}`, suelto: true, titulo: h.titulo, alPulsar: () => a.leerEntrada(h.id) }))}
    </Box>,
  )
}

const resultados = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box, Text } = l.ui
  const b = m.busqueda

  if (b === null)
    return seccion(
      l,
      'Prueba con',
      fichas<string>(
        l,
        'ejemplo',
        EJEMPLOS.map((nombre, i) => ({ valor: String(i), nombre })),
        '',
        i => a.buscar(EJEMPLOS[Number(i)] ?? ''),
      ),
    )

  const delBuzon = enElBuzon(l, m, a, b.consulta)

  if (b.total === 0)
    return delBuzon ?? vacio(l, 'No tengo nada con esas palabras', 'Prueba con otras palabras, o pregúntaselo a Claude.')

  return (
    <Box flexDirection="column" gap="sm">
      <Text size="footnote">
        {b.exacta ? cuenta(b.total, 'resultado', 'resultados') : 'Nada dice exactamente eso. Quizá te sirva:'}
      </Text>
      {b.hallazgos.slice(0, 20).map(hallado => {
        const objeto = dibujo(l, OBJETOS[OBJETO[hallado.clase]], CLASE[hallado.clase], 28)

        return fila(l, {
          clave: `hallazgo-${hallado.id}`,
          dibujo: objeto,
          titulo: hallado.titulo,
          detalle: unir(hallado.fuente === hallado.titulo ? '' : hallado.fuente, hallado.fragmento),
          // En angosto la palabra sobra porque ya la dice el dibujo; sin dibujo se queda.
          derecha:
            l.columnas < ANGOSTO && objeto !== null ? null : (
              <Text size="footnote" dimColor>
                {CLASE[hallado.clase]}
              </Text>
            ),
          alPulsar: () => a.leerArticulo(hallado.id),
        })
      })}
      {delBuzon}
    </Box>
  )
}

export const saber = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box, Input, Text } = l.ui
  const campo = (
    <Input
      key="consulta"
      autoFocus
      placeholder="el teclado tapa el botón"
      submitLabel="Buscar"
      value={m.busqueda?.consulta ?? ''}
      onSubmit={valor => void a.buscar(valor)}
    />
  )

  return (
    <Box flexDirection="column" gap="lg">
      {cabecera(l, {
        ...(m.busqueda === null
          ? { volver: 'Inicio', alVolver: () => a.ir({ en: 'inicio' }) }
          : { volver: 'Biblioteca', alVolver: () => a.buscar('') }),
        titulo: 'Biblioteca',
        detalle: 'Lo que ya sale muy bien, y todo lo aprendido.',
      })}
      {m.busqueda === null && estante(l, m, a)}
      {m.busqueda === null
        ? seccion(
            l,
            'Buscar en lo aprendido',
            <Text size="footnote" dimColor>
              Búscalo por lo que ves, con tus palabras.
            </Text>,
            campo,
          )
        : campo}
      {resultados(l, m, a)}
    </Box>
  )
}

export const articulo = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box, Button, Markdown, Text } = l.ui
  const x = m.articulo
  const volver = () => a.ir({ en: 'saber' })

  if (x === null)
    return vacio(l, 'No hay nada que leer', 'Vuelve a la Biblioteca y elige otra cosa.', {
      clave: 'volver',
      etiqueta: 'Volver a la Biblioteca',
      alPulsar: volver,
    })

  return (
    <Box flexDirection="column" gap="lg">
      {cabecera(l, {
        volver: 'Biblioteca',
        alVolver: volver,
        titulo: x.titulo,
        detalle: `${CLASE[x.clase]} · ${x.fuente}`,
      })}
      <Markdown text={x.texto} />
      {x.clase === 'solucion' && (
        <Box flexDirection="column" gap="sm" alignItems="flex-start">
          <Button key="pedir-solucion" variant="primary" label="Pedir que la use aquí" onPress={() => a.pedirSolucion(x.id)} />
          <Text size="footnote" dimColor>
            Te dejo el mensaje listo y tú lo mandas. Claude te dice primero si de verdad es lo mismo.
          </Text>
        </Box>
      )}
      {respuesta(l, m.nota)}
    </Box>
  )
}
