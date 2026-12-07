# Encargos de partida

Textos de encargo que se pueden reutilizar, con su resultado. Vienen cuatro de partida y tu base guarda los que te
funcionen. Sirven de punto de partida: copia, adapta y anota en la
métrica de la tarea qué plantilla usaste (`plantilla`), para que el resumen diga cuál funciona mejor. Reutilizar un
encargo que ya funcionó ahorra tokens: no hay que volver a descubrir qué le faltaba al texto.

La estructura general está en `plantillas/encargo.md`. Aquí van las variantes por tipo de tarea.
Los resultados se actualizan en cada curación con `node herramientas/resumen.js`.

| Plantilla | Para qué | Modelo sugerido | Resultado en tu base |
|---|---|---|---|
| `implementacion-v1` | Programar algo ya especificado, con su caso de prueba dentro del encargo | Mediano | Sin datos todavía |
| `investigacion-web-v2` | Investigar un tema en la web con pocas preguntas | Mediano | Sin datos todavía |
| `diagnostico-solo-lectura-v1` | Comparar el estado del código contra la especificación, sin editar | Mediano, esfuerzo alto | Sin datos todavía |
| `revision-independiente-v1` | Que un agente que no participó busque fallas, sin editar | Grande, esfuerzo alto | Sin datos todavía |

Los resultados están en blanco a propósito: estos encargos son punto de partida, todavía sin medir en tu base.
Cuando los uses, anota qué pasó y la curación actualizará la tabla.

## Lo que tienen en común los encargos que salen bien

- Dicen qué se puede tocar y qué no, con rutas.
- Traen las decisiones ya tomadas como lista literal.
- El criterio de terminado es un comando con su resultado esperado, o una lista de cosas que se pueden contar.
- Piden separar lo comprobado de lo supuesto y declarar lo que no se pudo hacer.
- Limitan el tamaño de la respuesta.
- Los de implementación llevan el caso de prueba con los números esperados **dentro del encargo**: así la prueba
  sale de lo que se pidió y no de lo que el agente programó.

## Errores frecuentes

- Muchos temas en un solo encargo de investigación: el agente agota su presupuesto de consultas y deja huecos.
- No fijar el modelo: los agentes heredan el más caro.
- Lanzar revisores con una hipótesis de diseño que cambia mientras trabajan.
