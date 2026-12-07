# Ciberseguridad de lo que se construye

Versión 1.0. **Reglas iniciales: de ejemplo, hasta que tus proyectos las confirmen o las cambien.** Salen de buena
práctica general, todavía sin probar en un proyecto propio. No sustituye una revisión de seguridad: dice qué no se puede olvidar.

## Antes de escribir código

- **Quién es dueño de cada cosa.** Cuentas, dominio, base de datos y quién paga quedan a nombre de quien va a usar el
  sistema (el cliente, si lo hay), no de quien construye. Anotar un responsable (por puesto) para cuando el constructor ya no esté.
- **Dónde quedan los datos.** País o región del proveedor y si quien usa el sistema (o el cliente, si lo hay) lo acepta.
- **Qué datos son sensibles** y quién puede ver cada uno. De ahí salen los roles.

## Acceso

- **Negado por defecto.** Toda tabla nace con las reglas de acceso activadas y sin permisos; se abre solo lo necesario.
  Las tablas que crea un agente o una interfaz de programación suelen nacer abiertas: comprobarlo cada vez.
- **Las reglas viven en el servidor.** Lo que se oculta en la pantalla no protege nada.
- **Probar como cada rol y como anónimo:** que cada uno lea y escriba solo lo suyo. Dejarlo como prueba automática.
- Inicio de sesión con las cuentas de la organización, limitado a su dominio. Nada de contraseñas propias si se puede evitar.
- Correr el asesor de seguridad o el analizador que ofrezca la plataforma antes de cada entrega.

## Secretos y credenciales

- Nunca en el navegador ni en el repositorio. Una clave pública va en el navegador solo si las reglas de acceso están bien.
- Cuentas de servicio con el permiso mínimo, una por integración.
- **Toda credencial que caduca tiene dueño y fecha.** El riesgo real de una integración pequeña es operativo: un token
  que vence sin aviso o un campo que alguien renombra.

## Integraciones

- Las llamadas a otros sistemas salen del servidor, nunca del navegador.
- Un aviso que llega de fuera se verifica (firma o secreto compartido) y se procesa una sola vez aunque llegue repetido.
- Preferir un solo sentido y un dueño por dato. La sincronización en dos sentidos trae bucles y conflictos.
- Guardar un registro de cada ejecución y de cada error, y que alguien lo reciba.

## Datos

- Validar en el servidor todo lo que entra. Consultas con parámetros, nunca armadas con texto.
- Historial de cambios para lo que importa: quién, qué y cuándo.
- Respaldos comprobados: saber qué incluyen y qué no, y haber restaurado uno de prueba.

## Agentes dentro del proyecto

- Una herramienta que da a un agente acceso a la base de datos se usa en solo lectura y limitada a un proyecto de pruebas.
- El agente no trabaja contra producción.
- La revisión de seguridad la hace un agente distinto del que programó, de solo lectura, antes de entregar.

## Antes de entregar

Revisión de seguridad de los cambios, dependencias con versión fijada, sin secretos en el historial, reglas de acceso
probadas por rol, y un responsable (del cliente, si lo hay) que sabe qué renovar y cuándo.

## Controles y permisos altos

- Todo control de acceso lo ataca alguien distinto de quien lo escribió, antes de darlo por bueno.
- Lo que corre con permisos altos no carga nada que un proceso normal pueda dejar plantado.
- Una herramienta que aprueba, registra o audita cambios registra solo lo que enseñó y se aprobó. Un cambio «de
  presentación» a una herramienta así se compara renglón por renglón con la instalada antes de aceptarlo.
- El script del candado no lo instala un agente: se deja preparado en el buzón y lo instala el piloto.
