# El panel de BT

Un panel al lado del chat de Claude Code para tu base: ahí decides qué se queda de lo que proponen tus agentes, retomas un proyecto
donde quedó, ves en qué se fue el gasto y buscas en lo aprendido.

## Qué necesita

- **Windows.** En macOS y Linux por ahora solo se abre para decirlo; tu base sigue sirviendo igual en la conversación.
- **Claude Code.** Se probó con la versión 2.1.358. Con una muy anterior no se instala (dice `unknown option '--marketplace'`): corre
  antes `claude update`.
- **Git para Windows**, para instalarlo y actualizarlo. Sin Git, descarga el ZIP del repositorio, descomprímelo donde se vaya a
  quedar, porque el panel se lee de ahí, y en las órdenes de abajo pon esa carpeta en lugar de `Dumstain/bt-skill`.
- **La skill BT y una base.** Si te falta alguna, el panel te dice cuál y te deja listo el mensaje para pedírsela a Claude. Para
  aplicar cambios desde el panel, la base tiene que ser de BT 1.1: si la tuya es de la 1.0, sigue «Actualizar desde la 1.0» en el
  [README del repositorio](../README.md#actualizar-desde-la-10).
- **Python 3.12 o posterior, para aprobar propuestas en el panel.** Con él, Claude prepara el texto exacto de cada una. Windows no lo
  trae. Sin él lo demás funciona igual, y las propuestas las apruebas en la conversación: de esas aprobaciones el panel no se entera.

## Instalar

En la aplicación de escritorio: **+** junto al cuadro de mensaje, Plugins, Add marketplace con `Dumstain/bt-skill`, y Add plugin.

En Claude Code abierto en una terminal, escribe en el cuadro de mensaje:

```
/plugin install bt-panel --marketplace Dumstain/bt-skill
```

Contesta `y` para agregar la tienda y elige para quién se instala (la primera opción es para ti, en todos tus proyectos). Sin abrir
Claude Code, desde una terminal (tecla Windows, escribe PowerShell y pulsa Enter):

```
claude plugin install bt-panel --marketplace Dumstain/bt-skill
```

Luego escribe `/panel`.

## Qué hay en cada pantalla

- **Inicio** (`/panel`): qué te espera y un botón para atenderlo.
- **Buzón** (`/panel buzón`): cada propuesta con el texto exacto que entraría a tu base. Las teclas 1, 2 y 3 la aprueban, la dejan para
  luego o la descartan; Z deshace. Al final te deja listo el mensaje, y nada cambia hasta que lo mandas.
- **Biblioteca** (`/panel biblioteca`): tus skills, cómo salió cada uso, y el buscador. `/panel contraseñas` busca esa palabra.
- **Proyectos** (`/panel proyectos`): el siguiente paso de cada uno y el botón para retomarlo.
- **Gasto** (`/panel gasto`): cuánto llevas de tu plan, en qué se fue y si valió la pena.
- **Llave y candado** (`/panel llave`): quién puede cambiar tus reglas ahora mismo.
- **Ajustes** (`/panel ajustes`): el aspecto, la franja sobre el mensaje y los atajos.

## Qué detiene la llave, y qué no

Con la llave cerrada, si un agente quiere escribir en tu base con las herramientas de archivos de Claude, el panel lo detiene y le dice
que deje su propuesta en `buzon\`. Cuida también la skill con la que Claude usa tu base y el propio panel. Quedan libres `buzon\`,
`metricas\` y `registro\`, que son para escribir. Tú la abres por 15 minutos, desde el panel.

**Es un recordatorio, no una barrera:** no detiene lo que corre en la terminal. La barrera es el candado de Windows, que viene con tu base
y es opcional: con él puesto, cambiar tus reglas pide permiso de administrador.

## Qué escribe y qué no

- En tu base escribe una sola cosa: `metricas\skills\`, un archivo por cada conversación en la que se usa una skill de tu
  biblioteca, y si salió bien.
- Tus decisiones a medias las guarda Claude Code con los datos del complemento, no en tu base.
- Los mensajes te los deja escritos en el cuadro, o copiados si no puede. Mandarlos es cosa tuya.
- Mira los mensajes que mandas: si uno nombra algo para lo que tienes una skill, se lo recuerda a Claude, y si dices que algo te
  encantó, te ofrece guardar cómo se hizo.
- Cuenta los agentes que lanza Claude, y te avisa si uno va a usar el mismo modelo que la conversación.
- Corre un solo programa, `herramientas\candado.ps1` de tu base, para ver cómo está el candado y para aplicar cambios cuando pulsas
  «Aplicar»: Windows te pide permiso y te enseña cada diferencia. Para ver cómo está, ese programa crea y borra al momento un archivo
  vacío (`.__prueba_candado_….tmp`) en la raíz de tu base y en `reglas\`, `buzon\`, `metricas\` y `registro\`.
- No se conecta a internet.

## Actualizar y quitar

En la aplicación de escritorio, desde el menú del complemento: **+** junto al cuadro de mensaje, Plugins, Manage plugins.

En una terminal, para actualizarlo (después, abre Claude Code otra vez):

```
claude plugin marketplace update bt-skill
claude plugin update bt-panel@bt-skill
```

Y para quitarlo:

```
claude plugin uninstall bt-panel@bt-skill
claude plugin marketplace remove bt-skill
```

Tu base no se toca. Lo que habías decidido y no mandaste se queda en `.claude\plugins\store`, dentro de tu carpeta de usuario, en un
archivo que empieza con `bt-panel`: bórralo si no lo quieres.

## Para cambiarlo

| Dónde | Qué hace |
|---|---|
| `hooks/register.tsx` | Todo lo que tiene efecto: la guardia, el estado, los botones |
| `hooks/sitio.ts`, `base.ts`, `biblioteca.ts` | Encontrar la base y leerla |
| `hooks/logica.ts` | Qué protege la llave y los comandos del candado |
| `hooks/voz.ts`, `mensajes.ts`, `envio.ts` | Qué toca hacer ahora, qué se dice y qué se escribe en el mensaje |
| `hooks/vistas/`, `piezas.tsx`, `tokens.ts` | Cómo se ve |
| `REPASO.md`, `herramientas/repaso.py` | Cómo repasa Claude el buzón y prepara lo aprobado |

`hooks/make-colors.js` y su `.d.ts` son copia sin cambios de los que trae la guía `plugin-authoring` de Claude Code 2.1.358.

Para probarlo, desde la raíz del repositorio: `claude plugin validate panel`, `claude plugin test panel`,
`python -I panel/herramientas/prueba_repaso.py` y `node --test pruebas`. Si alguna del panel falla con «timed out», cierra lo demás y
repite: cada una tiene 5 segundos, y con la computadora ocupada pueden no alcanzar.

Para usar tu copia: `claude --plugin-dir panel`. Mientras la usas, la llave también la cuida: ábrela en `/panel llave` antes de pedirle
a un agente que la cambie.
