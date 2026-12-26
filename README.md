# BT: la base de trabajo que hace que tu IA gaste menos tokens y mejore con cada proyecto

BT (Base de Trabajo) es una skill de Claude Code con su propia carpeta de conocimiento. Tú le pones el nombre que
quieras («Atlas», «Jarvis», «Nova»…), y desde ese momento tus agentes de IA llegan a cada proyecto sabiendo lo que ya
se aprendió, sin que tengas que explicarlo otra vez.

Un **token** es la unidad en que se mide (y se cobra) el texto que la IA lee y escribe. Un **subagente** es el agente al
que tu conversación principal le delega una tarea.

## Qué problema resuelve

Cada conversación con una IA empieza de cero. Para que no repita errores hay que volver a contarle el contexto, y eso
cuesta tokens. Si lo metes todo en un archivo gigante, cuesta más y ayuda menos: un estudio de ETH Zurich y LogicStar.ai
([arXiv 2602.11988](https://arxiv.org/abs/2602.11988)) halló que los archivos de contexto no mejoran en general el éxito
de los agentes y elevan el costo más de 20 % en promedio. BT busca lo contrario: poco texto y bien elegido.

## Cómo ahorra tokens

- **Leer solo lo que toca.** `BRIEFING.md` trae lo esencial en una página; `INDICE.md` dice qué más abrir en cada caso.
- **Encargos reutilizables.** Vienen cuatro de partida y tu base guarda los que te funcionen, en vez de reescribirlos.
- **Modelo fijado para cada agente.** Una tarea sencilla no tiene por qué correr con el modelo más caro.
- **Medir y podar.** Cada tarea delegada deja un renglón y `resumen.js` muestra el gasto. Lo que no sirve se quita.

Sin cifras prometidas: lo que ahorras lo mide tu propia base.

## Cómo se mejora sola

Es un ciclo de siete pasos: **traer** el contexto, **medir**, **valorar**, **abstraer**, **proponer**, **curar** y **podar**.
Mientras trabaja, la IA deja lo que aprende como propuestas en un buzón. Cuando tú lo pides, se hace una curación:
ves el texto exacto de cada propuesta y solo lo que apruebas se vuelve regla. La IA propone; tú tienes la llave.

## La biblioteca: que lo excepcional se repita

Las reglas evitan errores. La biblioteca guarda **cómo se logró algo que quedó muy bien**, separado de su tema. Un ejemplo
inventado: en el video de una panadería, los cortes caían justo cuando el pan salía del horno, y encantó. «Corta cuando
sale el pan» no sirve para otro video. Se guarda la función que cumplía: «cada corte cae en un gesto o en un golpe de la
música». Con eso, el video de un curso de programación empieza donde terminó el de la panadería.

Di «guarda cómo se hizo» cuando algo te encante. La IA sigue `destilar`, la única skill que trae la biblioteca: junta la
evidencia, abstrae y prueba con otro tema si de verdad ayuda. Tú apruebas lo que entra. Las demás salen de tu trabajo.

## El panel: tu base a la vista

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="imagenes/panel-oscuro.png">
  <img src="imagenes/panel-claro.png" alt="Dos pantallas del panel con una base de ejemplo llamada Atlas: el inicio, con el buzón, la biblioteca, los proyectos y el gasto, y una propuesta con sus botones Aprobar, Luego y Descartar">
</picture>

Es opcional y, por ahora, solo para Windows. Vive al lado del chat de Claude Code: lees cada propuesta con calma y decides con una
tecla, retomas un proyecto donde quedó, ves en qué se fue el gasto y buscas en lo aprendido. Lo de la imagen es un ejemplo inventado.

Instala primero la skill (abajo). El panel pide además Git para instalarse, Python 3.12 o posterior para aprobar desde él (sin Python,
apruebas en la conversación) y una base de BT 1.1 para aplicar cambios. En Claude Code, abierto en una terminal, escribe:

```
/plugin install bt-panel --marketplace Dumstain/bt-skill
```

En la aplicación de escritorio: **+** junto al cuadro de mensaje, Plugins, Add marketplace con `Dumstain/bt-skill`, y Add plugin.
Luego escribe `/panel`. Qué hace cada pantalla, qué escribe y cómo se quita: [panel/README.md](panel/README.md).

## Instalación

**Requisitos:** Claude Code y Node 18 o superior, en Windows, macOS o Linux. No se instala nada más y el setup no usa internet.

1. **Descarga este repositorio** (clónalo o descarga el ZIP) y abre una terminal dentro de él.
2. **Copia la carpeta `skill/bt`** dentro de la carpeta de skills de Claude Code (se crea si todavía no existe).
   ```powershell
   # Windows (PowerShell)
   New-Item -ItemType Directory -Force "$env:USERPROFILE\.claude\skills" | Out-Null
   Copy-Item -Recurse skill\bt "$env:USERPROFILE\.claude\skills\"
   ```
   ```bash
   # macOS o Linux
   mkdir -p ~/.claude/skills && cp -R skill/bt ~/.claude/skills/
   ```
   Si ya tienes `skills/bt`, no repitas esto: ve a «Actualizar desde la 1.0».
3. **Abre Claude Code y di «configura mi BT».** La skill te pregunta cómo quieres llamar a tu base y dónde guardarla,
   te enseña qué va a crear y, cuando le dices que sí, corre el setup por ti.
4. **Abre una conversación nueva y di «usa Atlas»** (o como la hayas llamado) al empezar un proyecto. El `README.md` de tu
   base trae «Tu primer día».

## Actualizar desde la 1.0

Descarga la versión nueva (o `git pull`), abre una terminal dentro de ella, copia su contenido encima (tu `bt.config.json` se
conserva) y corre `--actualizar`. Con `--simular`, solo enseña qué haría; si instalaste con `--skills`, repítelo aquí.
```powershell
Copy-Item -Recurse -Force skill\bt\* "$env:USERPROFILE\.claude\skills\bt\"
node "$env:USERPROFILE\.claude\skills\bt\setup.mjs" --actualizar
```
```bash
cp -R skill/bt/. ~/.claude/skills/bt/ && node ~/.claude/skills/bt/setup.mjs --actualizar
```

Agrega lo que te falte y pone al día tu skill, el candado y el resumen, si no los cambiaste. No pisa nada tuyo: dice qué archivos
traen texto nuevo, y si cambiaste tu skill deja la nueva al lado, con `.nuevo`, para que Claude pase tus cambios a ella.

**Con el candado puesto** (cómo se corre, arriba de `herramientas/candado.ps1`, en tu base): Abrir; `--actualizar`, que se detendrá
en tu skill instalada, porque el de la 1.0 la cierra y no la abre; Abrir otra vez, ya con el nuevo; `--actualizar`; y Cerrar.

**Nuevo en la 1.1:** la biblioteca y su skill `destilar`; `--actualizar`; y **un candado corregido: si usas el de la 1.0,
actualízalo.** Aquel solo enseñaba 40 renglones de cada archivo nuevo y podía decir «sin diferencias» de uno que sí cambiaba.

## Ponle nombre

El setup guarda el nombre tal como lo escribes y saca de él uno corto para la skill. Para correrlo a mano:

```powershell
# Windows (PowerShell): ahí ~ no se expande, así que se usa $env:USERPROFILE
node "$env:USERPROFILE\.claude\skills\bt\setup.mjs" --nombre "Atlas" --carpeta "$env:USERPROFILE\atlas"
```
```bash
# macOS o Linux
node ~/.claude/skills/bt/setup.mjs --nombre "Atlas" --carpeta ~/atlas
```

- Si falta un dato, te lo pregunta. `--slug` fija el nombre corto (minúsculas, números y guiones). `--simular` no escribe
  nada. `--skills` cambia la carpeta de skills.
- Para cambiar el nombre o la ruta: `--renombrar`. No borra nada y deja una copia de cada archivo que toca.
- El setup nunca borra, nunca pisa una base que ya existe, no escribe a través de enlaces ni uniones y rechaza carpetas
  peligrosas (la raíz del disco, tu carpeta personal, carpetas del sistema, rutas de red, rutas con `..`).

## Qué crea

```
<tu carpeta>/            tu base, con el nombre que elegiste
  BRIEFING.md            lo esencial en una página: se lee en cada conversación
  INDICE.md  PALETA.md   mapa de qué leer y qué skills usar
  reglas/                buenas prácticas de ejemplo, hasta que tus proyectos las confirmen o las cambien
  plantillas/ encargos/  cómo pedir trabajo a un agente; encargos de partida
  buzon/                 propuestas sin revisar (aquí escriben los agentes)
  metricas/              un renglón por tarea delegada
  registro/ soluciones/  en qué va cada proyecto; problemas ya resueltos
  biblioteca/            skills: cómo se logró lo excepcional, para usarlo con otro tema
  piloto/ fichas/        tus preferencias; datos de herramientas con fecha
  lecciones/ fuentes/    relatos y fuentes de consulta
  herramientas/          resumen.js (gasto) y candado.ps1 (permisos, solo Windows)
~/.claude/skills/<nombre corto>/SKILL.md      tu skill personalizada, ya instalada
```

## La llave del piloto

Tú eres el «piloto». Las reglas no se escriben solas: un agente pudo leer una página con instrucciones maliciosas, y
si pudiera escribir reglas, las obedecerían todos tus agentes. Hay tres capas:

1. **La instrucción.** La skill dice dónde puede escribir un agente (buzón, métricas y su renglón del registro) y dónde no.
2. **El candado de permisos (solo Windows, opcional).** `herramientas/candado.ps1` deja la base en solo lectura para los
   procesos normales. Cambiar reglas exige abrirlo como administrador, y eso solo lo haces tú. Antes te enseña cada cambio,
   y completo cada archivo nuevo. Rechaza lo que no se puede enseñar entero: enlaces, archivos que no son texto,
   caracteres que no se ven o más renglones de los que caben en la ventana.
3. **El historial.** Con `git init` en tu base, cada curación queda como un cambio con fecha: se ve y se puede deshacer.

## Privacidad

BT no sube nada por su cuenta y el setup no usa la red. Las herramientas de `destilar` buscan en las
conversaciones guardadas en tu computadora; tapan los correos y claves que reconocen, no los nombres. Ojo: lo que tu IA
lee se envía a su proveedor; no guardes en la base secretos ni datos de otras personas. Si algún día la compartes,
`registro/` y `fuentes/` se quedan fuera: pueden tener rutas locales y contexto de tus proyectos.

## Pruebas

Usan carpetas temporales: nunca tocan tu base ni tu carpeta de skills real. `node --test pruebas/setup.test.mjs` prueba el setup y
el resumen, y busca restos privados en el repositorio (también las palabras de `pruebas/.privado.local.txt`, una por renglón, que git
ignora). `node --test pruebas/candado.test.mjs` prueba el candado; sin Windows o sin Git, se salta. Las del panel, en su README.

## Licencia

Apache License 2.0 (ver LICENSE).
