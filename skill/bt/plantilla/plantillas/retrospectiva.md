# Retrospectiva de cierre

Se hace al terminar un módulo (diez minutos) y al terminar un proyecto. La dirige el hilo principal.
Al cerrar un proyecto, además se le **ofrece** al piloto la curación (`plantillas/curacion.md`); no se empieza sin que la pida.

## 1. Cuánto se gastó

1. Completa en `metricas/tareas.jsonl` los renglones de las tareas que todavía no lo tengan.
2. Si hay herramienta de uso del plan, anota en `metricas/sesiones.jsonl` el porcentaje semanal al cerrar.
3. Corre `node herramientas/resumen.js --proyecto <nombre>`. Da tareas, agentes, tokens, peso relativo por modelo,
   minutos, aceptadas a la primera y desperdicio.

El script no ve el gasto del hilo principal, que suele ser el mayor. Ese sale del uso del plan (antes y después) y
de lo que el piloto vea en su panel de uso. Dilo así; no lo estimes a ojo.

## 2. Qué valió la pena

Para cada tarea, el hilo principal propone un valor y el piloto lo confirma o lo corrige:

| `valio` | Cuándo |
|---|---|
| `si` | El resultado se usó tal como llegó o con ajustes menores |
| `parcial` | Se usó una parte, o hubo que rehacer algo importante |
| `no` | Se descartó, se duplicó o quedó obsoleto antes de usarse |

Si es `parcial` o `no`, anota la causa: `encargo_impreciso`, `decision_cambio`, `modelo_sobrado`,
`modelo_insuficiente`, `duplicado`, `sin_criterio`, `interrumpido`, `exploracion_no_usada`, `otro`.

Di al piloto, en claro: de lo gastado, cuánto rindió, cuánto no, y la causa que más se repite. Cada causa repetida
pide una acción distinta: un encargo impreciso se arregla en la plantilla; un modelo sobrado, en la tabla de reparto;
una decisión que cambió, preguntando antes.

## 3. Seis preguntas

1. ¿Qué defecto llegó más lejos de lo que debía, y qué comprobación lo habría atrapado antes?
2. ¿Qué encargo hubo que repetir, y qué le faltaba al texto? ¿Cuál salió bien a la primera y por qué?
3. ¿Qué regla de la base ayudó de verdad? ¿Cuál estorbó o no se usó?
4. ¿Qué corrigió el piloto (diseño, forma de trabajar, resultado) y qué dice eso de sus preferencias?
5. ¿Qué dato de una herramienta resultó distinto de lo que decía la ficha?
6. ¿Qué problemas se resolvieron que no estaban en `soluciones/CATALOGO.md`? ¿Qué solución del catálogo se reutilizó?

## 4. Dónde queda cada cosa

Las respuestas van al buzón, una por archivo, con `buzon/PLANTILLA.md`: problemas resueltos, lecciones, propuestas,
intervenciones del piloto y datos para fichas. Sin nombres de clientes ni datos reales.
Actualiza el renglón de tu proyecto en `registro/proyectos.md`: estado, fecha y una línea de siguiente paso.

Si algo quedó excepcional y es un trabajo que se va a repetir, sigue `biblioteca/destilar/SKILL.md`: separa lo que sirve con
otro tema y deja la skill propuesta. Si se usó una skill de `biblioteca/`, pregúntale al piloto si el resultado quedó mejor,
igual o peor que antes, y déjalo en el buzón con el nombre de la skill y su versión.
