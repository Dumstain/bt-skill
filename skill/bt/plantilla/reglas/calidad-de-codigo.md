# Calidad de código y de sistemas

Versión 1.0. Qué significa «terminado» para un sistema: código limpio, pruebas que no se caen y disponible para quien
lo usa. **Reglas iniciales: de ejemplo, hasta que tus proyectos las confirmen o las cambien.** Son práctica
establecida de la profesión, todavía sin evidencia propia.

## Terminado quiere decir

1. Hace lo que la especificación pide, y hay una comprobación automática que lo demuestra.
2. Construye y prueba en limpio, desde una sesión nueva, con un solo comando para cada cosa.
3. Lo revisó alguien que no lo escribió.
4. Se puede volver a la versión anterior.
5. Quien lo va a mantener sabe cómo se despliega, qué vigilar y qué renovar.

## Código limpio

- **Una sola fuente para cada cosa:** colores, medidas, textos y constantes viven en un lugar.
- Nombres que dicen qué es. Funciones cortas que hacen una cosa.
- Sin código muerto: lo que ya no se usa se borra en el mismo cambio.
- El cambio más pequeño que resuelve lo pedido. Reorganizar va aparte y con su propia comprobación.
- Los errores se tratan donde se pueden resolver; al usuario le llega un mensaje con salida, nunca un fallo en bruto.
- Se comenta el porqué, no el qué.

## Pruebas que no se caen

- **Deterministas:** no dependen de la hora, del orden, de la red ni de datos de otra prueba.
- Una prueba que falla a veces se arregla o se quita ese mismo día: una prueba poco fiable enseña a ignorar las pruebas.
- Cada error corregido deja una prueba que lo habría atrapado.
- Las pruebas salen de la especificación, no del código: el caso y el resultado esperado se escriben antes.
- Quien implementa no puede borrar ni debilitar una prueba para que pase.
- Lo que una prueba automática no ve (diseño, movimiento, cámara, teléfonos reales) tiene su revisión escrita.
- Datos de prueba inventados, nunca datos reales.

## Que no se rompa

- Todo cambio pasa por construir y probar antes de entregarse; la entrega es un paso aparte y explícito.
- Dependencias con versión fijada. Actualizarlas es una tarea propia, con pruebas.
- Lo que viene de fuera (usuario, otro sistema, un archivo) se valida al entrar.
- Los cambios a la base de datos van como pasos versionados que se pueden repetir.
- Lo que depende de algo que todavía no se puede usar (un servicio, un aparato, una cuenta) se ensaya con un doble
  que imite la propiedad que importa. Lo que el doble no imita se anota «sin comprobar» y se mide en la primera prueba real.
- Un umbral de alarma, una estimación de tiempo o un consejo automático se fija con una medida real del caso sano.
  Mientras no exista, se escribe como estimación, no dispara alarmas y queda pendiente de calibrar.

## Disponible para los usuarios

- Antes de salir: quién recibe la alerta si se cae, dónde se ve que está sano y cómo se restaura.
- Respaldos probados: se restauró uno de verdad.
- Presupuesto de rendimiento: cuánto puede tardar la primera pantalla y la acción más frecuente, medido en el
  dispositivo más modesto que lo va a usar.
- Funciona con mala conexión o dice con claridad que no hay conexión.
- Las credenciales que caducan tienen dueño y fecha.

## Más con menos

- Antes de añadir una pieza (servicio, biblioteca, agente), preguntar qué pasa si no se añade.
- Medir antes de optimizar; optimizar lo que la medida señala.
- Cada módulo cerrado deja su gasto y su valoración: así el siguiente se planea con datos.
