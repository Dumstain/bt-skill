// Pruebas de cómo se publica el panel. Se corren con: node --test pruebas/panel.test.mjs
// Solo miran archivos. Cómo se comporta el panel lo prueban `claude plugin test panel` y panel/herramientas/prueba_repaso.py.
// Las palabras privadas las busca setup.test.mjs en todo el repositorio, panel incluido.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { REPO, rastros, recorrerRepo } from './privacidad.mjs';

const PANEL = path.join(REPO, 'panel');
const leer = (...partes) => fs.readFileSync(path.join(REPO, ...partes), 'utf8');
const json = (...partes) => JSON.parse(leer(...partes));

// Las carpetas y personas que usan sus pruebas y ejemplos. Ninguna es de nadie.
const INVENTADAS = {
  carpetas: ['atlas', 'atlasb', 'algo', 'ana', 'año', 'bit', 'bitácora', 'cache', 'carpeta', 'casa', 'con', 'cosas', 'datos', 'fuera', 'mibase',
    'mis', 'notas', 'otra', 'progra', 'program', 'programdata', 'proyectos', 'temp', 'trabajo', 'uno', 'windows'],
  personas: ['ana', 'anafer', 'mariaf'],
};

test('el candado que el panel da por bueno es el de la plantilla', () => {
  // Con otro, el panel no ofrece aplicar nada: quien cambie el candado cambia también esta huella.
  const [, conocida] = /CANDADO_CONOCIDO = '([0-9a-f]{64})'/.exec(leer('panel', 'hooks', 'logica.ts')) ?? [];
  const candado = leer('skill', 'bt', 'plantilla', 'herramientas', 'candado.ps1').replace(/\r\n/g, '\n');
  assert.equal(conocida, crypto.createHash('sha256').update(candado).digest('hex'));
  // Las pruebas del panel no pueden leer la plantilla: llevan su copia.
  const [, copia] = /^export const CANDADO =\s+(".*")$/m.exec(leer('panel', 'hooks', 'candado.prueba.ts')) ?? [];
  assert.ok(copia !== undefined && JSON.parse(copia) === candado, 'panel/hooks/candado.prueba.ts no trae el candado de la plantilla: dentro dice cómo rehacerlo');
});

test('el panel no trae enlaces ni lo que cada computadora genera', () => {
  const sobran = [];
  const mirar = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      const rel = path.relative(PANEL, abs).split(path.sep).join('/');
      if (e.isSymbolicLink() || ['.claude-plugin/types', '.git', 'node_modules'].includes(rel) || e.name === '__pycache__') sobran.push(rel);
      else if (e.isDirectory()) mirar(abs);
      else if (fs.statSync(abs).nlink > 1) sobran.push(`${rel} (tiene otro nombre en otro lugar)`);
    }
  };
  mirar(PANEL);
  assert.deepEqual(sobran, []);
  for (const linea of ['panel/.claude-plugin/types/', '__pycache__/']) assert.ok(leer('.gitignore').split(/\r?\n/).includes(linea), `falta ${linea} en .gitignore`);
});

test('plugin.json, marketplace.json y las líneas de instalación dicen lo mismo', () => {
  const plugin = json('panel', '.claude-plugin', 'plugin.json');
  const tienda = json('.claude-plugin', 'marketplace.json');
  assert.deepEqual(tienda.plugins.map((p) => [p.name, p.source]), [[plugin.name, './panel']]);
  assert.equal(tienda.owner.name, plugin.author.name);
  assert.equal(plugin.repository, `https://github.com/${plugin.author.name}/${tienda.name}`);
  for (const lee of [leer('README.md'), leer('panel', 'README.md')]) {
    for (const [, cual, donde] of lee.matchAll(/plugin install (\S+) --marketplace (\S+)/g)) assert.deepEqual([cual, donde], [plugin.name, `${plugin.author.name}/${tienda.name}`]);
  }
});

test('privacidad: el panel no trae rutas, personas ni correos de verdad, ni marcadores de la plantilla', () => {
  const archivos = recorrerRepo(PANEL);
  assert.ok(archivos.length > 30, 'debe haber recorrido el panel entero');
  assert.deepEqual(rastros(archivos, INVENTADAS), []);
  assert.deepEqual(archivos.filter((a) => /\{\{(?:NOMBRE|SLUG|RUTA)\}\}/.test(fs.readFileSync(a, 'utf8'))), []);
});
