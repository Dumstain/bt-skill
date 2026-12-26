// El buzón: las propuestas en grupos según cuánto mandan, la lectura de una con su decisión, y el resumen que se manda.
// El texto de las propuestas lo escribieron agentes: se enseña, no se interpreta.
import type { RenderElement } from 'claude-code'

import type { BtDecision, BtEntrada, BtGrupo, BtLectura, BtNota, BtVoto } from '../../types'
import type { Acciones, Lienzo, Modelo } from '../contrato.js'
import { cuenta, entreComillas, fechaCorta, unir } from '../formatos.js'
import { barra, sello } from '../graficas.js'
import { OBJETOS } from '../iconos.js'
import type { NombreMarca, NombreObjeto } from '../iconos.js'
import { notaLimpia } from '../mensajes.js'
import { alPieDeLaLetra, anchoDe, cabecera, dibujo, dibujoAncho, estado, fila, marca, paso, recado, respuesta, seccion, tarjeta, vacio } from '../piezas.js'
import type { Tono } from '../piezas.js'
import { TINTA } from '../tokens.js'
import { avance, decisionDe, enBloque, enPalabras, juntas, leidas, notaDe, quedoEn, repasoDudoso, repasoPedido, seAceptaEnBloque, sinDecidir, sinLeerDelBuzon } from '../voz.js'
import type { Quedo } from '../voz.js'

/** Lo que Claude haría. */
const YO: Record<BtVoto, { frase: string; corto: string; tono: Tono }> = {
  aprobar: { frase: 'Yo la aprobaría', corto: 'Yo: sí', tono: 'calma' },
  luego: { frase: 'Yo la dejaría para luego', corto: 'Yo: luego', tono: 'llave' },
  descartar: { frase: 'Yo la descartaría', corto: 'Yo: no', tono: 'neutro' },
}
/** En qué la dejó el piloto. */
const QUEDO: Record<Quedo, { marca: NombreMarca; palabra: string }> = {
  aprobar: { marca: 'bien', palabra: 'Aprobada' },
  cambios: { marca: 'dato', palabra: 'Pediste un cambio' },
  interesa: { marca: 'dato', palabra: 'Te interesa' },
  luego: { marca: 'espera', palabra: 'Para luego' },
  descartar: { marca: 'fuera', palabra: 'Descartada' },
}
const PROPUESTA = 'Qué propongo'
/** Desde aquí el texto ya no cabe de un vistazo: se dice cuánto mide y los botones se repiten al final. */
const LARGO = { renglones: 12, letras: 700 }

/** Cada grupo dice qué pasa si entra: de eso depende cuánto cuidado pide. Van de lo que más manda a lo que menos. */
const GRUPOS: readonly { grupo: BtGrupo; objeto: NombreObjeto; nombre: string; detalle: string }[] = [
  { grupo: 'preferencia', objeto: 'preferencia', nombre: 'Tus preferencias', detalle: 'Solo tú sabes si valen para siempre.' },
  { grupo: 'regla', objeto: 'regla', nombre: 'Reglas', detalle: 'Mandan a todos los agentes.' },
  { grupo: 'solucion', objeto: 'solucion', nombre: 'Soluciones', detalle: 'Se consultan cuando algo falla. No mandan.' },
  { grupo: 'leccion', objeto: 'saber', nombre: 'Lecciones', detalle: 'Relatos de lo que ya pasó. No mandan.' },
  { grupo: 'nueva', objeto: 'buzon', nombre: 'Sin repasar', detalle: 'Todavía no las leo.' },
]

/** Cómo se llama cada carpeta de la base. Lo que no esté aquí se enseña con su ruta. */
const LUGARES: readonly (readonly [RegExp, string])[] = [
  [/^piloto\\/i, 'Tus preferencias'],
  [/^reglas\\/i, 'Reglas'],
  [/^plantillas\\/i, 'Plantillas'],
  [/^encargos\\/i, 'Encargos probados'],
  [/^soluciones\\/i, 'Soluciones'],
  [/^lecciones\\/i, 'Lecciones'],
  [/^biblioteca\\/i, 'Biblioteca'],
]
/** Un archivo de la base dicho como en todo el panel: «Reglas (calidad-de-codigo.md)». */
export const lugar = (ruta: string): string => {
  const nombre = ruta.includes('..') ? undefined : LUGARES.find(([forma]) => forma.test(ruta))?.[1]

  return nombre === undefined ? ruta : `${nombre} (${ruta.split('\\').slice(1).join('\\').replace(/\\$/, '')})`
}
/** A dónde va, dicho por los archivos que anuncia su propio texto. */
const lugares = (e: BtEntrada): string => e.va.map(lugar).join(', ')

/** Lo último que se decidió, con su sello y la forma de deshacerlo. */
const deshacer = (l: Lienzo, m: Modelo, a: Acciones): RenderElement | null => {
  const { Box, Button, Text } = l.ui
  const u = m.ultima
  if (u === null) return null
  const ids = Object.keys(u.antes)
  // De un grupo pudo salir alguna del buzón: las demás todavía se pueden deshacer.
  const vivas = ids.flatMap(x => decisionDe(m.decisiones, x) ?? [])
  const d = u.id === null ? (vivas[0] ?? null) : decisionDe(m.decisiones, u.id)
  const titulo = m.datos?.buzon.find(e => e.id === u.id)?.titulo
  // Sin decisión y con una de antes, lo último fue quitar el cambio que había pedido.
  const quitado = d === null && titulo !== undefined && ids.some(x => u.antes[x] !== null)
  if (d === null && !quitado) return null
  const palabra = d === null ? 'Quité el cambio que habías pedido. Queda sin decidir' : QUEDO[quedoEn(d)].palabra
  const conOtra = ids.length > 1 ? `, junto con ${ids.length === 2 ? 'otra que trae' : `otras ${ids.length - 1} que traen`} el mismo texto` : ''
  const que = titulo === undefined ? `Aceptaste ${cuenta(vivas.length, 'propuesta', 'propuestas')} sin abrir${vivas.length === 1 ? 'la' : 'las'}` : `${palabra}${conOtra}: ${titulo}`

  return tarjeta(
    l,
    'neutro',
    <Box gap="sm" alignItems="center">
      {d !== null && dibujo(l, sello(quedoEn(d)), palabra, 28)}
      <Box flexGrow={1} flexShrink={1}>
        <Text maxLines={2}>{que}</Text>
      </Box>
      <Box flexShrink={0}>
        <Button key="deshacer" hotkey="z" label="Deshacer" onPress={() => a.deshacer()} />
      </Box>
    </Box>,
  )
}

const renglon = (l: Lienzo, m: Modelo, a: Acciones, e: BtEntrada): RenderElement => {
  const { Text } = l.ui
  const d = decisionDe(m.decisiones, e.id)
  const recomienda = notaDe(m, e.id)?.recomienda ?? 'aprobar'
  const antes = decisionDe(m.caducas, e.id)
  const chico = (texto: string) => (
    <Text size="footnote" dimColor>
      {texto}
    </Text>
  )
  const pendiente = (): RenderElement | null => {
    if (antes !== null) return estado(l, 'nuevo', antes.voto === 'aprobar' ? 'Cambió' : 'Otra vez')
    if (recomienda !== 'aprobar') return chico(YO[recomienda].corto)

    // En las reglas y las preferencias se leen todas: ahí no hace falta decirlo.
    return e.aparte !== null && seAceptaEnBloque(e.grupo) ? chico('Se lee aparte') : null
  }

  return fila(l, {
    clave: `ver-${e.id}`,
    suelto: true,
    titulo: e.titulo,
    detalle: unir(e.proyecto, fechaCorta(e.fecha), m.escritas.includes(e.id) ? 'dejaste algo escrito' : ''),
    derecha: d !== null ? estado(l, QUEDO[quedoEn(d)].marca, QUEDO[quedoEn(d)].palabra) : pendiente(),
    alPulsar: () => a.leerEntrada(e.id),
  })
}

/** La tarjeta de un grupo y, si está abierta, sus propuestas: primero las que faltan. */
const grupo = (l: Lienzo, m: Modelo, a: Acciones, g: (typeof GRUPOS)[number], abierto: boolean): RenderElement | null => {
  const { Box, Button, Text } = l.ui
  const suyas = (m.datos?.buzon ?? []).filter(e => e.grupo === g.grupo)
  const faltan = suyas.filter(e => decisionDe(m.decisiones, e.id) === null)
  const hechas = suyas.filter(e => decisionDe(m.decisiones, e.id) !== null)
  const deUna = enBloque(m, g.grupo).length
  const aparte = faltan.length - deUna
  const pedido = repasoPedido(m, faltan.length)
  if (suyas.length === 0) return null

  return (
    <Box flexDirection="column" gap="sm">
      {fila(l, {
        clave: `grupo-${g.grupo}`,
        dibujo: dibujo(l, OBJETOS[g.objeto], g.nombre, 36),
        titulo: g.nombre,
        detalle: g.grupo === 'nueva' && suyas.length === 1 ? 'Todavía no la leo.' : g.detalle,
        derecha:
          faltan.length === 0 ? (
            estado(l, 'bien', 'Listo')
          ) : (
            <Text weight="semibold">{hechas.length === 0 ? String(suyas.length) : `${hechas.length} de ${suyas.length}`}</Text>
          ),
        abierta: abierto,
        alPulsar: () => a.ir({ en: 'buzon', abierto: abierto ? null : g.grupo }),
      })}
      {abierto && deUna > 1 && (
        <Box gap="sm" alignItems="center" flexWrap="wrap">
          <Button key={`aceptar-${g.grupo}`} label={`Aceptar las ${deUna}`} onPress={() => a.aceptarGrupo(g.grupo)} />
          <Text size="footnote" dimColor>
            Como te las recomiendo, sin abrirlas. Se puede deshacer.
          </Text>
          {aparte > 0 && (
            <Text size="footnote" dimColor>
              {aparte === 1 ? 'La otra se lee aparte.' : `Las otras ${aparte} se leen aparte.`}
            </Text>
          )}
        </Box>
      )}
      {abierto && g.grupo === 'nueva' && faltan.length > 0 && leidas(m) > 0 && (
        <Box gap="sm" alignItems="center" flexWrap="wrap">
          <Button key="pedir-repaso" label={pedido === null ? 'Pedir el repaso' : 'Pedirlo otra vez'} onPress={() => a.pedirRepaso()} />
          <Text size="footnote" dimColor>
            {pedido ?? `Te dejo listo el mensaje para que ${faltan.length === 1 ? 'la' : 'las'} lea y te recomiende.`}
          </Text>
        </Box>
      )}
      {abierto && <Box flexDirection="column">{[...faltan, ...hechas].map(e => renglon(l, m, a, e))}</Box>}
    </Box>
  )
}

export const buzon = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box, Button, Text } = l.ui
  const abierto = m.pantalla.en === 'buzon' ? m.pantalla.abierto : null
  const v = avance(m)
  const primera = sinDecidir(m, null)
  const otraVuelta = (m.datos?.buzon ?? []).filter(e => decisionDe(m.caducas, e.id) !== null).length
  const arriba = cabecera(l, {
    volver: 'Inicio',
    alVolver: () => a.ir({ en: 'inicio' }),
    titulo: 'Buzón',
    detalle:
      v.total === 0
        ? 'Aquí llegan las propuestas de los agentes. Nada entra a tu base sin ti.'
        : `${v.decididas === 0 ? `${cuenta(v.total, 'propuesta', 'propuestas')} de los agentes. Nada entra a tu base sin ti.` : `Llevas ${v.decididas} de ${v.total}.`}${
            otraVuelta === 0 ? '' : otraVuelta === 1 ? ' Una te la vuelvo a preguntar, porque cambió.' : ` ${otraVuelta} te las vuelvo a preguntar, porque cambiaron.`
          }`,
  })

  const sinLeer = sinLeerDelBuzon(m)
  const noLeido =
    sinLeer.length > 0 &&
    tarjeta(
      l,
      'atento',
      <Text weight="semibold">No pude leer todo</Text>,
      ...sinLeer.slice(0, 5).map(x => <Text size="footnote">{x}</Text>),
      <Text size="footnote">{`${sinLeer.length > 5 ? `Y ${sinLeer.length - 5} más, en Ajustes. ` : ''}Pídele a Claude que lo revise.`}</Text>,
    )

  if (v.total === 0) {
    return (
      <Box flexDirection="column" gap="lg">
        {arriba}
        {m.datos === null ? (
          <Text dimColor>Leyendo…</Text>
        ) : (
          noLeido ||
          vacio(
            l,
            'El buzón está vacío',
            `Cuando un agente aprenda algo, o tú lo corrijas, su propuesta llega aquí.${
              l.superficie === 'desktop' ? ' También puedes dejar algo tú: selecciona un texto de la conversación y usa el clic derecho.' : ''
            }`,
          )
        )}
      </Box>
    )
  }
  const porDecir = v.decididas > 0 || m.corregidas.length > 0
  // Lo que Claude tiene mal va antes que seguir; si no queda nada por decidir, también toca mandar.
  const tocaMandar = primera === null || m.corregidas.length > 0
  const repaso = m.datos?.repaso ?? null
  // Sin repaso no hay nada que recomendar: se pide primero. Decidirlas así también se puede.
  const tocaRepaso = primera !== null && leidas(m) === 0
  const pedido = repasoPedido(m, v.faltan)

  return (
    <Box flexDirection="column" gap="lg">
      {arriba}
      {v.decididas > 0 &&
        dibujoAncho(
          l,
          barra([{ pct: (v.decididas / v.total) * 100, color: TINTA.calma }], { alto: 9, ancho: anchoDe(l) }),
          `${v.decididas} de ${v.total} decididas`,
        )}
      <Box gap="xs" flexWrap="wrap">
        {tocaRepaso && (
          <Button
            key="pedir-repaso"
            variant={tocaMandar || pedido !== null ? undefined : 'primary'}
            label={pedido === null ? 'Pedir el repaso' : 'Pedirlo otra vez'}
            onPress={() => a.pedirRepaso()}
          />
        )}
        {primera !== null && (
          <Button
            key="revisar"
            variant={tocaMandar || tocaRepaso ? undefined : 'primary'}
            label={v.decididas > 0 ? 'Seguir revisando' : v.faltan === 1 ? 'Revisarla' : 'Revisar una por una'}
            onPress={() => a.leerEntrada(primera)}
          />
        )}
        {porDecir && (
          <Button
            key="ver-y-mandar"
            variant={tocaMandar ? 'primary' : undefined}
            label={tocaMandar && m.envio === 'nada' ? 'Ver y mandar' : 'Ver mis decisiones'}
            onPress={() => a.ir({ en: 'resumen' })}
          />
        )}
      </Box>
      {/* Recién puesto en el cuadro, eso ya lo dice el aviso de abajo. */}
      {tocaRepaso && pedido !== null && (m.nota === null || m.envioRepaso === 'mandado') && <Text>{pedido}</Text>}
      {tocaRepaso && pedido === null && (
        <Text size="footnote" dimColor>
          {`Te dejo listo un mensaje para que Claude ${v.faltan === 1 ? 'la lea y te recomiende qué hacer.' : 'las lea y te recomiende qué hacer con cada una.'}${
            repaso === null ? ' Necesita Python: si no lo tienes, te lo dice y lo ven en la conversación.' : ''
          }`}
        </Text>
      )}
      {respuesta(l, m.nota)}
      {deshacer(l, m, a)}
      {noLeido}
      {repasoDudoso(m) &&
        tarjeta(
          l,
          'alerta',
          <Text weight="semibold">Hay más de un repaso del mismo día</Text>,
          <Text>Claude deja uno solo, así que otro no es suyo. Pregúntale cuál es antes de decidir. Mientras, no se acepta nada en grupo.</Text>,
        )}
      <Box flexDirection="column" gap="sm">
        {GRUPOS.map(g => grupo(l, m, a, g, abierto === g.grupo))}
      </Box>
      {repaso !== null && (
        <Text size="footnote" dimColor>
          {`Repaso del ${fechaCorta(repaso.archivo)}, clave ${repaso.clave}. Si Claude te dijo otra clave, no decidas: pregúntale.`}
        </Text>
      )}
    </Box>
  )
}

/** Los tres botones de decidir. `abajo`: los que se repiten al final de un texto largo, sin atajos de teclado. */
const botones = (l: Lienzo, m: Modelo, a: Acciones, lectura: BtLectura, abajo = false): RenderElement => {
  const { Box, Button } = l.ui
  const d = decisionDe(m.decisiones, lectura.id)
  const recomienda = notaDe(m, lectura.id)?.recomienda
  const conCambio = notaLimpia(m.escrito ?? d?.nota ?? '') !== ''
  // La clave lleva la propuesta: el botón de la siguiente es otro, y una tecla que se quedó apretada en este no vota en aquel.
  const boton = (voto: BtVoto, etiqueta: string, tecla: string) => (
    <Button
      key={`votar-${voto}-${abajo ? 'abajo-' : ''}${lectura.id}`}
      hotkey={abajo ? undefined : tecla}
      variant={recomienda === voto ? 'primary' : undefined}
      label={etiqueta}
      onPress={() => a.votar(lectura.id, voto, conCambio)}
    />
  )

  return (
    <Box columnGap="xs" rowGap="sm" flexWrap="wrap" alignItems="center">
      {boton('aprobar', conCambio ? 'Con cambio' : lectura.huella === null ? 'Me interesa' : 'Aprobar', '1')}
      {boton('luego', 'Luego', '2')}
      {boton('descartar', 'Descartar', '3')}
      {!abajo && d !== null && estado(l, QUEDO[quedoEn(d)].marca, QUEDO[quedoEn(d)].palabra)}
    </Box>
  )
}

/** Lo que Claude haría y por qué, con el objeto de su grupo: de un vistazo se sabe cuánto manda. */
const recomendacion = (l: Lienzo, m: Modelo, e: BtEntrada, nota: BtNota): RenderElement => {
  const { Box, Text } = l.ui
  const g = GRUPOS.find(x => x.grupo === e.grupo)
  const otras = juntas(m, e.id, m.lectura?.huella ?? null)
    .slice(1)
    .flatMap(id => m.datos?.buzon.find(x => x.id === id)?.titulo ?? [])

  return tarjeta(
    l,
    YO[nota.recomienda].tono,
    <Box gap="md" alignItems="flex-start">
      {g !== undefined && <Box flexShrink={0}>{dibujo(l, OBJETOS[g.objeto], g.nombre, 36)}</Box>}
      <Box flexDirection="column" gap="xs" flexGrow={1} flexShrink={1}>
        <Text weight="semibold">{YO[nota.recomienda].frase}</Text>
        <Text>{nota.motivo}</Text>
        {e.va.length > 0 && <Text size="footnote">{`Va a: ${lugares(e)}`}</Text>}
        {seAceptaEnBloque(e.grupo) && e.aparte !== null && (
          <Text size="footnote">
            {m.lectura?.nombres.some(n => n.nombre === e.aparte)
              ? 'Menciona algo de fuera, que te enseño abajo: por eso se lee aparte.'
              : `Nombra ${e.aparte}: por eso se abre y se lee, y no entra con las que se aceptan juntas.`}
          </Text>
        )}
        {otras.length > 0 && (
          <Text size="footnote">{`Trae el mismo texto que ${otras.map(entreComillas).join(' y ')}: las decides juntas.`}</Text>
        )}
      </Box>
    </Box>,
  )
}

/** Por qué se le vuelve a preguntar por algo que ya había decidido. */
const otraVez = (antes: BtDecision): string => {
  if (antes.voto === 'luego') return antes.nota === '' ? 'La dejaste para luego.' : `La dejaste para luego: ${entreComillas(antes.nota)}.`
  if (antes.nota !== '') return `Pediste un cambio: ${entreComillas(antes.nota)}. El texto ya es otro: mira si quedó como querías.`

  return quedoEn(antes) === 'interesa'
    ? 'Te interesó cuando no tenía un texto exacto. Ya lo tiene: es este.'
    : 'El texto cambió desde que la aprobaste. Léelo otra vez.'
}

/** El texto que entraría. Si no cabe de un vistazo, lo dice. */
const exacto = (l: Lienzo, texto: string, largo: boolean): RenderElement => {
  const { Text } = l.ui

  return seccion(
    l,
    'Esto entraría a tu base, palabra por palabra',
    largo && <Text size="footnote">Es largo: léelo hasta el final. Ahí están otra vez los botones.</Text>,
    tarjeta(l, 'neutro', alPieDeLaLetra(l, texto)),
  )
}

const deFuera = (l: Lienzo, lectura: BtLectura): RenderElement | null => {
  const { Box, Text } = l.ui
  if (lectura.nombres.length === 0) return null

  return tarjeta(
    l,
    'atento',
    <Text weight="semibold">Menciona programas o páginas de internet</Text>,
    ...lectura.nombres.map(n => (
      <Box gap="sm" alignItems="flex-start">
        <Box flexShrink={0}>{marca(l, n.comprobado ? 'bien' : 'alerta', n.comprobado ? 'Comprobado' : 'Sin comprobar', 16)}</Box>
        <Box flexDirection="column" flexShrink={1}>
          <Text mono>{n.nombre}</Text>
          <Text size="footnote">{`${n.comprobado ? 'Comprobado' : 'Sin comprobar'}. ${n.como}`}</Text>
        </Box>
      </Box>
    )),
    lectura.masNombres > 0 && <Text size="footnote">{`Y ${lectura.masNombres} más que no caben aquí.`}</Text>,
  )
}

export const entrada = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box, Button, Input, Markdown, Text } = l.ui
  const p = m.pantalla.en === 'entrada' ? m.pantalla : null
  const entradas = m.datos?.buzon ?? []
  const posicion = entradas.findIndex(x => x.id === p?.id)
  const e = entradas[posicion]
  const alBuzon = () => a.ir({ en: 'buzon', abierto: e?.grupo ?? null })

  if (p === null || e === undefined) {
    return vacio(l, 'Esta propuesta ya no está en el buzón', 'Puede que ya se haya aplicado o descartado.', {
      clave: 'ver-buzon',
      etiqueta: 'Ver el buzón',
      alPulsar: alBuzon,
    })
  }

  const vecina = (salto: number) => () => a.leerEntrada(entradas[(posicion + salto + entradas.length) % entradas.length]?.id ?? e.id)
  const arriba = (mando: RenderElement | null) =>
    cabecera(
      l,
      { volver: 'Buzón', alVolver: alBuzon, titulo: e.titulo, detalle: unir(e.tipo, e.proyecto, fechaCorta(e.fecha)), mando },
      <Text size="footnote">{`${posicion + 1} de ${entradas.length}`}</Text>,
      paso(l, 'anterior', 'izquierda', 'La anterior', vecina(-1)),
      paso(l, 'siguiente-entrada', 'derecha', 'La siguiente', vecina(1)),
    )
  const lectura = m.lectura

  if (lectura === null || lectura.id !== e.id) {
    return (
      <Box flexDirection="column" gap="lg">
        {arriba(null)}
        <Text dimColor>Leyendo…</Text>
      </Box>
    )
  }
  // Lo último que decidió se puede deshacer desde aquí si fue esta, o si esta sigue sin decidir. Si ya tiene su propia decisión,
  // «Deshacer» al lado de ella parecería hablar de esta.
  const deEsta = m.ultima !== null && (m.ultima.id === e.id || decisionDe(m.decisiones, e.id) === null)
  const mando = lectura.vieja ? (
    tarjeta(
      l,
      'atento',
      <Text weight="semibold">Cambió mientras la leías</Text>,
      <Text>Esto que ves ya es lo de antes. Lee el texto nuevo y decide sobre ese.</Text>,
      <Box>
        <Button key="leer-nuevo" variant="primary" label="Leer el nuevo" onPress={() => a.leerEntrada(e.id)} />
      </Box>,
    )
  ) : (
    <Box flexDirection="column" gap="sm">
      {botones(l, m, a, lectura)}
      {l.superficie !== 'mobile' && (
        <Text size="footnote" dimColor>
          También con las teclas 1, 2 y 3.
        </Text>
      )}
      {respuesta(l, m.nota)}
      {deEsta && deshacer(l, m, a)}
    </Box>
  )

  const nota = notaDe(m, e.id)
  const d = decisionDe(m.decisiones, e.id)
  const previa = decisionDe(m.caducas, e.id)
  const propone = lectura.secciones.find(s => s.titulo.startsWith(PROPUESTA))?.texto.trim() ?? ''
  const historia = lectura.secciones.filter(s => lectura.exacto !== null || !s.titulo.startsWith(PROPUESTA))
  const leido = lectura.exacto ?? propone
  const largo = leido.length > LARGO.letras || leido.split('\n').length > LARGO.renglones

  return (
    <Box flexDirection="column" gap="lg">
      {arriba(mando)}
      {d === null && previa !== null && tarjeta(l, 'llave', <Text>{otraVez(previa)}</Text>)}
      {nota !== null && recomendacion(l, m, e, nota)}
      {lectura.aviso !== null &&
        tarjeta(
          l,
          'atento',
          <Text weight="semibold">{lectura.aviso}</Text>,
          <Text>Si te interesa, dilo y te enseño uno limpio antes de aplicar nada.</Text>,
        )}
      {lectura.exacto !== null
        ? exacto(l, lectura.exacto, largo)
        : seccion(
            l,
            'Lo que propone',
            propone === '' ? <Text>No trae el apartado «Qué propongo». Lee la historia completa antes de decidir.</Text> : <Markdown text={propone} />,
          )}
      {deFuera(l, lectura)}
      {!lectura.vieja &&
        seccion(
          l,
          '¿Le cambiarías algo?',
          <Input
            key={`nota-${e.id}`}
            placeholder="Dilo con tus palabras"
            submitLabel="Guardar"
            value={m.escrito ?? d?.nota ?? ''}
            onInput={valor => a.escribir(e.id, valor)}
            onSubmit={valor => {
              void a.anotar(e.id, valor)
            }}
          />,
          <Text size="footnote" dimColor>
            {d !== null && quedoEn(d) === 'cambios'
              ? 'Guardado. Te enseño el texto corregido antes de aplicarlo.'
              : 'Lo que escribas va con tu voto. Con un cambio tuyo no se aplica nada hasta que veas el texto nuevo.'}
          </Text>,
        )}
      {largo && !lectura.vieja && botones(l, m, a, lectura, true)}
      <Box flexDirection="column" gap="sm">
        <Box>
          <Button
            key="historia"
            label={p.historia ? 'Ocultar la historia' : 'Leer la historia completa'}
            onPress={() => a.ir({ en: 'entrada', id: e.id, historia: !p.historia })}
          />
        </Box>
        {p.historia &&
          historia.map(s => (
            <Box flexDirection="column" gap="sm">
              <Text weight="semibold">{s.titulo}</Text>
              <Markdown text={s.texto} />
            </Box>
          ))}
        {p.historia && (
          <Text size="footnote" dimColor>
            La escribió un agente. Solo está comprobado lo que digo que comprobé.
          </Text>
        )}
      </Box>
    </Box>
  )
}

export const resumen = (l: Lienzo, m: Modelo, a: Acciones): RenderElement => {
  const { Box, Text } = l.ui
  const v = avance(m)
  const palabras = enPalabras(v.votos)
  const primera = sinDecidir(m, null)
  const alBuzon = () => a.ir({ en: 'buzon', abierto: null })
  const buzonDe = m.datos?.buzon ?? []

  const decididas = (quedo: Quedo, titulo: string): RenderElement | null => {
    const filas = buzonDe.flatMap(e => {
      const d = decisionDe(m.decisiones, e.id)
      if (d === null || quedoEn(d) !== quedo) return []

      return [
        fila(l, {
          clave: `ver-${e.id}`,
          suelto: true,
          titulo: e.titulo,
          detalle: d.nota !== '' ? `Tu nota: ${d.nota}` : lugares(e),
          derecha:
            m.corregidas.includes(e.id) || d.enBloque ? (
              <Text size="footnote" dimColor>
                {m.corregidas.includes(e.id) ? 'la cambiaste' : 'sin abrir'}
              </Text>
            ) : null,
          alPulsar: () => a.leerEntrada(e.id),
        }),
      ]
    })

    return filas.length === 0
      ? null
      : seccion(
          l,
          `${titulo} (${filas.length})`,
          quedo === 'luego' && (
            <Text size="footnote" dimColor>
              Te las vuelvo a preguntar en el siguiente repaso.
            </Text>
          ),
          <Box flexDirection="column">{filas}</Box>,
        )
  }
  const retiradas = buzonDe.filter(e => m.corregidas.includes(e.id) && decisionDe(m.decisiones, e.id) === null)
  const nada = v.decididas === 0 && retiradas.length === 0 && m.envio !== 'cambio'

  return (
    <Box flexDirection="column" gap="lg">
      {cabecera(l, {
        volver: 'Buzón',
        alVolver: alBuzon,
        titulo: 'Tus decisiones',
        detalle: `${palabras.charAt(0).toUpperCase()}${palabras.slice(1)}${v.faltan > 0 ? ` · faltan ${v.faltan}` : ''}`,
      })}
      {nada
        ? vacio(l, 'Todavía no decides nada', 'Empieza por las que más mandan: son pocas.', {
            clave: 'revisar',
            etiqueta: 'Revisar una por una',
            alPulsar: () => (primera === null ? alBuzon() : a.leerEntrada(primera)),
          })
        : recado(l, {
            envio: m.envio,
            dicho: m.nota,
            clave: 'mandar',
            claveOtra: 'mandar-otra-vez',
            alPreparar: todas => a.mandarDecisiones(todas),
            corrigio: m.corregidas.length > 0,
            // Con los archivos ya preparados, eso lo dicen el inicio y «Llave y candado».
            sigue:
              (m.datos?.curacion ?? []).length > 0
                ? null
                : m.aprobadas > 0
                  ? 'Claude prepara los archivos y te aviso aquí para que los apliques.'
                  : m.enCamino > 0
                    ? 'Claude escribe el texto nuevo y te lo enseña aquí antes de aplicar nada.'
                    : null,
          })}
      {nada && respuesta(l, m.nota)}
      {deshacer(l, m, a)}
      {decididas('aprobar', 'Apruebas')}
      {decididas('cambios', 'Con un cambio tuyo')}
      {decididas('interesa', 'Te interesan, sin texto exacto todavía')}
      {decididas('luego', 'Para luego')}
      {decididas('descartar', 'Descartas')}
      {retiradas.length > 0 &&
        seccion(
          l,
          `Retiras lo que ya habías mandado (${retiradas.length})`,
          <Box flexDirection="column">
            {retiradas.map(e => fila(l, { clave: `ver-${e.id}`, suelto: true, titulo: e.titulo, alPulsar: () => a.leerEntrada(e.id) }))}
          </Box>,
        )}
    </Box>
  )
}
