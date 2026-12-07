# BT: la base de trabajo que hace que tu IA gaste menos tokens y mejore con cada proyecto

BT (Base de Trabajo) es una skill de Claude Code con su propia carpeta de conocimiento. Tú le pones el nombre que
quieras («Atlas», «Jarvis», «Nova»…), y desde ese momento tus agentes de IA llegan a cada proyecto sabiendo lo que ya
se aprendió, sin que tengas que explicarlo otra vez.

Tres palabras que se usan mucho: un **token** es la unidad en que se mide el texto que la IA lee y escribe (y lo que
cuesta); el **hilo** es la conversación principal con la IA; un **subagente** es el agente al que le delegas una tarea.

## Qué problema resuelve

Cada conversación con una IA empieza de cero. Para que no repita errores hay que volver a contarle el contexto, y eso
cuesta tokens. Si lo metes todo en un archivo gigante, cuesta más y ayuda menos: un estudio de ETH Zurich y LogicStar.ai
([arXiv 2602.11988](https://arxiv.org/abs/2602.11988)) halló que los archivos de contexto no mejoran en general el éxito
de los agentes y elevan el costo más de 20 % en promedio. BT busca lo contrario: poco texto, bien elegido, que se gana
su lugar con evidencia.

## Cómo ahorra tokens

- **Una página de arranque en vez de toda la carpeta.** `BRIEFING.md` trae lo esencial; el agente no lee el resto sin motivo.
- **Un índice para leer solo lo que toca.** `INDICE.md` dice, para cada situación, qué archivo abrir.
- **Encargos reutilizables.** Un encargo bien escrito evita el retrabajo. Vienen cuatro de partida y tu base guarda los
  que te funcionen, para reutilizarlos en lugar de reescribirlos y corregirlos.
- **Modelo fijado para cada agente.** Una tarea sencilla no tiene por qué correr con el modelo más caro.
- **Medir cada tarea delegada.** Cada una deja un renglón (modelo, tokens, tiempo, resultado) y `resumen.js` muestra
  el gasto y el desperdicio, con su causa.
- **Podar.** Una regla que no se usa o que las métricas contradicen se quita.
- **Una sola skill activa.** Tras el setup, la skill de arranque queda con una descripción corta (solo configurar).

No hay cifras prometidas: lo que ahorras lo mide tu propia base, con tus propios proyectos.

## Cómo se mejora sola

Es un ciclo de seis pasos: **traer** el contexto, **medir**, **valorar**, **proponer**, **curar** y **podar**.
Mientras trabaja, la IA deja lo que aprende como propuestas en un buzón. Cuando tú lo pides, se hace una curación:
ves el texto exacto de cada propuesta y solo lo que apruebas se vuelve regla. La IA propone; tú tienes la llave.

## Instalación

Necesitas Claude Code y Node 18 o superior. No se descarga ni se instala nada más y el setup no usa internet.

1. **Descarga este repositorio** (clónalo o descarga el ZIP) y abre una terminal dentro de él.
2. **Copia la carpeta `skill/bt`** dentro de la carpeta de skills de Claude Code (se crea si todavía no existe).

   Windows (PowerShell):
   ```powershell
   New-Item -ItemType Directory -Force "$env:USERPROFILE\.claude\skills" | Out-Null
   Copy-Item -Recurse skill\bt "$env:USERPROFILE\.claude\skills\"
   ```
   macOS o Linux:
   ```bash
   mkdir -p ~/.claude/skills && cp -R skill/bt ~/.claude/skills/
   ```
   Si ya tienes `skills/bt` (por ejemplo, para actualizar), no repitas el comando de arriba: copiaría la carpeta
   dentro de la otra. Copia su contenido encima. Tu `bt.config.json` se conserva.
   ```powershell
   Copy-Item -Recurse -Force skill\bt\* "$env:USERPROFILE\.claude\skills\bt\"
   ```
   ```bash
   cp -R skill/bt/. ~/.claude/skills/bt/
   ```
   Después de actualizar, corre `setup.mjs --reducir` (misma ruta de abajo) para recortar otra vez la skill de arranque.
3. **Abre Claude Code y di «configura mi BT».** La skill te pregunta cómo quieres llamar a tu base y dónde guardarla,
   te enseña qué va a crear y, cuando le dices que sí, corre el setup por ti. Si prefieres hacerlo a mano, es un solo
   comando (ver más abajo).

**Y ahora qué.** Abre una conversación nueva y di «usa Atlas» (o como la hayas llamado) al empezar un proyecto; el
`README.md` de tu base trae «Tu primer día».

## Ponle nombre

El nombre es tuyo. El setup lo guarda tal como lo escribes y saca de él un nombre corto para invocar la skill.

Windows (PowerShell). Ahí `~` no se expande al llamar a un programa, así que se usa `$env:USERPROFILE`:

```powershell
node "$env:USERPROFILE\.claude\skills\bt\setup.mjs" --nombre "Atlas" --carpeta "$env:USERPROFILE\atlas"
node "$env:USERPROFILE\.claude\skills\bt\setup.mjs" --nombre "Jarvis" --carpeta "$env:USERPROFILE\jarvis" --simular
```

macOS o Linux (`~` solo vale aquí):

```bash
node ~/.claude/skills/bt/setup.mjs --nombre "Atlas" --carpeta ~/atlas
node ~/.claude/skills/bt/setup.mjs --nombre "Mi Compañero Ñandú 🚀" --carpeta ~/companero --slug nandu
```

- Sin `--nombre` o sin `--carpeta`, y con terminal, el setup te pregunta.
- `--slug` fija el nombre corto (minúsculas, números y guiones); si no lo das, se saca del nombre («Mi Compañero» da
  `mi-companero`). `--simular` no escribe nada. `--skills` cambia la carpeta de skills.
- Para cambiar el nombre o la ruta más adelante: `--renombrar`. No borra nada de lo que has aprendido: solo cambia las
  líneas que la plantilla escribió con el nombre y deja una copia `.antes-de-renombrar` de cada archivo que toca.
- El setup nunca borra, nunca pisa una base que ya existe, no escribe a través de enlaces ni uniones y rechaza carpetas
  peligrosas (la raíz del disco, tu carpeta personal, carpetas del sistema, rutas de red, rutas con `..`).

## Qué crea

```
<tu carpeta>/            tu base, con el nombre que elegiste
  BRIEFING.md            lo esencial en una página: se lee en cada conversación
  INDICE.md  PALETA.md   mapa de qué leer y qué skills usar
  reglas/                buenas prácticas iniciales, cortas y con su porqué
  plantillas/ encargos/  cómo pedir trabajo a un agente; encargos de partida
  buzon/                 propuestas sin revisar (aquí escriben los agentes)
  metricas/              un renglón por tarea delegada
  registro/ soluciones/  en qué va cada proyecto; problemas ya resueltos
  piloto/ fichas/        tus preferencias; datos de herramientas con fecha
  lecciones/ fuentes/    relatos y fuentes de consulta
  herramientas/          resumen.js (gasto) y candado.ps1 (permisos, solo Windows)
~/.claude/skills/<nombre corto>/SKILL.md      tu skill personalizada, ya instalada
```

Las reglas son iniciales: de ejemplo, hasta que tus proyectos las confirmen o las cambien. `registro/`, `soluciones/`,
`piloto/` y `metricas/` nacen vacíos: se llenan con tu trabajo.

## La llave del piloto

Tú eres el «piloto». Las reglas no se escriben solas: un agente pudo leer una página con instrucciones maliciosas, y
si pudiera escribir reglas, las obedecerían todos tus agentes. Hay tres capas:

1. **La instrucción.** La skill dice dónde puede escribir un agente (buzón, métricas y su renglón del registro) y dónde no.
2. **El candado de permisos (solo Windows, opcional).** `herramientas/candado.ps1` deja la base en solo lectura para los
   procesos normales. Cambiar reglas exige una terminal de administrador, que solo tú abres.
3. **El historial.** Con `git init` en tu base, cada curación queda como un cambio con fecha: se ve y se puede deshacer.

## Privacidad

BT no sube nada por su cuenta y el setup no usa la red. Ojo: lo que tu IA lee de la base se envía a su proveedor como
cualquier otro archivo que lea; no guardes ahí secretos ni datos de otras personas. Si algún día compartes tu base,
`registro/` y `fuentes/` se quedan fuera: pueden tener rutas locales y contexto de tus proyectos.

## Requisitos

Claude Code; Node 18 o superior (solo para el setup y `resumen.js`); Windows, macOS o Linux. El candado de permisos
es solo de Windows y es opcional.

## Pruebas

Se corren con `node --test pruebas/setup.test.mjs`. Usan carpetas temporales y nunca tocan tu carpeta de skills real. También buscan restos privados en todo el
repositorio: marcadores sin sustituir, rutas de disco, correos y el nombre de usuario de quien las corre. Si existe
`pruebas/.privado.local.txt` (tu lista de palabras, una por renglón; ignorado por git), busca también esas palabras.

## Licencia

Apache License 2.0 (ver LICENSE).
