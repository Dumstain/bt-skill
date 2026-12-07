# Trabajo con agentes

Versión 1.0. Reglas **iniciales: de ejemplo, hasta que tus proyectos las confirmen o las cambien.** Son práctica
razonada, no medición propia. Cuando un proyecto confirme una, se anota en `CAMBIOS.md`; cuando una estorbe, se poda.

## 1. Delegar solo cuando conviene

Delegar gana en tres casos: trabajo que avanza en paralelo, trabajo que no cabe en una conversación y trabajo
rutinario de mucho volumen. Pierde cuando cada paso depende del anterior.

- **No** poner a varios agentes a escribir a la vez sobre los mismos archivos: se pisan y el resultado suele ser peor
  que el de uno solo.
- **Sí** repartir lo que lee mucho y devuelve poco: búsquedas, inventarios, resúmenes de pruebas, revisiones.
- Más agentes no es la palanca. Las que rinden son un encargo preciso y un juez estricto.
- **Lo que el encargo afirma se comprueba antes de escribirlo:** qué hace un código que ya existe, abriendo el
  archivo; cómo se llama a un servicio externo, en su documentación oficial. Un encargo con una afirmación falsa
  hace trabajar a un agente en la dirección equivocada, y se paga dos veces.

## 2. Qué modelo para qué

Ajusta los nombres a los modelos que tengas; lo que importa es el reparto: lo barato para lo mecánico, lo caro para lo ambiguo.

| Tarea | Modelo | Esfuerzo |
|---|---|---|
| Diseño, decisiones ambiguas, encargo de cada tarea, juzgar capturas, aceptar o rechazar | El más capaz (hilo principal) | alto al diseñar, medio al coordinar |
| Implementar código ya especificado | Mediano (por ejemplo Sonnet) | medio; alto si es largo o con casos límite |
| Buscar, inventariar, resumir salidas, cambios mecánicos en un archivo | Pequeño (por ejemplo Haiku) | bajo a medio |
| Errores difíciles, cambios que cruzan archivos, código de seguridad, revisión contra la especificación | Grande (por ejemplo Opus) | alto |
| Investigación en la web | Mediano para buscar y leer; grande para integrar | medio |

- **Fijar siempre el modelo y el esfuerzo al lanzar un agente.** Sin modelo, hereda el del hilo principal, que es el
  más caro, y puede pasar sin que nadie lo decida. Sin esfuerzo fijado, la tarea no sirve para los experimentos.
- Antes de cambiar de modelo, probar a cambiar el esfuerzo.
- Esta tabla es una hipótesis razonada. `metricas/tareas.jsonl` y `EXPERIMENTOS.md` existen para corregirla.

## 3. Serie y paralelo

- Lo que escribe en archivos compartidos va en serie, con un solo dueño por archivo a la vez.
- Lo que solo lee o revisa puede ir en paralelo; más agentes a la vez piden más memoria y más tiempo de revisión: empieza con pocos y sube mientras el equipo aguante.
- Para no esperar al que escribe: lo que solo lee trabaja sobre una copia en un punto fijo del historial, y lo que se
  mira se sirve desde una copia construida aparte.
- Sin control de versiones no hay forma de aislar ni de deshacer: proponerlo al empezar el proyecto.
- A un investigador, pocas preguntas: con diez temas en un encargo, el agente se queda sin presupuesto y deja huecos.
  Mejor dos agentes con seis preguntas cada uno.

## 4. Quien construye no se evalúa

Los agentes tienden a dar por bueno su propio trabajo. Deciden, en este orden:

1. Las pruebas automáticas, que el que implementa no puede debilitar.
2. La evidencia: el comando ejecutado y su salida real, o una medida. Nunca un «todo pasa».
3. Un revisor aparte, de solo lectura y con alcance acotado. Decirle qué omitir (por ejemplo, estilo). Con varios
   revisores: juntar los repetidos antes de verificar, y verificar en lotes, para no pagar varias veces el mismo defecto.
4. El hilo principal acepta o rechaza. Comprueba él mismo al menos lo que el agente dijo no haber probado.

Máximo dos o tres rondas de revisión. Si tras dos correcciones sigue mal, el problema es el encargo: reescribirlo.
Cuando varios revisores reportan síntomas parecidos, pedir la causa raíz antes de listar arreglos.

## 5. El estado vive en archivos

Un plan corto, los pendientes con su criterio de terminado y las decisiones tomadas van en archivos del proyecto.
La conversación se resume y se pierde; los agentes nuevos empiezan sin ella. Pocos archivos y cortos.
Si una decisión cambia mientras hay agentes trabajando, pedir a quien consolida que reconcilie de forma explícita.

## 6. Incrementos pequeños que dejan todo en verde

Pedir que se construya y se pruebe después de cada incremento. Así una interrupción no deja el proyecto roto.
Un script con rutas de Windows, barras invertidas o comillas se guarda en un archivo y se ejecuta desde ahí; no se
pega dentro del comando. Después de un reemplazo automático en varios archivos, releer las líneas cambiadas.

## 7. Recursos de la computadora

El cómputo de los agentes es remoto, pero lo que lanzan sí pesa en tu equipo: navegador sin ventana, intérpretes,
contenedores, programas de oficina. Medir la memoria libre antes de cada tanda y ajustar a lo medido, no a un tope
fijo; un solo navegador a la vez. Lo que se agota primero suele ser el tiempo de revisión.

## 8. Antes de empezar un proyecto

- Preguntar qué sistemas ya guardan los datos que se van a usar y quién administra las plataformas involucradas (si hay un cliente, su área de sistemas).
- Cerrar las decisiones grandes (plataforma, identidad, alcance) antes de lanzar agentes.
- Avanzar primero lo que no depende de un tercero, y dejar escrito qué se hace si el tercero no llega.

## 9. Al pausar y al retomar

- Pausar: detener lo que corre, comprobar que no queden procesos ni candados huérfanos, y dejar escrito qué quedó
  hecho, a medias y sin empezar.
- Retomar: empezar por un diagnóstico de solo lectura contra la especificación; no confiar en la memoria de la conversación.
