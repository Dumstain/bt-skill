# diagnostico-solo-lectura-v1

**Para:** saber qué está hecho, a medias o sin hacer frente a una especificación, sobre todo al retomar un trabajo.
**Modelo sugerido:** mediano, esfuerzo alto.

```
OBJETIVO
Determinar, punto por punto, qué partes de <secciones de la especificación> están hechas, a medias o sin hacer en el
estado actual de <carpeta>. Es un diagnóstico de SOLO LECTURA: no arregles nada.

CONTEXTO
<Qué es el proyecto, dónde están las fuentes, cómo se construye y se prueba, dónde está la especificación.>

DECISIONES YA TOMADAS (literales)
1. ...

LO QUE YA SE SABE
<Qué se terminó y está comprobado; qué quedó interrumpido.>

QUÉ PUEDES Y NO PUEDES TOCAR
- Solo lectura en <fuentes y especificación>.
- Puedes ejecutar <construir, probar, capturar>. Escribe temporales solo en <carpeta temporal>.

QUÉ HACER
1. Construye y prueba; anota la última línea textual de las pruebas.
2. Clasifica CADA punto: HECHO, A MEDIAS, SIN HACER o DISTINTO, con archivo y línea, o la ausencia comprobada con una búsqueda.
3. Busca restos de trabajo a medias.
4. <Capturas o medidas concretas, con sus metas.>

Antes de reportar algo como comprobado, ejecuta la comprobación real. Haz solo lo pedido.

FORMATO DE SALIDA (máximo <N> palabras)
Estado general · tabla punto → estado → evidencia · restos a medias · defectos visibles · salida de las pruebas · rutas.
Marca INCIERTO lo que no pudiste revisar.
```

**Resultado en tu base:** sin datos todavía. Anótalo en `metricas/tareas.jsonl` con `plantilla` igual al nombre de este encargo.
