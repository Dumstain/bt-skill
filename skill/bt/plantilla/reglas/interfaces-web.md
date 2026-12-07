# Interfaces web

Versión 1.0. **Reglas iniciales: de ejemplo, hasta que tus proyectos las confirmen o las cambien.** Son principios de
partida; tus preferencias, cuando las confirmes en `piloto/preferencias.md`, pesan más que esta página.

## Diseño

- **El diseño lo decide el hilo principal; la programación se delega.** El que programa recibe valores exactos
  (tokens de diseño, medidas, textos, duraciones), no adjetivos.
- **Empieza por el mundo del tema.** Si el cliente tiene marca, mídela en su sitio (colores, letra, forma de los
  botones) y úsala. Una interfaz genérica se nota.
- **Colores solo como variables, siempre en pareja claro y oscuro.**
- **El color de marca casi nunca sirve tal cual para texto pequeño.** Mide el contraste. Suele funcionar usar dos
  tonos: el exacto para logotipo, contornos y cifras grandes, y uno más oscuro para rellenos con texto blanco.
- **Si el color de marca se parece al de error, el peligro lleva otro tono,** y siempre con ícono y palabra.
- **El anillo de foco se distingue del color de marca** y va separado del borde.
- **Menos cajas.** Solo es tarjeta lo que es un objeto. Las secciones se separan con espacio y título.
- **Una escala corta de letra y de espaciado.** Muchos tamaños de letra distintos son un problema de sistema, no de pantalla.
- **Un logotipo ajeno se usa tal cual** y con permiso de quien dirige el proyecto.
- **En una pieza de identidad** (emblema, cabecera, pantalla de inicio), enseñar dos o tres direcciones distintas y
  simples antes de pulir ninguna. Añadir detalle no la vuelve más impresionante.
- **Verla dibujada antes de mandarla a programar,** con un script de capturas y una página de prueba.

## Experiencia

**Movimiento con propósito.** Una animación explica algo: de dónde viene un elemento, qué cambió, que la acción se
recibió. Si no explica nada, sobra.
- Duraciones cortas: entre 150 y 300 ms para lo cotidiano; algo más solo en transiciones de pantalla completa.
- Entrar desacelerando y salir más rápido de lo que se entró. Nada de rebotes en herramientas de trabajo.
- Animar solo posición, escala y opacidad: lo demás tartamudea en teléfonos modestos.
- Respetar a quien pidió menos movimiento en su sistema: con esa preferencia, cambios instantáneos o un fundido breve.
- Lo que se repite cien veces al día (escanear, guardar) debe sentirse inmediato: la animación no puede hacer esperar.

**Respuesta a cada acción.** Toda acción tiene respuesta visible en menos de una décima de segundo: el botón cambia,
aparece el estado «guardando», la fila se marca. La respuesta aparece junto a donde se actuó, no en otra esquina.
Preferir «deshacer» a «¿estás seguro?» cuando la acción se puede revertir.

**Íconos.** Una sola familia, con el mismo grosor de trazo, en tres tamaños. Un ícono se elige porque describe, no
porque adorna: si hay que adivinarlo, lleva su palabra al lado. Los estados van siempre con ícono, color y palabra.
Un botón que solo tiene ícono lleva su nombre para lector de pantalla y para quien pasa el cursor.

**Estados completos.** Cada pantalla se diseña también vacía, cargando, con error y sin permiso. El estado vacío dice
qué hacer ahora. El error dice qué pasó, con palabras de la persona, y cómo salir.

**Persona y máquina.** Lo primero en pantalla es lo que la persona vino a hacer. Los textos usan sus palabras, no las
del sistema. Se puede usar entera con teclado y con una mano en el teléfono. Los objetivos táctiles miden 44 px.

**Correcta no es buena.** Una interfaz que pasa todas sus pruebas todavía puede ser torpe de usar.
- **El error se impide, no se avisa.** Lo que no se puede hacer no se ofrece, o va desactivado con su razón. La acción
  principal va siempre en el mismo sitio y al alcance del pulgar.
- Antes de darla por terminada, una crítica de diseño aparte sobre capturas de todas las pantallas en teléfono, con el
  usuario real descrito (de pie, con una mano).

## Programación

- `box-sizing: border-box` global desde la primera línea: su ausencia causa desbordes.
- Campos de formulario con letra de 16 px o más: evita el acercamiento automático en iPhone.
- Márgenes laterales que respeten las áreas seguras del teléfono. Tamaños en `rem`.
- Lo que está fijo en pantalla tapa lo que se enfoca: resolverlo con un solo mecanismo global de desplazamiento.

## Verificación

- **Las pruebas sin navegador no ven el diseño.** Muchas comprobaciones pueden pasar con pantallas rotas.
- Capturar en navegador real en teléfono angosto y normal, tableta y dos anchos de escritorio, en claro y en oscuro, y
  con cada rol si la interfaz cambia por rol.
- Un script mide solo lo medible: desborde horizontal, contraste bajo, controles pequeños, errores de consola.
- **Medir, con script. Juzgar, el hilo principal.** Un agente dice «se ve bien» con facilidad. El movimiento no sale en
  una captura: se revisa en vivo o se le pide al piloto. Si algo parece brincar, medirlo cuadro por cuadro antes de
  mandarlo corregir.
- La automatización no basta para la accesibilidad: detecta solo una parte de los problemas y casi nada de foco y
  teclado. A mano: recorrido con teclado, foco visible y no tapado, orden de lectura, nombres de los controles.

## Entrega

- **Nunca construir sobre la carpeta que se está mostrando.** La entrega se actualiza con una orden explícita y pruebas en verde.
- Lo que lleve nombre, logotipo o datos de una empresa se publica privado o compartido con personas concretas.
