# Plantilla de encargo a un agente

Un agente nuevo no ve nada de la conversación. Todo lo que necesita va aquí. Copia, llena y borra lo que no aplique.
Un encargo completo cuesta pocas líneas y se ahorra el retrabajo: es de las formas más baratas de gastar menos tokens.

```
OBJETIVO
<Una frase: qué debe existir al terminar.>

CONTEXTO
<Tres a seis renglones: qué es el proyecto, dónde están los archivos, cómo se construye y se prueba.>

QUÉ PUEDES TOCAR
- Editar: <archivos>
- Solo leer: <archivos>
- Prohibido: <carpetas de entrega, datos reales, configuración>

DECISIONES YA TOMADAS (literales; no las reabras)
1. <...>

LO QUE YA SE DESCARTÓ O YA SE SABE
- <para que no lo repita>

QUÉ HACER
1. <pasos o puntos de la especificación, con ruta y sección>

CRITERIO DE TERMINADO
- <algo que se pueda comprobar: un comando y su resultado esperado, una medida, una captura>

Antes de reportar algo como hecho, ejecuta la comprobación real y basa tu respuesta en esa salida. Si no pudiste
ejecutar algo, dilo y explica por qué.
Haz solo lo pedido: no agregues funciones, pruebas, documentación ni reorganizaciones que no se pidieron. Si una
prueba falla, corrige el código; nunca borres ni debilites la prueba.
Si algo es ambiguo o choca con lo que encuentras, detente y dilo en vez de adivinar.

FORMATO DE SALIDA (máximo <N> palabras)
1. Qué hiciste, punto por punto.
2. El comando de comprobación y su salida textual.
3. Lo que quedó pendiente y por qué.
4. Dónde te apartaste del encargo y por qué.
```

## Por qué cada parte

- **Decisiones literales:** resumidas se deforman; un agente con una decisión vieja produce trabajo que hay que tirar.
- **Criterio verificable:** sin él, el agente decide solo cuándo terminó, y suele decidir pronto.
- **Los tres párrafos fijos:** los modelos pequeños a veces reportan como hecho lo que no comprobaron, y los medianos
  agregan cosas que nadie pidió.
- **Salida corta:** lo que vuelve al hilo principal ocupa su memoria de trabajo; lo largo va a un archivo y se devuelve la ruta.
- **Modelo y esfuerzo:** se fijan al lanzar el agente, no dentro del texto.
