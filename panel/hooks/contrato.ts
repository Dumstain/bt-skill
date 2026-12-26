// Lo que cada vista recibe. Una vista es una función pura: (lienzo, modelo, acciones) => árbol.
// Ninguna vista toca `$`: todo lo que hace pasa por `Acciones`, que arma register.tsx.
import type { Elements, RenderSurface } from 'claude-code'

import type {
  BtArticulo,
  BtBase,
  BtBloqueo,
  BtBusqueda,
  BtComo,
  BtConteo,
  BtDatos,
  BtDecision,
  BtGrupo,
  BtLectura,
  BtPantalla,
  BtSitio,
  BtUltima,
  BtUso,
  BtValor,
  BtValoracion,
  BtVoto,
} from '../types'
import type { FormaOjo } from './emblema.js'
import type { Envio } from './envio.js'

type Escritorio = Elements['desktop']

/** Los elementos que usan las vistas. En la terminal un `Svg` sale vacío: toda vista funciona sin dibujos (ver `dibujo`). */
export type Tabla = Pick<Escritorio, 'Box' | 'Text' | 'Button' | 'Input' | 'Select' | 'Markdown' | 'Link'> & {
  Svg?: Escritorio['Svg']
}

export type Lienzo = {
  ui: Tabla
  superficie: RenderSurface
  /** Ancho útil en celdas (un carácter): por debajo de 46 es una columna angosta. */
  columnas: number
}

export type Ojo = { forma: FormaOjo; color: string; glifo: string; nombre: string }

export type Modelo = {
  /** Qué falta para tener una base. Si no es `lista`, solo se enseña el inicio, y `datos` es null. */
  sitio: BtSitio
  /** La base de quien usa el panel. En `sin-carpeta`, la que no se encontró; null si no se sabe cuál es. */
  base: BtBase | null
  /** El archivo que dice dónde está la base; '' fuera de Windows. */
  config: string
  /** null = todavía no se ha leído la base. */
  datos: BtDatos | null
  pantalla: BtPantalla
  ojo: Ojo
  /** Hora actual, en ms: para fechas relativas y la cuenta de la llave. */
  ahora: number
  /** Vencimiento de la llave si está abierta; null si está cerrada. */
  hasta: number | null
  /** Lo decidido que sigue en pie. */
  decisiones: Record<string, BtDecision>
  /** Lo que el piloto había decidido y hay que volver a preguntarle, porque el texto o el repaso cambiaron. */
  caducas: Record<string, BtDecision>
  ultima: BtUltima | null
  /** Qué se ha hecho con lo decidido: nada, escrito en el cuadro o copiado, cambiado después, o mandado. */
  envio: Envio
  /** Las que el piloto ya había mandado y después cambió o quitó. */
  corregidas: string[]
  /** Cómo va el repaso que le pidió a Claude: `mandado` hasta que llega uno nuevo. Nunca es `cambio`. */
  envioRepaso: Envio
  /** Las que quiere, ya mandó y siguen en el buzón: a Claude le toca prepararlas. */
  enCamino: number
  /** De esas, las que aprobó con su texto exacto delante. Las demás todavía no autorizan nada. */
  aprobadas: number
  /** Los archivos que cambian con esas aprobaciones. */
  esperados: string[]
  /** Lo que el piloto lleva escrito en la nota de la propuesta abierta; null si no ha tocado el campo. */
  escrito: string | null
  /** Las propuestas donde dejó algo escrito en la nota sin guardarlo. */
  escritas: string[]
  /** Las carpetas de cambios ya aplicados que el piloto ya pidió comprobar y cerrar. */
  cierresPedidos: string[]
  valores: Record<string, BtValoracion>
  /** Lo mismo que `envio`, de lo que contestó del gasto. */
  envioValores: Envio
  lectura: BtLectura | null
  busqueda: BtBusqueda | null
  articulo: BtArticulo | null
  uso: BtUso | null
  bloqueos: BtBloqueo[]
  /** Lo que puso el ojo en alerta en este turno: se detuvo una escritura, o salió un agente sin modelo fijado. */
  alerta: 'escritura' | 'modelo' | null
  /** Acaba de celebrar algo: se le ofrece guardar cómo se hizo. */
  gusto: boolean
  sesion: BtConteo
  candadoLineas: string[]
  /** Lo que respondió la última acción, para enseñarlo junto a donde se actuó. */
  nota: string | null
  aspecto: boolean
  franjaOculta: boolean
}

type Hecho = Promise<unknown>

export type Acciones = {
  ir: (pantalla: BtPantalla) => Hecho
  /** Vuelve a buscar la base y a leerla. */
  actualizar: () => Hecho
  /** Escribe en el mensaje lo que hay que pedirle a Claude para tener una base que leer. */
  pedirBase: () => Hecho
  // Buzón
  leerEntrada: (id: string) => Hecho
  /** Decide y abre la siguiente. Lo que haya escrito en la nota va con el voto. `conCambio`: si el botón de aprobar decía «Con cambio». */
  votar: (id: string, voto: BtVoto, conCambio: boolean) => Hecho
  /** Guarda la nota, que ya es una decisión, y abre la siguiente. */
  anotar: (id: string, nota: string) => Hecho
  /** Recuerda lo que se va tecleando en la nota, sin volver a dibujar. */
  escribir: (id: string, nota: string) => void
  deshacer: () => Hecho
  /** Acepta lo recomendado en un grupo que no manda (soluciones, lecciones); en los demás no hace nada. */
  aceptarGrupo: (grupo: BtGrupo) => Hecho
  /** Escribe en el mensaje que Claude repase lo que llegó nuevo. */
  pedirRepaso: () => Hecho
  /** Deja en el mensaje lo que Claude todavía no sabe; con `todas`, también lo que ya se mandó. */
  mandarDecisiones: (todas?: boolean) => Hecho
  /** Escribe en el mensaje que Claude revise y cierre una curación ya aplicada. */
  cerrarCuracion: (carpeta: string) => Hecho
  // Gasto
  valorar: (proyecto: string, valor: BtValor) => Hecho
  /** Deja en el mensaje lo que contestó y Claude no sabe; con `todas`, también lo que ya se mandó. */
  mandarValores: (todas?: boolean) => Hecho
  // Proyectos
  /** Escribe en el mensaje cómo se empieza un proyecto con la base. */
  empezar: () => Hecho
  retomar: (proyecto: string) => Hecho
  // Biblioteca
  buscar: (consulta: string) => Hecho
  leerArticulo: (id: string) => Hecho
  /** Escribe en el mensaje que Claude use aquí una solución del catálogo. */
  pedirSolucion: (id: string) => Hecho
  /** Escribe en el mensaje que Claude use aquí una skill. */
  usarSkill: (nombre: string) => Hecho
  /** Escribe en el mensaje que Claude saque en limpio cómo se hizo lo de este hilo. */
  guardarComo: () => Hecho
  /** Escribe en el mensaje que Claude mejore una skill con lo de este hilo. */
  mejorarSkill: (nombre: string) => Hecho
  /** Anota cómo quedó lo que se hizo con una skill, en el archivo de ese uso. */
  calificar: (archivo: string, como: BtComo) => Hecho
  // Llave y candado
  abrirLlave: () => Hecho
  cerrarLlave: () => Hecho
  comprobarCandado: () => Hecho
  copiarComando: (accion: 'Cerrar' | 'Abrir' | 'Aplicar', nombre?: string) => Hecho
  aplicarCarpeta: (nombre: string) => Hecho
  // Ajustes
  ponerAspecto: (activar: boolean) => Hecho
  /** `paraSiempre`: se recuerda entre sesiones (Ajustes); sin él, vale por esta sesión (la franja misma). */
  ponerFranja: (visible: boolean, paraSiempre?: boolean) => Hecho
}
