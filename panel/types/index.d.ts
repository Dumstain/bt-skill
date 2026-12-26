// Contrato de lo que el panel guarda en $.state (PluginState['bt-panel']).

/** La base de quien usa el panel, como la dejó el setup de la skill BT. */
export type BtBase = {
  /** Como la llamó; si ese nombre no se puede citar, su `slug`. */
  nombre: string
  /** El nombre corto: así se llama su skill. */
  slug: string
  /** Su carpeta, como la escribió. */
  raiz: string
  /** La misma con los enlaces resueltos. */
  raizReal: string
}

/** Qué falta para que haya una base que leer; `lista` si nada. */
export type BtSitio = 'no-es-windows' | 'sin-skill' | 'sin-base' | 'config-rota' | 'sin-carpeta' | 'lista'

/** Dónde quedó la base. En `sin-carpeta`, `base` dice cuál es la que falta; en los demás sitios donde no hay base, es null. */
export type BtUbicacion = {
  sitio: BtSitio
  base: BtBase | null
  /** La carpeta de la persona; '' fuera de Windows. */
  home: string
}

/**
 * Qué `candado.ps1` tiene la base: el de esta versión, el de la 1.0, uno que el panel no conoce, o ninguno. Corre como administrador:
 * solo se ofrece el primero.
 */
export type BtCandado = 'bueno' | 'anterior' | 'otro' | 'falta'

/** Cifras de un grupo de tareas (todas, o las de un proyecto). */
export type BtCalculo = {
  tareas: number
  agentes: number
  tokens: number
  peso: number
  minutos: number
  primera: number
  /** De las que ya tienen resultado, sin los retrabajos; null si todavía no hay ninguna. */
  pctPrimera: number | null
  desperdicioPeso: number
  pctDesperdicioPeso: number
  /** Modelo más caro presente en las tareas, y su parte del peso (%). */
  modeloCaro: string | null
  pctModeloCaro: number
  /** Peso por modelo presente. */
  porModelo: { modelo: string; peso: number }[]
}

/** Las cifras de un proyecto dentro de un rango de fechas. */
export type BtGrupoGasto = {
  nombre: string
  calculo: BtCalculo
  /** Tareas cuyo renglón no dice un modelo reconocible: cuentan como tareas, no pesan. */
  sinModelo: number
  /** Tareas a las que el piloto no ha dicho si valieron la pena. */
  porValorar: number
  /** Una seña de los renglones de esas tareas, '' si no hay: cambia si se anota alguno o llegan más. */
  pendientes: string
}

export type BtGasto = {
  calculo: BtCalculo
  sinModelo: number
  porValorar: number
  /** Causas de desperdicio anotadas, de la más repetida a la menos. */
  causas: { causa: string; tareas: number }[]
  /** De mayor a menor peso. */
  proyectos: BtGrupoGasto[]
}

export type BtRango = 'dias7' | 'dias30' | 'todo'

/**
 * Cuánto manda lo que entraría a la base, de lo que más a lo que menos: de eso depende cuánto cuidado pide.
 * Sale de los archivos que nombra el texto exacto. `nueva`: todavía sin repaso.
 */
export type BtGrupo = 'preferencia' | 'regla' | 'solucion' | 'leccion' | 'nueva'

/** Una propuesta del buzón, sin su texto (texto escrito por agentes, ya limpiado). */
export type BtEntrada = {
  /** Nombre del archivo sin ".md" (con "carpeta/" delante si está en una subcarpeta). */
  id: string
  titulo: string
  /** AAAA-MM-DD, o '' si no se sabe. */
  fecha: string
  /** Como se llama en el registro; si no está ahí, como lo escribió quien la propuso. */
  proyecto: string
  tipo: string
  grupo: BtGrupo
  /** Lo que su texto nombra y pide cuidado (un lugar que manda más, o algo de fuera): se abre y se lee, no se acepta con las demás. */
  aparte: string | null
  /** Los archivos de la base que su texto anuncia que cambia. Salen del texto, no de lo que diga quien lo escribió. */
  va: string[]
}

export type BtVoto = 'aprobar' | 'luego' | 'descartar'

/** Lo que Claude recomienda para una propuesta. */
export type BtNota = {
  recomienda: BtVoto
  motivo: string
  /** Huella del texto exacto que entraría (32 primeros dígitos de su SHA-256); null si no trae texto. */
  huella: string | null
}

export type BtProyecto = {
  nombre: string
  tipo: string
  /** Como la escribe el registro, para leerla. */
  carpeta: string
  /** Las rutas que nombra: para saber de qué proyecto es una sesión. */
  rutas: string[]
  estado: string
  grupo: 'activo' | 'esperando' | 'pausa' | 'terminado'
  /** AAAA-MM-DD, o ''. */
  actualizado: string
  siguiente: string
}

export type BtExperimento = { n: number; hipotesis: string; decide: string; estado: string }

/** Una carpeta de cambios preparados, en buzon\_curacion. La puede escribir cualquier agente: no quiere decir que estén aprobados. */
export type BtCuracion = {
  nombre: string
  /** El nombre es una fecha que ya llegó: solo así lleva botones. */
  valido: boolean
  /** Las rutas que tendrían en la base, hasta 60: primero las que faltan, y de esas las que más mandan. */
  archivos: { ruta: string; aplicado: boolean; nuevo: boolean }[]
  total: number
  /** Los que la base todavía no tiene iguales. */
  faltan: number
  /** Alguno trae caracteres que no se ven o huecos, no se pudo leer, o son demasiados: el piloto no los vería completos. */
  ilegible: boolean
  /** Huella de todo lo que trae: si cambia, ya no es lo que se le enseñó al piloto. */
  huella: string
  /** Otra más nueva trae alguno de los que faltan: aplicar esta los regresaría. */
  superada: boolean
}

/** Cómo quedó lo que se hizo con una skill, frente a lo que la originó. Lo dice el piloto. */
export type BtComo = 'mejor' | 'igual' | 'peor'

/** Una vez que un hilo cargó una skill: un archivo de metricas\skills. `como`: null mientras el piloto no conteste. */
export type BtUsoSkill = { archivo: string; fecha: string; version: number; proyecto: string; como: BtComo | null }

/** Una skill de la biblioteca: lo que dice su bt.json (o, si no lo trae, su SKILL.md) y cómo ha salido. */
export type BtSkill = {
  nombre: string
  version: number
  /** AAAA-MM-DD, o '' si no se sabe. */
  fecha: string
  para: string
  /** Como el piloto pide algo así: si un mensaje suyo dice una, se le avisa a Claude que la skill existe. Sin ninguna, no se anuncia. */
  palabras: string[]
  /** Los proyectos de los que salió; vacío si no se sabe. */
  de: string[]
  /** Del más nuevo al más viejo. */
  usos: BtUsoSkill[]
}

/** Lo que el panel muestra de la base de conocimiento, leído de sus archivos. */
export type BtDatos = {
  /** Una línea por archivo que no se pudo leer. */
  avisos: string[]
  version: string | null
  gasto: { dias7: BtGasto; dias30: BtGasto; todo: BtGasto } | null
  /** Renglones de tareas.jsonl que no se entienden (número de renglón, desde 1). */
  rotos: number[]
  registro: BtProyecto[]
  experimentos: BtExperimento[]
  buzon: BtEntrada[]
  /** Los ids de todas las que hay, aunque alguna no se haya podido leer; null si una carpeta del buzón no se dejó ver. */
  enBuzon: string[] | null
  curacion: BtCuracion[]
  candado: BtCandado
  soluciones: number | null
  /**
   * El repaso más reciente (buzon\_revision\AAAA-MM-DD.json), por id de entrada. `clave`: 8 dígitos de su huella, para que Claude
   * sepa si es el que él dejó. `otros`: cuántos más hay del mismo día.
   */
  repaso: { archivo: string; clave: string; otros: number; notas: Record<string, BtNota> } | null
  biblioteca: BtSkill[]
}

/** La propuesta que se está leyendo. */
export type BtLectura = {
  id: string
  /** Las secciones de la entrada, en su orden, con su Markdown ya limpio. */
  secciones: { titulo: string; texto: string }[]
  /** El texto exacto que entraría a la base; null si el repaso no lo trae o si no se puede enseñar completo. */
  exacto: string | null
  /** Por qué no se enseña el texto exacto que sí venía; null si no hay nada que avisar. */
  aviso: string | null
  /** Huella de ese texto, calculada al leerlo. */
  huella: string | null
  /** Programas, direcciones y comandos con nombre propio que trae la entrada. */
  nombres: { nombre: string; comprobado: boolean; como: string }[]
  /** Cuántos nombres más trae, que no caben. */
  masNombres: number
  /** Cambió en el disco mientras el piloto la leía: esta es la de antes, y sobre ella ya no se decide. */
  vieja: boolean
}

export type BtDecision = {
  voto: BtVoto
  /** Huella del texto exacto que el piloto tenía delante al decidir. */
  huella: string | null
  /** Lo que el piloto quiere cambiar, con sus palabras; '' si nada. */
  nota: string
  /** Se aceptó junto con su grupo, sin abrirla. */
  enBloque: boolean
  /** El repaso que había al decidir: un «luego» vale hasta el siguiente. */
  repaso: string | null
}

/**
 * Lo último que se decidió, lo que había antes y lo que se puso, para deshacerlo solo si sigue así. `id` es la que se estaba leyendo;
 * null si fue un grupo. `escrito`: lo que el piloto tenía en el campo de la nota, para devolvérselo; null si no lo tocó.
 */
export type BtUltima = {
  id: string | null
  antes: Record<string, BtDecision | null>
  puso: Record<string, BtDecision | null>
  escrito: string | null
}

/** Qué clase de mensaje dejó el panel en el cuadro. */
export type BtMensaje = 'decisiones' | 'repaso' | 'cierre' | 'valores' | 'empezar' | 'retomar' | 'solucion' | 'buzon' | 'usar' | 'guardar' | 'mejorar' | 'configurar'

/** Un mensaje que escribió el panel, con la clave de cada cosa que dice (por propuesta, o por proyecto). */
export type BtEscrito = { texto: string; claves: Record<string, string> }

/**
 * Lo que el panel dejó y el piloto no ha mandado. `donde`: en su cuadro de mensaje, o copiado para que él lo pegue. `sigue`: la
 * última vez que se miró el cuadro, seguía ahí. `seVe`: cómo quedó en el cuadro, si no quedó tal cual. `previos`: los de antes que
 * pueden seguir en el cuadro.
 */
export type BtPuesto = BtEscrito & { donde: 'cuadro' | 'copiado'; sigue: boolean; seVe: string | null; previos: BtEscrito[] }

/** El repaso que el piloto mandó pedir: el que había en ese momento, null si ninguno, y las propuestas que nadie había leído. */
export type BtRepasoPedido = { repaso: string | null; cuales: string[] }

export type BtValor = 'si' | 'parcial' | 'no'

/** Lo que el piloto contestó de un proyecto. `de`: las tareas de las que hablaba. `mandada`: ya salió en un mensaje suyo. */
export type BtValoracion = { valor: BtValor; de: string; mandada: boolean }

/** En qué pantalla está el panel. */
export type BtPantalla =
  | { en: 'inicio' }
  | { en: 'buzon'; abierto: BtGrupo | null }
  | { en: 'entrada'; id: string; historia: boolean }
  | { en: 'resumen' }
  | { en: 'proyectos'; abierto: string | null }
  | { en: 'gasto'; rango: BtRango; abierto: string | null }
  | { en: 'valorar' }
  | { en: 'saber' }
  | { en: 'articulo' }
  | { en: 'skill'; nombre: string }
  | { en: 'candado' }
  | { en: 'ajustes' }

export type BtClase = 'skill' | 'solucion' | 'regla' | 'leccion' | 'preferencia' | 'ficha' | 'encargo'

export type BtHallazgo = { id: string; clase: BtClase; titulo: string; fuente: string; fragmento: string }

/** `exacta`: los hallazgos dicen todo lo que se buscó; si no, solo se parecen. */
export type BtBusqueda = { consulta: string; exacta: boolean; total: number; hallazgos: BtHallazgo[] }

export type BtArticulo = { id: string; clase: BtClase; titulo: string; fuente: string; texto: string }

/** Uso del plan según la última respuesta del servicio: porcentajes de 0 a 100. */
export type BtUso = { cincoHoras: number | null; semana: number | null; semanaRenueva: string | null }

/** Una escritura que la llave detuvo en esta sesión. */
export type BtBloqueo = { en: number; ruta: string; dudosa: boolean }

/** Agentes lanzados en esta sesión y cuántos sin modelo fijado. */
export type BtConteo = { agentes: number; sin_modelo: number }

/** Lo anunciado vale para una sesión: `/clear` empieza otra sin cerrar la aplicación. */
export type BtAnunciadas = { sesion: string; nombres: string[] }

declare module 'claude-code' {
  interface PluginState {
    'bt-panel': {
      /** Vencimiento de la llave (ms desde la época); null = cerrada. */
      llave: number | null
      conteo: BtConteo
      /** Dónde está la base; null = todavía no se ha buscado. */
      ubicacion: Shaped<BtUbicacion | null>
      /** null sin una base que leer. */
      datos: Shaped<BtDatos | null>
      /** El aspecto BT está aplicado. */
      aspecto: boolean
      /** La franja está oculta hasta la siguiente sesión. */
      oculta: boolean
      /** Ya se avisó de un agente sin modelo en este turno. */
      avisado: boolean
      /** Este turno se negó una escritura protegida (lo borra el fin del turno principal). */
      negado: boolean
      /** Hay un turno del hilo principal en curso (de turn.start a turn.complete). */
      enTurno: boolean
      /** Últimas líneas que dio "Comprobar candado". */
      candadoLineas: string[]
      /** Aviso de la última acción (copiar, aplicar, mandar). */
      nota: string | null
      pantalla: Shaped<BtPantalla>
      lectura: Shaped<BtLectura | null>
      /** Lo que el piloto ha decidido de cada propuesta, por id. */
      decisiones: Shaped<Record<string, BtDecision>>
      ultima: Shaped<BtUltima | null>
      /** La clave de cada decisión que el piloto ya mandó, por propuesta. */
      enviado: Shaped<Record<string, string>>
      /** Lo que está escrito en el cuadro de mensaje sin mandar, por clase. */
      puesto: Shaped<Partial<Record<BtMensaje, BtPuesto>>>
      /** Sube cuando el campo de la nota pasa de vacío a escrito, o al revés: el botón de aprobar cambia de nombre. */
      tecleo: number
      /** Las carpetas de cambios aplicados que el piloto ya pidió comprobar y cerrar. */
      cierresPedidos: string[]
      /** El repaso que el piloto mandó pedir y todavía no llega; null si no lo ha pedido. */
      repasoPedido: BtRepasoPedido | null
      /** Si valió la pena lo gastado, por proyecto. */
      valores: Shaped<Record<string, BtValoracion>>
      busqueda: Shaped<BtBusqueda | null>
      articulo: Shaped<BtArticulo | null>
      uso: Shaped<BtUso | null>
      bloqueos: Shaped<BtBloqueo[]>
      /** Las skills que Claude ya conoce en una sesión: se le avisaron, o las cargó. */
      anunciadas: Shaped<BtAnunciadas>
      /** El último mensaje del piloto celebra algo, y todavía no se ha guardado cómo se hizo. */
      gusto: boolean
    }
  }
}
