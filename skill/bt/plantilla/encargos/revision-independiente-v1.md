# revision-independiente-v1

**Para:** que un agente que no participó diga qué falla en algo recién escrito. **Modelo sugerido:** grande, esfuerzo alto.

```
OBJETIVO
Revisar con ojos nuevos, y sin editar nada, <qué>, y decir qué fallaría o confundiría a <quién lo va a usar>.

CONTEXTO
<Qué es, dónde está, cuál es la idea central del diseño y por qué.>

QUÉ HACER
1. Lee todo: <lista de archivos>.
2. Ponte en el lugar de <dos o tres usuarios concretos> y recorre lo que harían, paso a paso, solo con lo escrito.
   ¿Dónde se atorarían, adivinarían o harían algo distinto de lo que el diseño quiere?
3. Busca en concreto: contradicciones entre archivos; afirmaciones más fuertes que su evidencia; huecos de <el
   mecanismo de seguridad>; instrucciones ambiguas o imposibles de cumplir; texto que sobra.
4. NO opines sobre <estilo, nombres, formato>.

CRITERIO DE TERMINADO
Cada hallazgo señala archivo y frase exacta, explica qué pasaría en la práctica y propone el cambio mínimo.
Si no encuentras nada en un tema, dilo: no inventes hallazgos.

FORMATO DE SALIDA (máximo <N> palabras)
Veredicto en tres renglones · hallazgos por gravedad · resultado de los recorridos · lo que quitarías · lo revisado sin problema.
```

**Segunda ronda:** se le pide al mismo agente comprobar que cada hallazgo quedó cerrado, sin abrir temas nuevos.

**Con varios revisores (variante con agrupado):** todos reportan; un agente del modelo más barato junta los hallazgos
que son el mismo defecto; se verifica en lotes de dos o tres del mismo tema por verificador. Así no se paga varias
veces el mismo defecto. Los hallazgos refutados también se leen antes de archivarlos: a veces señalan un problema de diseño.

**Resultado en tu base:** sin datos todavía.
