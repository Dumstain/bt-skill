// La base como la deja el setup de la skill BT: los textos de aquí están copiados de su plantilla.
import { expect, test } from 'claude-code/testing'

import { leerBase, leerSaber } from './base.js'
import { renglonesTabla } from './logica.js'
import { proyectoDeCarpeta } from './biblioteca.js'
import { disco } from './pruebas.js'
import { buscarEn } from './texto.js'

const AHORA = new Date(2026, 11, 24, 12).getTime()

const BRIEFING = `# Atlas · Lo esencial

Versión 1.0 de tu base (no de la skill BT) · Base nueva. Lo marcado «inicial» es hipótesis razonada, no medición.
Esta página se lee en cada hilo. El detalle está en \`INDICE.md\`.
`
const REGISTRO = `# Registro de proyectos

En qué va cada proyecto, para que un hilo nuevo sepa qué hay sin que se lo expliquen. Cada hilo escribe **solo su
propio renglón**. Es **privado**: puede contener rutas locales, así que no se comparte.

| Proyecto | Tipo | Estado | Actualizado | Siguiente paso | Estado detallado en |
|---|---|---|---|---|---|
`
const CATALOGO = `# Catálogo de problemas y soluciones

Antes de pelear con un problema, búscalo aquí por su síntoma. Si lo resuelves y no estaba, déjalo en el buzón como
«problema y solución».

| Id | Síntoma (búscalo por estas palabras) | Tema |
|---|---|---|
| EJ-1 | (Ejemplo inventado) El script falla con «archivo no encontrado» solo cuando la ruta tiene espacios | Terminal |

## EJ-1 · (Ejemplo inventado) El script falla solo con rutas con espacios

- **Síntoma:** \`archivo no encontrado\` al ejecutar un script, aunque la ruta existe. Con otra carpeta sin espacios funciona.
- **Causa:** la ruta se pasó sin comillas y la terminal la partió en dos argumentos.
- **Solución:** poner la ruta entre comillas, o guardar el script en un archivo y ejecutarlo desde ahí.
- **Cómo comprobar:** repetir el comando con una carpeta de prueba que tenga espacios en el nombre; debe funcionar.
- **Visto:** ejemplo de formato. Borra esta entrada cuando tengas la primera real.
`
const PREFERENCIAS = `# Preferencias del piloto

Lo que el piloto ha dicho sobre cómo quiere que se trabaje. Pesa más que cualquier regla de \`reglas/\`.

Empieza vacío a propósito: nadie, ni un agente, decide por ti qué prefieres. Se llena en la curación, cuando el piloto
confirma una intervención del buzón como permanente.

## Forma de trabajar

(Todavía sin preferencias confirmadas.)

Formato de cada renglón:

- **Qué prefiere, en una frase.** «Sus palabras.» (AAAA-MM-DD)

## Interfaces

(Todavía sin preferencias confirmadas.)
`
const EXPERIMENTOS = `# Experimentos

| # | Hipótesis | Cómo se mide | Se decide cuando | Estado |
|---|---|---|---|---|
| 1 | Un modelo mediano a esfuerzo medio basta para implementar código ya especificado | Aceptadas a la primera y rondas de retrabajo en tareas \`implementacion\` | Haya 10 tareas con esfuerzo fijado en \`medio\` | Sin datos |
| 5 | Leer \`BRIEFING.md\` al empezar un hilo evita que el piloto tenga que volver a explicar el contexto | El piloto dice, al cierre, cuántas veces tuvo que repetir algo que ya estaba en la base | Se use en 3 hilos de proyectos distintos | Sin datos |

## Cerrados

Ninguno todavía.
`
const DESTILAR = `---
name: destilar
description: Saca en limpio cómo se logró un resultado excepcional y lo vuelve una skill que sirve aunque cambie el tema. Úsala cuando el piloto diga que algo le encantó y quiera que otra vez salga igual de bien.
---

# Destilar: de un buen resultado a una forma de hacerlo

Versión 1. Lo que se busca es abstraer: que lo aprendido en un trabajo facilite el siguiente aunque el tema sea otro.

## La vara

- Alguien que no conoce este proyecto hace, con la skill y otro tema, algo que el piloto pondría junto al original.
`
const NUEVA: Record<string, string> = {
  'BRIEFING.md': BRIEFING,
  'CAMBIOS.md': '# Registro de cambios\n\nQué se promovió, cambió o retiró, y por qué. Lo más nuevo arriba.\n\n- Base creada.\n',
  'EXPERIMENTOS.md': EXPERIMENTOS,
  'biblioteca\\LEEME.md': '# Biblioteca\n',
  'biblioteca\\destilar\\SKILL.md': DESTILAR,
  'buzon\\PLANTILLA.md': '# Plantilla del buzón\n',
  'encargos\\LEEME.md': '# Encargos\n',
  'encargos\\implementacion-v1.md': '# Encargo: implementación (v1)\n\nPara código ya especificado.\n',
  'fichas\\LEEME.md': '# Fichas\n',
  'lecciones\\LEEME.md': '# Lecciones\n',
  'metricas\\tareas.jsonl': '',
  'piloto\\preferencias.md': PREFERENCIAS,
  'registro\\proyectos.md': REGISTRO,
  'reglas\\trabajo-con-agentes.md': '# Trabajo con agentes\n\n## Encargos\n\nEncargo preciso y juez estricto.\n',
  'soluciones\\CATALOGO.md': CATALOGO,
}
const con = (mas: Record<string, string> = {}) => disco({ ...NUEVA, ...mas })

test('una base recién creada se lee sin avisos y sin inventar nada', async () => {
  const d = await leerBase(con(), AHORA)
  expect(d.avisos).toEqual([])
  expect([d.version, d.registro, d.buzon, d.enBuzon, d.curacion, d.repaso, d.soluciones]).toEqual(['1.0', [], [], [], [], null, 0])
  expect(d.gasto?.todo.calculo).toMatchObject({ tareas: 0, peso: 0, primera: 0, pctPrimera: null })
  expect(d.experimentos.map(e => [e.n, e.estado])).toEqual([[1, 'Sin datos'], [5, 'Sin datos']])
  // La skill que trae no tiene bt.json: se conoce por su descripción.
  expect(d.biblioteca).toEqual([
    {
      nombre: 'destilar',
      version: 1,
      fecha: '',
      para: 'Saca en limpio cómo se logró un resultado excepcional y lo vuelve una skill que sirve aunque cambie el tema.',
      palabras: [],
      de: [],
      usos: [],
    },
  ])
})

test('de una base recién creada no se encuentran los ejemplos, ni lo que explica para qué es cada carpeta', async () => {
  const sabe = await leerSaber(con())
  expect(sabe.map(a => a.id)).toEqual(['skill:destilar', 'regla:trabajo-con-agentes:1', 'encargo:implementacion-v1'])
  expect(buscarEn(sabe, 'ruta con espacios', 5).total).toBe(0)
})

test('el registro se lee por el nombre de sus columnas, con carpeta o sin ella y en cualquier orden', async () => {
  const de = async (registro: string) => (await leerBase(con({ 'registro\\proyectos.md': registro }), AHORA)).registro
  const [tienda, notas] = await de(
    `${REGISTRO}| tienda | Aplicación web | Activo · fase 2 | 2026-12-20 | Probar el pago con \`tarjeta\` | \`C:\\Proyectos\\tienda\\PLAN.md\` |\n| notas | Guion | En pausa | ayer | - | conversación |\n`,
  )
  expect(tienda).toEqual({
    nombre: 'tienda',
    // Sin columna de carpeta, es la del archivo donde está el detalle.
    carpeta: 'C:\\Proyectos\\tienda',
    rutas: ['C:\\Proyectos\\tienda'],
    tipo: 'Aplicación web',
    estado: 'Activo · fase 2',
    grupo: 'activo',
    actualizado: '2026-12-20',
    siguiente: 'Probar el pago con tarjeta',
  })
  expect(notas).toMatchObject({ nombre: 'notas', carpeta: '', rutas: [], grupo: 'pausa', actualizado: '', siguiente: '-' })
  expect(proyectoDeCarpeta('C:\\Proyectos\\tienda\\web', [tienda!, notas!])).toBe('tienda')

  const otras = await de('| ESTADO | Siguiente | proyecto | Dueña | carpeta |\n|---|---|---|---|---|\n| terminado | nada | casa | Ana | `D:\\casa` |\n')
  expect(otras).toMatchObject([{ nombre: 'casa', carpeta: 'D:\\casa', rutas: ['D:\\casa'], tipo: '', estado: 'terminado', grupo: 'terminado', siguiente: 'nada' }])
  // Una tabla que no es de proyectos no da ninguno.
  expect(await de('| Nombre | Estado |\n|---|---|\n| casa | activo |\n')).toEqual([])
})

test('el catálogo: las secciones y los párrafos valen, y el ejemplo no se cuenta', async () => {
  const propias = CATALOGO.replace(
    '| Terminal |\n',
    '| Terminal |\n| B-1 | El reporte sale en blanco al imprimir | Web |\n| B-2 | La hora sale corrida | Datos |\n| B-3 | Está en la tabla y nadie escribió la solución | Datos |\n',
  ).concat(
    '\n## B-1 · El reporte sale en blanco\n\n- **Solución:** quitar el fondo oscuro de la hoja de impresión.\n\n**B-2 · La hora sale corrida.** Guardarla en UTC y convertirla al enseñarla.\n',
  )
  const fs = con({ 'soluciones\\CATALOGO.md': propias })
  expect((await leerBase(fs, AHORA)).soluciones).toBe(3)
  const soluciones = (await leerSaber(fs)).filter(a => a.clase === 'solucion')
  expect(soluciones.map(a => [a.id, a.titulo, a.fuente]).sort()).toEqual([
    ['B-1', 'El reporte sale en blanco al imprimir', 'Catálogo, B-1'],
    ['B-2', 'La hora sale corrida', 'Catálogo, B-2'],
  ])
  expect(buscarEn(soluciones, 'hoja de impresión', 5).hallazgos.map(h => h.id)).toEqual(['B-1'])
})

test('las preferencias que el piloto confirmó se encuentran; el relleno con que nace el archivo, no', async () => {
  const suyas = PREFERENCIAS.replace(
    '## Interfaces\n\n(Todavía sin preferencias confirmadas.)',
    '## Interfaces\n\n- **Letra grande en los formularios.** «No la alcanzo a leer.» (2026-12-20)',
  )
  const preferencias = (await leerSaber(con({ 'piloto\\preferencias.md': suyas }))).filter(a => a.clase === 'preferencia')
  expect(preferencias.map(a => a.titulo)).toEqual(['Interfaces'])
  expect(preferencias[0]?.texto).toContain('Letra grande en los formularios')
  // Escribió la primera sin quitar la muestra.
  const conMuestra = PREFERENCIAS.replace('(AAAA-MM-DD)\n', '(AAAA-MM-DD)\n- **Avisar antes de instalar.** «Pregúntame.» (2026-12-21)\n')
  const [forma] = (await leerSaber(con({ 'piloto\\preferencias.md': conMuestra }))).filter(a => a.clase === 'preferencia')
  expect(forma?.texto).toContain('Avisar antes de instalar')
  expect(forma?.texto).not.toContain('Qué prefiere, en una frase')
})

test('el gasto: verdadero y falso valen por su palabra, y un renglón con varios modelos cuenta sin peso', async () => {
  const renglon = (o: object) =>
    JSON.stringify({
      fecha: '2026-12-20',
      proyecto: 'demo',
      modulo: null,
      tarea: 'Implementar el formulario de alta',
      tipo: 'implementacion',
      modelo: 'sonnet',
      esfuerzo: 'medio',
      agentes: 1,
      tokens: 1000,
      usos_herramienta: 31,
      segundos: 60,
      resultado: 'aceptado',
      rondas_retrabajo: 0,
      valio: 'si',
      causa_desperdicio: null,
      plantilla: 'implementacion-v1',
      nota: '',
      ...o,
    })
  const tareas = [
    renglon({ valio: true }),
    renglon({ valio: false, causa_desperdicio: 'duplicado' }),
    renglon({ modelo: 'mixto', valio: null, resultado: null }),
    renglon({ modelo: null, resultado: 'aceptado_con_ajustes' }),
    renglon({ tipo: 'retrabajo' }),
  ].join('\n')
  const { gasto, rotos } = await leerBase(con({ 'metricas\\tareas.jsonl': tareas }), AHORA)
  expect(rotos).toEqual([])
  expect(gasto?.todo).toMatchObject({ sinModelo: 2, porValorar: 1, causas: [{ causa: 'duplicado', tareas: 1 }] })
  // «A la primera»: 2 de las 3 que ya tienen resultado y no son retrabajo.
  expect(gasto?.todo.calculo).toMatchObject({ tareas: 5, tokens: 5000, peso: 60_000, desperdicioPeso: 20_000, primera: 2 })
  expect(Math.round(gasto?.todo.calculo.pctPrimera ?? 0)).toBe(67)
})

test('el gasto pesa cada modelo como diga su resumen.js, y con los pesos de siempre si no se entiende', async () => {
  const gastoCon = async (pesos: string | null, suyo = 'mimodelo') => {
    const tareas = [suyo, 'sonnet'].map((modelo, i) => JSON.stringify({ fecha: '2026-12-20', proyecto: 'demo', modelo, tokens: [900_000, 50_000][i], resultado: 'aceptado', valio: 'no' })).join('\n')
    const { gasto, avisos } = await leerBase(con({ 'metricas\\tareas.jsonl': tareas, ...(pesos === null ? {} : { 'herramientas\\resumen.js': `'use strict';\nconst PESOS = ${pesos};\nconst TIPOS = [];\n` }) }), AHORA)

    // Usar otros pesos sin decirlo daría cifras distintas de las de su resumen, y nadie sabría por qué.
    expect(avisos.some(x => x.includes('No entiendo los pesos')), String(pesos)).toBe(pesos !== null && gasto!.todo.sinModelo === 1)

    return [gasto!.todo.calculo.peso, gasto!.todo.calculo.desperdicioPeso, gasto!.todo.sinModelo, gasto!.todo.calculo.modeloCaro]
  }
  expect(await gastoCon('{ haiku: 1, sonnet: 20, opus: 40, fable: 80, mimodelo: 10 }')).toEqual([10_000_000, 10_000_000, 0, 'sonnet'])
  expect(await gastoCon("{\n  'sonnet': 2, // el de diario\n  \"MiModelo\": 2.5,\n}")).toEqual([2_350_000, 2_350_000, 0, 'mimodelo'])
  // Entre comillas cabe cualquier nombre, y uno raro no echa a perder los demás.
  expect(await gastoCon('{\n  haiku: 1, // {el barato}\n  sonnet: 20,\n  mimodelo: 10 }')).toEqual([10_000_000, 10_000_000, 0, 'sonnet'])
  const raros = "{ /* los míos */ sonnet: 3, 'Llama3:8b': 2, 'casa/modelo-5': 2, 'opus[1m]': 2, 'uno con espacio': 2 }"
  for (const suyo of ['llama3:8b', 'casa/modelo-5', 'opus[1m]', 'uno con espacio']) expect(await gastoCon(raros, suyo), suyo).toEqual([1_950_000, 1_950_000, 0, 'sonnet'])
  // Si lo cambió por algo que no son números, no se adivina.
  for (const raro of [null, '{}', '{ sonnet: 20, mimodelo: 10', '{ sonnet: 20 * 2, mimodelo: 10 }', '{ ...otros, mimodelo: 10 }']) expect(await gastoCon(raro), String(raro)).toEqual([1_000_000, 1_000_000, 1, 'sonnet'])
})

test('el registro: un renglón al que le falta una celda sale, y «Proyecto» en una celda no es otro encabezado', async () => {
  const { registro } = await leerBase(
    con({
      'registro\\proyectos.md': `| Fecha | Proyecto | Qué pasó |
|---|---|---|
| 2026-12-01 | faro | Se publicó |

${REGISTRO}| tienda | Web | Activo | 2026-12-24 | Seguir |
| casa | Proyecto | En pausa | 2026-12-20 | Nada | - |
| notas | Guion | **Terminado** | 2026-12-01 | - | - |
| citas | Web | ✅ Terminado | 2026-12-01 | - | - |
| mapa | Web | Completado | 2026-12-01 | - | - |
| - | - | - | - | - | - |
| faro | Web | Activo | 2026-12-02 | - | - |

| Estado | Qué quiere decir |
|---|---|
| Activo | Se trabaja en él |

| Fecha | Proyecto | Qué pasó | Quién | Nota | Más |
|---|---|---|---|---|---|
| 2026-12-01 | tienda | Se publicó | Ana | - | - |
`,
    }),
    AHORA,
  )
  expect(registro.map(p => [p.nombre, p.tipo, p.estado, p.grupo, p.siguiente])).toEqual([
    ['tienda', 'Web', 'Activo', 'activo', 'Seguir'],
    ['casa', 'Proyecto', 'En pausa', 'pausa', 'Nada'],
    ['notas', 'Guion', 'Terminado', 'terminado', '-'],
    ['citas', 'Web', '✅ Terminado', 'terminado', '-'],
    ['mapa', 'Web', 'Completado', 'terminado', '-'],
    ['faro', 'Web', 'Activo', 'activo', '-'],
  ])
})

test('el encabezado de una tabla es su primer renglón, si lleva debajo los guiones; ninguna tabla rara tira la lectura', () => {
  const de = (texto: string) => renglonesTabla(texto).map(x => `${x.encabezado ? '#' : ''}${x.celdas.join(',')}`)
  expect(de('| a | b |\n|---|:-:|\n| 1 | 2 |\n| - | - |\n| 3 | 4 |')).toEqual(['#a,b', '1,2', '3,4'])
  expect(de('| a |\n\n|---|\n| 1 |\n|---|')).toEqual(['a', '1'])
  expect(de('|---|\n|---|\n| 1 |')).toEqual(['1'])
  expect(de('| sin guiones |\n| 1 |\ntexto\n| b |\n| - |')).toEqual(['sin guiones', '1', '#b'])
  for (const nada of ['', '|', '||', '|---|', '|---|\n|---|\n|---|']) expect(() => de(nada), nada).not.toThrow()
})

test('un experimento que ya se movió a «Cerrados», o que lo dice en negritas, no sigue en pie', async () => {
  const cerrados = EXPERIMENTOS.replace('Ninguno todavía.', '| # | Hipótesis | Cómo se mide | Se decide cuando | Estado |\n|---|---|---|---|---|\n| 2 | Una | a | b | Confirmado: pasa a regla |')
    .replace('## Cerrados', '| 7 | Otra | a | b | **Cerrado** |\n\n## Cerrados')
  expect((await leerBase(con({ 'EXPERIMENTOS.md': cerrados }), AHORA)).experimentos.map(e => e.n)).toEqual([1, 5])
})

test('una solución se encuentra aunque su encabezado lleve guion, dos puntos o un nivel más', async () => {
  for (const encabezado of ['## RED-1 - Se corta', '## RED-1: Se corta', '### RED-1 · Se corta', '## RED-1 — Se corta']) {
    const fs = con({ 'soluciones\\CATALOGO.md': `${CATALOGO}\n${encabezado}\n\n- **Solución:** cambiar el canal del módem.\n` })
    expect((await leerBase(fs, AHORA)).soluciones, encabezado).toBe(1)
    expect(buscarEn(await leerSaber(fs), 'canal módem', 5).hallazgos.map(h => [h.id, h.titulo]), encabezado).toEqual([['RED-1', 'Se corta']])
  }
})
