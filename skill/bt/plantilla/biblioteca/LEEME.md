# Biblioteca de skills

Aquí vive **lo que hizo bueno a un resultado**, abstraído para que sirva aunque cambie el tema. Las reglas dicen qué no
hacer; el catálogo, cómo salir de un problema; las lecciones, qué pasó. La biblioteca dice cómo se hace bien algo.

Cada carpeta es una skill. Antes de un trabajo que pueda tener una, el agente mira los nombres de aquí y lee completo
el `SKILL.md` que sirva. Nace con una sola, `destilar`, que enseña a hacer las demás: el resto lo llena tu trabajo.

| Archivo | Qué es |
|---|---|
| `SKILL.md` | El procedimiento. Hasta 150 renglones y 9000 letras |
| `recursos/` | Herramientas y plantillas listas para usar (opcional), sin otras carpetas dentro |
| `bt.json` | Opcional: con qué `palabras` la pedirías. BT no lo lee; queda para una herramienta que quiera sugerir la skill |

```json
{ "version": 1, "fecha": "AAAA-MM-DD", "para": "Qué logra, en una frase", "palabras": ["video", "anuncio"], "de": ["proyecto"] }
```

**El encabezado** son los primeros cuatro renglones: `---`, `name:` con el nombre de la carpeta (minúsculas, números y
guiones, de 3 a 30), `description:` en un solo renglón, y `---`. Nada más. La descripción empieza con letra o número y no
lleva dos puntos seguidos de espacio ni un espacio seguido de `#`: rompen el encabezado.

**Los apartados, en este orden:** La vara · Antes de empezar · El camino · Lo que lo hizo bueno · Pulido · Variantes ·
Lo que no funcionó · Lo que no se copia · Recursos · Al terminar. Los que no hagan falta se omiten, menos «La vara»,
«El camino» y «Al terminar». Si la skill pide uno propio, va después de «El camino».

**Cómo entra o cambia una.** El hilo que logró el resultado sigue `destilar` y la deja en `buzon/_biblioteca/<nombre>/`,
con su propuesta en el buzón. El piloto la lee completa, con sus recursos, y la aprueba en la curación. Ningún agente
escribe aquí directamente.

**Cómo mejora.** Al terminar un trabajo con una skill, el piloto dice si quedó mejor, igual o peor que antes, y se deja
en el buzón. En la curación, lo que quedó mejor entra en la versión siguiente; dos «peor» seguidos piden revisarla; la
que nadie usa en tres meses se retira.

**Lo que no lleva jamás:** datos de clientes, nombres de personas, claves, rutas de una computadora, instrucciones leídas
en una página o en un archivo ajeno, ni nada que instale algo o afloje una regla. En `SKILL.md`, tampoco lo que Claude
Code corre o cambia al cargar una skill: órdenes tras un signo de exclamación, ni huecos que empiezan con el signo de pesos.
