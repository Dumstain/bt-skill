// Las piezas con las que se arma cada vista. Aquí se decide cómo se ve el panel; una vista solo decide qué va en cada sitio.
import type { RenderElement, RenderNode } from 'claude-code'

import type { Lienzo } from './contrato.js'
import type { Envio } from './envio.js'
import { FLECHAS, MARCAS, OBJETOS, OPCION } from './iconos.js'
import type { NombreMarca, NombreObjeto, Rumbo } from './iconos.js'
import { COPIADO, PUESTO } from './mensajes.js'
import { trozos } from './texto.js'
import { ACENTO, BORDE, TINTA, VELO, VELO_ALERTA, VELO_ATENTO, VELO_CALMA, VELO_ENCIMA, VELO_LLAVE } from './tokens.js'

type Hijo = RenderNode | null | false | undefined
type Pulsar = () => Promise<unknown>

export type Tono = 'neutro' | 'atento' | 'llave' | 'alerta' | 'calma'
const FONDO: Record<Tono, string> = {
  neutro: VELO,
  atento: VELO_ATENTO,
  llave: VELO_LLAVE,
  alerta: VELO_ALERTA,
  calma: VELO_CALMA,
}
/** Para la terminal, donde no hay dibujos. */
const GLIFO: Record<NombreMarca, string> = {
  bien: '✓',
  marcha: '▸',
  espera: '◷',
  pausa: '‖',
  fuera: '×',
  alerta: '!',
  nuevo: '+',
  dato: 'i',
}

/** Un dibujo de `lado` por `alto` píxeles; nada en la terminal, donde el elemento existe pero sale vacío. */
export const dibujo = (l: Lienzo, source: string, alt: string, lado: number, alto = lado): RenderElement | null => {
  const { Svg } = l.ui

  return Svg === undefined || l.superficie === 'terminal' ? null : <Svg source={source} alt={alt} width={lado} height={alto} />
}

/** Un ancho en píxeles que ningún sitio del panel rebasa: una celda mide unos 8. */
export const anchoDe = (l: Lienzo): number => Math.max(240, l.columnas * 9)

/** Un dibujo que llega de lado a lado (las barras). Se dibuja con `anchoDe` y la superficie lo encoge hasta caber. */
export const dibujoAncho = (l: Lienzo, source: string, alt: string): RenderElement | null => {
  const { Svg } = l.ui

  return Svg === undefined || l.superficie === 'terminal' ? null : <Svg source={source} alt={alt} />
}

const flecha = (l: Lienzo, rumbo: Rumbo, alt: string): RenderElement => {
  const { Text } = l.ui

  return dibujo(l, FLECHAS[rumbo].fuente, alt, 18) ?? <Text dimColor>{FLECHAS[rumbo].glifo}</Text>
}

/** La marca de un estado: dibujo de color, o su glifo en la terminal. Siempre va junto a su palabra. */
export const marca = (l: Lienzo, nombre: NombreMarca, alt: string, lado = 18): RenderElement => {
  const { Text } = l.ui

  return dibujo(l, MARCAS[nombre], alt, lado) ?? <Text>{GLIFO[nombre]}</Text>
}

/** Marca y palabra, juntas. */
export const estado = (l: Lienzo, nombre: NombreMarca, texto: string): RenderElement => {
  const { Box, Text } = l.ui

  return (
    <Box gap="xs" alignItems="center" flexShrink={0}>
      {marca(l, nombre, texto, 16)}
      <Text size="footnote" weight="medium">
        {texto}
      </Text>
    </Box>
  )
}

/**
 * Arriba de toda vista interior: volver a la izquierda, siempre en el mismo sitio; luego el título y una línea. `mando`: lo que se
 * pulsa sin mirar va antes del título, porque un título más largo no debe moverlo.
 */
export const cabecera = (
  l: Lienzo,
  { volver, alVolver, titulo, detalle, mando }: { volver: string; alVolver: Pulsar; titulo: string; detalle?: string; mando?: Hijo },
  ...derecha: Hijo[]
): RenderElement => {
  const { Box, Button, Text } = l.ui

  return (
    <Box flexDirection="column" gap="sm">
      <Box justifyContent="space-between" alignItems="center" gap="sm">
        <Button key="volver" label={`‹ ${volver}`} onPress={alVolver} />
        <Box gap="xs" alignItems="center">
          {derecha}
        </Box>
      </Box>
      {mando}
      <Box flexDirection="column" gap="xs">
        <Text size="title" weight="semibold">
          {titulo}
        </Text>
        {detalle !== undefined && detalle !== '' && <Text dimColor>{detalle}</Text>}
      </Box>
    </Box>
  )
}

/** Un botón de una sola flecha, con sitio de sobra para el dedo. */
export const paso = (l: Lienzo, clave: string, rumbo: 'izquierda' | 'derecha', nombre: string, alPulsar: Pulsar): RenderElement => {
  const { Box, Button } = l.ui

  return (
    <Box flexShrink={0}>
      <Button key={clave} plain label={nombre} onPress={alPulsar}>
        <Box
          key={`${clave}-caja`}
          paddingX="sm"
          paddingY="sm"
          borderStyle="round"
          borderColor={BORDE}
          hover={{ backgroundColor: VELO_ENCIMA, borderColor: ACENTO }}
        >
          {flecha(l, rumbo, nombre)}
        </Box>
      </Button>
    </Box>
  )
}

// Un botón con una tarjeta dentro se estira solo si su caja es una columna: por eso cada uno va en la suya.

type Puerta = { clave: string; objeto: NombreObjeto; nombre: string; dato: string; alPulsar: Pulsar }

/** Una puerta: el objeto lleva el color, la tarjeta se queda callada. Se reparte el ancho con las de su fila. */
const puerta = (l: Lienzo, { clave, objeto, nombre, dato, alPulsar }: Puerta, ancho: string): RenderElement => {
  const { Box, Button, Text } = l.ui

  return (
    <Box flexDirection="column" flexGrow={1} flexShrink={1} width={ancho}>
      <Button key={clave} plain label={`${nombre}: ${dato}`} onPress={alPulsar}>
        <Box
          key={`${clave}-caja`}
          flexDirection="column"
          width="100%"
          gap="sm"
          padding="lg"
          borderStyle="round"
          borderColor={BORDE}
          backgroundColor={VELO}
          hover={{ backgroundColor: VELO_ENCIMA, borderColor: ACENTO }}
        >
          {dibujo(l, OBJETOS[objeto], nombre, 44)}
          <Box flexDirection="column">
            <Text size="heading" weight="semibold">
              {nombre}
            </Text>
            <Text size="footnote" dimColor>
              {dato}
            </Text>
          </Box>
        </Box>
      </Button>
    </Box>
  )
}

/** Puertas en filas de `porFila`. A la última se le completan los huecos: así todas miden lo mismo. */
export const rejilla = (l: Lienzo, porFila: number, puertas: readonly Puerta[]): RenderElement => {
  const { Box } = l.ui
  // Lo que sobra al redondear se lo reparten por igual: todas crecen lo mismo.
  const ancho = `${Math.floor(100 / porFila)}%`
  const filas = Array.from({ length: Math.ceil(puertas.length / porFila) }, (_, i) => puertas.slice(i * porFila, (i + 1) * porFila))

  return (
    <Box flexDirection="column" gap="sm">
      {filas.map(suyas => (
        <Box gap="sm">
          {suyas.map(p => puerta(l, p, ancho))}
          {Array.from({ length: porFila - suyas.length }, () => (
            <Box flexGrow={1} flexShrink={1} width={ancho} />
          ))}
        </Box>
      ))}
    </Box>
  )
}

/**
 * Un renglón que se pulsa: marca, título, una línea chica, algo a la derecha y la flecha, que dice si lleva a otra pantalla o
 * si ya está abierto aquí mismo. `suelto`: sin borde, para ir dentro de otro.
 */
export const fila = (
  l: Lienzo,
  {
    clave,
    dibujo: icono,
    titulo,
    detalle,
    derecha,
    lineas = 2,
    suelto = false,
    abierta = false,
    alPulsar,
  }: {
    clave: string
    dibujo?: Hijo
    titulo: string
    detalle?: string
    derecha?: Hijo
    lineas?: number
    suelto?: boolean
    abierta?: boolean
    alPulsar: Pulsar
  },
): RenderElement => {
  const { Box, Button, Text } = l.ui

  return (
    <Button key={clave} plain label={detalle === undefined ? titulo : `${titulo}. ${detalle}`} onPress={alPulsar}>
      <Box
        key={`${clave}-caja`}
        width="100%"
        gap="md"
        paddingX="md"
        paddingY={suelto ? 'xs' : 'sm'}
        alignItems="center"
        {...(suelto ? {} : { borderStyle: 'round' as const, borderColor: BORDE })}
        hover={suelto ? { backgroundColor: VELO_ENCIMA } : { backgroundColor: VELO_ENCIMA, borderColor: ACENTO }}
      >
        {icono != null && icono !== false && <Box flexShrink={0}>{icono}</Box>}
        <Box flexDirection="column" flexGrow={1} flexShrink={1}>
          <Text weight="medium" maxLines={2}>
            {titulo}
          </Text>
          {detalle !== undefined && detalle !== '' && (
            <Text size="footnote" dimColor maxLines={lineas}>
              {detalle}
            </Text>
          )}
        </Box>
        {derecha != null && derecha !== false && <Box flexShrink={0}>{derecha}</Box>}
        <Box flexShrink={0}>{flecha(l, abierta ? 'abajo' : 'derecha', abierta ? 'Abierto' : 'Abrir')}</Box>
      </Box>
    </Button>
  )
}

/** Un renglón con sus marcas dibujadas: solo desaparecen los asteriscos de la negrita y la cursiva y las comillas invertidas. */
export const conMarcas = (l: Lienzo, renglon: string) => {
  const { Text } = l.ui

  return trozos(renglon).map(x =>
    x.estilo === 'llano' ? x.texto : (
      <Text bold={x.estilo === 'fuerte'} italic={x.estilo === 'cursiva'} mono={x.estilo === 'codigo'}>
        {x.texto}
      </Text>
    ),
  )
}

/**
 * Un texto palabra por palabra. No pasa por un lector de Markdown, que esconde comentarios, direcciones y celdas de más: aquí
 * solo desaparecen los asteriscos de la negrita y la cursiva y las comillas invertidas del código.
 */
export const alPieDeLaLetra = (l: Lienzo, texto: string): RenderElement => {
  const { Box, Text } = l.ui

  return (
    <Box flexDirection="column">
      {texto.split('\n').map(renglon => (
        <Text>{renglon === '' ? ' ' : conMarcas(l, renglon)}</Text>
      ))}
    </Box>
  )
}

/** Un fondo tenue para lo que es un objeto: un aviso, un texto que entraría a la base. No se pulsa. */
export const tarjeta = (l: Lienzo, tono: Tono, ...hijos: Hijo[]): RenderElement => {
  const { Box } = l.ui

  return (
    <Box flexDirection="column" gap="sm" padding="lg" backgroundColor={FONDO[tono]} borderStyle="round" borderColor={BORDE}>
      {hijos}
    </Box>
  )
}

/** Un título chico y lo suyo debajo. Las secciones se separan con espacio, no con cajas. */
export const seccion = (l: Lienzo, titulo: string, ...hijos: Hijo[]): RenderElement => {
  const { Box, Text } = l.ui

  return (
    <Box flexDirection="column" gap="sm">
      <Text weight="semibold">{titulo}</Text>
      {hijos}
    </Box>
  )
}

/** Opciones cortas de las que hay una elegida. Con `punto` son una respuesta, y cada una lleva su redondel. */
export const fichas = <T extends string>(
  l: Lienzo,
  clave: string,
  opciones: readonly { valor: T; nombre: string }[],
  elegida: T,
  alElegir: (valor: T) => Promise<unknown>,
  punto = false,
): RenderElement => {
  const { Box, Button, Text } = l.ui
  const redondel = (esta: boolean) => {
    const { fuente, glifo, alt } = OPCION[esta ? 'elegida' : 'libre']

    return dibujo(l, fuente, alt, 14) ?? <Text size="footnote">{glifo}</Text>
  }

  return (
    <Box gap="xs" flexWrap="wrap">
      {opciones.map(o => (
        <Box flexShrink={0}>
          <Button
            key={`${clave}-${o.valor}`}
            plain
            label={o.valor === elegida ? `${o.nombre}, elegida` : o.nombre}
            onPress={() => alElegir(o.valor)}
          >
            <Box
              key={`${clave}-${o.valor}-caja`}
              gap="xs"
              alignItems="center"
              paddingX="md"
              paddingY="sm"
              borderStyle="round"
              borderColor={o.valor === elegida ? ACENTO : BORDE}
              backgroundColor={o.valor === elegida ? VELO_ENCIMA : undefined}
              hover={{ borderColor: ACENTO }}
            >
              {punto && redondel(o.valor === elegida)}
              <Text size="footnote" weight={o.valor === elegida ? 'semibold' : 'regular'}>
                {o.nombre}
              </Text>
            </Box>
          </Button>
        </Box>
      ))}
    </Box>
  )
}

/** Los pasos de algo, en su orden: en renglones, o lado a lado si caben. */
export const pasos = (l: Lienzo, enFila: boolean, lista: readonly { titulo: string; detalle: string }[]): RenderElement => {
  const { Box, Text } = l.ui

  return (
    <Box flexDirection={enFila ? 'row' : 'column'} gap={enFila ? 'xl' : 'md'}>
      {lista.map(({ titulo, detalle }, i) => (
        <Box gap="md" flexGrow={1} flexShrink={1} width={enFila ? '33%' : undefined}>
          <Box flexShrink={0} width={2}>
            <Text size="title" weight="semibold" color={TINTA.calma}>
              {String(i + 1)}
            </Text>
          </Box>
          <Box flexDirection="column" flexShrink={1}>
            <Text weight="semibold">{titulo}</Text>
            <Text size="footnote" dimColor>
              {detalle}
            </Text>
          </Box>
        </Box>
      ))}
    </Box>
  )
}

/** Un número grande con lo que significa debajo, en palabras. */
export const cifra = (l: Lienzo, valor: string, significado: string): RenderElement => {
  const { Box, Text } = l.ui

  return (
    <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={14}>
      <Text size="title" weight="semibold">
        {valor}
      </Text>
      <Text size="footnote" dimColor>
        {significado}
      </Text>
    </Box>
  )
}

/** Cuando no hay nada: qué quiere decir y qué hacer ahora. */
export const vacio = (
  l: Lienzo,
  titulo: string,
  detalle: string,
  accion?: { clave: string; etiqueta: string; alPulsar: Pulsar },
): RenderElement => {
  const { Box, Button, Text } = l.ui

  return (
    <Box flexDirection="column" gap="sm" alignItems="flex-start" paddingY="lg">
      <Text size="heading" weight="semibold">
        {titulo}
      </Text>
      <Text dimColor>{detalle}</Text>
      {accion !== undefined && <Button key={accion.clave} variant="primary" label={accion.etiqueta} onPress={accion.alPulsar} />}
    </Box>
  )
}

/** Lo que respondió la última acción, junto a donde se actuó. */
export const respuesta = (l: Lienzo, texto: string | null): RenderElement | null => {
  const { Box, Text } = l.ui
  if (texto === null) return null

  return (
    <Box gap="sm" alignItems="center" paddingX="md" paddingY="sm" backgroundColor={VELO_LLAVE} borderStyle="round" borderColor={BORDE}>
      {marca(l, 'dato', 'Aviso', 16)}
      <Box flexShrink={1}>
        <Text size="footnote">{texto}</Text>
      </Box>
    </Box>
  )
}

/**
 * Cómo va un mensaje que el panel deja listo, y el único botón que toca ahora. Lo que respondió la última acción sale debajo de ese
 * botón, salvo que el estado ya lo diga.
 */
export const recado = (
  l: Lienzo,
  {
    envio,
    dicho,
    clave,
    claveOtra,
    alPreparar,
    corrigio = false,
    sigue = null,
  }: {
    envio: Envio
    dicho: string | null
    clave: string
    claveOtra: string
    alPreparar: (todo: boolean) => Promise<unknown>
    /** Cambió algo que ya había mandado: Claude tiene lo de antes. */
    corrigio?: boolean
    /** Lo que le toca a Claude con lo que ya se mandó. */
    sigue?: string | null
  },
): RenderElement => {
  const { Box, Button, Text } = l.ui
  const linea = (texto: string) => (
    <Text size="footnote" dimColor>
      {texto}
    </Text>
  )
  const eco = (envio === 'escrito' && dicho === PUESTO) || (envio === 'copiado' && dicho === COPIADO) ? null : respuesta(l, dicho)
  const principal = envio === 'cambio' ? 'Poner al día el mensaje' : 'Preparar el mensaje'

  return (
    <Box flexDirection="column" gap="sm">
      {envio === 'escrito' && estado(l, 'espera', 'El mensaje está en tu cuadro, sin mandar')}
      {envio === 'copiado' && estado(l, 'espera', 'El mensaje está copiado, sin mandar')}
      {envio === 'cambio' && estado(l, 'alerta', 'El mensaje de antes ya no está al día')}
      {envio === 'mandado' && estado(l, 'bien', 'Ya lo mandaste')}
      {envio === 'mandado' && sigue !== null && linea(sigue)}
      {envio === 'copiado' && linea('Pégalo en tu cuadro de mensaje con Ctrl+V y mándalo.')}
      <Box>
        {envio === 'mandado' ? (
          <Button key={claveOtra} label="Prepararlo otra vez" onPress={() => alPreparar(true)} />
        ) : envio === 'copiado' ? (
          <Button key={clave} label="Copiarlo otra vez" onPress={() => alPreparar(false)} />
        ) : envio === 'escrito' ? (
          // Por si lo borró del cuadro.
          <Button key={clave} label="Escribirlo otra vez" onPress={() => alPreparar(false)} />
        ) : (
          <Button key={clave} variant="primary" label={principal} onPress={() => alPreparar(false)} />
        )}
      </Box>
      {eco}
      {linea(
        envio === 'mandado'
          ? 'Solo hace falta si Claude perdió el hilo.'
          : envio === 'escrito'
            ? 'Léelo y mándalo. Nada cambia en tu base hasta que lo hagas.'
            : envio === 'copiado'
              ? 'Nada cambia en tu base hasta que mandes el mensaje.'
              : corrigio
                ? 'Mándalo pronto: Claude todavía tiene lo de antes.'
                : 'Te lo dejo listo y tú lo mandas. Nada cambia en tu base hasta entonces.',
      )}
    </Box>
  )
}
