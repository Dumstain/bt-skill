#!/usr/bin/env node
// Setup de BT (Base de Trabajo): crea tu propia base con el nombre que quieras y deja instalada su skill.
// Node 18 o superior. Sin dependencias, sin red, sin instalar nada.
//
// Uso:
//   node setup.mjs [--nombre "Atlas"] [--carpeta "<ruta>"] [--slug atlas] [--skills "<carpeta de skills>"]
//                  [--actualizar] [--renombrar] [--reducir] [--si] [--simular] [--ayuda]
//
// Reglas de seguridad (sin excepciones):
//   - Nunca borra nada.
//   - Nunca sobrescribe un archivo de conocimiento de una base que ya existe.
//   - Solo escribe dentro de la carpeta de la base, de la carpeta de skills y junto a este archivo (bt.config.json).
//   - No escribe a través de enlaces ni uniones, y rechaza rutas de red o con prefijo especial.
//   - Lo que la persona escribe (nombre, rutas) se usa solo como texto: nunca se ejecuta.
'use strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const PLANTILLA = path.join(AQUI, 'plantilla');
const ANTERIORES = path.join(AQUI, 'anteriores');
const CONFIG_AQUI = path.join(AQUI, 'bt.config.json');
const VERSION = '1.1.0';
const SLUGS_RESERVADOS = ['bt'];
// Nombres que Windows reserva para dispositivos: una carpeta con ese nombre no se puede usar bien (ni con git).
const SLUGS_DE_WINDOWS = ['con', 'prn', 'aux', 'nul', ...Array.from({ length: 9 }, (_, i) => 'com' + (i + 1)), ...Array.from({ length: 9 }, (_, i) => 'lpt' + (i + 1))];
const MARCADOR = /\{\{(NOMBRE|SLUG|RUTA)\}\}/g;

const AYUDA = `Setup de BT (Base de Trabajo)

Uso: node setup.mjs [opciones]
  --nombre "Atlas"       cómo quieres llamar a tu base (1 a 60 caracteres)
  --carpeta "<ruta>"     dónde vive tu base (carpeta nueva o vacía)
  --slug atlas           nombre corto para invocar la skill (minúsculas, números y guiones; 1 a 40).
                         Si no lo das, se saca del nombre
  --skills "<ruta>"      carpeta de skills de Claude Code (por omisión ~/.claude/skills)
  --actualizar           para una base hecha con una versión anterior: agrega los archivos de la plantilla que le falten,
                         pone al día su skill y dice qué archivos tuyos traen texto nuevo. No pisa ni borra ninguno
  --renombrar            cambia el nombre (o la ruta, si moviste la carpeta) de una base ya creada.
                         No borra ni toca tu conocimiento
  --reducir              deja la skill de arranque con su descripción corta (solo configurar). El setup ya lo hace
                         al terminar; úsalo si actualizaste la carpeta de la skill y volvió la descripción larga
  --si                   no pedir confirmación (en terminal interactiva)
  --simular              no escribe nada: solo dice qué haría
  --ayuda                muestra este texto

Sin --nombre o sin --carpeta, y con terminal interactiva, te pregunta. Sin terminal y sin esos datos, termina con código 2.
Códigos de salida: 0 todo bien · 1 se detuvo por seguridad o por un error · 2 faltan datos.`;

class Detener extends Error {
  constructor(mensaje, codigo = 1) { super(mensaje); this.codigo = codigo; }
}

const salida = [];
const decir = (t = '') => salida.push(t);
const vaciar = () => { if (salida.length) console.log(salida.join('\n')); salida.length = 0; };

// ---------- Argumentos ----------
function leerArgumentos(argv) {
  const conValor = ['nombre', 'carpeta', 'slug', 'skills'];
  const banderas = ['actualizar', 'renombrar', 'reducir', 'si', 'simular', 'ayuda'];
  const opc = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) throw new Detener(`No entiendo «${a}». Mira las opciones con --ayuda.`);
    const k = a.slice(2);
    if (banderas.includes(k)) opc[k] = true;
    else if (conValor.includes(k)) {
      if (i + 1 >= argv.length) throw new Detener(`Falta el valor de --${k}.`);
      opc[k] = argv[++i];
    } else throw new Detener(`No conozco la opción --${k}. Mira las opciones con --ayuda.`);
  }
  return opc;
}

// ---------- Validaciones ----------
function validarNombre(nombre) {
  if (typeof nombre !== 'string') throw new Detener('Falta el nombre de tu base.', 2);
  const n = nombre.trim();
  const largo = [...n].length;
  if (largo < 1 || largo > 60) throw new Detener(`El nombre debe tener entre 1 y 60 caracteres (tiene ${largo}).`);
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(n)) throw new Detener('El nombre no puede tener saltos de línea ni caracteres de control.');
  if (n.includes('{{') || n.includes('}}')) throw new Detener('El nombre no puede contener «{{» ni «}}»: se confundirían con los marcadores de la plantilla.');
  return n;
}

function derivarSlug(nombre) {
  return nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '');
}

function validarSlug(slug, dadoAMano) {
  if (!slug) {
    throw new Detener('No pude sacar un nombre corto (slug) de ese nombre, porque no tiene letras ni números sin acento. Dame uno con --slug (minúsculas, números y guiones).');
  }
  if (slug.length > 40 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    throw new Detener(`El nombre corto «${slug}» no es válido: usa minúsculas, números y guiones (sin guion al principio ni al final), de 1 a 40 caracteres.`);
  }
  if (SLUGS_DE_WINDOWS.includes(slug)) {
    throw new Detener(`El nombre corto «${slug}» está reservado por Windows y daría problemas en cualquier sistema; elige otro con --slug (por ejemplo mi-${slug}).`);
  }
  if (SLUGS_RESERVADOS.includes(slug)) {
    throw new Detener(`El nombre corto «${slug}» está reservado para la skill de arranque y la pisaría. Elige otro con --slug${dadoAMano ? '' : ' (por ejemplo mi-' + slug + ')'}.`);
  }
  return slug;
}

const minusculas = (p) => (process.platform === 'win32' || process.platform === 'darwin' ? p.toLowerCase() : p);
const mismaRuta = (a, b) => minusculas(path.resolve(a)) === minusculas(path.resolve(b));
function dentro(hijo, padre) {
  const h = minusculas(path.resolve(hijo));
  const p = minusculas(path.resolve(padre));
  return h === p || h.startsWith(p.endsWith(path.sep) ? p : p + path.sep);
}

function carpetasDelSistema() {
  if (process.platform === 'win32') {
    const raiz = path.parse(os.homedir()).root;
    const env = process.env;
    return [env.SystemRoot || env.windir || path.join(raiz, 'Windows'), env.ProgramFiles || path.join(raiz, 'Program Files'),
      env['ProgramFiles(x86)'] || path.join(raiz, 'Program Files (x86)'), env.ProgramData || path.join(raiz, 'ProgramData')];
  }
  return ['/bin', '/boot', '/dev', '/etc', '/lib', '/lib64', '/proc', '/run', '/sbin', '/sys', '/usr', '/System', '/Library', '/Applications', '/private/etc'];
}

// Devuelve el motivo si la ruta no se debe usar, o null si está bien.
function motivoPeligroso(ruta, esSkills = false) {
  const raiz = path.parse(ruta).root;
  if (mismaRuta(ruta, raiz)) return 'es la raíz de un disco';
  const casa = os.homedir();
  if (mismaRuta(ruta, casa)) return 'es tu carpeta personal completa';
  if (dentro(casa, ruta)) return 'contiene tu carpeta personal';
  for (const s of carpetasDelSistema()) if (dentro(ruta, s)) return `está dentro de una carpeta del sistema (${s})`;
  if (process.platform !== 'win32' && mismaRuta(ruta, '/var')) return 'es una carpeta del sistema (/var)';
  // La skill de arranque suele vivir dentro de la carpeta de skills: eso es lo normal, solo se vigila para la base.
  if (!esSkills && (dentro(ruta, AQUI) || dentro(AQUI, ruta))) return 'se cruza con la carpeta de la skill de arranque';
  return null;
}

// Ruta real (sin enlaces ni uniones) de la carpeta existente más profunda de p, con lo que falte pegado al final.
function realProfundo(p) {
  const resto = [];
  let d = path.resolve(p);
  for (;;) {
    try { return path.join(fs.realpathSync.native(d), ...resto.reverse()); } catch { /* no existe: se sube un nivel */ }
    const padre = path.dirname(d);
    if (padre === d) return path.resolve(p);
    resto.push(path.basename(d));
    d = padre;
  }
}

const esEnlace = (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };

function normalizarRuta(entrada, etiqueta, esSkills = false) {
  if (typeof entrada !== 'string' || !entrada.trim()) throw new Detener(`Falta ${etiqueta}.`, 2);
  let e = entrada.trim();
  if (e.includes('\0')) throw new Detener(`${etiqueta}: la ruta tiene caracteres no válidos.`);
  if (e === '~' || e.startsWith('~/') || e.startsWith('~\\')) e = path.join(os.homedir(), e.slice(1));
  if (e.split(/[\\/]+/).includes('..')) throw new Detener(`${etiqueta}: no se aceptan rutas con «..» (${entrada}). Escribe la ruta completa.`);
  // Rutas de red o con prefijo especial de Windows (\\?\, \\.\, \\servidor\…) saltarían las comprobaciones de abajo.
  if (e.startsWith('\\\\') || (process.platform === 'win32' && e.startsWith('//'))) {
    throw new Detener(`${etiqueta}: no se aceptan rutas de red ni con prefijo especial (${entrada}). Usa una carpeta de este equipo, por ejemplo ${path.join(os.homedir(), 'Atlas')}.`);
  }
  if (process.platform === 'win32' && /^[A-Za-z]:(?![\\/])/.test(e)) {
    throw new Detener(`${etiqueta}: escribe la ruta completa, por ejemplo ${path.join(os.homedir(), 'Atlas')} (recibí «${entrada}», que depende de la carpeta donde estás).`);
  }
  const abs = path.resolve(e);
  const motivo = motivoPeligroso(abs, esSkills);
  if (motivo) throw new Detener(`${etiqueta}: rechazada porque ${motivo}. Elige una carpeta propia dentro de tus documentos (${abs}).`);
  // Un enlace o unión podría llevar la escritura a otro lugar: se mira a dónde llega de verdad.
  if (!esSkills && esEnlace(abs)) throw new Detener(`${etiqueta}: ${abs} es un enlace o una unión a otra carpeta. Dame la carpeta real, no el enlace.`);
  const real = realProfundo(abs);
  if (!mismaRuta(real, abs)) {
    const m = motivoPeligroso(real, esSkills);
    if (m) throw new Detener(`${etiqueta}: rechazada porque, siguiendo los enlaces, llega a ${real} y ${m}.`);
  }
  return abs;
}

// ---------- Plantilla ----------
function listarPlantilla(dir = PLANTILLA, base = PLANTILLA) {
  if (!fs.existsSync(PLANTILLA)) throw new Detener(`No encuentro la carpeta plantilla junto a setup.mjs (${PLANTILLA}). Copia la carpeta skill/bt completa.`);
  const res = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) res.push(...listarPlantilla(abs, base));
    else if (e.isFile()) res.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return res;
}

const sustituir = (t, v) => t.replace(MARCADOR, (_, k) => v[k]);
const escaparYaml = (s) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

// En el encabezado de la skill el nombre va entre comillas dobles, así que se escapa; en el cuerpo va tal cual.
function generarSkill(texto, v) {
  const m = texto.match(/^(---\n[\s\S]*?\n---\n)([\s\S]*)$/);
  if (!m) return sustituir(texto, v);
  const vy = { NOMBRE: escaparYaml(v.NOMBRE), SLUG: v.SLUG, RUTA: escaparYaml(v.RUTA) };
  return sustituir(m[1], vy) + sustituir(m[2], v);
}

// El fin de renglón de Windows no es un cambio de la persona: lo pone un editor o git al sacar el archivo.
const sinCR = (t) => t.replace(/\r\n/g, '\n');
const leerPlantilla = (rel) => sinCR(fs.readFileSync(path.join(PLANTILLA, ...rel.split('/')), 'utf8'));
const SKILL_REL = 'skill/SKILL.md';

// Lista de archivos de la base: [{ rel, contenido }]. La skill de la plantilla va a skill/<slug>/SKILL.md.
function archivosDeLaBase(v) {
  return listarPlantilla().map((rel) => {
    const texto = leerPlantilla(rel);
    if (rel === SKILL_REL) return { rel: `skill/${v.SLUG}/SKILL.md`, contenido: generarSkill(texto, v) };
    return { rel: sustituir(rel, v), contenido: sustituir(texto, v) };
  });
}

// Huella de las herramientas de versiones anteriores. Si la de la base es una de estas, nadie la cambió y se pone al día: el
// candado de la 1.0 no enseñaba completo un archivo nuevo, y quien lo tiene no lo sabe.
const HERRAMIENTAS_ANTERIORES = {
  'herramientas/candado.ps1': ['cc8dd212f6056888d655588515f9a1ee13292ff0b8cb01a66519d87d94e0732b'],
  'herramientas/resumen.js': ['a47f29367a7efc9a852f49c9a27ce5aeffdebee1b3aa5e221e532ddf879ba777'],
};
const huella = (t) => crypto.createHash('sha256').update(sinCR(t)).digest('hex');

const skillInstalada = (v) => generarSkill(leerPlantilla(SKILL_REL), v);
// La skill tal como la generaban las versiones anteriores: sirve para reconocer la que la persona nunca cambió.
const skillsAnteriores = (v) => (fs.existsSync(ANTERIORES) ? fs.readdirSync(ANTERIORES) : [])
  .map((a) => generarSkill(sinCR(fs.readFileSync(path.join(ANTERIORES, a), 'utf8')), v));

// ---------- Escritura segura ----------
// La guardia mira que el destino caiga dentro de una carpeta permitida y que, por debajo de ella, ningún tramo que ya exista
// sea un enlace o una unión (escribir a través de uno llevaría los archivos a otro sitio), ni una carpeta donde va un archivo
// o al revés. Se pasa por todos los destinos antes de escribir el primero: así, si algo estorba, no queda nada a medias.
function crearGuardia(permitidas) {
  // La propia carpeta permitida, o la de más arriba que ya exista, tampoco puede ser un archivo.
  for (const p of permitidas) {
    let d = path.resolve(p);
    while (!fs.existsSync(d) && path.dirname(d) !== d) d = path.dirname(d);
    if (fs.existsSync(d) && !fs.statSync(d).isDirectory()) throw new Detener(`${d} es un archivo y ahí va una carpeta. No toqué nada: da otra ruta, o muévelo, y repite.`);
  }
  const reales = permitidas.map((p) => realProfundo(p));
  return (destino) => {
    const i = permitidas.findIndex((p) => dentro(destino, p));
    if (i < 0) throw new Detener(`Me negué a escribir fuera de las carpetas permitidas: ${destino}`);
    const final = path.resolve(destino);
    let actual = path.resolve(permitidas[i]);
    for (const parte of path.relative(actual, final).split(path.sep).filter(Boolean)) {
      actual = path.join(actual, parte);
      if (esEnlace(actual)) throw new Detener(`Me negué a escribir: ${actual} es un enlace o una unión y llevaría los archivos a otra carpeta. No toqué nada ahí.`);
      if (!fs.existsSync(actual)) break;
      const esCarpeta = fs.statSync(actual).isDirectory();
      if (esCarpeta === (actual === final)) {
        throw new Detener(`${actual} es ${esCarpeta ? 'una carpeta y ahí va un archivo' : 'un archivo y ahí va una carpeta'}. No toqué nada: muévelo o cámbiale el nombre, y repite.`);
      }
    }
    if (!dentro(realProfundo(destino), reales[i])) throw new Detener(`Me negué a escribir: ${destino} sale de la carpeta permitida por un enlace.`);
  };
}

// Todo se escribe aquí. Si se cortara a la mitad de un archivo quedaría truncado, y al repetir parecería un cambio de la
// persona: por eso se escribe aparte, al lado, y se pasa a su lugar de un golpe.
function escribir(destino, contenido, guardia, escritos, { nuevo = false } = {}) {
  guardia(destino);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  // El cambio de lugar pasaría por encima de un archivo de solo lectura: si la persona lo protegió, se respeta.
  if (!nuevo && fs.existsSync(destino)) fs.accessSync(destino, fs.constants.W_OK);
  const temporal = `${destino}.${crypto.randomUUID()}.tmp`;
  const f = fs.openSync(temporal, 'wx');
  try {
    try { fs.writeFileSync(f, contenido, 'utf8'); fs.fsyncSync(f); } finally { fs.closeSync(f); }
    if (nuevo && fs.existsSync(destino)) throw new Detener(`${destino} apareció mientras escribía. No lo pisé.`);
    fs.renameSync(temporal, destino);
  } catch (e) {
    try { fs.unlinkSync(temporal); } catch { /* si no se deja borrar, queda ahí: no estorba */ }
    throw e;
  }
  escritos.push(destino);
}

const textoConfig = (datos) => JSON.stringify(datos, null, 2) + '\n';

function leerConfig(ruta) {
  if (!fs.existsSync(ruta)) return null;
  let c;
  try { c = JSON.parse(fs.readFileSync(ruta, 'utf8')); } catch { throw new Detener(`El archivo ${ruta} no se puede leer como JSON. No toqué nada; arréglalo o muévelo a mano.`); }
  if (!c || typeof c.nombre !== 'string' || typeof c.slug !== 'string' || typeof c.ruta !== 'string') {
    throw new Detener(`El archivo ${ruta} no tiene el formato esperado (nombre, slug, ruta). No toqué nada.`);
  }
  return c;
}

function dentroDeGit(carpeta) {
  let d = path.resolve(carpeta);
  for (;;) {
    if (fs.existsSync(path.join(d, '.git'))) return true;
    const padre = path.dirname(d);
    if (padre === d) return false;
    d = padre;
  }
}

// ---------- Preguntas ----------
// Solo para las pruebas: BT_SETUP_RESPUESTAS es una lista JSON de respuestas que sustituye a la terminal.
// No cambia lo que el setup puede hacer; solo de dónde salen las respuestas a sus preguntas.
let RESPUESTAS = null;
try { if (process.env.BT_SETUP_RESPUESTAS) RESPUESTAS = JSON.parse(process.env.BT_SETUP_RESPUESTAS).map(String); } catch { RESPUESTAS = null; }

const hayTerminal = () => RESPUESTAS !== null || Boolean(process.stdin.isTTY && process.stdout.isTTY);

async function preguntar(texto, porDefecto) {
  if (RESPUESTAS !== null) {
    const r = (RESPUESTAS.shift() ?? '').trim();
    decir(`${texto} ${r}`);
    return r || porDefecto || '';
  }
  const { createInterface } = await import('node:readline/promises');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const r = (await rl.question(porDefecto ? `${texto} [${porDefecto}] ` : `${texto} `)).trim();
    return r || porDefecto || '';
  } finally { rl.close(); }
}

// ---------- Skill de arranque reducida ----------
// Una vez creada la base, la skill que trabaja es la personalizada. Si la de arranque siguiera describiéndose con los
// mismos disparadores, Claude cargaría las dos en cada conversación y se gastarían tokens por duplicado. Por eso, al
// terminar, su descripción queda corta y solo se activa para configurar, renombrar o mover la base, o ponerla al día.
const SKILL_ARRANQUE = path.join(AQUI, 'SKILL.md');
const DESCRIPCION_CORTA = 'BT (Base de Trabajo), skill de arranque: SOLO para configurar, renombrar o mover tu base, o ponerla al día. Úsala únicamente cuando el usuario diga «configura mi BT», «cambia el nombre de mi base», «mueve mi base» o «actualiza mi base». El trabajo diario lo hace la skill que lleva el nombre de tu base.';

// Cambia solo la línea description del encabezado de la skill de arranque. Devuelve 'reducida', 'ya-estaba' o 'no-pude'.
function reducirArranque(guardia, escritos, simular) {
  try {
    if (!fs.existsSync(SKILL_ARRANQUE)) return 'no-pude';
    const texto = fs.readFileSync(SKILL_ARRANQUE, 'utf8');
    const m = texto.match(/^(---\r?\n)([^]*?)(\r?\n---)/);
    if (!m || !/^name: bt\s*$/m.test(m[2])) return 'no-pude';
    const nueva = `description: ${JSON.stringify(DESCRIPCION_CORTA)}`;
    const cabecera = m[2].replace(/^description:.*$/m, () => nueva);
    if (cabecera === m[2]) return 'ya-estaba';
    if (simular) return 'reducida';
    escribir(SKILL_ARRANQUE, texto.replace(m[0], () => m[1] + cabecera + m[3]), guardia, escritos);
    return 'reducida';
  } catch { return 'no-pude'; }
}

function avisoArranque(estado) {
  if (estado === 'reducida') decir('Dejé la skill de arranque (bt) con una descripción corta: ahora solo se activa para configurar, renombrar o mover tu base, o ponerla al día. Así no se carga dos veces.');
  else if (estado === 'no-pude') decir('Aviso: no pude acortar la descripción de la skill de arranque (bt). Puedes intentarlo con --reducir; mientras tanto se cargará además de la tuya.');
}

// ---------- Primera vez ----------
async function primeraVez(opc) {
  const previa = leerConfig(CONFIG_AQUI);
  if (previa) {
    throw new Detener(`Ya hay una base configurada junto a este setup: «${previa.nombre}» en ${previa.ruta}.\n`
      + 'No la voy a pisar. Para cambiar el nombre o la ruta, corre otra vez con --renombrar.\n'
      + 'Para tener una segunda base distinta, copia la carpeta de la skill a otro lugar (sin bt.config.json) y corre el setup desde allí.\n'
      + `Si ya no tienes esa carpeta y quieres empezar de cero, borra tú el archivo ${CONFIG_AQUI} y corre el setup otra vez.`);
  }
  const interactivo = hayTerminal();
  let nombre = opc.nombre;
  if (nombre === undefined) {
    if (!interactivo) throw new Detener('Faltan datos: dime --nombre "<cómo quieres llamar a tu base>" y --carpeta "<dónde la quieres>". Sin terminal no puedo preguntarte.', 2);
    nombre = await preguntar('¿Cómo quieres llamar a tu base? (por ejemplo Atlas, Jarvis o Nova)');
  }
  nombre = validarNombre(nombre);
  let slug = opc.slug;
  if (slug === undefined) {
    slug = derivarSlug(nombre);
    if (interactivo && !opc.si) slug = await preguntar('Nombre corto para invocar la skill (minúsculas, números y guiones)', slug || undefined);
  }
  slug = validarSlug(slug, opc.slug !== undefined);
  let carpeta = opc.carpeta;
  if (carpeta === undefined) {
    if (!interactivo) throw new Detener('Faltan datos: dime --carpeta "<dónde quieres tu base>". Sin terminal no puedo preguntarte.', 2);
    carpeta = await preguntar('¿En qué carpeta la quieres? (una nueva o vacía)', path.join(os.homedir(), slug));
  }
  const base = normalizarRuta(carpeta, 'La carpeta de la base');
  const skills = opc.skills !== undefined ? normalizarRuta(opc.skills, 'La carpeta de skills', true) : path.join(os.homedir(), '.claude', 'skills');
  if (dentro(base, skills) || dentro(skills, base)) throw new Detener('La carpeta de la base y la de skills no pueden estar una dentro de la otra.');

  // Comprobaciones antes de escribir nada
  if (fs.existsSync(base)) {
    if (!fs.statSync(base).isDirectory()) throw new Detener(`${base} existe y no es una carpeta.`);
    const contenido = fs.readdirSync(base);
    if (contenido.length > 0) {
      const esBase = fs.existsSync(path.join(base, 'bt.config.json'));
      throw new Detener(`La carpeta ${base} ya existe y no está vacía${esBase ? ' (parece una base ya creada)' : ''}. No escribo nada en ella para no pisar tu conocimiento.\n`
        + 'Elige una carpeta nueva o vacía. Si quedó de un intento que falló a la mitad, bórrala tú y repite.\n'
        + 'Si es una base que ya usas y quieres cambiarle el nombre, usa --renombrar con el setup que la creó.');
    }
  }
  const destinoSkill = path.join(skills, slug, 'SKILL.md');
  if (fs.existsSync(destinoSkill)) {
    throw new Detener(`Ya existe una skill en ${destinoSkill}. No la voy a pisar. Elige otro nombre corto con --slug.`);
  }
  try { fs.accessSync(AQUI, fs.constants.W_OK); } catch { throw new Detener(`No puedo escribir en ${AQUI} (ahí va bt.config.json). Copia la carpeta de la skill a un lugar donde sí puedas escribir.`); }

  const v = { NOMBRE: nombre, SLUG: slug, RUTA: base };
  const archivos = archivosDeLaBase(v);
  const config = { id: crypto.randomUUID(), nombre, slug, ruta: base, creada: new Date().toISOString().slice(0, 10), version: VERSION };
  const quedaGit = dentroDeGit(base);
  // Antes de escribir nada, se comprueba que ningún destino pase por un enlace o salga de lo permitido.
  const guardia = crearGuardia([base, AQUI, skills]);
  for (const a of archivos) guardia(path.join(base, ...a.rel.split('/')));
  for (const d of [path.join(base, 'bt.config.json'), destinoSkill, CONFIG_AQUI]) guardia(d);

  decir(`${opc.simular ? '[simular] ' : ''}Voy a crear tu base «${nombre}»:`);
  decir(`  nombre corto (para invocar la skill): ${slug}`);
  decir(`  carpeta de la base:                   ${base}`);
  decir(`  carpeta de skills:                    ${skills}`);
  decir(`  archivos en la base:                  ${archivos.length + 1}`);
  decir(`  skill instalada en:                   ${destinoSkill}`);
  decir(`  configuración junto al setup:         ${CONFIG_AQUI}`);

  if (opc.simular) {
    decir('');
    decir('[simular] No escribí nada. Esto es lo que se crearía:');
    for (const a of archivos) decir(`  ${path.join(base, ...a.rel.split('/'))}`);
    decir(`  ${path.join(base, 'bt.config.json')}`);
    decir(`  ${destinoSkill}`);
    decir(`  ${CONFIG_AQUI}`);
    decir(`  ${SKILL_ARRANQUE}   (solo se acorta su descripción: queda para configurar, renombrar o mover la base, o ponerla al día)`);
    return;
  }
  if (interactivo && !opc.si) {
    vaciar();
    const r = (await preguntar('¿Lo creo? (s/n)', 'n')).toLowerCase();
    if (!['s', 'si', 'sí', 'y', 'yes'].includes(r)) throw new Detener('Entendido: no creé nada.', 0);
  }

  const escritos = [];
  try {
    for (const a of archivos) escribir(path.join(base, ...a.rel.split('/')), a.contenido, guardia, escritos, { nuevo: true });
    escribir(path.join(base, 'bt.config.json'), textoConfig(config), guardia, escritos, { nuevo: true });
    escribir(destinoSkill, skillInstalada(v), guardia, escritos, { nuevo: true });
    escribir(CONFIG_AQUI, textoConfig(config), guardia, escritos, { nuevo: true });
  } catch (e) {
    decir('');
    decir('Algo falló a la mitad. Esto es lo que ya había escrito (no borré nada):');
    for (const f of escritos) decir(`  ${f}`);
    throw e instanceof Detener ? e : new Detener(`Error al escribir: ${e.message}`);
  }

  const arranque = reducirArranque(guardia, escritos, false);
  decir('');
  decir(`Listo. Escribí ${escritos.length} archivos:`);
  for (const f of escritos) decir(`  ${f}`);
  decir('');
  avisoArranque(arranque);
  decir(`Tu base «${nombre}» está creada en ${base}.`);
  decir('Siguientes pasos:');
  decir('  1. Abre Claude Code. Si ya estaba abierto, empieza una conversación nueva para que vea la skill nueva.');
  decir(`  2. Desde ahora la invocas por su nombre: di «usa ${nombre}» o menciona ${nombre} al empezar o retomar un proyecto (la skill se llama «${slug}»).`);
  if (quedaGit) decir('  3. Tu carpeta ya está dentro de un repositorio git: no hice nada con git.');
  else decir(`  3. Si quieres historial de cambios (recomendado), corre «git init» dentro de ${base}. Yo no lo hago por ti.`);
  decir('  4. Solo en Windows y es opcional: herramientas/candado.ps1 protege las reglas con permisos. Lo corre únicamente el piloto, como administrador (arriba de herramientas/candado.ps1 dice cómo).');
}

// ---------- Renombrar ----------
// Solo se cambian las líneas que son, palabra por palabra, las que la plantilla generó con el nombre viejo.
// Cualquier otra línea (aunque contenga el nombre viejo como palabra común) se queda como está.
function mapaDeLineas(textoPlantilla, viejo, nuevo) {
  const mapa = new Map();
  for (const linea of textoPlantilla.split('\n')) {
    if (!new RegExp(MARCADOR.source).test(linea)) continue;
    const a = sustituir(linea, viejo);
    const b = sustituir(linea, nuevo);
    if (a === b) continue;
    if (mapa.has(a) && mapa.get(a) !== b) mapa.set(a, null); // ambigua: no se toca
    else mapa.set(a, b);
  }
  return mapa;
}

function actualizarLineas(textoActual, mapa) {
  let n = 0;
  const salidaTxt = textoActual.split('\n').map((l) => {
    const fin = l.endsWith('\r') ? '\r' : '';
    const limpia = fin ? l.slice(0, -1) : l;
    const nueva = mapa.get(limpia);
    if (typeof nueva === 'string') { n++; return nueva + fin; }
    return l;
  }).join('\n');
  return { texto: salidaTxt, n };
}

// El primer nombre libre para dejar algo al lado de un archivo. Si ya hay uno con ese mismo contenido, ese sirve.
function nombreAlLado(ruta, sufijo, guardia, contenido) {
  for (let i = 1; ; i++) {
    const r = `${ruta}.${sufijo}${i === 1 ? '' : '-' + i}`;
    guardia(r);
    if (!fs.existsSync(r) || sinCR(fs.readFileSync(r, 'utf8')) === contenido) return r;
  }
}

// La base debe existir y ser LA MISMA que guarda este setup: si no, se tocaría otra (la de otra persona o una segunda propia).
function comprobarBase(cfg, base) {
  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) {
    throw new Detener(`No encuentro la carpeta de la base (${base}). Si la moviste, corre --renombrar y dime dónde está con --carpeta.\n${AYUDA_SIN_BASE(CONFIG_AQUI)}`);
  }
  const cfgBase = leerConfig(path.join(base, 'bt.config.json'));
  if (!cfgBase) throw new Detener(`En ${base} no hay bt.config.json: no parece una base creada con este setup. No toqué nada.\n${AYUDA_SIN_BASE(CONFIG_AQUI)}`);
  const esLaMisma = cfg.id && cfgBase.id ? cfg.id === cfgBase.id
    : cfg.nombre === cfgBase.nombre && cfg.slug === cfgBase.slug && cfg.creada === cfgBase.creada;
  if (!esLaMisma) {
    throw new Detener(`La carpeta ${base} es otra base distinta de la que guarda este setup («${cfg.nombre}»): no la toco.\n`
      + 'Para cambiar esa otra base, usa el setup que se creó con ella.');
  }
  return cfgBase;
}

// La skill va a dos lugares: su fuente en la base y la instalada. Si lo que hay es lo que generó un setup, se actualiza.
// Si tiene cambios propios, no se pisa: la versión nueva queda al lado con la terminación .nuevo.
function planDeSkill(base, skills, viejo, nuevo, guardia) {
  const contenido = skillInstalada(nuevo);
  const nuestras = [contenido, skillInstalada(viejo), ...skillsAnteriores(viejo)];
  const avisos = [];
  const plan = [
    { ruta: path.join(base, 'skill', nuevo.SLUG, 'SKILL.md'), etiqueta: 'fuente de la skill en la base' },
    { ruta: path.join(skills, nuevo.SLUG, 'SKILL.md'), etiqueta: 'skill instalada' },
  ].map(({ ruta, etiqueta }) => {
    let destino = ruta;
    guardia(ruta);
    if (fs.existsSync(ruta) && !nuestras.includes(sinCR(fs.readFileSync(ruta, 'utf8')))) {
      destino = nombreAlLado(ruta, 'nuevo', guardia, contenido);
      avisos.push(`  Aviso: ${etiqueta} tiene cambios tuyos (${ruta}); no la piso. La versión nueva queda en ${destino}.\n`
        + '    Pídele a Claude que pase tus cambios a la nueva; mientras tanto sigues usando la de antes.');
    }
    return { ruta: destino, contenido, nuevo: !fs.existsSync(destino), nota: `${etiqueta}: ${destino}` };
  });
  if (!fs.existsSync(path.join(skills, viejo.SLUG, 'SKILL.md'))) avisos.unshift(`  No encontré tu skill «${viejo.SLUG}» en ${skills}; la agrego ahí. Si usas otra carpeta de skills, detente y repite con --skills.`);
  return { plan, avisos };
}

// Qué decir cuando algo no se dejó escribir. El candado de la 1.0 cierra también la skill instalada y su Abrir solo abre la base:
// quien lo tiene llega hasta el último paso y ahí se detiene, aunque haya abierto el candado como se le pidió.
function avisoDeCandado(e, ruta, base, skills) {
  if (!['EPERM', 'EACCES'].includes(e.code)) return;
  if (!dentro(ruta, skills) || dentro(ruta, AQUI)) {
    decir('Si tu base tiene puesto el candado, ábrelo tú como administrador (arriba de herramientas/candado.ps1 dice cómo), repite esto y vuelve a cerrarlo.');
    return;
  }
  const candado = path.join(base, 'herramientas', 'candado.ps1');
  decir(`Lo que va en tu base ya quedó. Solo faltó tu skill instalada (${ruta}), que no se deja escribir.`);
  decir('Si pusiste el candado (solo Windows), es por eso: el de la 1.0 también la cierra, pero no la abre.');
  if (fs.existsSync(candado) && huella(fs.readFileSync(candado, 'utf8')) === huella(leerPlantilla('herramientas/candado.ps1'))) {
    decir('El candado nuevo, que sí la abre, ya está en tu base. Sigue estos pasos:');
    decir(`  1. Corre otra vez Abrir, ahora con él, como administrador (arriba de ${candado} dice cómo).`);
    decir('  2. Repite este mismo comando.');
    decir('  3. Al final, corre Cerrar.');
  } else {
    decir('El candado de tu base no es el de esta versión. Si no lo has cambiado, corre --actualizar: pone el nuevo y dice cómo seguir.');
    decir(`Si lo cambiaste tú, no lo piso. El nuevo está en ${path.join(PLANTILLA, 'herramientas', 'candado.ps1')}:`);
    decir('  1. Pídele a Claude que pase tus cambios a una copia de ese, y ponla en tu base en lugar del tuyo.');
    decir('  2. Corre Abrir con él, como administrador, y repite este mismo comando.');
    decir('  3. Al final, corre Cerrar.');
  }
}

const AYUDA_SIN_BASE = (cfgRuta) => `Si ya no tienes esa carpeta y quieres empezar de cero, borra tú el archivo ${cfgRuta} y corre el setup otra vez.`;

async function renombrar(opc) {
  const cfg = leerConfig(CONFIG_AQUI);
  if (!cfg) throw new Detener(`No hay bt.config.json junto a este setup (${CONFIG_AQUI}): todavía no creaste una base aquí. Corre el setup sin --renombrar.`);
  const interactivo = hayTerminal();
  const baseVieja = normalizarRuta(cfg.ruta, 'La carpeta guardada en bt.config.json');
  const carpeta = opc.carpeta;
  const base = carpeta !== undefined ? normalizarRuta(carpeta, 'La carpeta de la base') : baseVieja;
  const movida = !mismaRuta(base, baseVieja);

  let nombre = opc.nombre;
  if (nombre === undefined && carpeta === undefined) {
    if (!interactivo) throw new Detener('Faltan datos: con --renombrar dime el nuevo --nombre "…" (y, si moviste la carpeta, --carpeta "<nueva ruta>").', 2);
    nombre = await preguntar('¿Qué nombre nuevo quieres para tu base?', cfg.nombre);
  }
  nombre = validarNombre(nombre === undefined ? cfg.nombre : nombre);
  let slug = opc.slug !== undefined ? opc.slug : (opc.nombre !== undefined || nombre !== cfg.nombre ? derivarSlug(nombre) : cfg.slug);
  slug = validarSlug(slug, opc.slug !== undefined);
  const skills = opc.skills !== undefined ? normalizarRuta(opc.skills, 'La carpeta de skills', true) : path.join(os.homedir(), '.claude', 'skills');
  if (dentro(base, skills) || dentro(skills, base)) throw new Detener('La carpeta de la base y la de skills no pueden estar una dentro de la otra.');

  const cfgBase = comprobarBase(cfg, base);

  const viejo = { NOMBRE: cfg.nombre, SLUG: cfg.slug, RUTA: baseVieja };
  const nuevo = { NOMBRE: nombre, SLUG: slug, RUTA: base };
  const hoy = new Date().toISOString().slice(0, 10);
  const configNueva = { id: cfg.id || cfgBase.id || crypto.randomUUID(), nombre, slug, ruta: base, creada: cfg.creada || cfgBase.creada || hoy, version: VERSION, renombrada: hoy };
  const sinCambios = nombre === cfg.nombre && slug === cfg.slug && !movida;

  decir(`${opc.simular ? '[simular] ' : ''}Voy a actualizar tu base:`);
  decir(`  nombre:  «${cfg.nombre}» -> «${nombre}»`);
  decir(`  skill:   ${cfg.slug} -> ${slug}`);
  decir(`  carpeta: ${baseVieja}${movida ? ` -> ${base}` : ' (sin cambio)'}`);
  decir('  No toco tu conocimiento (reglas, lecciones, métricas, registro, buzón, preferencias…).');
  if (sinCambios) { decir('No hay nada que cambiar: el nombre, la skill y la carpeta son los mismos.'); return; }

  // Archivos de texto de la base que llevan el nombre (los que la plantilla escribió con marcadores): se actualizan
  // solo las líneas que siguen siendo las originales, y antes se guarda una copia al lado.
  const guardia = crearGuardia([base, AQUI, skills]);
  const plan = [];
  for (const rel of listarPlantilla().filter((r) => r !== SKILL_REL)) {
    const plantilla = leerPlantilla(rel);
    if (!new RegExp(MARCADOR.source).test(plantilla)) continue;
    const ruta = path.join(base, ...rel.split('/'));
    guardia(ruta);
    if (!fs.existsSync(ruta)) { decir(`  Aviso: no encuentro ${rel} en la base; no lo actualizo.`); continue; }
    const { texto, n } = actualizarLineas(fs.readFileSync(ruta, 'utf8'), mapaDeLineas(plantilla, viejo, nuevo));
    if (n > 0) {
      const respaldo = nombreAlLado(ruta, 'antes-de-renombrar', guardia);
      plan.push({ ruta, contenido: texto, respaldo, nota: `${rel}: ${n} línea(s) con el nombre actualizadas (copia: ${path.basename(respaldo)})` });
    }
  }

  const { plan: deSkill, avisos } = planDeSkill(base, skills, viejo, nuevo, guardia);
  plan.push(...deSkill);
  plan.push({ ruta: path.join(base, 'bt.config.json'), contenido: textoConfig(configNueva), nota: 'bt.config.json de la base' });
  plan.push({ ruta: CONFIG_AQUI, contenido: textoConfig(configNueva), nota: 'bt.config.json junto al setup' });

  for (const p of plan) guardia(p.ruta);

  decir('  Esto es lo que escribiría:');
  for (const p of plan) decir(`    ${p.nota}`);
  decir('  Solo cambio las líneas que son las originales de la plantilla; si editaste otra línea que lleve el nombre viejo, cámbiala tú.');
  for (const a of avisos) decir(a);
  if (opc.simular) { decir('[simular] No escribí nada.'); return; }
  if (interactivo && !opc.si) {
    vaciar();
    const r = (await preguntar('¿Lo aplico? (s/n)', 'n')).toLowerCase();
    if (!['s', 'si', 'sí', 'y', 'yes'].includes(r)) throw new Detener('Entendido: no cambié nada.', 0);
  }
  try { fs.accessSync(AQUI, fs.constants.W_OK); } catch { throw new Detener(`No puedo escribir en ${AQUI}. No cambié nada.`); }

  vaciar(); // los avisos se ven antes de escribir, no después
  const escritos = [];
  let va;
  try {
    for (const p of plan) {
      va = p.ruta;
      if (p.respaldo) escribir(p.respaldo, fs.readFileSync(p.ruta), guardia, escritos, { nuevo: true });
      escribir(p.ruta, p.contenido, guardia, escritos, p);
    }
  } catch (e) {
    decir('Algo falló a la mitad. Esto es lo que ya había escrito (no borré nada):');
    for (const f of escritos) decir(`  ${f}`);
    avisoDeCandado(e, va, base, skills);
    throw e instanceof Detener ? e : new Detener(`Error al escribir: ${e.message}`);
  }
  const arranque = reducirArranque(guardia, escritos, false);
  decir('');
  decir(`Listo. Escribí ${escritos.length} archivos:`);
  for (const f of escritos) decir(`  ${f}`);
  avisoArranque(arranque);
  if (escritos.some((f) => f.includes('.antes-de-renombrar'))) {
    decir('');
    decir('Las copias «.antes-de-renombrar» son el texto de antes, por si algo no te gusta. Si no las quieres, bórralas tú.');
  }
  if (slug !== cfg.slug) {
    decir('');
    decir(`El nombre corto cambió de «${cfg.slug}» a «${slug}». No borro nada, así que las copias viejas siguen ahí. Si no las quieres, bórralas tú:`);
    decir(`  ${path.join(skills, cfg.slug)}   (skill instalada anterior)`);
    decir(`  ${path.join(base, 'skill', cfg.slug)}   (fuente anterior dentro de la base)`);
  }
  decir('');
  decir(`Desde ahora invoca tu base por su nombre: «${nombre}». Empieza una conversación nueva en Claude Code para que vea el cambio.`);
}

// ---------- Actualizar ----------
// Para una base hecha con una versión anterior. Agrega lo que falta; lo que ya existe solo se compara.
async function actualizar(opc) {
  if (['nombre', 'carpeta', 'slug', 'renombrar'].some((k) => opc[k] !== undefined)) {
    throw new Detener('--actualizar no lleva nombre, carpeta ni --renombrar: usa los que ya tiene tu base. Para cambiarlos, corre --renombrar aparte.');
  }
  const cfg = leerConfig(CONFIG_AQUI);
  if (!cfg) throw new Detener(`No hay bt.config.json junto a este setup (${CONFIG_AQUI}): todavía no creaste una base aquí. Corre el setup sin --actualizar.`);
  const base = normalizarRuta(cfg.ruta, 'La carpeta guardada en bt.config.json');
  const skills = opc.skills !== undefined ? normalizarRuta(opc.skills, 'La carpeta de skills', true) : path.join(os.homedir(), '.claude', 'skills');
  if (dentro(base, skills) || dentro(skills, base)) throw new Detener('La carpeta de la base y la de skills no pueden estar una dentro de la otra.');
  const cfgBase = comprobarBase(cfg, base);
  const v = { NOMBRE: validarNombre(cfg.nombre), SLUG: validarSlug(cfg.slug, true), RUTA: base };

  const guardia = crearGuardia([base, AQUI, skills]);
  const faltan = [];
  const herramientas = [];
  const conTextoNuevo = [];
  for (const a of archivosDeLaBase(v)) {
    if (a.rel === `skill/${v.SLUG}/SKILL.md`) continue;
    const ruta = path.join(base, ...a.rel.split('/'));
    guardia(ruta);
    if (!fs.existsSync(ruta)) { faltan.push({ ruta, contenido: a.contenido, nuevo: true, nota: a.rel }); continue; }
    const tuyo = fs.readFileSync(ruta, 'utf8');
    if (HERRAMIENTAS_ANTERIORES[a.rel]?.includes(huella(tuyo))) { herramientas.push({ ruta, contenido: a.contenido, nota: `${a.rel}: la tuya es de una versión anterior y no la cambiaste` }); continue; }
    const tuyos = new Set(tuyo.split('\n').map((l) => l.trim()));
    const n = a.contenido.split('\n').filter((l) => !tuyos.has(l.trim()) && l.trim()).length;
    if (n) conTextoNuevo.push(`${a.rel}: ${n}`);
  }
  const { plan, avisos } = planDeSkill(base, skills, v, v, guardia);
  // La versión va al final: si algo falla antes, sigue diciendo la de antes.
  const configs = [[path.join(base, 'bt.config.json'), cfgBase, 'bt.config.json de la base'], [CONFIG_AQUI, cfg, 'bt.config.json junto al setup']]
    .filter(([, c]) => c.version !== VERSION)
    .map(([ruta, c, nota]) => ({ ruta, contenido: textoConfig({ ...c, version: VERSION }), nota: `${nota}: la versión, ${c.version || 'sin número'} -> ${VERSION}` }));
  const alDia = [...herramientas, ...plan.filter((p) => !fs.existsSync(p.ruta) || sinCR(fs.readFileSync(p.ruta, 'utf8')) !== p.contenido), ...configs];
  for (const p of alDia) guardia(p.ruta);

  decir(`${opc.simular ? '[simular] ' : ''}Tu base «${cfg.nombre}» (${base}), con la plantilla ${VERSION}:`);
  if (faltan.length + alDia.length === 0) decir('  No le falta ningún archivo, y su skill, sus herramientas y su versión están al día.');
  else for (const p of [...faltan, ...alDia]) decir(`  ${faltan.includes(p) ? 'agrego' : 'escribo'} ${p.nota}`);
  for (const a of avisos) decir(a);
  if (conTextoNuevo.length) {
    decir('');
    decir('Estos archivos tuyos no los toco. La plantilla trae renglones que ellos no tienen (el número dice cuántos):');
    for (const c of conTextoNuevo) decir(`  ${c}`);
    decir(`Compáralos con los de ${PLANTILLA} y pasa lo que te sirva. Algunos pueden ser renglones que tú cambiaste o quitaste.`);
    if (conTextoNuevo.some((c) => c.startsWith('herramientas/candado.ps1:'))) {
      decir('Empieza por herramientas/candado.ps1: el nuevo corrige fallas de seguridad del de la 1.0, que no enseñaba completo un archivo nuevo.');
    }
  }
  decir('');
  if (opc.simular) {
    if (reducirArranque(guardia, [], true) === 'reducida') decir('También acortaría la descripción de la skill de arranque (bt).');
    decir('[simular] No escribí nada.');
    return;
  }
  if (faltan.length + alDia.length && hayTerminal() && !opc.si) {
    vaciar();
    const r = (await preguntar('¿Lo aplico? (s/n)', 'n')).toLowerCase();
    if (!['s', 'si', 'sí', 'y', 'yes'].includes(r)) throw new Detener('Entendido: no cambié nada.', 0);
  }

  vaciar(); // los avisos se ven antes de escribir, no después
  const escritos = [];
  let va;
  try {
    for (const p of [...faltan, ...alDia]) { va = p.ruta; escribir(p.ruta, p.contenido, guardia, escritos, p); }
  } catch (e) {
    decir('Algo falló a la mitad. Esto es lo que ya había escrito (no borré nada):');
    for (const f of escritos) decir(`  ${f}`);
    avisoDeCandado(e, va, base, skills);
    throw e instanceof Detener ? e : new Detener(`Error al escribir: ${e.message}`);
  }
  avisoArranque(reducirArranque(guardia, escritos, false));
  decir(escritos.length ? `Listo. Escribí ${escritos.length} archivos. Empieza una conversación nueva en Claude Code para que vea el cambio.` : 'Listo: no había nada que escribir.');
}

async function soloReducir(opc) {
  if (!leerConfig(CONFIG_AQUI)) throw new Detener('Todavía no creaste una base junto a este setup, así que no hay nada que reducir: la skill de arranque necesita su descripción larga para que te encuentre. Corre el setup sin --reducir.');
  const escritos = [];
  const estado = reducirArranque(crearGuardia([AQUI]), escritos, Boolean(opc.simular));
  if (opc.simular) decir(`[simular] No escribí nada. Estado de la skill de arranque: ${estado === 'reducida' ? 'la reduciría' : estado === 'ya-estaba' ? 'ya está reducida' : 'no se puede reducir'}.`);
  else if (estado === 'ya-estaba') decir('La skill de arranque ya tenía su descripción corta: no cambié nada.');
  else avisoArranque(estado);
}

// ---------- Principal ----------
async function principal() {
  if (Number(process.versions.node.split('.')[0]) < 18) {
    throw new Detener(`BT necesita Node 18 o superior y tienes ${process.versions.node}. Instálalo desde https://nodejs.org y vuelve a correr el setup.`);
  }
  const opc = leerArgumentos(process.argv.slice(2));
  if (opc.ayuda) { decir(AYUDA); return; }
  if (opc.reducir) { await soloReducir(opc); return; }
  if (opc.actualizar) await actualizar(opc); else if (opc.renombrar) await renombrar(opc); else await primeraVez(opc);
}

try {
  await principal();
  vaciar();
} catch (e) {
  vaciar();
  if (e instanceof Detener) {
    (e.codigo === 0 ? console.log : console.error)(e.message);
    process.exitCode = e.codigo;
  } else {
    console.error(`Error inesperado: ${e && e.message ? e.message : e}`);
    process.exitCode = 1;
  }
}
