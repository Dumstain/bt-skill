// Pruebas del setup de BT. Se corren con: node --test pruebas/setup.test.mjs
// Todo ocurre en carpetas temporales del sistema; el setup siempre recibe --skills con una carpeta temporal,
// y se corre desde una copia de skill/bt para que bt.config.json no caiga dentro del repositorio.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILL_BT = path.join(REPO, 'skill', 'bt');
const RAIZ_TEMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-pruebas-'));
process.on('exit', () => { try { fs.rmSync(RAIZ_TEMP, { recursive: true, force: true }); } catch { /* temporal del sistema */ } });

let contador = 0;
// Un entorno limpio: copia de la skill de arranque, carpeta de skills y carpeta para la base.
function entorno() {
  const raiz = path.join(RAIZ_TEMP, `e${++contador}`);
  const skillBt = path.join(raiz, 'skill-bt');
  fs.cpSync(SKILL_BT, skillBt, { recursive: true, filter: (o) => path.basename(o) !== 'bt.config.json' });
  const skills = path.join(raiz, 'skills');
  const carpetaBase = path.join(raiz, 'mi-base');
  fs.mkdirSync(skills, { recursive: true });
  return { raiz, skillBt, skills, carpetaBase, setup: path.join(skillBt, 'setup.mjs') };
}

// Corre el setup sin terminal (stdin y stdout son tuberías, no una terminal interactiva).
function correr(env, args, entorno = {}) {
  const r = spawnSync(process.execPath, [env.setup, ...args], { encoding: 'utf8', input: '', timeout: 60000, cwd: env.raiz, env: { ...process.env, ...entorno } });
  return { codigo: r.status, salida: (r.stdout || '') + (r.stderr || ''), stdout: r.stdout || '', stderr: r.stderr || '' };
}

const crear = (env, nombre, extra = []) => correr(env, ['--nombre', nombre, '--carpeta', env.carpetaBase, '--skills', env.skills, ...extra]);

function archivos(dir, base = dir) {
  const res = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isSymbolicLink()) res.push(path.relative(base, abs).split(path.sep).join('/') + ' (enlace)');
    else if (e.isDirectory()) res.push(...archivos(abs, base));
    else res.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return res.sort();
}

function huella(dir) {
  const h = {};
  for (const rel of archivos(dir)) if (!rel.endsWith(' (enlace)')) h[rel] = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, rel))).digest('hex');
  return h;
}

const leer = (...partes) => fs.readFileSync(path.join(...partes), 'utf8');
// Archivos de la plantilla que llevan el nombre (marcadores): son los únicos que --renombrar puede tocar.
const ARCHIVOS_CON_NOMBRE = archivos(path.join(SKILL_BT, 'plantilla'))
  .filter((r) => r !== 'skill/SKILL.md' && /{{(NOMBRE|SLUG|RUTA)}}/.test(leer(SKILL_BT, 'plantilla', ...r.split('/'))));
const sinCR = (texto) => texto.replace(/\r\n/g, '\n'); // en Windows, Git pudo bajar los archivos con el otro fin de renglón
const frontmatter = (texto) => {
  const m = sinCR(texto).match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(m, 'la skill debe empezar con un encabezado ---');
  const campos = {};
  for (const linea of m[1].split('\n')) {
    const i = linea.indexOf(': ');
    campos[linea.slice(0, i)] = linea.slice(i + 2);
  }
  return campos;
};

// ---------------------------------------------------------------- creación

test('nombre sencillo: crea la base, la skill instalada y la configuración', () => {
  const env = entorno();
  const r = crear(env, 'Atlas');
  assert.equal(r.codigo, 0, r.salida);
  for (const f of ['README.md', 'BRIEFING.md', 'INDICE.md', 'PALETA.md', 'CRECIMIENTO.md', 'EXPERIMENTOS.md', 'CAMBIOS.md',
    'reglas/trabajo-con-agentes.md', 'reglas/calidad-de-codigo.md', 'reglas/interfaces-web.md', 'reglas/seguridad-y-privacidad.md', 'reglas/ciberseguridad.md',
    'plantillas/curacion.md', 'plantillas/encargo.md', 'plantillas/retrospectiva.md', 'encargos/LEEME.md', 'buzon/PLANTILLA.md',
    'metricas/LEEME.md', 'metricas/tareas.jsonl', 'metricas/sesiones.jsonl', 'registro/proyectos.md', 'soluciones/CATALOGO.md',
    'piloto/preferencias.md', 'fichas/LEEME.md', 'lecciones/LEEME.md', 'fuentes/LEEME.md', 'herramientas/resumen.js', 'herramientas/candado.ps1',
    'skill/atlas/SKILL.md', 'bt.config.json']) {
    assert.ok(fs.existsSync(path.join(env.carpetaBase, ...f.split('/'))), `falta ${f}`);
  }
  assert.ok(fs.existsSync(path.join(env.skills, 'atlas', 'SKILL.md')), 'falta la skill instalada');
  assert.equal(fs.statSync(path.join(env.carpetaBase, 'metricas', 'tareas.jsonl')).size, 0, 'tareas.jsonl debe nacer vacío');
  assert.equal(fs.statSync(path.join(env.carpetaBase, 'metricas', 'sesiones.jsonl')).size, 0, 'sesiones.jsonl debe nacer vacío');
  assert.match(leer(env.carpetaBase, 'README.md'), /^# Atlas$/m);
  assert.equal(leer(env.carpetaBase, 'skill', 'atlas', 'SKILL.md'), leer(env.skills, 'atlas', 'SKILL.md'), 'la fuente y la instalada deben ser iguales');
  assert.ok(!fs.existsSync(path.join(env.carpetaBase, 'skill', 'SKILL.md')), 'la skill va en skill/<slug>/, no suelta');
  assert.match(r.salida, /git init/, 'debe sugerir git init');
  assert.ok(!fs.existsSync(path.join(env.carpetaBase, '.git')), 'no debe inicializar git por su cuenta');
});

test('nombre con espacios, acentos, eñe y emoji: el slug queda válido', () => {
  const env = entorno();
  const nombre = 'Mi Compañero Ñandú 🚀';
  const r = crear(env, nombre);
  assert.equal(r.codigo, 0, r.salida);
  const cfg = JSON.parse(leer(env.carpetaBase, 'bt.config.json'));
  assert.equal(cfg.nombre, nombre);
  assert.equal(cfg.slug, 'mi-companero-nandu');
  assert.match(cfg.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  assert.ok(cfg.slug.length >= 1 && cfg.slug.length <= 40);
  const skill = leer(env.skills, cfg.slug, 'SKILL.md');
  const fm = frontmatter(skill);
  assert.equal(fm.name, cfg.slug);
  assert.ok(JSON.parse(fm.description).includes(nombre), 'la descripción nombra la base tal cual la escribió la persona');
});

test('un nombre con comillas o dos puntos no rompe el encabezado de la skill', () => {
  const env = entorno();
  const nombre = 'El "Cerebro": v2 \\ prueba';
  const r = crear(env, nombre, ['--slug', 'cerebro-v2']);
  assert.equal(r.codigo, 0, r.salida);
  const fm = frontmatter(leer(env.skills, 'cerebro-v2', 'SKILL.md'));
  assert.ok(fm.description.startsWith('"') && fm.description.endsWith('"'));
  assert.ok(JSON.parse(fm.description).includes(nombre));
});

test('slug dado a mano', () => {
  const env = entorno();
  const r = crear(env, 'Jarvis Prime', ['--slug', 'jarvis-2']);
  assert.equal(r.codigo, 0, r.salida);
  assert.equal(JSON.parse(leer(env.carpetaBase, 'bt.config.json')).slug, 'jarvis-2');
  assert.ok(fs.existsSync(path.join(env.skills, 'jarvis-2', 'SKILL.md')));
  assert.ok(fs.existsSync(path.join(env.carpetaBase, 'skill', 'jarvis-2', 'SKILL.md')));
});

test('slugs inválidos o reservados se rechazan', () => {
  for (const slug of ['Mayusculas', 'con espacio', '-empieza', 'termina-', 'a'.repeat(41), 'bt', 'con_guion_bajo', 'ñu', 'con', 'prn', 'aux', 'nul', 'com1', 'com9', 'lpt1', 'lpt9']) {
    const env = entorno();
    const r = crear(env, 'Atlas', ['--slug', slug]);
    assert.equal(r.codigo, 1, `slug «${slug}» debía rechazarse: ${r.salida}`);
    assert.ok(!fs.existsSync(env.carpetaBase), 'no debe crear nada');
    assert.equal(fs.readdirSync(env.skills).length, 0);
  }
  const env = entorno();
  assert.equal(crear(env, 'Atlas', ['--slug', 'a']).codigo, 0, 'un slug de un solo carácter es válido');
});

test('un nombre que da un slug reservado por Windows (CON, NUL, COM1…) se rechaza con un mensaje claro', () => {
  for (const nombre of ['CON', 'Nul', 'COM1']) {
    const env = entorno();
    const r = crear(env, nombre);
    assert.equal(r.codigo, 1, r.salida);
    assert.match(r.salida, /reservado por Windows/);
    assert.match(r.salida, /--slug/);
    assert.ok(!fs.existsSync(env.carpetaBase));
    assert.equal(fs.readdirSync(env.skills).length, 0);
  }
});

test('un nombre sin letras ni números pide un slug a mano', () => {
  const env = entorno();
  const r = crear(env, '🚀🚀');
  assert.equal(r.codigo, 1);
  assert.match(r.salida, /--slug/);
  assert.equal(crear(env, '🚀🚀', ['--slug', 'cohete']).codigo, 0);
});

test('nombres inválidos: vacío, demasiado largo, con salto de línea o con marcadores', () => {
  for (const nombre of ['', '   ', 'x'.repeat(61), 'Linea1\nLinea2', 'con\u0007control', 'raro {{RUTA}}', 'cierra }}']) {
    const env = entorno();
    const r = crear(env, nombre, ['--slug', 'ok']);
    assert.ok(r.codigo === 1 || r.codigo === 2, `nombre ${JSON.stringify(nombre)} debía rechazarse (código ${r.codigo})`);
    assert.ok(!fs.existsSync(env.carpetaBase));
  }
  const env = entorno();
  assert.equal(crear(env, 'x'.repeat(60), ['--slug', 'largo']).codigo, 0, '60 caracteres es el máximo permitido');
});

test('un nombre que parece un marcador no se vuelve a sustituir', () => {
  const env = entorno();
  const r = crear(env, 'Ruta {RUTA} NOMBRE', ['--slug', 'prueba']);
  assert.equal(r.codigo, 0, r.salida);
  assert.match(leer(env.carpetaBase, 'README.md'), /^# Ruta \{RUTA\} NOMBRE$/m);
});

test('no queda ningún marcador {{…}} en lo generado', () => {
  const env = entorno();
  assert.equal(crear(env, 'Nova').codigo, 0);
  const residuos = [];
  for (const dir of [env.carpetaBase, path.join(env.skills, 'nova')]) {
    for (const rel of archivos(dir)) if (/\{\{[^}]*\}\}/.test(leer(dir, ...rel.split('/')))) residuos.push(`${dir}/${rel}`);
  }
  assert.deepEqual(residuos, []);
});

test('la skill personalizada nombra la base y su descripción habla de gastar menos tokens y de automejora', () => {
  const env = entorno();
  assert.equal(crear(env, 'Atlas').codigo, 0);
  const skill = leer(env.skills, 'atlas', 'SKILL.md');
  const fm = frontmatter(skill);
  assert.equal(fm.name, 'atlas');
  const desc = JSON.parse(fm.description);
  assert.match(desc, /Atlas/);
  assert.match(desc, /gaste menos tokens/);
  assert.match(desc, /automejorable/);
  assert.match(desc, /ahorro de tokens/);
  assert.match(skill, /^# Atlas$/m);
  assert.ok(skill.includes(env.carpetaBase), 'la skill apunta a la carpeta de la base');
  assert.ok(!/\r/.test(skill));
});

test('bt.config.json es correcto, junto al setup y dentro de la base', () => {
  const env = entorno();
  assert.equal(crear(env, 'Atlas').codigo, 0);
  const a = JSON.parse(leer(env.skillBt, 'bt.config.json'));
  const b = JSON.parse(leer(env.carpetaBase, 'bt.config.json'));
  assert.deepEqual(a, b);
  assert.deepEqual(Object.keys(a), ['id', 'nombre', 'slug', 'ruta', 'creada', 'version']);
  assert.match(a.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  assert.equal(a.nombre, 'Atlas');
  assert.equal(a.slug, 'atlas');
  assert.equal(path.resolve(a.ruta), path.resolve(env.carpetaBase));
  assert.match(a.creada, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(a.version, /^\d+\.\d+\.\d+$/);
});

test('la salida lista lo que escribió y explica los siguientes pasos', () => {
  const env = entorno();
  const r = crear(env, 'Atlas');
  assert.match(r.salida, /Listo\. Escribí \d+ archivos/);
  assert.ok(r.salida.includes(path.join(env.skills, 'atlas', 'SKILL.md')));
  assert.ok(r.salida.includes(path.join(env.carpetaBase, 'reglas', 'trabajo-con-agentes.md')));
  assert.match(r.salida, /Siguientes pasos/);
  assert.match(r.salida, /usa Atlas/);
});

// ---------------------------------------------------------------- seguridad

test('segunda corrida sobre una base ya creada no sobrescribe ni borra nada', () => {
  const env = entorno();
  assert.equal(crear(env, 'Atlas').codigo, 0);
  const reglas = path.join(env.carpetaBase, 'reglas', 'trabajo-con-agentes.md');
  fs.appendFileSync(reglas, '\n- Regla propia que no debe perderse.\n');
  fs.appendFileSync(path.join(env.carpetaBase, 'metricas', 'tareas.jsonl'), '{"dato":"mio"}\n');
  const antesBase = huella(env.carpetaBase);
  const antesSkills = huella(env.skills);
  const antesSetup = huella(env.skillBt);

  // 1. Con la configuración junto al setup todavía puesta
  let r = crear(env, 'Otro Nombre');
  assert.equal(r.codigo, 1, r.salida);
  assert.match(r.salida, /--renombrar/);

  // 2. Con una copia limpia del setup (sin bt.config.json), apuntando a la misma carpeta ya usada
  const limpio = path.join(env.raiz, 'skill-bt-limpio');
  fs.cpSync(SKILL_BT, limpio, { recursive: true, filter: (o) => path.basename(o) !== 'bt.config.json' });
  const r2 = spawnSync(process.execPath, [path.join(limpio, 'setup.mjs'), '--nombre', 'Atlas', '--carpeta', env.carpetaBase, '--skills', env.skills], { encoding: 'utf8', input: '' });
  assert.equal(r2.status, 1, r2.stdout + r2.stderr);
  assert.match(r2.stderr, /no está vacía/);
  assert.ok(!fs.existsSync(path.join(limpio, 'bt.config.json')), 'no debe dejar configuración si se detuvo');

  assert.deepEqual(huella(env.carpetaBase), antesBase);
  assert.deepEqual(huella(env.skills), antesSkills);
  assert.deepEqual(huella(env.skillBt), antesSetup);
  assert.match(fs.readFileSync(reglas, 'utf8'), /Regla propia que no debe perderse/);
});

test('una skill que ya existe con ese nombre corto no se pisa', () => {
  const env = entorno();
  fs.mkdirSync(path.join(env.skills, 'atlas'));
  fs.writeFileSync(path.join(env.skills, 'atlas', 'SKILL.md'), 'ajena');
  const r = crear(env, 'Atlas');
  assert.equal(r.codigo, 1);
  assert.equal(leer(env.skills, 'atlas', 'SKILL.md'), 'ajena');
  assert.ok(!fs.existsSync(env.carpetaBase), 'no crea la base si no puede instalar la skill');
});

test('una carpeta existente pero vacía sí se puede usar', () => {
  const env = entorno();
  fs.mkdirSync(env.carpetaBase);
  assert.equal(crear(env, 'Atlas').codigo, 0);
});

test('--renombrar cambia el nombre sin tocar el conocimiento', () => {
  const env = entorno();
  assert.equal(crear(env, 'Atlas').codigo, 0);
  const propio = path.join(env.carpetaBase, 'reglas', 'ciberseguridad.md');
  fs.appendFileSync(propio, '\n- Regla confirmada por la persona.\n');
  fs.writeFileSync(path.join(env.carpetaBase, 'metricas', 'tareas.jsonl'), '{"fecha":"2026-01-01","proyecto":"demo"}\n');
  fs.writeFileSync(path.join(env.carpetaBase, 'piloto', 'preferencias.md'), '# Preferencias\n- Me gusta el café.\n');
  const conocimiento = ['reglas', 'metricas', 'piloto', 'registro', 'buzon', 'lecciones', 'soluciones', 'plantillas', 'encargos', 'fichas', 'fuentes'];
  const antes = {};
  for (const c of conocimiento) antes[c] = huella(path.join(env.carpetaBase, c));
  const antesCambios = leer(env.carpetaBase, 'CAMBIOS.md');
  const antesTodo = huella(env.carpetaBase);
  const textoAntes = {};
  for (const f of ARCHIVOS_CON_NOMBRE) textoAntes[f] = leer(env.carpetaBase, ...f.split('/'));
  assert.deepEqual(ARCHIVOS_CON_NOMBRE.sort(), ['BRIEFING.md', 'EXPERIMENTOS.md', 'INDICE.md', 'README.md']);

  const r = correr(env, ['--renombrar', '--nombre', 'Zafiro Azul', '--skills', env.skills]);
  assert.equal(r.codigo, 0, r.salida);

  // Solo cambian los archivos con nombre y la configuración; lo demás queda idéntico, byte por byte
  const despuesTodo = huella(env.carpetaBase);
  assert.deepEqual(Object.keys(despuesTodo).filter((f) => f in antesTodo && antesTodo[f] !== despuesTodo[f]).sort(), [...ARCHIVOS_CON_NOMBRE, 'bt.config.json'].sort());
  assert.deepEqual(Object.keys(despuesTodo).filter((f) => !(f in antesTodo)).sort(),
    [...ARCHIVOS_CON_NOMBRE.map((f) => f + '.antes-de-renombrar'), 'skill/zafiro-azul/SKILL.md'].sort());
  for (const f of ARCHIVOS_CON_NOMBRE) assert.equal(leer(env.carpetaBase, `${f}.antes-de-renombrar`), textoAntes[f], `la copia de ${f} debe ser el texto de antes`);

  for (const c of conocimiento) assert.deepEqual(huella(path.join(env.carpetaBase, c)), antes[c], `${c} debe quedar igual`);
  assert.equal(leer(env.carpetaBase, 'CAMBIOS.md'), antesCambios);
  const cfg = JSON.parse(leer(env.skillBt, 'bt.config.json'));
  assert.equal(cfg.nombre, 'Zafiro Azul');
  assert.equal(cfg.slug, 'zafiro-azul');
  assert.deepEqual(JSON.parse(leer(env.carpetaBase, 'bt.config.json')), cfg);
  assert.equal(cfg.creada, JSON.parse(leer(env.carpetaBase, 'bt.config.json')).creada);
  for (const f of ARCHIVOS_CON_NOMBRE) {
    const t = leer(env.carpetaBase, f);
    assert.ok(t.includes('Zafiro Azul'), `${f} debe llevar el nombre nuevo`);
    assert.ok(!/\bAtlas\b/.test(t), `${f} no debe conservar el nombre viejo`);
    assert.ok(!t.includes('`atlas`') && !t.includes('skill/atlas/'), `${f} no debe conservar el nombre corto viejo`);
  }
  const skill = leer(env.skills, 'zafiro-azul', 'SKILL.md');
  assert.equal(frontmatter(skill).name, 'zafiro-azul');
  assert.match(JSON.parse(frontmatter(skill).description), /^Zafiro Azul, /);
  assert.ok(fs.existsSync(path.join(env.carpetaBase, 'skill', 'zafiro-azul', 'SKILL.md')));
  // Nunca borra: las copias del nombre viejo siguen ahí y la salida lo explica
  assert.ok(fs.existsSync(path.join(env.skills, 'atlas', 'SKILL.md')));
  assert.ok(fs.existsSync(path.join(env.carpetaBase, 'skill', 'atlas', 'SKILL.md')));
  assert.match(r.salida, /bórralas tú/);
});

test('--renombrar con el mismo nombre corto actualiza la skill y no deja copias viejas', () => {
  const env = entorno();
  assert.equal(crear(env, 'Atlas', ['--slug', 'atlas']).codigo, 0);
  const r = correr(env, ['--renombrar', '--nombre', 'Atlas Mayor', '--slug', 'atlas', '--skills', env.skills]);
  assert.equal(r.codigo, 0, r.salida);
  assert.match(JSON.parse(frontmatter(leer(env.skills, 'atlas', 'SKILL.md')).description), /^Atlas Mayor, /);
  assert.doesNotMatch(r.salida, /nombre corto cambió/);
  assert.deepEqual(fs.readdirSync(env.skills), ['atlas']);
});

test('--renombrar no pisa una skill con cambios propios: deja la nueva al lado', () => {
  const env = entorno();
  assert.equal(crear(env, 'Atlas', ['--slug', 'atlas']).codigo, 0);
  const instalada = path.join(env.skills, 'atlas', 'SKILL.md');
  const editada = leer(instalada) + '\nMi nota personal.\n';
  fs.writeFileSync(instalada, editada);
  const r = correr(env, ['--renombrar', '--nombre', 'Atlas Mayor', '--slug', 'atlas', '--skills', env.skills]);
  assert.equal(r.codigo, 0, r.salida);
  assert.equal(leer(instalada), editada);
  assert.ok(fs.existsSync(`${instalada}.nuevo`));
  assert.match(r.salida, /tiene cambios tuyos/);
});

test('--renombrar sin una base creada se detiene', () => {
  const env = entorno();
  const r = correr(env, ['--renombrar', '--nombre', 'Algo', '--skills', env.skills]);
  assert.equal(r.codigo, 1);
  assert.match(r.salida, /todavía no creaste una base/);
});

test('--renombrar con la carpeta movida a mano actualiza la ruta', () => {
  const env = entorno();
  assert.equal(crear(env, 'Atlas').codigo, 0);
  const nueva = path.join(env.raiz, 'base-movida');
  fs.renameSync(env.carpetaBase, nueva);
  const r = correr(env, ['--renombrar', '--carpeta', nueva, '--skills', env.skills]);
  assert.equal(r.codigo, 0, r.salida);
  const cfg = JSON.parse(leer(env.skillBt, 'bt.config.json'));
  assert.equal(path.resolve(cfg.ruta), path.resolve(nueva));
  assert.equal(cfg.nombre, 'Atlas');
  assert.ok(leer(env.skills, 'atlas', 'SKILL.md').includes(nueva));
});

// Un nombre que es una palabra común del texto no debe corromper el conocimiento ni las rutas.
for (const [viejo, esperado] of [['piloto', 'Zafiro'], ['Reglas', 'Zafiro'], ['Lo esencial', 'Zafiro']]) {
  test(`--renombrar con una base que se llamaba «${viejo}» solo cambia las líneas que la plantilla escribió con el nombre`, () => {
    const env = entorno();
    assert.equal(crear(env, viejo).codigo, 0);
    const antes = {};
    for (const f of ARCHIVOS_CON_NOMBRE) antes[f] = leer(env.carpetaBase, ...f.split('/')).split('\n');
    const antesResto = huella(env.carpetaBase);
    const r = correr(env, ['--renombrar', '--nombre', esperado, '--skills', env.skills]);
    assert.equal(r.codigo, 0, r.salida);
    for (const f of ARCHIVOS_CON_NOMBRE) {
      const plantilla = leer(SKILL_BT, 'plantilla', ...f.split('/')).split('\n');
      const despues = leer(env.carpetaBase, ...f.split('/')).split('\n');
      assert.equal(despues.length, antes[f].length, `${f}: no cambia el número de líneas`);
      let cambiadas = 0;
      despues.forEach((linea, i) => {
        if (linea === antes[f][i]) return;
        cambiadas++;
        assert.ok(/\{\{(NOMBRE|SLUG|RUTA)\}\}/.test(plantilla[i]), `${f}:${i + 1} cambió y no era una línea con marcador: ${antes[f][i]}`);
        assert.ok(linea.includes(esperado) || linea.includes(esperado.toLowerCase()), `${f}:${i + 1} debe llevar el nombre nuevo o su nombre corto`);
      });
      assert.ok(cambiadas > 0, `${f} debe llevar el nombre nuevo en alguna línea`);
    }
    // Las líneas que solo comparten la palabra no se tocaron
    const briefing = leer(env.carpetaBase, 'BRIEFING.md');
    assert.ok(briefing.includes('## Cómo quiere trabajar el piloto'));
    assert.ok(briefing.includes('## Reglas que más pesan'));
    assert.match(briefing, new RegExp(`^# ${esperado} · Lo esencial$`, 'm'));
    assert.ok(leer(env.carpetaBase, 'README.md').includes('| `BRIEFING.md` | Lo esencial en una página.'));
    assert.ok(leer(env.carpetaBase, 'README.md').includes('| `piloto/` |'), 'la carpeta piloto/ sigue nombrada como carpeta');
    const despuesResto = huella(env.carpetaBase);
    for (const f of Object.keys(antesResto)) {
      if (ARCHIVOS_CON_NOMBRE.includes(f) || f === 'bt.config.json') continue;
      assert.equal(despuesResto[f], antesResto[f], `${f} no debía cambiar`);
    }
  });
}

test('--renombrar no entra en la base de otra persona ni en una segunda base propia', () => {
  const a = entorno();
  const b = entorno();
  assert.equal(crear(a, 'Atlas').codigo, 0);
  assert.equal(crear(b, 'Ajena').codigo, 0);
  const antesB = { base: huella(b.carpetaBase), skills: huella(b.skills), setup: huella(b.skillBt) };
  const antesA = { base: huella(a.carpetaBase), skills: huella(a.skills), setup: huella(a.skillBt) };
  const r = correr(a, ['--renombrar', '--carpeta', b.carpetaBase, '--nombre', 'Invasor', '--skills', a.skills]);
  assert.equal(r.codigo, 1, r.salida);
  assert.match(r.salida, /otra base distinta/);
  assert.deepEqual({ base: huella(b.carpetaBase), skills: huella(b.skills), setup: huella(b.skillBt) }, antesB, 'la otra base no cambia');
  assert.deepEqual({ base: huella(a.carpetaBase), skills: huella(a.skills), setup: huella(a.skillBt) }, antesA, 'la propia tampoco');
  assert.equal(JSON.parse(leer(b.carpetaBase, 'bt.config.json')).nombre, 'Ajena');
  assert.deepEqual(fs.readdirSync(a.skills), ['atlas']);
});

test('--renombrar sin identificador (configuración antigua) compara nombre, nombre corto y fecha', () => {
  const a = entorno();
  assert.equal(crear(a, 'Atlas').codigo, 0);
  const quitarId = (ruta) => { const c = JSON.parse(leer(ruta)); delete c.id; fs.writeFileSync(ruta, JSON.stringify(c, null, 2) + '\n'); };
  quitarId(path.join(a.skillBt, 'bt.config.json'));
  quitarId(path.join(a.carpetaBase, 'bt.config.json'));
  assert.equal(correr(a, ['--renombrar', '--nombre', 'Atlas Mayor', '--skills', a.skills]).codigo, 0, 'la misma base se acepta');
  // Ahora una base distinta, también sin id, con otro nombre
  const b = entorno();
  assert.equal(crear(b, 'Ajena').codigo, 0);
  quitarId(path.join(b.carpetaBase, 'bt.config.json'));
  const antesB = huella(b.carpetaBase);
  const r = correr(a, ['--renombrar', '--carpeta', b.carpetaBase, '--nombre', 'Invasor', '--skills', a.skills]);
  assert.equal(r.codigo, 1, r.salida);
  assert.deepEqual(huella(b.carpetaBase), antesB);
});

test('--renombrar no usa una carpeta guardada en la configuración que sea peligrosa', () => {
  const env = entorno();
  assert.equal(crear(env, 'Atlas').codigo, 0);
  const ruta = path.join(env.skillBt, 'bt.config.json');
  const c = JSON.parse(leer(ruta));
  c.ruta = os.homedir();
  fs.writeFileSync(ruta, JSON.stringify(c));
  const antes = huella(env.carpetaBase);
  const r = correr(env, ['--renombrar', '--nombre', 'Otro', '--skills', env.skills]);
  assert.equal(r.codigo, 1, r.salida);
  assert.deepEqual(huella(env.carpetaBase), antes);
});

test('si la carpeta de la base se perdió, los mensajes dicen qué archivo borrar para empezar de cero', () => {
  const env = entorno();
  assert.equal(crear(env, 'Atlas').codigo, 0);
  fs.rmSync(env.carpetaBase, { recursive: true, force: true });
  const configAqui = path.join(env.skillBt, 'bt.config.json');
  for (const args of [['--nombre', 'Otra', '--carpeta', env.carpetaBase], ['--renombrar', '--nombre', 'Otra']]) {
    const r = correr(env, [...args, '--skills', env.skills]);
    assert.equal(r.codigo, 1, r.salida);
    assert.match(r.salida, /borra tú el archivo/);
    assert.ok(r.salida.includes(configAqui), 'nombra el archivo exacto');
  }
  fs.mkdirSync(env.carpetaBase);
  const r = correr(env, ['--renombrar', '--nombre', 'Otra', '--skills', env.skills]);
  assert.equal(r.codigo, 1);
  assert.match(r.salida, /borra tú el archivo/);
});

// ---------------------------------------------------------------- enlaces, uniones y rutas raras

// Un enlace de carpeta: unión en Windows (no pide permisos de administrador), enlace simbólico en el resto.
function enlazar(destino, enlace) {
  try { fs.symlinkSync(destino, enlace, process.platform === 'win32' ? 'junction' : 'dir'); return true; } catch { return false; }
}

test('una carpeta de skills/<slug> que es un enlace o unión no desvía la escritura fuera', (t) => {
  const env = entorno();
  const fuera = path.join(env.raiz, 'FUERA');
  fs.mkdirSync(fuera);
  if (!enlazar(fuera, path.join(env.skills, 'atlas'))) return t.skip('no se pudo crear el enlace en este equipo');
  const r = crear(env, 'Atlas');
  assert.equal(r.codigo, 1, r.salida);
  assert.match(r.salida, /enlace o una unión/);
  assert.deepEqual(fs.readdirSync(fuera), [], 'nada escrito fuera');
  assert.ok(!fs.existsSync(env.carpetaBase), 'ni siquiera crea la base: lo comprueba antes de escribir');
  assert.ok(!fs.existsSync(path.join(env.skillBt, 'bt.config.json')));
});

test('una carpeta de la base que es un enlace o unión se rechaza', (t) => {
  const env = entorno();
  const fuera = path.join(env.raiz, 'FUERA-BASE');
  fs.mkdirSync(fuera);
  if (!enlazar(fuera, env.carpetaBase)) return t.skip('no se pudo crear el enlace en este equipo');
  const r = crear(env, 'Atlas');
  assert.equal(r.codigo, 1, r.salida);
  assert.match(r.salida, /enlace o una unión/);
  assert.deepEqual(fs.readdirSync(fuera), []);
  assert.equal(fs.readdirSync(env.skills).length, 0);
});

test('un enlace dentro de la base impide que --renombrar escriba a través de él', (t) => {
  const env = entorno();
  assert.equal(crear(env, 'Atlas').codigo, 0);
  const fuera = path.join(env.raiz, 'FUERA-SKILL');
  fs.mkdirSync(fuera);
  // skill/<slug nuevo> pasa a ser un enlace antes de renombrar
  if (!enlazar(fuera, path.join(env.carpetaBase, 'skill', 'zafiro'))) return t.skip('no se pudo crear el enlace en este equipo');
  const antes = huella(env.carpetaBase);
  const r = correr(env, ['--renombrar', '--nombre', 'Zafiro', '--skills', env.skills]);
  assert.equal(r.codigo, 1, r.salida);
  assert.deepEqual(fs.readdirSync(fuera), []);
  assert.deepEqual(huella(env.carpetaBase), antes, 'no escribe nada a medias');
});

test('rutas de red, con prefijo especial o con letra de disco sin barra se rechazan con un mensaje claro', () => {
  const casos = [['prefijo \\\\?\\', '\\\\?\\' + path.join(RAIZ_TEMP, 'x')], ['prefijo \\\\.\\', '\\\\.\\' + path.join(RAIZ_TEMP, 'x')],
    ['ruta de red', '\\\\servidor\\recurso\\x']];
  if (process.platform === 'win32') {
    const disco = path.parse(os.homedir()).root;
    const sistema = process.env.SystemRoot || path.join(disco, 'Windows');
    const datos = process.env.ProgramData || path.join(disco, 'ProgramData');
    casos.push(['prefijo sobre carpeta del sistema', '\\\\?\\' + path.join(sistema, 'btx')], ['prefijo sobre ProgramData', '\\\\?\\' + path.join(datos, 'btx')],
      ['ProgramData', path.join(datos, 'btx')], ['red con barras', '//localhost/C$/x'], ['letra de disco sola', 'C:'],
      ['letra de disco con ruta relativa', 'C:algo']);
  }
  for (const [que, ruta] of casos) {
    for (const extra of [[], ['--simular']]) {
      const env = entorno();
      const r = correr(env, ['--nombre', 'Atlas', '--carpeta', ruta, '--skills', env.skills, ...extra]);
      assert.equal(r.codigo, 1, `${que}: debía rechazarse (${ruta}): ${r.salida}`);
      assert.doesNotMatch(r.salida, /se cruza con la carpeta de la skill de arranque/, `${que}: el mensaje debe explicar el problema real`);
      assert.equal(fs.readdirSync(env.skills).length, 0);
    }
  }
  if (process.platform === 'win32') {
    const env = entorno();
    assert.match(correr(env, ['--nombre', 'Atlas', '--carpeta', 'C:', '--skills', env.skills]).salida, /ruta completa/);
  }
});

// ---------------------------------------------------------------- preguntas (con terminal simulada)

test('con terminal: pregunta nombre, nombre corto, carpeta y confirmación, y crea la base', () => {
  const env = entorno();
  const r = correr(env, ['--skills', env.skills], { BT_SETUP_RESPUESTAS: JSON.stringify(['Nova Prime', '', env.carpetaBase, 's']) });
  assert.equal(r.codigo, 0, r.salida);
  assert.match(r.salida, /¿Cómo quieres llamar a tu base\?/);
  assert.match(r.salida, /¿Lo creo\?/);
  const cfg = JSON.parse(leer(env.carpetaBase, 'bt.config.json'));
  assert.equal(cfg.nombre, 'Nova Prime');
  assert.equal(cfg.slug, 'nova-prime', 'el nombre corto por omisión sale del nombre');
  assert.ok(fs.existsSync(path.join(env.skills, 'nova-prime', 'SKILL.md')));
});

test('con terminal: si la persona no confirma, no se crea nada', () => {
  const env = entorno();
  const antes = archivos(env.raiz);
  const r = correr(env, ['--skills', env.skills], { BT_SETUP_RESPUESTAS: JSON.stringify(['Nova', 'nova', env.carpetaBase, 'n']) });
  assert.equal(r.codigo, 0, r.salida);
  assert.match(r.salida, /no creé nada/);
  assert.deepEqual(archivos(env.raiz), antes);
  assert.ok(!fs.existsSync(env.carpetaBase));
});

test('con terminal: --renombrar pregunta el nombre nuevo y pide confirmación', () => {
  const env = entorno();
  assert.equal(crear(env, 'Atlas').codigo, 0);
  let r = correr(env, ['--renombrar', '--skills', env.skills], { BT_SETUP_RESPUESTAS: JSON.stringify(['Zafiro', 'n']) });
  assert.equal(r.codigo, 0, r.salida);
  assert.equal(JSON.parse(leer(env.skillBt, 'bt.config.json')).nombre, 'Atlas', 'sin confirmar no cambia');
  r = correr(env, ['--renombrar', '--skills', env.skills], { BT_SETUP_RESPUESTAS: JSON.stringify(['Zafiro', 's']) });
  assert.equal(r.codigo, 0, r.salida);
  assert.equal(JSON.parse(leer(env.skillBt, 'bt.config.json')).nombre, 'Zafiro');
});

test('--simular no escribe nada y dice qué haría', () => {
  const env = entorno();
  const antesRaiz = archivos(env.raiz);
  const r = crear(env, 'Atlas', ['--simular']);
  assert.equal(r.codigo, 0, r.salida);
  assert.match(r.salida, /\[simular\]/);
  assert.match(r.salida, /No escribí nada/);
  assert.ok(r.salida.includes(path.join(env.carpetaBase, 'README.md')));
  assert.deepEqual(archivos(env.raiz), antesRaiz);
  assert.ok(!fs.existsSync(env.carpetaBase));
  assert.equal(fs.readdirSync(env.skills).length, 0);
  assert.ok(!fs.existsSync(path.join(env.skillBt, 'bt.config.json')));
});

test('--simular con --renombrar tampoco escribe', () => {
  const env = entorno();
  assert.equal(crear(env, 'Atlas').codigo, 0);
  const antes = { base: huella(env.carpetaBase), skills: huella(env.skills), setup: huella(env.skillBt) };
  const r = correr(env, ['--renombrar', '--nombre', 'Otro', '--skills', env.skills, '--simular']);
  assert.equal(r.codigo, 0, r.salida);
  assert.match(r.salida, /\[simular\]/);
  assert.deepEqual({ base: huella(env.carpetaBase), skills: huella(env.skills), setup: huella(env.skillBt) }, antes);
});

test('rutas peligrosas rechazadas', () => {
  const casa = os.homedir();
  const raizDisco = path.parse(casa).root;
  const sistema = process.platform === 'win32' ? (process.env.SystemRoot || path.join(raizDisco, 'Windows')) : '/etc';
  const peligrosas = [
    ['relativa con ..', path.join('..', 'afuera')],
    ['relativa con .. en medio', `a${path.sep}..${path.sep}b`],
    ['absoluta con ..', `${path.join(RAIZ_TEMP, 'x')}${path.sep}..${path.sep}y`],
    ['raíz del disco', raizDisco],
    ['carpeta personal', casa],
    ['carpeta que contiene la personal', path.dirname(casa)],
    ['carpeta del sistema', sistema],
    ['dentro de una carpeta del sistema', path.join(sistema, 'bt-prueba')],
  ];
  for (const [que, ruta] of peligrosas) {
    const env = entorno();
    const r = correr(env, ['--nombre', 'Atlas', '--carpeta', ruta, '--skills', env.skills]);
    assert.equal(r.codigo, 1, `${que}: debía rechazarse (${ruta}): ${r.salida}`);
    assert.equal(fs.readdirSync(env.skills).length, 0, `${que}: no debe instalar nada`);
  }
  // La carpeta de skills también se vigila
  const env = entorno();
  const r = correr(env, ['--nombre', 'Atlas', '--carpeta', env.carpetaBase, '--skills', casa]);
  assert.equal(r.codigo, 1, r.salida);
  assert.ok(!fs.existsSync(env.carpetaBase));
  // Una base dentro de la carpeta de skills o al revés, no
  const e2 = entorno();
  assert.equal(correr(e2, ['--nombre', 'Atlas', '--carpeta', path.join(e2.skills, 'base'), '--skills', e2.skills]).codigo, 1);
  // Ni dentro de la carpeta de la skill de arranque
  const e3 = entorno();
  assert.equal(correr(e3, ['--nombre', 'Atlas', '--carpeta', path.join(e3.skillBt, 'base'), '--skills', e3.skills]).codigo, 1);
});

test('sin terminal y sin datos termina con código 2 y un mensaje claro', () => {
  const env = entorno();
  let r = correr(env, ['--skills', env.skills]);
  assert.equal(r.codigo, 2, r.salida);
  assert.match(r.salida, /--nombre/);
  r = correr(env, ['--nombre', 'Atlas', '--skills', env.skills]);
  assert.equal(r.codigo, 2, r.salida);
  assert.match(r.salida, /--carpeta/);
  r = correr(env, ['--carpeta', env.carpetaBase, '--skills', env.skills]);
  assert.equal(r.codigo, 2, r.salida);
  assert.ok(!fs.existsSync(env.carpetaBase));
  assert.equal(fs.readdirSync(env.skills).length, 0);
});

test('opciones desconocidas y --ayuda', () => {
  const env = entorno();
  assert.equal(correr(env, ['--nada']).codigo, 1);
  assert.equal(correr(env, ['sobra']).codigo, 1);
  assert.equal(correr(env, ['--nombre']).codigo, 1);
  const r = correr(env, ['--ayuda']);
  assert.equal(r.codigo, 0);
  assert.match(r.salida, /--renombrar/);
});

test('no escribe nada fuera de la base, de skills y de su propia carpeta', () => {
  const env = entorno();
  const antes = new Set(archivos(env.raiz));
  assert.equal(crear(env, 'Atlas').codigo, 0);
  const nuevos = archivos(env.raiz).filter((f) => !antes.has(f));
  const permitidos = ['mi-base/', 'skills/atlas/', 'skill-bt/bt.config.json'];
  for (const f of nuevos) assert.ok(permitidos.some((p) => f.startsWith(p)), `archivo fuera de lugar: ${f}`);
});

test('al terminar el setup la skill de arranque queda con una descripción corta que solo sirve para configurar', () => {
  const env = entorno();
  const larga = leer(env.skillBt, 'SKILL.md');
  const cuerpoAntes = sinCR(larga).replace(/^---\n[\s\S]*?\n---\n/, '');
  assert.equal(crear(env, 'Atlas', ['--simular']).codigo, 0);
  assert.equal(leer(env.skillBt, 'SKILL.md'), larga, '--simular no toca la skill de arranque');
  const r = crear(env, 'Atlas');
  assert.equal(r.codigo, 0, r.salida);
  assert.match(r.salida, /descripción corta.*o ponerla al día/);
  const corta = leer(env.skillBt, 'SKILL.md');
  const fm = frontmatter(corta);
  assert.equal(fm.name, 'bt');
  const desc = JSON.parse(fm.description);
  assert.ok(contarPalabras(desc) <= 60, `la descripción corta tiene ${contarPalabras(desc)} palabras`);
  assert.match(desc, /SOLO para configurar, renombrar o mover/);
  assert.match(desc, /configura mi BT/);
  assert.doesNotMatch(desc, /empezar o retomar|repartir trabajo|retrospectiva|ahorro de tokens|gasto/i, 'sin los disparadores del trabajo diario');
  assert.equal(sinCR(corta).replace(/^---\n[\s\S]*?\n---\n/, ''), cuerpoAntes, 'el cuerpo no cambia');
  // --renombrar la deja igual de corta; si vuelve la larga (se actualizó la carpeta), --reducir la recorta de nuevo
  assert.equal(correr(env, ['--renombrar', '--nombre', 'Zafiro', '--skills', env.skills]).codigo, 0);
  assert.equal(leer(env.skillBt, 'SKILL.md'), corta);
  fs.writeFileSync(path.join(env.skillBt, 'SKILL.md'), larga);
  let r2 = correr(env, ['--reducir']);
  assert.equal(r2.codigo, 0, r2.salida);
  assert.equal(leer(env.skillBt, 'SKILL.md'), corta);
  r2 = correr(env, ['--reducir']);
  assert.match(r2.salida, /ya tenía su descripción corta/);
});

test('--reducir sin una base creada se detiene y no toca la skill de arranque', () => {
  const env = entorno();
  const antes = leer(env.skillBt, 'SKILL.md');
  const r = correr(env, ['--reducir']);
  assert.equal(r.codigo, 1, r.salida);
  assert.equal(leer(env.skillBt, 'SKILL.md'), antes);
});

// ---------------------------------------------------------------- la biblioteca y --actualizar

// Como correr(), pero sin esperar: estas pruebas no dependen entre sí y van a la vez.
const nodo = (archivo, args) => new Promise((listo) => {
  execFile(process.execPath, [archivo, ...args], { encoding: 'utf8', timeout: 60000, env: { ...process.env, TZ: 'UTC' } }, (e, so, se) => listo({ codigo: e ? e.code : 0, salida: so + se }));
});
const DESTILAR = path.join(SKILL_BT, 'plantilla', 'biblioteca', 'destilar');

// Una base como la que dejaba la 1.0: sin biblioteca, con la skill de entonces y con cosas escritas por la persona.
async function baseDeLa10() {
  const env = entorno();
  const r = await nodo(env.setup, ['--nombre', 'Atlas', '--carpeta', env.carpetaBase, '--skills', env.skills]);
  assert.equal(r.codigo, 0, r.salida);
  fs.rmSync(path.join(env.carpetaBase, 'biblioteca'), { recursive: true });
  const indice = path.join(env.carpetaBase, 'INDICE.md');
  fs.writeFileSync(indice, leer(indice).split('\n').filter((l) => !l.includes('biblioteca')).join('\r\n'));
  fs.appendFileSync(path.join(env.carpetaBase, 'reglas', 'ciberseguridad.md'), '\n- Regla propia.\n');
  fs.writeFileSync(path.join(env.carpetaBase, 'metricas', 'tareas.jsonl'), '{"dato":"mio"}\n');
  const valores = { NOMBRE: 'Atlas', SLUG: 'atlas', RUTA: env.carpetaBase };
  const vieja = leer(SKILL_BT, 'anteriores', 'skill-1.0.0.md').replace(/\r\n/g, '\n').split('\n---\n');
  const poner = (t, v) => t.replace(/\{\{(\w+)\}\}/g, (_, k) => v[k]);
  const texto = [poner(vieja[0], { ...valores, RUTA: valores.RUTA.replace(/\\/g, '\\\\') }), poner(vieja.slice(1).join('\n---\n'), valores)].join('\n---\n');
  env.fuente = path.join(env.carpetaBase, 'skill', 'atlas', 'SKILL.md');
  env.instalada = path.join(env.skills, 'atlas', 'SKILL.md');
  fs.writeFileSync(env.fuente, texto);
  fs.writeFileSync(env.instalada, texto);
  // Un candado viejo inventado: su huella se agrega a la copia del setup, para no guardar aquí el que tenía fallas.
  const candadoViejo = '# candado de antes\n';
  const suHuella = crypto.createHash('sha256').update(candadoViejo).digest('hex');
  fs.writeFileSync(env.setup, leer(env.setup).replace("'herramientas/candado.ps1': [", (t) => `${t}'${suHuella}', `));
  env.candado = path.join(env.carpetaBase, 'herramientas', 'candado.ps1');
  fs.writeFileSync(env.candado, candadoViejo.replace('\n', '\r\n'));
  env.configs = [path.join(env.carpetaBase, 'bt.config.json'), path.join(env.skillBt, 'bt.config.json')];
  for (const f of env.configs) fs.writeFileSync(f, leer(f).replace(/"version": ".*"/, '"version": "1.0.0"'));
  env.actualizar = (...extra) => nodo(env.setup, ['--actualizar', '--skills', env.skills, ...extra]);
  env.todo = () => ({ base: huella(env.carpetaBase), skills: huella(env.skills), setup: huella(env.skillBt) });
  return env;
}

describe('la biblioteca', { concurrency: true }, () => {
  test('la base nueva trae la biblioteca, con una sola skill: destilar', async () => {
    const env = entorno();
    const r = await nodo(env.setup, ['--nombre', 'Atlas', '--carpeta', env.carpetaBase, '--skills', env.skills]);
    assert.equal(r.codigo, 0, r.salida);
    assert.deepEqual(archivos(path.join(env.carpetaBase, 'biblioteca')), ['LEEME.md', 'destilar/SKILL.md', 'destilar/recursos/hilos.mjs', 'destilar/recursos/palabras.mjs']);
    for (const f of ['BRIEFING.md', 'INDICE.md', 'README.md', 'skill/atlas/SKILL.md', 'plantillas/curacion.md', 'plantillas/retrospectiva.md', 'buzon/PLANTILLA.md']) {
      assert.match(leer(env.carpetaBase, ...f.split('/')), /biblioteca/, f + ' debe hablar de la biblioteca');
    }
    assert.ok(leer(env.carpetaBase, 'BRIEFING.md').split('\n').length <= 50, 'BRIEFING.md no pasa de una página');
  });

  test('destilar tiene la forma obligatoria y no pasa de sus límites', () => {
    const texto = leer(DESTILAR, 'SKILL.md').replace(/\r\n/g, '\n');
    const lineas = texto.split('\n');
    assert.deepEqual([lineas[0], lineas[1], lineas[3]], ['---', 'name: destilar', '---']);
    assert.match(lineas[2], /^description: [\p{L}\p{N}]/u);
    const descripcion = lineas[2].slice('description: '.length);
    assert.ok(!descripcion.includes(': ') && !descripcion.includes(' #'), 'la descripción rompería el encabezado');
    assert.doesNotMatch(texto, /\$\d|\$ARGUMENTS|\$\{|!`/, 'nada que se corra o cambie al cargarla');
    assert.ok(texto.length <= 9000, 'tiene ' + texto.length + ' letras');
    assert.ok(lineas.length <= 150, 'tiene ' + lineas.length + ' renglones');
    assert.deepEqual(fs.readdirSync(DESTILAR).sort(), ['SKILL.md', 'recursos']);
    const formato = leer(DESTILAR, '..', 'LEEME.md');
    assert.doesNotMatch(texto + formato, /panel de BT/, 'aquí no viene ningún panel');
    assert.ok(fs.readdirSync(path.join(DESTILAR, 'recursos'), { withFileTypes: true }).every((e) => e.isFile()));
    for (const [, r] of texto.matchAll(/`(?:node )?(recursos\/[\w.-]+)/g)) assert.ok(fs.existsSync(path.join(DESTILAR, r)), 'no existe ' + r);
  });

  test('--actualizar agrega a una base de la 1.0 lo que le falta y no toca lo que ya había', async () => {
    const env = await baseDeLa10();
    const antes = env.todo();
    const r = await env.actualizar();
    assert.equal(r.codigo, 0, r.salida);
    const despues = env.todo();
    const nuevos = Object.keys(despues.base).filter((f) => !(f in antes.base));
    assert.deepEqual(nuevos.sort(), archivos(path.join(SKILL_BT, 'plantilla', 'biblioteca')).map((f) => 'biblioteca/' + f).sort());
    // Solo se pone al día lo de la 1.0 que la persona no cambió: su skill, el candado y el número de versión.
    assert.deepEqual(Object.keys(antes.base).filter((f) => antes.base[f] !== despues.base[f]).sort(), ['bt.config.json', 'herramientas/candado.ps1', 'skill/atlas/SKILL.md']);
    assert.equal(leer(env.candado), leer(SKILL_BT, 'plantilla', 'herramientas', 'candado.ps1').replace(/\r\n/g, '\n'));
    assert.match(leer(env.instalada), /biblioteca\//);
    assert.equal(leer(env.instalada), leer(env.fuente));
    assert.deepEqual(archivos(env.skills), ['atlas/SKILL.md']);
    assert.match(r.salida, /INDICE\.md: \d+/, 'dice qué archivo suyo trae texto nuevo');
    assert.doesNotMatch(r.salida, /ciberseguridad\.md|tareas\.jsonl/, 'lo que la persona solo agregó no se señala');
    const otra = await env.actualizar();
    assert.equal(otra.codigo, 0, otra.salida);
    assert.deepEqual(env.todo(), despues, 'la segunda vez no cambia nada');
  });

  test('--actualizar con --simular dice qué haría y no escribe', async () => {
    const env = await baseDeLa10();
    const antes = env.todo();
    const r = await env.actualizar('--simular');
    assert.equal(r.codigo, 0, r.salida);
    assert.ok(r.salida.includes('biblioteca/destilar/SKILL.md'), r.salida);
    assert.match(r.salida, /No escribí nada/);
    assert.deepEqual(env.todo(), antes);
  });

  test('--actualizar no pisa una skill con cambios propios: deja la nueva al lado, una sola vez', async () => {
    const env = await baseDeLa10();
    const mia = leer(env.instalada) + '\nMi nota personal.\n';
    fs.writeFileSync(env.instalada, mia);
    const r = await env.actualizar();
    assert.equal(r.codigo, 0, r.salida);
    assert.match(r.salida, /tiene cambios tuyos[^]*Pídele a Claude que pase tus cambios a la nueva; mientras tanto sigues usando la de antes/);
    assert.equal(leer(env.instalada), mia);
    assert.match(leer(env.instalada + '.nuevo'), /biblioteca\//);
    const despues = env.todo();
    assert.equal((await env.actualizar()).codigo, 0);
    assert.deepEqual(env.todo(), despues);
    // Y si la persona escribió en esa copia, tampoco se pisa
    fs.appendFileSync(env.instalada + '.nuevo', 'También mío.\n');
    assert.equal((await env.actualizar()).codigo, 0);
    assert.match(leer(env.instalada + '.nuevo'), /También mío/);
    assert.ok(fs.existsSync(env.instalada + '.nuevo-2'));
  });

  test('--actualizar deja la versión nueva en las dos configuraciones, con lo demás igual, y lo anuncia', async () => {
    const env = await baseDeLa10();
    const antes = env.configs.map((f) => JSON.parse(leer(f)));
    const simulada = await env.actualizar('--simular');
    for (const que of ['de la base', 'junto al setup']) assert.ok(simulada.salida.includes(`escribo bt.config.json ${que}: la versión, 1.0.0 -> 1.1.0`), simulada.salida);
    assert.equal((await env.actualizar()).codigo, 0);
    env.configs.forEach((f, i) => assert.deepEqual(JSON.parse(leer(f)), { ...antes[i], version: '1.1.0' }));
  });

  test('--actualizar reconoce la skill que nadie cambió aunque tenga fin de renglón de Windows', async () => {
    const env = await baseDeLa10();
    for (const f of [env.fuente, env.instalada]) fs.writeFileSync(f, leer(f).replace(/\n/g, '\r\n'));
    const r = await env.actualizar();
    assert.equal(r.codigo, 0, r.salida);
    assert.doesNotMatch(r.salida, /tiene cambios tuyos/);
    for (const f of [env.fuente, env.instalada]) assert.match(leer(f), /biblioteca\//);
    assert.deepEqual(archivos(env.skills), ['atlas/SKILL.md']);
    // La de hoy, pasada a ese fin de renglón, ya está al día: no se vuelve a escribir
    fs.writeFileSync(env.fuente, leer(env.fuente).replace(/\n/g, '\r\n'));
    const antes = env.todo();
    assert.match((await env.actualizar()).salida, /no había nada que escribir/);
    assert.deepEqual(env.todo(), antes);
  });

  test('--actualizar avisa si no encuentra la skill instalada, también al simular', async () => {
    const env = await baseDeLa10();
    const otra = path.join(env.raiz, 'otras-skills');
    for (const extra of [['--simular'], []]) {
      const r = await nodo(env.setup, ['--actualizar', '--skills', otra, ...extra]);
      assert.equal(r.codigo, 0, r.salida);
      assert.ok(r.salida.includes(`No encontré tu skill «atlas» en ${otra}; la agrego ahí. Si usas otra carpeta de skills, detente y repite con --skills`), r.salida);
    }
    assert.doesNotMatch((await env.actualizar()).salida, /No encontré tu skill/);
  });

  test('una carpeta donde va un archivo, o al revés, se dice con su ruta y no se escribe nada', async () => {
    const casos = [
      [(e) => path.join(e.carpetaBase, 'PALETA.md'), 'carpeta'], [(e) => e.instalada, 'carpeta'], [(e) => e.fuente, 'carpeta'],
      [(e) => path.join(e.carpetaBase, 'biblioteca'), 'archivo'],
    ];
    for (const [ruta, que] of casos) {
      const env = await baseDeLa10();
      const estorbo = ruta(env);
      fs.rmSync(estorbo, { recursive: true, force: true });
      if (que === 'carpeta') fs.mkdirSync(estorbo); else fs.writeFileSync(estorbo, 'mío');
      const antes = env.todo();
      const r = await env.actualizar();
      assert.equal(r.codigo, 1, r.salida);
      assert.ok(r.salida.includes(`${estorbo} es un${que === 'carpeta' ? 'a carpeta y ahí va un archivo' : ' archivo y ahí va una carpeta'}. No toqué nada`), r.salida);
      assert.deepEqual(env.todo(), antes);
    }
    // También la copia que se deja al lado
    const env = await baseDeLa10();
    fs.appendFileSync(env.instalada, 'Mi nota.\n');
    fs.mkdirSync(env.instalada + '.nuevo');
    const antes = env.todo();
    const r = await env.actualizar();
    assert.ok(r.salida.includes(`${env.instalada}.nuevo es una carpeta`), r.salida);
    assert.deepEqual(env.todo(), antes);
  });

  test('si la carpeta de skills, o una de arriba, es un archivo, se dice y no se escribe nada', async () => {
    const [nueva, vieja] = [entorno(), await baseDeLa10()];
    for (const [env, orden] of [[nueva, ['--nombre', 'Atlas', '--carpeta', nueva.carpetaBase]], [vieja, ['--actualizar']]]) {
      const estorbo = path.join(env.raiz, 'S.md');
      fs.writeFileSync(estorbo, 'mío');
      const antes = huella(env.raiz);
      for (const skills of [estorbo, path.join(estorbo, 'skills')]) {
        const r = await nodo(env.setup, [...orden, '--skills', skills]);
        assert.equal(r.codigo, 1, r.salida);
        assert.ok(r.salida.includes(`${estorbo} es un archivo y ahí va una carpeta. No toqué nada`), r.salida);
        assert.deepEqual(huella(env.raiz), antes);
      }
    }
  });

  test('una carpeta que quedó a medias se dice cómo resolverla, sin mandar a una orden que no sirve', async () => {
    const env = entorno();
    fs.mkdirSync(env.carpetaBase);
    fs.writeFileSync(path.join(env.carpetaBase, 'INDICE.md'), 'a medias');
    const r = await nodo(env.setup, ['--nombre', 'Atlas', '--carpeta', env.carpetaBase, '--skills', env.skills]);
    assert.equal(r.codigo, 1, r.salida);
    assert.match(r.salida, /intento que falló a la mitad, bórrala tú[^]*--renombrar con el setup que la creó/);
  });

  test('un archivo que la persona dejó de solo lectura no se cambia', async (t) => {
    const env = await baseDeLa10();
    const antes = leer(env.instalada);
    fs.chmodSync(env.instalada, 0o444);
    try {
      try { fs.accessSync(env.instalada, fs.constants.W_OK); return t.skip('esta cuenta escribe aunque no tenga permiso'); } catch { /* así debe ser */ }
      const r = await env.actualizar();
      assert.equal(r.codigo, 1, r.salida);
      assert.equal(leer(env.instalada), antes);
    } finally { fs.chmodSync(env.instalada, 0o644); }
  });

  test('si se corta a la mitad de un archivo, el que había queda entero y al repetir termina bien', async () => {
    const env = await baseDeLa10();
    const corte = path.join(env.raiz, 'corte.mjs');
    // Un disco que se llena: escribe un pedazo de cada SKILL.md y falla
    fs.writeFileSync(corte, `import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module';
      const de = fs.writeFileSync;
      fs.writeFileSync = (f, t, ...x) => { if (!String(t).startsWith('---\\nname: atlas')) return de(f, t, ...x); de(f, String(t).slice(0, 500), ...x); throw Object.assign(new Error('disco lleno'), { code: 'ENOSPC' }); };
      syncBuiltinESMExports();`);
    const vieja = leer(env.fuente);
    const r = await nodo('--import', [pathToFileURL(corte).href, env.setup, '--actualizar', '--skills', env.skills]);
    assert.equal(r.codigo, 1, r.salida);
    assert.match(r.salida, /disco lleno/);
    assert.equal(leer(env.fuente), vieja);
    assert.deepEqual(archivos(env.raiz).filter((f) => f.endsWith('.tmp')), [], 'no deja su temporal');
    const otra = await env.actualizar();
    assert.equal(otra.codigo, 0, otra.salida);
    assert.doesNotMatch(otra.salida, /tiene cambios tuyos/);
    assert.match(leer(env.fuente), /biblioteca\//);
  });

  test('si solo la skill instalada no se deja escribir, dice que lo demás quedó y cómo seguir con el candado nuevo', async (t) => {
    const permisos = (ruta, cerrar) => (process.platform === 'win32'
      ? spawnSync('icacls', [ruta, ...(cerrar ? ['/inheritance:r', '/grant:r', '*S-1-1-0:(OI)(CI)RX'] : ['/reset', '/T'])])
      : fs.chmodSync(ruta, cerrar ? 0o555 : 0o755));
    for (const orden of [['--actualizar'], ['--renombrar', '--nombre', 'Atlas Mayor', '--slug', 'atlas']]) {
      const env = await baseDeLa10();
      const cerrada = path.dirname(env.instalada);
      const correrla = () => nodo(env.setup, [...orden, '--skills', env.skills]);
      permisos(cerrada, true);
      try {
        try { fs.writeFileSync(path.join(cerrada, 'x'), ''); return t.skip('esta cuenta escribe aunque no tenga permiso'); } catch { /* así debe ser */ }
        const r = await correrla();
        assert.equal(r.codigo, 1, r.salida);
        assert.match(r.salida, /Lo que va en tu base ya quedó\. Solo faltó tu skill instalada/);
        if (orden[0] === '--actualizar') {
          assert.match(r.salida, /El candado nuevo, que sí la abre, ya está en tu base[^]*1\. Corre otra vez Abrir[^]*2\. Repite este mismo comando[^]*3\. Al final, corre Cerrar/);
          assert.equal(leer(env.candado), leer(SKILL_BT, 'plantilla', 'herramientas', 'candado.ps1').replace(/\r\n/g, '\n'));
          assert.match(leer(env.configs[0]), /1\.0\.0/, 'todavía no terminó');
        } else assert.match(r.salida, /Si no lo has cambiado, corre --actualizar[^]*Si lo cambiaste tú, no lo piso[^]*1\. Pídele a Claude[^]*2\. Corre Abrir[^]*3\. Al final, corre Cerrar/);
      } finally { permisos(cerrada, false); }
      const otra = await correrla();
      assert.equal(otra.codigo, 0, otra.salida);
      assert.equal(leer(env.instalada), leer(env.fuente));
      assert.match(leer(env.configs[0]), /1\.1\.0/);
    }
  });

  test('--actualizar no pisa un candado con cambios propios, y dice que el nuevo corrige fallas', async () => {
    const env = await baseDeLa10();
    fs.appendFileSync(env.candado, '# mío\n');
    const mio = leer(env.candado);
    const r = await env.actualizar();
    assert.equal(r.codigo, 0, r.salida);
    assert.equal(leer(env.candado), mio);
    assert.match(r.salida, /Empieza por herramientas\/candado\.ps1: el nuevo corrige fallas de seguridad/);
  });

  test('las huellas de las herramientas de la 1.0 son las de verdad', (t) => {
    const setup = leer(SKILL_BT, 'setup.mjs');
    for (const f of ['candado.ps1', 'resumen.js']) {
      const r = spawnSync('git', ['-C', REPO, 'show', `9172f96:skill/bt/plantilla/herramientas/${f}`], { encoding: 'utf8', maxBuffer: 1e7 });
      if (r.status !== 0) return t.skip('esta copia no trae el historial de git');
      const h = crypto.createHash('sha256').update(r.stdout.replace(/\r\n/g, '\n')).digest('hex');
      assert.ok(setup.includes(`'herramientas/${f}': ['${h}']`), f);
    }
  });

  test('--actualizar no escribe a través de un enlace', async (t) => {
    const env = await baseDeLa10();
    const fuera = path.join(env.raiz, 'FUERA');
    fs.mkdirSync(fuera);
    if (!enlazar(fuera, path.join(env.carpetaBase, 'biblioteca'))) return t.skip('no se pudo crear el enlace en este equipo');
    const antes = env.todo();
    const r = await env.actualizar();
    assert.equal(r.codigo, 1, r.salida);
    assert.match(r.salida, /enlace o una unión/);
    assert.deepEqual(fs.readdirSync(fuera), []);
    assert.deepEqual(env.todo(), antes);
  });

  test('--actualizar sin una base creada, o con opciones que no le tocan, se detiene', async () => {
    const env = entorno();
    const r = await nodo(env.setup, ['--actualizar', '--skills', env.skills]);
    assert.equal(r.codigo, 1);
    assert.match(r.salida, /todavía no creaste una base/);
    assert.match((await nodo(env.setup, ['--actualizar', '--nombre', 'Otro'])).salida, /--actualizar no lleva/);
  });

  test('--renombrar reconoce la skill de la 1.0 que nadie cambió', async () => {
    const env = await baseDeLa10();
    const r = await nodo(env.setup, ['--renombrar', '--nombre', 'Atlas Mayor', '--slug', 'atlas', '--skills', env.skills]);
    assert.equal(r.codigo, 0, r.salida);
    assert.doesNotMatch(r.salida, /tiene cambios tuyos/);
    assert.match(leer(env.instalada), /^# Atlas Mayor$/m);
  });
});

describe('las herramientas de destilar', { concurrency: true }, () => {
  // Conversaciones inventadas. El correo y la clave se arman aquí para que el repositorio no lleve nada que parezca real.
  const correo = ['ana', 'ejemplo.com'].join('@');
  const clave = 'sk-' + 'abc123'.repeat(5);
  const carpeta = path.join(RAIZ_TEMP, 'conversaciones');
  const dice = (type, content, dia, mas = {}) => JSON.stringify({ type, message: { role: type, content }, timestamp: '2026-01-' + dia + 'T12:00:00.000Z', ...mas });
  const escribir = (proyecto, id, renglones) => {
    fs.mkdirSync(path.join(carpeta, proyecto), { recursive: true });
    fs.writeFileSync(path.join(carpeta, proyecto, id + '.jsonl'), renglones.join('\n') + '\n');
  };
  escribir('demo-pan', 'aaaaaaaa-1', [
    dice('user', 'Hazme un tráiler de la panadería', '02'),
    dice('assistant', [{ type: 'text', text: 'Va la primera versión.' }, { type: 'tool_use', name: 'Bash', input: { command: 'armar --token ' + clave } }], '02'),
    dice('user', [{ type: 'tool_result', content: 'relleno '.repeat(200000) + 'salida final' }], '02'),
    dice('user', 'El segundo trailer me encantó.\u2028Mándalo a ' + correo + ' con la clave: ' + clave, '03'),
    '{"type":"user","message":{"content":"tráiler a medio escri',
    dice('user', '<system-reminder>tráiler del programa</system-reminder>', '03'),
    dice('user', 'encargo de tráiler a un ayudante', '03', { isSidechain: true }),
    JSON.stringify({ type: 'attachment', timestamp: '2026-01-04T12:00:00.000Z', attachment: { type: 'queued_command', commandMode: 'prompt', prompt: 'Los tráilers, más cortos' } }),
  ]);
  escribir('demo-curso', 'bbbbbbbb-2', [dice('user', 'Hazme un tráiler de la panadería', '05'), dice('user', 'Una página web del curso', '06')]);
  // Lo repetido cuenta en la conversación más vieja, y dos archivos recién escritos pueden traer la misma hora
  fs.utimesSync(path.join(carpeta, 'demo-pan', 'aaaaaaaa-1.jsonl'), 1767700000, 1767700000);
  const hilos = (...a) => nodo(path.join(DESTILAR, 'recursos', 'hilos.mjs'), [...a, '--carpeta', carpeta]);
  const palabras = (...a) => nodo(path.join(DESTILAR, 'recursos', 'palabras.mjs'), [...a, '--carpeta', carpeta]);

  test('hilos.mjs encuentra sin fijarse en acentos, cuenta una vez lo repetido y salta lo que no escribió la persona', async () => {
    const r = await hilos('TRAILER');
    assert.equal(r.codigo, 0, r.salida);
    assert.match(r.salida, /^3 hallazgos distintos \(4 con repetidos\)/);
    assert.match(r.salida, /2026-01-02 \d\d:\d\d demo-pan piloto aaaaaaaa:1\n/);
    assert.match(r.salida, /aaaaaaaa:8\n.*Los tráilers/);
    assert.doesNotMatch(r.salida, /del programa|ayudante|medio escri/);
  });

  test('hilos.mjs tapa correos y claves, también en los comandos', async () => {
    const r = await hilos('encantó|armar', '--de', 'todos', '--ancho', '400');
    assert.equal(r.codigo, 0, r.salida);
    assert.match(r.salida, /<correo>/);
    assert.match(r.salida, /comando aaaaaaaa:2\n.*<clave>/);
    assert.ok(!r.salida.includes(correo) && !r.salida.includes('abc123'), r.salida);
    // Un corte a la mitad tampoco deja media clave a la vista
    assert.doesNotMatch((await hilos('abc123$', '--ancho', '60')).salida, /abc123/);
  });

  // Todo inventado. Lo que parece una clave de un servicio se arma a pedazos.
  const hex = '0123456789abcdef'.repeat(4);
  const larga = 'aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3zA5';
  const tapado = async (textos) => {
    const { pedazo } = await import(pathToFileURL(path.join(DESTILAR, 'recursos', 'hilos.mjs')).href);
    return textos.map((x) => [x, pedazo(`hola ${x} `, 0, x.length + 6)]);
  };

  test('tapa las contraseñas como las escribe la gente', async () => {
    const casos = ['contraseña MiGato77', 'usuario ana contraseña MiGato77!', 'contraseña - MiGato77', 'contraseña -> MiGato77', 'contraseña → migatonegro', 'contraseña\nMiGato77',
      'contraseña:\n\nMiGato77', 'contraseña "MiGato77"', 'contraseña “MiGato77”', 'contraseña «mi gatonegro»', 'contraseña `MiGato77`', 'contraseña\\nMiGato77', 'CONTRASEÑA MIGATO77',
      'contrasena MiGato77', 'contrasenia: MiGato77', 'la contraseña del wifi es MiGato77', 'la contraseña del wifi de la casa: migatonegro', 'la contraseña es migatonegro.', 'la contraseña es MiGatoNegro y ya',
      "la contraseña es 'mi gatonegro lindo'", 'la contraseña quedó así: MiGato77', 'cambié la contraseña a MiGato77', 'la contraseña vieja MiGato77 y la nueva MiGato88', 'la contraseña del router XR-500N es MiGato77',
      'MiGato77 es la contraseña', 'usa MiGato77 como contraseña', '**Contraseña:** MiGato77', '- **Contraseña**: `MiGato77`', '<td>contraseña</td><td>MiGato77</td>', '| contraseña | MiGato77 |', '| contraseña | migatonegro |',
      '| usuario | contraseña |\n|---|---|\n| ana | MiGato77 |\n| eva | migatonegro |', 'usuario,contraseña\nana,MiGato77', 'usuario y contraseña: ana MiGato77', 'credenciales: ana / MiGato77',
      'la clave es MiGato77', 'la clave del wifi es MiGatoNegro', 'clave MiGato77', 'mi clave: migatonegro', 'mi password: MiGato77', 'password: mi gatonegro lindo', 'my password is MiGato77', 'la contra es MiGato77', 'pass MiGato77',
      'x --password "mi gatonegro"', 'mysql -u ana -pMiGato77 base', 'mysqldump -pmigatonegro base', 'postgres://ana:Mi@Gato77@h/db', 'mi NIP: 482177', 'el pin es 482177',
      '| Sitio | Contraseña | Nota |\r\n|---|---|---|\r\n| Correo | migatonegro | casa |\r\n| Banco | gatito8 | trabajo de la oficina en el centro |\r\n| Luz | gato66 | hogar |', '| Sitio | Usuario | Clave |\n|---|---|---|\n| Correo | ana | migatonegro |\n| Banco | eva | 482177 |',
      '| Banco | NIP |\n|---|---|\n| Uno | 482177 |', '| user | pass |\n|---|---|\n| ana | migatonegro |', '+------+-------------+\n| user | password    |\n+------+-------------+\n| ana  | migatonegro |\n| eva  | gatito8     |\n+------+-------------+', '{"password":"luna\\"gato77"}', '{\\"password\\":\\"luna\\\\\\"gato77\\"}', '{"password":"luna"gato"}', '{"passwords":["gato77","gato88"]}',
      'mi nueva contra es gato2024', 'Contra es gato2024', 'una contra de la tele es gato2024', 'mypass es gato2024', 'clave wifi gato2024', 'cambié mi clave a gato2024', 'mi clave quedó en gato2024', 'mis claves son gato2024 y gato2025', 'clave del portón 482177', 'mi api key es gatonegro99',
      'el nip de la tarjeta es 482177', 'PIN de la SIM: 482177', 'nip bbva: 482177', 'cambié el nip a 482177', 'tu código es 482177', 'tu código de acceso es 482 177', 'OTP: 482177', 'cvc: 482177'];
    for (const [x, sale] of await tapado(casos)) assert.doesNotMatch(sale, /gat[oi]|482|177/i, x);
  });

  test('tapa claves de servicios, enlaces firmados, galletas y teléfonos', async () => {
    const casos = ['dop_v1' + '_' + hex, 'shpat' + '_' + hex.slice(0, 32), 'GOCSPX' + '-' + larga.slice(0, 28), 'https://hooks.slack.com/' + 'services/T01ABCDEF/B01ABCDEF/' + larga.slice(0, 24),
      'https://ejemplo.com/a?x=1&sig=abcXYZmnop', 'Cookie: sid=abcXYZmnop', 'Cookie: a=1; sid=abcXYZmnop', 'curl -b "sid=abcXYZmnop" x', 'curl -u ana:abcXYZmnop x', 'x --token abcXYZmnop', '{"api_key":"abcXYZmnop"}',
      'STRIPE_KEY=abcXYZmnop', 'encryption_key: abcXYZmnop', '{"openai_key":"abcXYZmnop"}', '{"privateKey":"abcXYZmnop"}', 'accessKey: abcXYZmnop', 'masterKey=abcXYZmnop', larga.slice(0, 18) + '/' + larga.slice(10, 31), '10.20.30.45', 'Authorization: Bearer abcXYZmnopqrstuvwxyz',
      '+34 612 345 678', '+56 9 1234 5678', '+52.55.1234.5678', '(555)123-4567', '555.123.4567', 'tel:5512345678', 'tel:+525512345678', 'https://wa.me/525512345678', '{"tel":"5512345678"}', 'llámame al 55 1234 5678.', 'Ana:55 1234 5678'];
    for (const [x, sale] of await tapado(casos)) assert.doesNotMatch(sale, /0123456789|aB3d|abcXYZ|T01AB|30\.45|345|4567/, x);
  });

  test('una frase normal se sigue leyendo completa', async () => {
    const casos = ['la clave del éxito es la constancia', 'la contraseña debe tener 8 letras', 'la contraseña debe tener 8 letras y un número', 'la contraseña es obligatoria para entrar', 'olvidé mi contraseña, ¿cómo la cambio?',
      'pon un botón para cambiar la contraseña', 'la contraseña de GitHub está en el llavero', 'la contraseña se guarda en /x1/config2.js', 'no guardes contraseñas en el código', 'la palabra clave video2024 no sale', 'la clave es leer antes de cambiar',
      'el punto clave 3 de 10', 'gasté 81234 tokens', 'tokens 12345 de 200000', 'el token vence cada 24 horas', '# pass 1160', 'estoy en contra de 3 cosas', 'el pin 13 del arduino', 'mkdir -p carpeta/nueva', 'la galleta (cookie) dura 7 días',
      '2026-12-24 10:30:45', '+2026-12-24 10:30', '24/12/2026 14:55', 'a las 10:30 1234 5678 pasos', '12345678901', '720×1280 a 30', 'https://ejemplo.com/ruta/larga?pagina=2',
      'monkey: banana', 'voy en contra es decir 3 veces no', 'el código de error es 404', 'la clave del proyecto en 2026', '| Pin | Uso | |---|---| | 13 | led |'];
    for (const [x, sale] of await tapado(casos)) assert.equal(sale, 'hola ' + x);
  });

  test('junto a una clave ya tapada, los demás campos se siguen leyendo', async () => {
    const json = '{"user":"ana","password":"gato77","host":"db1.ejemplo","port":5432,"estado":"listo"}';
    const lista = '[' + Array(60).fill(json).join(',') + ']';
    for (const [x, sale] of await tapado([json, json.replace('password', 'clave'), JSON.stringify(json), json.replace(/"/g, "'"), lista, 'DB_PASSWORD=gato77\nHOST=db1.ejemplo\nDB_PORT=5432\nESTADO=listo'])) {
      assert.doesNotMatch(sale, /gato/, x);
      for (const [que] of x.matchAll(/db1\.ejemplo|5432|listo/g)) assert.equal(sale.split(que).length, x.split(que).length, `${que} en ${sale.slice(0, 200)}`);
    }
  });

  test('tapa entera una llave privada larga, también vista desde el final', async () => {
    const { pedazo } = await import(pathToFileURL(path.join(DESTILAR, 'recursos', 'hilos.mjs')).href);
    const marca = (x) => `-----${x} RSA PRIVATE ` + 'KEY-----';
    const t = `${marca('BEGIN')}\n${('aB3/dE5+fG7'.repeat(6).slice(0, 64) + '\n').repeat(50)}${marca('END')}\nya puedes publicar`;
    const i = t.indexOf('publicar');
    assert.match(pedazo(t, i - 130, i + 130), /publicar/);
    for (const [a, b] of [[i - 130, i + 130], [2600, 2860]]) assert.doesNotMatch(pedazo(t, a, b), /aB3|dE5|END/);
  });

  test('tapar un mensaje de tres millones de letras no se atora', async () => {
    const { pedazo } = await import(pathToFileURL(path.join(DESTILAR, 'recursos', 'hilos.mjs')).href);
    for (const x of ['la contraseña de la casa ', 'sk-', '| contraseña ', 'a']) {
      const t = x.repeat(3e6 / x.length);
      const antes = Date.now();
      pedazo(t, 0, t.length);
      assert.ok(Date.now() - antes < 40000, `${x}: ${Date.now() - antes} ms`);
    }
  });

  test('lo que no se deja leer se salta y se cuenta, y no tumba la búsqueda', async (t) => {
    const mala = path.join(RAIZ_TEMP, 'conversaciones-malas');
    fs.mkdirSync(path.join(mala, 'demo'), { recursive: true });
    fs.writeFileSync(path.join(mala, 'demo', 'cccccccc-3.jsonl'), [dice('user', [{ type: 'text', text: 7 }, { type: 'text', text: { a: 1 } }], '02'), dice('user', 'el faro sigue', '02')].join('\n'));
    const recurso = (cual, ...a) => nodo(path.join(DESTILAR, 'recursos', cual), [...a, '--carpeta', mala]);
    let r = await recurso('hilos.mjs', 'faro');
    assert.match(r.salida, /^1 hallazgos/, 'un «text» que no es texto no abandona la conversación');
    assert.doesNotMatch(r.salida, /AVISO/);
    assert.match((await recurso('hilos.mjs', '--lee', 'cccccccc:2')).salida, /^>> .*el faro sigue/m);
    if (!enlazar(path.join(mala, 'no-existe'), path.join(mala, 'demo', 'rota.jsonl'))) return t.skip('no se pudo crear el enlace en este equipo');
    r = await recurso('hilos.mjs', 'faro');
    assert.equal(r.codigo, 0, r.salida);
    assert.match(r.salida, /^1 hallazgos/);
    assert.match(r.salida, /AVISO: no pude leer completas 1 conversaciones o carpetas: rota \(ENOENT\)/);
    r = await recurso('palabras.mjs', 'faro');
    assert.match(r.salida, /faro: 1 mensajes[^]*AVISO: no pude leer completas 1/);
  });

  test('las ayudas dicen lo que no se tapa y qué hacer si una búsqueda no termina', async () => {
    const { salida } = await nodo(path.join(DESTILAR, 'recursos', 'hilos.mjs'), ['--ayuda']);
    assert.match(salida, /contraseña sin números ni signo que la\s+anuncie/);
    assert.match(salida, /diez dígitos sueltos/);
    assert.match(salida, /repeticiones dentro de repeticiones[^]*Ctrl\+C/);
  });

  test('hilos.mjs lee alrededor de un hallazgo y acota por carpeta y por fecha', async () => {
    const lee = await hilos('--lee', 'aaaaaaaa:4', '--cerca', '1');
    assert.equal(lee.codigo, 0, lee.salida);
    const [antes, ahi, despues] = lee.salida.trimEnd().split('\n');
    assert.match(antes, /^ {3}2026-01-02 .* salida 3: relleno .*letras: sube --ancho/);
    assert.match(ahi, /^>> .* piloto 4: El segundo trailer/);
    assert.match(despues, /piloto 8: Los tráilers/);
    assert.ok(!lee.salida.includes(correo));
    assert.match((await hilos('.', '--en', 'curso')).salida, /^2 hallazgos/);
    assert.match((await hilos('.', '--desde', '2026-01-04', '--hasta', '2026-01-05')).salida, /^2 hallazgos/);
    assert.match((await hilos('salida final', '--de', 'salida')).salida, /^1 hallazgos/);
  });

  test('hilos.mjs explica en llano una búsqueda mal escrita, una opción que no conoce o una carpeta vacía', async () => {
    for (const [args, dice] of [[['(abc'], /No entiendo la búsqueda/], [['a', '--nada'], /No entiendo «--nada»/], [['a', '--desde', 'ayer'], /AAAA-MM-DD/],
      [['a', '--maximo', 'x'], /número/], [['a', '--en', 'no-hay'], /No hay conversaciones/], [['--lee', 'zzz:1'], /--lee/], [[], /node hilos\.mjs/]]) {
      const r = await hilos(...args);
      assert.equal(r.codigo, 1, r.salida);
      assert.match(r.salida, dice);
      assert.doesNotMatch(r.salida, /at .*\.mjs:\d/, 'sin volcar el error de Node');
    }
  });

  test('palabras.mjs cuenta mensajes distintos, con plural y sin acentos, y sus frases también van tapadas', async () => {
    const r = await palabras('trailer', 'pagina web', 'tra', '--frases', '5');
    assert.equal(r.codigo, 0, r.salida);
    assert.match(r.salida, /^trailer: 3 mensajes en 1 carpetas$/m);
    assert.match(r.salida, /^pagina web: 1 mensajes en 1 carpetas$/m);
    assert.match(r.salida, /^tra: 0 mensajes/m, 'busca la palabra completa');
    assert.match(r.salida, /<correo>/);
    assert.ok(!r.salida.includes(correo) && !r.salida.includes('abc123'), r.salida);
  });
});

// ---------------------------------------------------------------- herramientas de la base

test('resumen.js sobre una base recién creada dice que aún no hay tareas', () => {
  const env = entorno();
  assert.equal(crear(env, 'Atlas').codigo, 0);
  const resumen = path.join(env.carpetaBase, 'herramientas', 'resumen.js');
  const r = spawnSync(process.execPath, [resumen], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Aún no hay tareas/);
  const auto = spawnSync(process.execPath, [resumen, '--autoprueba'], { encoding: 'utf8' });
  assert.equal(auto.status, 0, auto.stdout + auto.stderr);
});

test('resumen.js calcula con un renglón real', () => {
  const env = entorno();
  assert.equal(crear(env, 'Atlas').codigo, 0);
  fs.writeFileSync(path.join(env.carpetaBase, 'metricas', 'tareas.jsonl'),
    JSON.stringify({ fecha: '2026-01-01', proyecto: 'demo', tarea: 'prueba', tipo: 'implementacion', modelo: 'sonnet', tokens: 1000, resultado: 'aceptado', rondas_retrabajo: 0 }) + '\n');
  const r = spawnSync(process.execPath, [path.join(env.carpetaBase, 'herramientas', 'resumen.js')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Proyecto: demo/);
  assert.match(r.stdout, /aceptadas a la primera 1 de 1/);
});

test('candado.ps1 toma el slug de bt.config.json y no menciona el nombre de ninguna base concreta', () => {
  const env = entorno();
  assert.equal(crear(env, 'Atlas').codigo, 0);
  const ps = leer(env.carpetaBase, 'herramientas', 'candado.ps1');
  assert.match(ps, /bt\.config\.json/);
  assert.match(ps, /\$SkillRel = 'skill\\' \+ \$Slug/);
  assert.ok(!/[^\x00-\x7F]/.test(ps), 'candado.ps1 debe ser ASCII: PowerShell 5.1 lee sin BOM como ANSI');
  assert.ok(!/user\.email=\S*\d/.test(ps));
});

// ---------------------------------------------------------------- las dos skills y el repositorio

const contarPalabras = (t) => t.trim().split(/\s+/).length;

test('skill de arranque: descripción de una línea, de 80 a 140 palabras, con el mensaje pedido', () => {
  const skill = leer(SKILL_BT, 'SKILL.md').replace(/\r\n/g, '\n');
  const fm = frontmatter(skill);
  assert.equal(fm.name, 'bt');
  const desc = JSON.parse(fm.description);
  const n = contarPalabras(desc);
  assert.ok(n >= 80 && n <= 140, `la descripción tiene ${n} palabras`);
  assert.ok(!desc.includes('\n'));
  assert.match(desc, /gaste menos tokens/);
  assert.match(desc, /automejorable/);
  assert.match(desc, /apruebas cuáles se vuelven regla/);
  assert.match(desc, /fija el modelo adecuado para cada agente/);
  assert.match(desc, /configura mi BT/);
  assert.match(desc, /ponle nombre a mi base/);
  assert.match(desc, /No la uses si eres un subagente/);
  assert.doesNotMatch(desc, /\d+\s?%/, 'sin prometer cifras');
  const cuerpo = skill.replace(/^---\n[\s\S]*?\n---\n/, '');
  assert.ok(cuerpo.split('\n').length < 150, `el cuerpo tiene ${cuerpo.split('\n').length} líneas`);
  assert.match(cuerpo, /setup\.mjs/);
  assert.match(cuerpo, /--renombrar/);
  assert.match(cuerpo, /bt\.config\.json/);
  assert.match(cuerpo, /Nunca elijas el nombre/);
});

test('skill personalizada de la plantilla: descripción con el mismo mensaje y marcadores en su sitio', () => {
  const plantilla = leer(SKILL_BT, 'plantilla', 'skill', 'SKILL.md').replace(/\r\n/g, '\n');
  assert.match(plantilla, /^name: \{\{SLUG\}\}$/m);
  const desc = frontmatter(plantilla).description;
  assert.match(desc, /^"\{\{NOMBRE\}\}, tu base de trabajo entre proyectos: /);
  assert.match(desc, /gaste menos tokens/);
  assert.match(desc, /automejorable/);
  assert.match(desc, /\{\{RUTA\}\}|\{\{NOMBRE\}\}/);
  assert.ok(plantilla.includes('{{RUTA}}'));
  for (const palabra of ['tres protocolos', 'traer el contexto', 'medir', 'Dónde puedes escribir', 'Cuando el piloto interviene', 'retrospectiva', 'Curar']) {
    assert.ok(plantilla.toLowerCase().includes(palabra.toLowerCase()), `falta «${palabra}» en la skill personalizada`);
  }
  assert.ok(!/\\(?:[a-z]+\\)?[A-Za-z]+\.md/.test(plantilla.replace(/\{\{RUTA\}\}/g, '')), 'rutas relativas con barra normal, para todos los sistemas');
});

test('toda ruta que la plantilla nombra entre comillas inversas existe en la plantilla', () => {
  const plantilla = path.join(SKILL_BT, 'plantilla');
  const existentes = new Set(archivos(plantilla));
  const dirs = new Set(['reglas', 'plantillas', 'encargos', 'metricas', 'buzon', 'registro', 'soluciones', 'piloto', 'fichas', 'lecciones', 'fuentes', 'herramientas', 'skill', 'biblioteca']);
  const faltan = [];
  for (const rel of existentes) {
    const texto = fs.readFileSync(path.join(plantilla, ...rel.split('/')), 'utf8');
    for (const m of texto.matchAll(/`([A-Za-z_]+(?:\/[\w.-]+)*\/?)`/g)) {
      const ref = m[1].replace(/\/$/, '');
      const esCarpetaConocida = dirs.has(ref.split('/')[0]);
      const esArchivoRaiz = /^[A-Z]+\.md$/.test(ref);
      if (!esCarpetaConocida && !esArchivoRaiz) continue;
      if (ref.includes('<') || /AAAA/.test(ref) || ref.startsWith('buzon/_curacion') || ref.startsWith('buzon/_biblioteca') || ref.startsWith('buzon/descartadas') || ref.startsWith('skill/')) continue;
      const ok = existentes.has(ref) || [...existentes].some((e) => e.startsWith(ref + '/'));
      if (!ok) faltan.push(`${rel} -> ${ref}`);
    }
  }
  assert.deepEqual(faltan, []);
});

test('README del repositorio: menos de 150 líneas, cita ya verificada y licencia Apache 2.0', () => {
  const readme = leer(REPO, 'README.md');
  assert.ok(readme.split('\n').length < 150, `tiene ${readme.split('\n').length} líneas`);
  for (const f of recorrerRepo().filter((a) => !a.includes(path.join('pruebas', 'setup.test')))) {
    assert.ok(!fs.readFileSync(f, 'utf8').includes('[CITA POR VERIFICAR]'), `${rutaRel(f)}: no puede quedar la marca de cita sin verificar`);
  }
  assert.ok(readme.includes('arxiv.org/abs/2602.11988'));
  assert.match(readme, /un estudio de ETH Zurich y LogicStar\.ai/i);
  assert.match(readme, /no mejoran en general el éxito/);
  assert.doesNotMatch(readme, /bajan el éxito|baja el éxito/, 'la cita verificada no dice que baje el éxito');
  assert.match(readme, /^## Licencia$/m);
  assert.match(readme, /Apache License 2\.0 \(ver LICENSE\)/);
  assert.match(leer(REPO, 'LICENSE'), /Apache License\s+Version 2\.0, January 2004/);
  assert.doesNotMatch(readme, /por definir/i);
  assert.match(readme, /Node 18/);
  assert.match(readme, /^# BT/m);
  assert.match(readme, /gaste menos tokens/);
  assert.doesNotMatch(readme.replace('más de 20 % en promedio', ''), /\d+\s?%/, 'sin prometer porcentajes propios (la única cifra es la de la cita)');
  for (const seccion of ['Cómo ahorra tokens', 'Cómo se mejora sola', 'Instalación', 'Ponle nombre', 'Qué crea', 'La llave del piloto', 'Privacidad', 'Requisitos']) {
    assert.ok(readme.includes(seccion), `falta la sección «${seccion}»`);
  }
  for (const f of recorrerRepo().filter((a) => /\.(mjs|js|ps1)$/.test(a) && !a.includes(path.join('pruebas', 'setup.test')))) {
    assert.ok(!/Apache|Licensed under|SPDX/i.test(fs.readFileSync(f, 'utf8')), `${rutaRel(f)}: sin encabezados de licencia en los archivos`);
  }
});

// ---------------------------------------------------------------- privacidad
// Este repositorio es público: ninguna palabra privada puede vivir aquí, ni partida, ni codificada, ni como huella.
// La lista de palabras privadas está en un archivo LOCAL que no se versiona (pruebas/.privado.local.txt, una palabra o
// frase por renglón, en .gitignore). Si no existe, esa prueba se salta. Lo que sí vive aquí son las reglas genéricas.

const PRIVADO_LOCAL = path.join(REPO, 'pruebas', '.privado.local.txt');
const sinAcentos = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const palabrasDe = (s) => ` ${sinAcentos(s).replace(/[^a-z0-9]+/g, ' ').trim()} `; // separadores iguales, con límites de palabra
const compacto = (s) => sinAcentos(s).replace(/[^a-z0-9]/g, '');

function recorrerRepo(dir = REPO, res = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules'].includes(e.name) || e.name === 'bt.config.json' || e.name === '.privado.local.txt') continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) recorrerRepo(abs, res);
    else res.push(abs);
  }
  return res;
}

const rutaRel = (a) => path.relative(REPO, a).split(path.sep).join('/');
const sinBinarios = (archivo) => fs.readFileSync(archivo, 'utf8');

test('privacidad: ninguna palabra de la lista local aparece en ningún archivo ni nombre del repositorio', (t) => {
  if (!fs.existsSync(PRIVADO_LOCAL)) return t.skip('no existe pruebas/.privado.local.txt: se salta la búsqueda de palabras privadas (créalo para activarla)');
  const lista = fs.readFileSync(PRIVADO_LOCAL, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  assert.ok(lista.length > 0, 'la lista local está vacía');
  const hallazgos = [];
  const coincide = (texto, p) => palabrasDe(texto).includes(palabrasDe(p)) || (compacto(p).length >= 6 && compacto(texto).includes(compacto(p)));
  const todos = recorrerRepo();
  assert.ok(todos.length > 30, 'debe haber recorrido el repositorio entero');
  for (const archivo of todos) {
    const rel = rutaRel(archivo);
    lista.forEach((p, k) => { if (coincide(rel, p)) hallazgos.push(`${rel} (en el nombre): palabra n.º ${k + 1} de la lista local`); });
    sinBinarios(archivo).split(/\r?\n/).forEach((l, i) => lista.forEach((p, k) => { if (coincide(l, p)) hallazgos.push(`${rel}:${i + 1}: palabra n.º ${k + 1} de la lista local`); }));
  }
  assert.deepEqual(hallazgos, []); // no se imprime la palabra: solo dónde y cuál renglón de la lista
});

test('privacidad: sin rutas de disco, carpetas personales, correos en ningún archivo, ni el usuario de este equipo si aquí se mantiene el repositorio', () => {
  const GENERICAS = [
    [/\b[A-Za-z]:[\/][^\s]/, 'ruta de disco de Windows'],
    [/\/(?:Users|home)\/[a-z]/i, 'carpeta personal de macOS o Linux'],
    [/\Users\[^<%$\s]/i, 'carpeta personal de Windows'],
    [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/, 'correo'],
    [/arxiv\.org\/(?:abs|html)\/(?!2602\.11988)/i, 'cita de otro artículo'],
  ];
  // El nombre de usuario solo se busca donde está la lista local: a quien baja una copia y se llama «casa» o «usuario» le saldrían
  // fallos en palabras comunes. Las rutas personales se cuidan en todas partes, con las reglas de arriba.
  const usuarios = !fs.existsSync(PRIVADO_LOCAL) ? [] : [...new Set([os.userInfo().username, path.basename(os.homedir())])].filter((u) => u && u.length >= 4).map(palabrasDe);
  const hallazgos = [];
  for (const archivo of recorrerRepo()) {
    const rel = rutaRel(archivo);
    const texto = sinBinarios(archivo);
    texto.split(/\r?\n/).forEach((l, i) => {
      for (const [re, que] of GENERICAS) if (re.test(l)) hallazgos.push(`${rel}:${i + 1}: ${que}`);
      const n = palabrasDe(l);
      if (usuarios.some((u) => n.includes(u))) hallazgos.push(`${rel}:${i + 1}: el nombre de usuario de este equipo`);
    });
    if (usuarios.some((u) => palabrasDe(rel).includes(u))) hallazgos.push(`${rel}: el nombre de usuario de este equipo (en el nombre)`);
  }
  assert.deepEqual(hallazgos, []);
});

test('privacidad: ningún marcador sin sustituir fuera de la plantilla, y en la plantilla solo los tres válidos', () => {
  const hallazgos = [];
  for (const archivo of recorrerRepo()) {
    const rel = rutaRel(archivo);
    const texto = sinBinarios(archivo);
    if (/^skill\/bt\/(?:plantilla|anteriores)\//.test(rel)) {
      for (const m of texto.matchAll(/\{\{[^}]*\}\}/g)) if (!/^\{\{(NOMBRE|SLUG|RUTA)\}\}$/.test(m[0])) hallazgos.push(`${rel}: marcador no válido ${m[0]}`);
    } else if (!rel.startsWith('pruebas/') && rel !== 'skill/bt/setup.mjs' && /\{\{[^}]*\}\}/.test(texto)) hallazgos.push(`${rel}: marcador suelto`);
  }
  assert.deepEqual(hallazgos, []);
});

test('privacidad: el archivo local de palabras privadas está ignorado por git', () => {
  assert.match(leer(REPO, '.gitignore'), /^pruebas\/\.privado\.local\.txt$/m);
});

test('privacidad: la plantilla no trae datos de nadie (jsonl vacíos, registro sin renglones, preferencias sin contenido)', () => {
  const p = path.join(SKILL_BT, 'plantilla');
  assert.equal(fs.statSync(path.join(p, 'metricas', 'tareas.jsonl')).size, 0);
  assert.equal(fs.statSync(path.join(p, 'metricas', 'sesiones.jsonl')).size, 0);
  const filasRegistro = leer(p, 'registro', 'proyectos.md').split('\n').filter((l) => l.startsWith('|'));
  assert.equal(filasRegistro.length, 2, 'solo el encabezado y su línea separadora');
  assert.match(leer(p, 'piloto', 'preferencias.md'), /Todavía sin preferencias confirmadas/);
  assert.match(leer(p, 'CAMBIOS.md'), /Base creada/);
  for (const carpeta of ['buzon', 'lecciones', 'fuentes', 'fichas']) {
    const nombres = fs.readdirSync(path.join(p, carpeta));
    assert.ok(nombres.every((n) => n === 'LEEME.md' || n === 'PLANTILLA.md'), `${carpeta} solo lleva su LEEME o PLANTILLA: ${nombres}`);
  }
  assert.ok(!fs.existsSync(path.join(p, '_revision')));
  assert.ok(!fs.existsSync(path.join(p, '.git')));
});
