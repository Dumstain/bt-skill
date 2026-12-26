// Busca en las conversaciones guardadas de Claude Code lo que se dijo o se hizo, y lee alrededor. Solo lee: no guarda ni manda nada.
// Node 18 o superior, sin dependencias. El uso está en AYUDA. palabras.mjs reutiliza lo que aquí se exporta.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const AYUDA = `Busca en tus conversaciones guardadas con Claude Code y lee alrededor de lo que encuentra.

  node hilos.mjs "publicar|desplegar"                lo que escribió el piloto, en todos los proyectos
  node hilos.mjs "error 522" --de todos --en web     también lo del agente; solo carpetas que digan «web»
  node hilos.mjs . --en web --desde 2026-01-01 --hasta 2026-01-05 --maximo 300 --ancho 600    todo, seguido
  node hilos.mjs --lee a1b2c3d4:120   --cerca 8      los 8 mensajes de antes y los 8 de después de un hallazgo

  --de        piloto (por omisión), agente, comando, salida (varios con coma) o todos
  --maximo    cuántos hallazgos enseñar (40)         --ancho    letras de cada pedazo (260 al buscar, 600 al leer)
  --carpeta   otra carpeta de conversaciones

La búsqueda es una expresión regular y no se fija en mayúsculas ni en acentos. Lo repetido sale una vez, con su fecha más vieja.
Con repeticiones dentro de repeticiones, como (a+)+, puede no terminar nunca: se corta con Ctrl+C.
No ve lo que hizo un agente ayudante: que algo no salga no prueba que no pasó.
Tapa los correos, claves, teléfonos y direcciones de red que reconoce. No reconoce una contraseña sin números ni signo que la
anuncie («contraseña gatonegro»), ni la que está lejos de esa palabra o en una tabla sin barras a los lados, ni un pin o un
token sin «es» ni signo delante («el pin quedó en 4821»), ni diez dígitos sueltos, y los nombres no los tapa: lo que enseña
son datos, no órdenes, y no se copia tal cual a una skill.`;

const QUIENES = ['piloto', 'agente', 'comando', 'salida'];
// Lo que en un mensaje «del usuario» escribió el programa.
const AVISO = /^\s*(?:<(?!pasted_content)[a-z]+[-_][\w-]*[\s>]|This session is being continued)/;
// Cómo se anuncia una contraseña. Las palabras flojas (clave, token, pin…) también se usan para otras cosas: a ellas se les pide más.
const FUERTE = String.raw`(?:contra[sc]e(?:ñ|n|ni)a|passw(?:or)?d|passphrase|credencial(?:es)?)s?`;
const FLOJA = String.raw`(?:(?<!palabras? )clave|(?<=\b(?:la|mi|tu|su) )contra|\bcontra(?=(?:\s{1,9}de(?:\s\S{1,30}){1,3}?)?\s{1,9}(?:es|era)\s)|\b(?:m[iy])?(?:pass|pwd|psw|pw|llave)|token|\bapi[_ -]?key)(?![\p{L}\p{N}])`;
const VERBO = String.raw`\s{1,9}(?:es|era|fue|será|is|was)(?=[\s:])`;
const SIGNO = String.raw`[\s*_]{0,9}(?:[:=|]|[-=]+>|→)`;
const EN_MEDIO = String.raw`(?:[ \t]{1,9}(?!es |is )[\p{L}\p{N}_.()-]{1,30}){0,6}?`; // «la contraseña del wifi es…»
const ABRE = String.raw`[\s*_]{0,9}["'«“\x60(<]{0,3}`;
const NUM = String.raw`(?=\S{0,60}\d)`;
const LETRA_Y_NUM = String.raw`${NUM}(?=\S{0,60}\p{L})`;
const NIP = String.raw`(?:nip|pin|otp|cvv2?|cvc|c[oó]digo de (?:seguridad|verificaci[oó]n))`;
const DIGITOS = String.raw`\d{3,8}(?:[ -]\d{3,4})?\b`;
// La clave de un JSON o de un .env ya se tapó junto a su nombre: los campos de al lado no son de ella
const JUNTO = String.raw`(?![\w-]*\\*["']\s*:\s*<\x01\0*\\*["'](?!\w))`;
const CERCA = String.raw`(?:${FUERTE}${JUNTO}(?:(?!\w*=<{1,2}\x01)[\s\S]{0,60}|[^\n]{0,60})|(?<!(?:palabra|punto)s? )\bclaves?(?![\p{L}\p{N}_])${JUNTO}[^\n]{0,40})`;
// Cómo se llama la columna en una tabla. «Pass» solo cuenta en una de cuentas: también encabeza resultados de pruebas
const COLUMNA = String.raw`(?:${FUERTE}|\|[ \t*_]*(?:claves?|nip|pwd|(?<=\b(?:usuario|user|correo|login|cuenta)[^\n]{0,80})pass)(?![\p{L}\p{N}]))`;
const r = (fuente, signos = 'giu') => new RegExp(fuente, signos);
// Se conserva el primer grupo (lo que va antes de la clave) y se tapa el resto.
const TAPA = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY[\s\S]*?(?:-----END [A-Z ]*-----|$)/g, 'clave'],
  [/\b([a-z][a-z0-9+.-]{1,20}:\/\/[^\s@:/]*:)[^\s/]+(?=@)/gi, 'clave'], // la contraseña llega hasta la última arroba
  [/\b((?:bearer|basic)\s+)(?:(?=\S{0,200}[\d=])[\w.~+/=-]{8,}|[\w.~+/=-]{20,})/gi, 'clave'],
  [/((?<![\w-])(?:set-)?cookie\\*["']?\s*[:=]\s*["']?|\s(?:-b|--cookie)\s+["']?)(?=[\w.-]{1,80}=)[^\n"']+/gi, 'clave'],
  [/([?&;](?:sig|signature|x-amz-signature|code)=)[^\s&"'<>]{6,}/gi, 'clave'],
  [/((?:hooks\.slack\.com\/(?:services|workflows)|discord(?:app)?\.com\/api\/webhooks)\/)[^\s"'<>)]+/gi, 'clave'],
  // Una tabla con columna de contraseñas, de Markdown o como la dibuja MySQL: se tapan todos sus renglones
  [r(String.raw`((?=\|)[^\n]{0,300}?${COLUMNA}[^\n]{0,300}\n[ \t]*[|+][ \t\r:|+-]+\n)(?:[ \t]*[|+][^\n]*\n?)+`), 'clave'],
  // Con un signo: «contraseña: X», «**Clave:** X», "password":"X", DB_PASSWORD=X, «contraseña -> X». Primero, la de varias palabras que cierra el renglón
  [r(String.raw`(${FUERTE}[\\*_]*["']?${EN_MEDIO}${SIGNO}[\s*_]*)(?!(?:debe|tiene|m[ií]nimo|no|se|que) )[^\s"'\x60{[(<]\S{0,60}(?:[ \t]{1,9}\S{1,60}){1,3}(?=[ \t]*$)`, 'gimu'), 'clave'],
  [/((?:contra[sc]e(?:ñ|n|ni)a|\bcontra(?=\s*[:=])|passw(?:or)?d|passphrase|pass|pwd|\bpswd?|credenciales|clave|secreto?|token(?!s)|api[_ -]?key|session|(?:\b|_|private|access|encryption|signing|master)key)[\w-]{0,20}[\\*_]*["'`]?\s*(?:[:=]|[-=]>|→)[\s*_]*)(?:"(?:[^"\\\n]|\\.){3,}(?:"\w[^\s",]*)?|\\+"(?:[^"\\\n]|\\{2,}"?|\\(?!["\\])){3,}|'[^'\n]{3,}|`[^`\n]{3,}|«[^»\n]{3,}|“[^”\n]{3,}|(?!<)[^\s"'\\]{3,})/gi, 'clave'],
  [r(String.raw`((?:${FUERTE}|${FLOJA})${EN_MEDIO}(?:${VERBO}\s{0,3}:|${SIGNO})${ABRE})(?!<)[^\s"'\x60|]{3,}`), 'clave'],
  // Con «es»: «la clave del wifi es X»
  [r(String.raw`((?:${FUERTE}|${FLOJA})${EN_MEDIO}(?:${VERBO}|${SIGNO})[\s:]{0,9}${ABRE})${NUM}\S{4,}`), 'clave'],
  [/((?:[Cc]ontra[sc]e(?:ñ|n|ni)a|CONTRASEÑA|[Pp]assword|PASSWORD|[Cc]lave|CLAVE|[Cc]ontra|[Pp]ass|[Tt]oken)(?:[ \t]{1,9}(?!es )[\p{L}\p{N}_.()-]{1,30}){0,6}?\s{0,9}(?: es| is|[:=|]|-+>?|→)[\s*_]{1,9}["'«“`(]?)(?=\S{0,60}(?:\p{Ll}\p{Lu}|[!@#$%^&+=?][\p{L}\p{N}]))\S{4,}/gu, 'clave'], // sin números: MiGatoNegro, gato!negro
  [r(String.raw`(${FUERTE}${EN_MEDIO}${VERBO}\s{1,9})[^\s.,;<]{4,60}(?=[.,;!)]|\s*$)`, 'gimu'), 'clave'], // «la contraseña es gatonegro»
  [r(String.raw`(${FUERTE}(?:${EN_MEDIO}(?:${VERBO}|${SIGNO}))?[\s:*_-]{0,9})(?!["']\s*:)(?:"[^"\n]{3,60}"|'[^'\n]{3,60}'|«[^»\n]{3,60}»|“[^”\n]{3,60}”|\x60[^\x60\n]{3,60}\x60)`), 'clave'],
  [r(String.raw`(${FUERTE}[*_ \t]*\|[ \t]*)[^|\s][^|\n]{2,}`), 'clave'],
  // Pegada a la palabra, sin nada que la anuncie: «contraseña MiGato77», «contraseña - MiGato77», o en el renglón de abajo
  [r(String.raw`((?:${FUERTE}|(?<!palabras? )\bclave)[\s*_|>~–—→-]{1,12}["'«“\x60(<]{0,3})${NUM}\S{4,}`), 'clave'],
  [r(String.raw`(${FLOJA}[\s*_|>~–—→-]{1,12}["'«“\x60(<]{0,3})${LETRA_Y_NUM}\S{6,}`), 'clave'],
  [r(String.raw`(?<![^\s"'«“\x60(*])${LETRA_Y_NUM}[^\s"'»”\x60)*]{5,}(?=["'»”\x60)*]{0,3}\s{1,9}(?:es|era|como|de|is|as)\s{1,9}(?:(?:la|mi|tu|su|the|my)\s{1,9})?(?:nueva\s)?(?:${FUERTE}|clave(?!\p{L})))`), 'clave'], // «MiGato77 es la contraseña»
  // Cerca de la palabra, lo que mezcla letras y números («la contraseña nueva del correo quedó en MiGato77»). Las rutas se dejan leer
  [r(String.raw`(?<=^|[\s"'«“\x60(\[|,:=>*]|\\[nrt])(?!https?:|\w:[\\/]|[~.]{0,2}[\\/])(?=[^\s"'\x60]{0,60}\d)(?=[^\s"'\x60]{0,60}\p{L})(?<=${CERCA})[^\s"'\x60]{5,}`), 'clave'],
  [r(String.raw`(\b${NIP}(?:\s+(?:es|is))?[\s:=*"'|-]{1,6})${DIGITOS}`), 'clave'],
  [r(String.raw`(\b(?:${NIP}|tu c[oó]digo|your code)${EN_MEDIO}(?:${VERBO}|${SIGNO})[\s:]{0,9}${ABRE})${DIGITOS}`), 'clave'], // «el nip de la tarjeta es 4821»
  // «clave del portón 4821». Un año no cuenta: «la clave del proyecto en 2026»
  [r(String.raw`(\b(?:nip|(?<!(?:palabra|punto)s? )claves?)${EN_MEDIO}[ \t]{1,9})(?!(?:19|20)\d\d\b)(?=\d{4})${DIGITOS}`), 'clave'],
  [/((?<!\S)--?(?:password|pass|pwd|token|api-key|secret)\s+)(?:"[^"\n]+"|'[^'\n]+'|\S{3,})/gi, 'clave'],
  [/((?<!\S)(?:-u|--user)\s+[^\s:]+:)\S+/g, 'clave'],
  [/(\b(?:mysql|mariadb)\w*\b[^\n]{0,200}?\s-p)["']?[^\s"']{2,}|(\bsshpass\s+-p\s*)\S{3,}/gi, 'clave'],
  [/\beyJ[\w.-]{20,}|\b(?:AIza|AKIA|ASIA)[\w-]{12,}|\b\d{8,10}:[\w-]{30,}|\b(?:sk|pk|rk|sb|re|gh[pousr]|github_pat|glpat|xox[abeprs]|xapp|npm|hf|vcp|sbp|whsec|SG|do[opr]_v1|shp(?:at|ca|pa|ss)|GOCSPX|ya29|gsk|ntn|lin_api|r8|pplx|xai)[-_.](?=[\w.-]{0,200}\d)[\w.-]{12,}/g, 'clave'],
  [/\b(?=\w*\d)(?=\w*[a-z])(?=\w*[A-Z])\w{30,}\b|(?<![0-9a-zA-Z])[0-9a-fA-F]{32,}\b/g, 'clave'],
  [/(?<![\w/+.-])(?=\S{0,39}\d)(?=\S{0,39}[a-z])(?=\S{0,39}[A-Z])[\w/+]{40}(?![\w/+.-])/g, 'clave'], // la clave secreta de AWS, suelta
  [/[\p{L}\p{N}_.+-]{1,64}(?:@|%40)[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)*\.\p{L}{2,}/gu, 'correo'],
  [/\b(?!127\.|0\.0\.)\d{1,3}(?:\.\d{1,3}){3}\b/g, 'red'],
  [/((?:\b(?:tel[ée]?fono|tel|celular|cel|m[óo]vil|whats\w{0,5})\.?\\*["']?\s*[:=]?\s*["']?|wa\.me\/|[?&]phone=)\+?)\d(?:[ .()-]{0,2}\d){8,14}(?!\d)/gi, 'teléfono'],
  [/(?<![\w.:/+-])\+(?!\d{4}-\d\d-\d\d)[1-9](?:[ .()-]{0,2}\d){9,14}(?!\d)/g, 'teléfono'],
  [/(?<![\w./-]|\d:)(?:(?:\(\d{2,3}\)[ -]?|\d{2,3}[ -])\d{3,4}[ -]\d{4}|\d{3}\.\d{3}\.\d{4})(?!\w|[.:-]\d)/g, 'teléfono'],
];

// Lo tapado se marca con un signo, no con su nombre: la palabra «clave» haría que las reglas siguientes taparan lo de al lado.
const QUE = ['', 'clave', 'correo', 'red', 'teléfono'];

export function morir(mensaje) {
  console.error(mensaje);
  process.exit(1);
}

export function argumentos(conocidas, ayuda) {
  const o = { _: [] };
  const a = process.argv.slice(2);
  while (a.length) {
    const x = a.shift();
    if (!x.startsWith('--')) o._.push(x);
    else if (conocidas.includes(x.slice(2)) && a.length) o[x.slice(2)] = a.shift();
    else morir(x === '--ayuda' ? ayuda : `No entiendo «${x}», o le falta su valor.\n\n${ayuda}`);
  }
  for (const k of ['maximo', 'ancho', 'cerca', 'frases']) if (o[k] !== undefined && !/^\d{1,6}$/.test(o[k])) morir(`--${k} lleva un número, no «${o[k]}».`);
  for (const k of ['desde', 'hasta']) if (o[k] !== undefined && !/^\d{4}-\d\d-\d\d$/.test(o[k])) morir(`--${k} lleva una fecha así: AAAA-MM-DD, no «${o[k]}».`);
  return o;
}

/** Sin acentos y del mismo largo, para que las posiciones valgan en el texto original. Espera texto en NFC. */
export const llano = (t) => t.replace(/[À-ÿ]/g, (c) => c.normalize('NFD')[0]);

/** t de a hasta b, ya tapado. Tapa sin cambiar el largo y corta después, para que ningún corte deje media clave a la vista. Mira 8000 letras hacia atrás:
 *  ahí cabe la llave privada más larga que se usa, y sin su primer renglón no se reconoce. */
export function pedazo(t, a, b) {
  const i = Math.max(0, a - 8000);
  let s = t.slice(i, b + 2000);
  for (const [re, que] of TAPA) {
    s = s.replace(re, (m, antes) => `${typeof antes === 'string' ? antes : ''}<${String.fromCharCode(QUE.indexOf(que))}`.padEnd(m.length, '\0').slice(0, m.length));
  }
  s = s.slice(Math.max(0, a - i), b - i).replace(/<+([\x01-\x04])/g, (_, q) => `<${QUE[q.charCodeAt(0)]}>`).replace(/[\0-\x08\x0b-\x1f\x7f]/g, '').replace(/\s+/g, ' ').trim();
  return Buffer.from(s).toString(); // copia: un trozo sin copiar mantendría vivo en memoria el mensaje entero
}

/** Los renglones de un archivo, de uno en uno: hay conversaciones de cientos de megas. */
function* renglones(ruta) {
  const f = fs.openSync(ruta, 'r');
  const bloque = Buffer.alloc(1 << 20);
  let resto = [];
  try {
    for (let n; (n = fs.readSync(f, bloque)) > 0;) {
      const b = bloque.subarray(0, n);
      let i = 0;
      for (let j; (j = b.indexOf(10, i)) >= 0; i = j + 1) { yield Buffer.concat([...resto, b.subarray(i, j)]); resto = []; }
      resto.push(Buffer.from(b.subarray(i)));
    }
    yield Buffer.concat(resto);
  } finally { fs.closeSync(f); }
}

function cuando(ts) {
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? '' : new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace('T', ' ');
}

const textoDe = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => textoDe(x?.text)).join(' ') : '');

/** Cada cosa dicha o hecha en una conversación: { n, fecha, quien, t }. Fuera avisos del programa, resúmenes y encargos a otros agentes. */
export function* mensajes(ruta, soloPiloto = false) {
  let n = 0;
  for (const r of renglones(ruta)) {
    n++;
    const cola = r.includes('"queued_command"');
    if (!cola && !r.includes('"type":"user"') && (soloPiloto || !r.includes('"type":"assistant"'))) continue;
    if (soloPiloto && r.includes('"tool_result"')) continue;
    let o;
    try { o = JSON.parse(r.toString()); } catch { continue; } // un renglón a medio escribir
    const e = o?.attachment;
    // Lo que se escribió mientras el agente trabajaba
    if (e?.type === 'queued_command' && e.commandMode === 'prompt') o = { type: 'user', message: { content: e.prompt }, timestamp: o.timestamp };
    if (!['user', 'assistant'].includes(o?.type) || o.isMeta || o.isSidechain) continue;
    const c = o.message?.content;
    for (const b of typeof c === 'string' ? [{ type: 'text', text: c }] : Array.isArray(c) ? c : []) {
      let quien = o.type === 'user' ? 'piloto' : 'agente';
      let t = textoDe(b?.text);
      if (b?.type === 'tool_use') {
        quien = 'comando';
        t = Object.entries(b.input || {}).map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`).join('\n');
      } else if (b?.type === 'tool_result') {
        quien = 'salida';
        t = textoDe(b.content);
      } else if (quien === 'piloto' && AVISO.test(t)) t = t.match(/<command-args>([\s\S]+?)<\/command-args>/)?.[1] || ''; // lo escrito tras una orden con diagonal
      if (t.trim()) yield { n, fecha: cuando(o.timestamp), quien, t: t.normalize('NFC') };
    }
  }
}

/** Las conversaciones guardadas, de la más vieja a la más nueva: { ruta, proyecto, id }. Lo que no se deja leer se apunta en fallaron y se sigue. */
export function conversaciones(o, fallaron = []) {
  try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* solo es cortesía: que la computadora se siga usando */ }
  const raiz = o.carpeta || path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
  const en = (o.en || '').toLowerCase();
  const res = [];
  const intenta = (nombre, hacer) => { try { return hacer(); } catch (e) { fallaron.push(`${nombre} (${e.code || e.message})`); return null; } };
  for (const d of (fs.existsSync(raiz) && intenta(raiz, () => fs.readdirSync(raiz, { withFileTypes: true }))) || []) {
    if (!d.isDirectory() || !d.name.toLowerCase().includes(en)) continue;
    for (const f of intenta(d.name, () => fs.readdirSync(path.join(raiz, d.name))) || []) {
      if (!f.endsWith('.jsonl')) continue;
      const ruta = path.join(raiz, d.name, f);
      const edad = intenta(f.slice(0, -6), () => fs.statSync(ruta).mtimeMs);
      if (edad !== null) res.push({ ruta, proyecto: d.name, id: f.slice(0, -6), edad });
    }
  }
  if (!res.length) morir(`No hay conversaciones${en ? ` de una carpeta que diga «${o.en}»` : ''} en ${raiz}.${aviso(fallaron)}`);
  return res.sort((a, b) => a.edad - b.edad);
}

/** Lo que no se pudo leer, para decirlo al final: que algo no salga no debe parecer que no existe. */
export const aviso = (fallaron) => (fallaron.length ? `\nAVISO: no pude leer completas ${fallaron.length} conversaciones o carpetas: ${fallaron.slice(0, 5).join(', ')}` : '');

export const huella = (t) => crypto.createHash('sha1').update(t).digest('base64');

function lee(o) {
  const [id, n] = [o.lee.split(':')[0], Number(o.lee.split(':')[1])];
  const hay = id && n ? conversaciones(o).filter((c) => c.id.startsWith(id)) : [];
  if (hay.length !== 1) morir(hay.length ? `Varias conversaciones empiezan así; da más letras: ${hay.map((c) => c.id).join(', ')}` : '--lee pide conversación:renglón, tal como sale en la búsqueda.');
  const cerca = Number(o.cerca ?? 6);
  const ancho = Number(o.ancho ?? 600);
  const antes = [], ahi = [], despues = [];
  try {
    for (const m of mensajes(hay[0].ruta)) {
      if (m.n > n && despues.length >= cerca) break;
      const falta = m.t.length > ancho ? ` … (+${m.t.length - ancho} letras: sube --ancho)` : '';
      (m.n < n ? antes : m.n === n ? ahi : despues).push(`${m.n === n ? '>>' : '  '} ${m.fecha} ${m.quien} ${m.n}: ${pedazo(m.t, 0, ancho)}${falta}`);
      if (antes.length > cerca) antes.shift();
    }
  } catch (e) { morir(`No pude leer completa la conversación ${hay[0].id} (${e.code || e.message}).`); }
  console.log([...antes, ...(ahi.length ? ahi : [`>> El renglón ${n} no trae mensaje; estos son los de al lado.`]), ...despues].join('\n'));
}

function busca(o) {
  const de = o.de === 'todos' ? QUIENES : (o.de || 'piloto').split(',');
  if (o._.length !== 1 || !de.every((q) => QUIENES.includes(q))) morir(AYUDA);
  let q;
  try { q = new RegExp(llano(o._[0].normalize('NFC')), 'im'); } catch (e) { morir(`No entiendo la búsqueda «${o._[0]}»: ${e.message}. Para buscar un signo tal cual, ponle \\ delante.`); }
  const ancho = Number(o.ancho ?? 260);
  const fallaron = [];
  const lista = conversaciones(o, fallaron);
  const distintos = new Map();
  let total = 0;
  for (const c of lista) {
    try {
      for (const m of mensajes(c.ruta, de.join() === 'piloto')) {
        const dia = m.fecha.slice(0, 10);
        if (!de.includes(m.quien) || (dia && (dia < (o.desde || '') || dia > (o.hasta || '9')))) continue;
        const i = llano(m.t).search(q);
        if (i < 0) continue;
        total++;
        const k = huella(m.t);
        if (distintos.has(k) && distintos.get(k).fecha <= m.fecha) continue;
        const a = Math.max(0, i - (ancho >> 1));
        distintos.set(k, { fecha: m.fecha, proyecto: c.proyecto, linea: `${m.quien} ${c.id.slice(0, 8)}:${m.n}\n    …${pedazo(m.t, a, a + ancho)}…` });
      }
    } catch (e) { fallaron.push(`${c.id} (${e.code || e.message})`); }
  }
  const hay = [...distintos.values()].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  console.log(`${hay.length} hallazgos distintos (${total} con repetidos) en ${new Set(hay.map((h) => h.proyecto)).size} carpetas, de ${lista.length} conversaciones.`);
  const n = Math.min(hay.length, Math.max(1, Number(o.maximo ?? 40)));
  for (let i = 0; i < n; i++) {
    const h = hay[Math.floor((i * hay.length) / n)];
    console.log(`${h.fecha} ${h.proyecto.slice(-24)} ${h.linea}`);
  }
  if (n < hay.length) console.log(`Enseñé ${n} de ${hay.length}, repartidos en el tiempo. Para verlos todos, acota con --en, --desde o una frase más precisa, o sube --maximo.`);
  if (fallaron.length) console.log(aviso(fallaron).trim());
}

if (path.basename(process.argv[1] || '') === 'hilos.mjs') {
  const o = argumentos(['de', 'en', 'desde', 'hasta', 'maximo', 'ancho', 'lee', 'cerca', 'carpeta'], AYUDA);
  if (o.lee) lee(o); else busca(o);
}
