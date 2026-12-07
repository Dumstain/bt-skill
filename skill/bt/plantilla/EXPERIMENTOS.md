# Experimentos

Lo que todavía no se sabe y cómo se va a saber. Cada uno tiene una forma de medirse y una regla para decidir.
Así es como {{NOMBRE}} mejora: una hipótesis a la vez, con datos de proyectos reales, no por intuición.

Cuando un proyecto pueda aportar un dato a alguno, se registra en las métricas con la `plantilla` o la nota
correspondiente. Se abren y se cierran en la curación. Las hipótesis de abajo son de partida: cámbialas por las tuyas.

| # | Hipótesis | Cómo se mide | Se decide cuando | Estado |
|---|---|---|---|---|
| 1 | Un modelo mediano a esfuerzo medio basta para implementar código ya especificado | Aceptadas a la primera y rondas de retrabajo en tareas `implementacion` | Haya 10 tareas con esfuerzo fijado en `medio` | Sin datos |
| 2 | Una auditoría con revisores medianos y un consolidador grande encuentra lo mismo que una hecha entera con el modelo más caro | Hallazgos confirmados y peso gastado en cada auditoría | Se hagan dos auditorías comparables | Sin datos |
| 3 | Seis preguntas por investigador dan notas completas; más de ocho, no | Tareas `investigacion-web-v2` con seis preguntas o menos frente a las que llevan más: cuántas quedan incompletas | Haya 6 tareas de cada tipo | Sin datos |
| 4 | Llevar el caso de prueba con números esperados dentro del encargo logra aceptación a la primera | Tareas `implementacion-v1` aceptadas a la primera | Haya 5 tareas | Sin datos |
| 5 | Leer `BRIEFING.md` al empezar un hilo evita que el piloto tenga que volver a explicar el contexto | El piloto dice, al cierre, cuántas veces tuvo que repetir algo que ya estaba en la base | Se use en 3 hilos de proyectos distintos | Sin datos |
| 6 | Cada agente en marcha ocupa memoria local apreciable | En una misma sesión: memoria de los procesos de la aplicación antes de una tanda, con N agentes en marcha y al terminar | Haya 3 mediciones en 2 equipos o proyectos | Sin datos |

## Cerrados

Ninguno todavía. Cuando un experimento tenga datos suficientes, se mueve aquí con su conclusión: lo que se confirma
pasa a regla (en `reglas/`) y lo que se desmiente se retira.
