# Crecimiento

La meta: que construir el mismo sistema hoy y dentro de un mes sean dos cosas distintas, porque se hace con menos
recursos, más rápido y con mejor calidad. Aquí se mide si eso está pasando.

Se agrega una columna en cada curación (al menos una al mes). Si un número empeora, se busca la causa en las métricas
y sale de ahí un experimento o un cambio de regla. Un número que no se puede medir todavía se deja en «sin dato»: no se estima.

## Tablero

| Indicador | Cómo se obtiene | Mejor si | Línea base (fecha: ______) | Siguiente fecha: ______ |
|---|---|---|---|---|
| **Calidad** | | | | |
| Tareas aceptadas a la primera | `resumen.js` | sube | sin dato | |
| Defectos que llegaron al piloto o al usuario después de «terminado» | Se cuentan en la retrospectiva | baja | sin dato | |
| Pruebas poco fiables (fallan a veces) | Se cuentan al cerrar cada módulo | cero | sin dato | |
| Hallazgos graves que encontró el revisor aparte | Renglones de `revision` | baja con el tiempo | sin dato | |
| **Recursos** | | | | |
| Desperdicio estimado, en peso | `resumen.js` | baja | sin dato | |
| Parte del peso gastada en el modelo más caro por agentes | `resumen.js`, tabla por modelo | baja | sin dato | |
| Tokens promedio por tarea de investigación | `resumen.js`, tabla por tipo | baja o igual con notas completas | sin dato | |
| Uso semanal del plan por semana de trabajo | `metricas/sesiones.jsonl` | estable o baja a igual producción | sin dato | |
| **Velocidad** | | | | |
| Minutos de agente por tarea aceptada | `resumen.js` | baja | sin dato | |
| Días de calendario por módulo entregado | Fechas del registro | baja | sin dato | |
| Veces que el piloto repitió contexto que ya estaba en la base | Lo dice el piloto al cierre | cero | sin dato | |
| **Conocimiento** | | | | |
| Soluciones en el catálogo | `soluciones/CATALOGO.md` | sube | 0 | |
| Veces que una solución del catálogo se reutilizó | Retrospectivas | sube | 0 | |
| Trabajos que salieron mejor con una skill de la biblioteca | Buzón y retrospectivas | sube | 0 | |
| Reglas confirmadas en más de un proyecto | `CAMBIOS.md` | sube | 0 (todas son iniciales) | |
| Experimentos cerrados con datos | `EXPERIMENTOS.md` | sube | 0 | |
| Proyectos que alimentan la base | `registro/proyectos.md` | sube | 0 | |
| **Disponibilidad** (cuando haya sistemas en producción) | | | | |
| Caídas o errores que vio un usuario | Registro de incidentes del sistema | baja | sin sistemas en producción | |
| Tiempo para restaurar | Registro de incidentes | baja | sin sistemas en producción | |

## Cómo leer la línea base

La primera columna dice dónde estás parado, no qué tan bueno eres. Con un solo proyecto y pocos días de mediciones
hay indicios, no conclusiones. Empieza por lo más barato de mejorar: casi siempre es fijar el modelo de cada agente y
cerrar las decisiones grandes antes de lanzar agentes.

## Lo que este tablero no mide todavía

El gasto del hilo principal, que suele ser el mayor y no aparece por tarea. La calidad del diseño, que la juzga el
piloto. Y si el código queda más limpio: para eso hará falta fijar medidas propias cuando haya dos proyectos que comparar.
