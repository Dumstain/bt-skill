// Las reglas de privacidad del repositorio, que es público: ninguna palabra privada puede vivir aquí, ni partida, ni codificada, ni
// como huella. Las usan setup.test.mjs y panel.test.mjs.
// La lista de palabras privadas está en un archivo LOCAL que no se versiona (pruebas/.privado.local.txt, una palabra o frase por
// renglón, en .gitignore). Lo que sí vive aquí son las reglas genéricas.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRIVADO_LOCAL = path.join(REPO, 'pruebas', '.privado.local.txt');
export const hayListaLocal = fs.existsSync(PRIVADO_LOCAL);

const sinAcentos = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const palabrasDe = (s) => ` ${sinAcentos(s).replace(/[^a-z0-9]+/g, ' ').trim()} `; // separadores iguales, con límites de palabra
const compacto = (s) => sinAcentos(s).replace(/[^a-z0-9]/g, '');

export function recorrerRepo(dir = REPO, res = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules'].includes(e.name) || e.name === 'bt.config.json' || e.name === '.privado.local.txt') continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) recorrerRepo(abs, res);
    else res.push(abs);
  }
  return res;
}

export const rutaRel = (a) => path.relative(REPO, a).split(path.sep).join('/');
/** De una imagen se mira su nombre y que no traiga texto guardado; sus bytes, leídos como letras, pueden parecer cualquier cosa. */
export const esImagen = (archivo) => archivo.endsWith('.png');
const renglones = (archivo) => (esImagen(archivo) ? [] : fs.readFileSync(archivo, 'utf8').split(/\r?\n/));

/** Lo que un PNG guarda además del dibujo: autor, programa, fecha, notas. */
export function guardadoEnImagen(archivo) {
  const b = fs.readFileSync(archivo);
  const partes = [];
  for (let i = 8; i + 8 <= b.length; i += 12 + b.readUInt32BE(i)) partes.push(b.toString('latin1', i + 4, i + 8));
  return partes.filter((p) => !['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'].includes(p));
}

// La cuenta que publica el repositorio va en la dirección con la que se instala y como autora: ahí no es un dato privado.
const PUBLICO = ['Dumstain/bt-skill', '"name": "Dumstain"'];

/** Dónde sale una palabra de la lista local. No dice cuál: solo el renglón de la lista. */
export function palabrasPrivadas(archivos) {
  const lista = renglones(PRIVADO_LOCAL).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  if (!lista.length) return ['la lista local está vacía'];
  const coincide = (texto, p) => palabrasDe(texto).includes(palabrasDe(p)) || (compacto(p).length >= 6 && compacto(texto).includes(compacto(p)));
  const hallazgos = [];
  for (const archivo of archivos) {
    const rel = rutaRel(archivo);
    lista.forEach((p, k) => { if (coincide(rel, p)) hallazgos.push(`${rel} (en el nombre): palabra n.º ${k + 1} de la lista local`); });
    renglones(archivo).forEach((l, i) => lista.forEach((p, k) => {
      if (coincide(PUBLICO.reduce((t, x) => t.replaceAll(x, ''), l), p)) hallazgos.push(`${rel}:${i + 1}: palabra n.º ${k + 1} de la lista local`);
    }));
  }
  return hallazgos;
}

// Con la palabra que sigue a cada una: la primera carpeta de un disco, o el nombre de una persona. Con menos de tres letras no dice nada.
const RUTAS = [
  [/(?<![\p{L}\p{N}_])[a-z]:(?:\\+|\/)(?!users(?![\p{L}\p{N}]))([\p{L}\p{N}]{3,})/giu, 'ruta de disco de Windows', 'carpetas'],
  [/[\\/](?:users|home)[\\/]+([\p{L}\p{N}]{3,})/giu, 'carpeta personal', 'personas'],
];
const GENERICAS = [
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/, 'correo'],
  [/arxiv\.org\/(?:abs|html)\/(?!2602\.11988)/i, 'cita de otro artículo'],
];

/** Rutas de disco, carpetas personales, correos y el usuario de este equipo. `inventadas`: las `carpetas` y `personas` que sí valen. */
export function rastros(archivos, inventadas = {}) {
  // El nombre de usuario solo se busca donde está la lista local: a quien baja una copia y se llama «casa» o «usuario» le saldrían
  // fallos en palabras comunes. Las rutas personales se cuidan en todas partes, con las reglas de arriba.
  const usuarios = !hayListaLocal ? [] : [...new Set([os.userInfo().username, path.basename(os.homedir())])].filter((u) => u && u.length >= 4).map(palabrasDe);
  const hallazgos = [];
  for (const archivo of archivos) {
    const rel = rutaRel(archivo);
    renglones(archivo).forEach((l, i) => {
      const hallo = (que) => hallazgos.push(`${rel}:${i + 1}: ${que}`);
      for (const [re, que, cuales] of RUTAS) for (const m of l.matchAll(re)) if (!inventadas[cuales]?.includes(m[1].toLowerCase())) hallo(que);
      for (const [re, que] of GENERICAS) if (re.test(l)) hallo(que);
      if (usuarios.some((u) => palabrasDe(l).includes(u))) hallo('el nombre de usuario de este equipo');
    });
    if (usuarios.some((u) => palabrasDe(rel).includes(u))) hallazgos.push(`${rel}: el nombre de usuario de este equipo (en el nombre)`);
  }
  return hallazgos;
}
