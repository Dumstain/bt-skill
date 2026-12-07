// Pruebas del setup de BT. Se corren con: node --test pruebas/setup.test.mjs
// Todo ocurre en carpetas temporales del sistema; el setup siempre recibe --skills con una carpeta temporal,
// y se corre desde una copia de skill/bt para que bt.config.json no caiga dentro del repositorio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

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
const frontmatter = (texto) => {
  const m = texto.match(/^---\n([\s\S]*?)\n---\n/);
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
  const cuerpoAntes = larga.replace(/^---\n[\s\S]*?\n---\n/, '');
  assert.equal(crear(env, 'Atlas', ['--simular']).codigo, 0);
  assert.equal(leer(env.skillBt, 'SKILL.md'), larga, '--simular no toca la skill de arranque');
  const r = crear(env, 'Atlas');
  assert.equal(r.codigo, 0, r.salida);
  assert.match(r.salida, /descripción corta/);
  const corta = leer(env.skillBt, 'SKILL.md');
  const fm = frontmatter(corta);
  assert.equal(fm.name, 'bt');
  const desc = JSON.parse(fm.description);
  assert.ok(contarPalabras(desc) <= 60, `la descripción corta tiene ${contarPalabras(desc)} palabras`);
  assert.match(desc, /SOLO para configurar, renombrar o mover/);
  assert.match(desc, /configura mi BT/);
  assert.doesNotMatch(desc, /empezar o retomar|repartir trabajo|retrospectiva|ahorro de tokens|gasto/i, 'sin los disparadores del trabajo diario');
  assert.equal(corta.replace(/^---\n[\s\S]*?\n---\n/, ''), cuerpoAntes, 'el cuerpo no cambia');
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
  const dirs = new Set(['reglas', 'plantillas', 'encargos', 'metricas', 'buzon', 'registro', 'soluciones', 'piloto', 'fichas', 'lecciones', 'fuentes', 'herramientas', 'skill']);
  const faltan = [];
  for (const rel of existentes) {
    const texto = fs.readFileSync(path.join(plantilla, ...rel.split('/')), 'utf8');
    for (const m of texto.matchAll(/`([A-Za-z_]+(?:\/[\w.-]+)*\/?)`/g)) {
      const ref = m[1].replace(/\/$/, '');
      const esCarpetaConocida = dirs.has(ref.split('/')[0]);
      const esArchivoRaiz = /^[A-Z]+\.md$/.test(ref);
      if (!esCarpetaConocida && !esArchivoRaiz) continue;
      if (ref.includes('<') || /AAAA/.test(ref) || ref.startsWith('buzon/_curacion') || ref.startsWith('buzon/descartadas') || ref.startsWith('skill/')) continue;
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

test('privacidad: sin rutas de disco, carpetas personales, correos ni el usuario de este equipo en ningún archivo', () => {
  const GENERICAS = [
    [/\b[A-Za-z]:[\/][^\s]/, 'ruta de disco de Windows'],
    [/\/(?:Users|home)\/[a-z]/i, 'carpeta personal de macOS o Linux'],
    [/\Users\[^<%$\s]/i, 'carpeta personal de Windows'],
    [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/, 'correo'],
    [/arxiv\.org\/(?:abs|html)\/(?!2602\.11988)/i, 'cita de otro artículo'],
  ];
  const usuarios = [...new Set([os.userInfo().username, path.basename(os.homedir())])].filter((u) => u && u.length >= 4).map(palabrasDe);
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
    if (rel.startsWith('skill/bt/plantilla/')) {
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
