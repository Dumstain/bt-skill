#!/usr/bin/env node
// Resumen de métricas por proyecto: gasto (tokens y peso), agentes, rendimiento y desperdicio.
// Uso: node herramientas/resumen.js [--archivo <ruta>] [--proyecto <nombre>] [--desde AAAA-MM-DD]
//                                   [--md <ruta>] [--autoprueba] [--ayuda]
// Lee un JSON por renglón (por defecto ../metricas/tareas.jsonl respecto a este script, o sea la base donde vive).
// Sin dependencias ni rutas fijas: solo módulos de Node.
// Peso relativo por modelo (aproximación): haiku 1, sonnet 20, opus 40, fable 80; peso = tokens x peso del modelo.
// Son pesos de ejemplo, una convención para comparar: edítalos aquí, y agrega los modelos que uses (por ejemplo mimodelo: 10).
// Renglones inválidos: se reportan por stderr con su número y se excluyen; si los hay, el código de salida es 1.
'use strict';
const fs = require('fs');
const path = require('path');

const PESOS = { haiku: 1, sonnet: 20, opus: 40, fable: 80 };
const TIPOS = ['investigacion', 'sintesis', 'auditoria', 'diagnostico', 'implementacion', 'revision', 'pruebas',
  'diseno', 'documentacion', 'retrabajo'];
// Un renglón que junta varios modelos cuenta, pero sin peso: no se sabe cuánto gastó cada uno.
const MODELOS = [...Object.keys(PESOS), 'mixto'];
const ESFUERZOS = ['bajo', 'medio', 'alto', 'muy_alto', 'maximo', 'por_defecto'];
const RESULTADOS = ['aceptado', 'aceptado_con_ajustes', 'rechazado', 'interrumpido'];
const VALIOS = ['si', 'parcial', 'no'];
const CAUSAS = ['encargo_impreciso', 'decision_cambio', 'modelo_sobrado', 'modelo_insuficiente', 'duplicado',
  'sin_criterio', 'interrumpido', 'exploracion_no_usada', 'otro'];
const FRACCION_DESPERDICIO = { si: 0, parcial: 0.5, no: 1 };
const MINIMO_PLANTILLA = 3;

const AYUDA = `Uso: node herramientas/resumen.js [opciones]
  --archivo <ruta>       archivo de métricas (por defecto ../metricas/tareas.jsonl respecto al script)
  --proyecto <nombre>    solo ese proyecto (sin bloque TOTAL)
  --desde <AAAA-MM-DD>   solo renglones con fecha igual o posterior
  --md <ruta>            además escribe el mismo contenido como Markdown
  --autoprueba           corre el caso de prueba interno y termina (0 = todo bien, 1 = algo falló)
  --ayuda                muestra este uso`;

// ---------- Validación ----------
const esEntero = (v) => Number.isInteger(v);
const esTexto = (v) => typeof v === 'string' && v.trim() !== '';

// Devuelve { fila } con campos normalizados (ausente = null) o { error } con el motivo.
function normalizar(o) {
  if (o === null || typeof o !== 'object' || Array.isArray(o)) return { error: 'el renglón no es un objeto JSON' };
  const g = (k) => {
    if (k === 'valio' && typeof o[k] === 'boolean') return o[k] ? 'si' : 'no';
    return o[k] === undefined ? null : o[k];
  };
  for (const k of ['fecha', 'proyecto', 'tarea', 'tipo']) {
    if (!esTexto(g(k))) return { error: `falta el campo obligatorio "${k}"` };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.fecha) || Number.isNaN(Date.parse(o.fecha))) return { error: `fecha inválida "${o.fecha}"` };
  const enLista = (k, lista) => g(k) === null || lista.includes(g(k)) ? null : `valor fuera de la lista en "${k}": ${JSON.stringify(g(k))}`;
  const textoONulo = (k) => g(k) === null || typeof g(k) === 'string' ? null : `"${k}" debe ser texto o null`;
  const enteroONulo = (k, min) => g(k) === null || (esEntero(g(k)) && g(k) >= min) ? null : `"${k}" debe ser entero >= ${min} o null`;
  const errores = [
    enLista('tipo', TIPOS), g('modelo') !== null && !MODELOS.includes(g('modelo')) ? `modelo desconocido ${JSON.stringify(g('modelo'))}: agrégalo con su peso en PESOS, al inicio de herramientas/resumen.js` : null, enLista('esfuerzo', ESFUERZOS),
    enLista('resultado', RESULTADOS), enLista('valio', VALIOS), enLista('causa_desperdicio', CAUSAS),
    textoONulo('modulo'), textoONulo('plantilla'), textoONulo('nota'),
    enteroONulo('agentes', 1), enteroONulo('rondas_retrabajo', 0), enteroONulo('tokens', 0), enteroONulo('usos_herramienta', 0),
    g('segundos') === null || (typeof g('segundos') === 'number' && Number.isFinite(g('segundos')) && g('segundos') >= 0)
      ? null : '"segundos" debe ser número >= 0 o null',
  ].filter(Boolean);
  if (errores.length) return { error: errores[0] };
  const fila = {};
  for (const k of ['fecha', 'proyecto', 'modulo', 'tarea', 'tipo', 'modelo', 'esfuerzo', 'tokens', 'usos_herramienta',
    'segundos', 'resultado', 'valio', 'causa_desperdicio', 'plantilla', 'nota']) fila[k] = g(k);
  fila.agentes = g('agentes') === null ? 1 : o.agentes;
  fila.rondas_retrabajo = g('rondas_retrabajo') === null ? 0 : o.rondas_retrabajo;
  return { fila };
}

// Parte el texto en renglones; devuelve { filas, invalidos: [{numero, motivo}] }.
function leerRenglones(texto) {
  const filas = [];
  const invalidos = [];
  texto.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((linea, i) => {
    if (linea.trim() === '') return;
    let obj;
    try { obj = JSON.parse(linea); } catch (e) { invalidos.push({ numero: i + 1, motivo: 'no es JSON válido' }); return; }
    const r = normalizar(obj);
    if (r.error) invalidos.push({ numero: i + 1, motivo: r.error }); else filas.push(r.fila);
  });
  return { filas, invalidos };
}

// ---------- Cálculo ----------
const pesoDe = (f) => (f.tokens === null ? 0 : f.tokens * (PESOS[f.modelo] || 0));
// Un renglón de retrabajo no es una tarea nueva, y sin resultado todavía no se sabe: ninguno entra en «a la primera».
const juzgable = (f) => f.resultado !== null && f.tipo !== 'retrabajo';
const aPrimera = (f) => juzgable(f) && f.resultado === 'aceptado' && f.rondas_retrabajo === 0;
const porcentaje = (n, d) => (d ? (n / d) * 100 : 0);
const sumar = (xs, f) => xs.reduce((a, x) => a + f(x), 0);
const promedio = (xs, f) => (xs.length ? sumar(xs, f) / xs.length : null);

// Métricas básicas de un grupo de tareas (sirven para el resumen y para cada fila de tabla).
function basicas(fs_) {
  const conTokens = fs_.filter((f) => f.tokens !== null);
  const conSegundos = fs_.filter((f) => f.segundos !== null);
  const primera = fs_.filter(aPrimera).length;
  const juzgadas = fs_.filter(juzgable).length;
  const tokens = sumar(fs_, (f) => f.tokens || 0);
  const peso = sumar(fs_, pesoDe);
  return {
    tareas: fs_.length, tokens, peso, primera, juzgadas, pctPrimera: juzgadas ? porcentaje(primera, juzgadas) : null,
    tokensPromedio: promedio(conTokens, (f) => f.tokens), segundosPromedio: promedio(conSegundos, (f) => f.segundos),
    retrabajoPromedio: promedio(fs_, (f) => f.rondas_retrabajo),
  };
}

const fraccion = (f) => (f.valio === null ? 0 : FRACCION_DESPERDICIO[f.valio]);
const agrupar = (fs_, clave) => {
  const m = new Map();
  for (const f of fs_) { const k = clave(f); if (!m.has(k)) m.set(k, []); m.get(k).push(f); }
  return m;
};

// Función única de cálculo: la usan el modo normal y la autoprueba.
function calcular(fs_) {
  const b = basicas(fs_);
  const desperdicioTokens = sumar(fs_, (f) => (f.tokens || 0) * fraccion(f));
  const desperdicioPeso = sumar(fs_, (f) => pesoDe(f) * fraccion(f));
  const sinPeso = fs_.filter((f) => !PESOS[f.modelo]);
  const r = {
    ...b, agentes: sumar(fs_, (f) => f.agentes), minutos: sumar(fs_, (f) => f.segundos || 0) / 60,
    desperdicioTokens, pctDesperdicioTokens: porcentaje(desperdicioTokens, b.tokens),
    desperdicioPeso, pctDesperdicioPeso: porcentaje(desperdicioPeso, b.peso),
    sinValorar: fs_.filter((f) => f.valio === null).length, sinTokens: fs_.filter((f) => f.tokens === null).length,
    sinPeso: sinPeso.length, tokensSinPeso: sumar(sinPeso, (f) => f.tokens || 0),
    porModelo: {}, porTipo: {}, porCausa: {}, porPlantilla: {},
  };
  for (const [k, v] of agrupar(fs_, (f) => f.modelo || 'sin modelo')) {
    const m = basicas(v);
    r.porModelo[k] = { ...m, pctTokens: porcentaje(m.tokens, b.tokens), pctPeso: porcentaje(m.peso, b.peso) };
  }
  for (const [k, v] of agrupar(fs_, (f) => f.tipo)) r.porTipo[k] = basicas(v);
  const conDesperdicio = fs_.filter((f) => f.valio === 'no' || f.valio === 'parcial');
  for (const [k, v] of agrupar(conDesperdicio, (f) => f.causa_desperdicio || 'sin causa')) {
    r.porCausa[k] = { tareas: v.length, tokens: sumar(v, (f) => (f.tokens || 0) * fraccion(f)), peso: sumar(v, (f) => pesoDe(f) * fraccion(f)) };
  }
  for (const [k, v] of agrupar(fs_, (f) => f.plantilla || 'sin plantilla')) {
    r.porPlantilla[k] = { ...basicas(v), pocosDatos: k !== 'sin plantilla' && v.length < MINIMO_PLANTILLA };
  }
  return r;
}

// ---------- Presentación ----------
const entero = (n) => Math.round(n).toLocaleString('en-US');
const decimal = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct = (n) => `${decimal(n)} %`;
const opcional = (n, f) => (n === null ? '-' : f(n));
const ordenar = (obj, orden) => [...orden.filter((k) => k in obj), ...Object.keys(obj).filter((k) => !orden.includes(k)).sort()];

// Devuelve el bloque { titulo, resumen, tablas: [{titulo, cols, filas}] } de un grupo ya calculado.
function bloque(titulo, r) {
  const resumen = `Tareas ${entero(r.tareas)} | agentes ${entero(r.agentes)} | tokens ${entero(r.tokens)} | peso ${entero(r.peso)} | `
    + `minutos ${decimal(r.minutos)} | aceptadas a la primera ${r.primera} de ${r.juzgadas} (${opcional(r.pctPrimera, pct)}) | `
    + `desperdicio en tokens ${entero(r.desperdicioTokens)} (${pct(r.pctDesperdicioTokens)}) | `
    + `desperdicio en peso ${entero(r.desperdicioPeso)} (${pct(r.pctDesperdicioPeso)}) | `
    + `sin valorar ${r.sinValorar} | sin tokens ${r.sinTokens}`
    + (r.sinPeso ? ` | sin peso ${r.sinPeso} (${entero(r.tokensSinPeso)} tokens)` : '');
  const tablas = [
    { titulo: 'Por modelo', cols: ['Modelo', 'Tareas', 'Tokens', '% tokens', 'Peso', '% peso', 'A la primera'],
      filas: ordenar(r.porModelo, Object.keys(PESOS)).map((k) => { const m = r.porModelo[k];
        const peso = PESOS[k] ? [entero(m.peso), pct(m.pctPeso)] : ['-', '-'];
        return [k, entero(m.tareas), entero(m.tokens), pct(m.pctTokens), ...peso, opcional(m.pctPrimera, pct)]; }) },
    { titulo: 'Por tipo de tarea', cols: ['Tipo', 'Tareas', 'Tokens prom.', 'Segundos prom.', 'A la primera'],
      filas: ordenar(r.porTipo, TIPOS).map((k) => { const t = r.porTipo[k];
        return [k, entero(t.tareas), opcional(t.tokensPromedio, entero), opcional(t.segundosPromedio, decimal), opcional(t.pctPrimera, pct)]; }) },
    { titulo: 'Por causa de desperdicio', cols: ['Causa', 'Tareas', 'Tokens desperdiciados', 'Peso desperdiciado'],
      filas: ordenar(r.porCausa, [...CAUSAS, 'sin causa']).map((k) => { const c = r.porCausa[k];
        return [k, entero(c.tareas), entero(c.tokens), entero(c.peso)]; }) },
    { titulo: 'Por plantilla de encargo', cols: ['Plantilla', 'Tareas', 'A la primera', 'Tokens prom.', 'Retrabajo prom.', 'Nota'],
      filas: ordenar(r.porPlantilla, []).filter((k) => k !== 'sin plantilla').concat('sin plantilla' in r.porPlantilla ? ['sin plantilla'] : [])
        .map((k) => { const p = r.porPlantilla[k];
          return [k, entero(p.tareas), opcional(p.pctPrimera, pct), opcional(p.tokensPromedio, entero), opcional(p.retrabajoPromedio, decimal), p.pocosDatos ? 'pocos datos' : '']; }) },
  ];
  return { titulo, resumen, tablas };
}

function textoTabla(t) {
  if (!t.filas.length) return [`${t.titulo}: (sin datos)`];
  const filas = [t.cols, ...t.filas];
  const anchos = t.cols.map((_, i) => Math.max(...filas.map((f) => f[i].length)));
  const celda = (v, i) => (i === 0 ? v.padEnd(anchos[i]) : v.padStart(anchos[i]));
  const linea = (f) => f.map(celda).join('  ').trimEnd();
  return [t.titulo, linea(t.cols), anchos.map((a) => '-'.repeat(a)).join('  '), ...t.filas.map(linea)];
}

const textoBloque = (b) => [`=== ${b.titulo} ===`, b.resumen, '', ...b.tablas.flatMap((t) => [...textoTabla(t), ''])].join('\n');

function mdBloque(b) {
  const tablas = b.tablas.map((t) => {
    if (!t.filas.length) return `### ${t.titulo}\n\n(sin datos)\n`;
    const f = (c) => `| ${c.join(' | ')} |`;
    return [`### ${t.titulo}`, '', f(t.cols), f(t.cols.map((_, i) => (i === 0 ? '---' : '---:'))), ...t.filas.map(f), ''].join('\n');
  });
  return [`## ${b.titulo}`, '', b.resumen, '', ...tablas].join('\n');
}

// ---------- Autoprueba ----------
function autoprueba() {
  const base = { fecha: '2026-01-01', proyecto: 'demo', tarea: 'prueba', agentes: 1 };
  const datos = [
    { modelo: 'sonnet', tokens: 100000, segundos: 120, tipo: 'implementacion', resultado: 'aceptado', rondas_retrabajo: 0, valio: 'si', plantilla: 'impl-v1' },
    { modelo: 'sonnet', tokens: 50000, segundos: 60, tipo: 'implementacion', resultado: 'aceptado_con_ajustes', rondas_retrabajo: 1, valio: 'parcial', causa_desperdicio: 'encargo_impreciso', plantilla: 'impl-v1' },
    { modelo: 'opus', tokens: 20000, segundos: 30, tipo: 'revision', resultado: 'rechazado', rondas_retrabajo: 0, valio: 'no', causa_desperdicio: 'decision_cambio', plantilla: null },
    { modelo: 'haiku', tokens: 30000, segundos: 30, tipo: 'diagnostico', resultado: 'aceptado', rondas_retrabajo: 0, valio: null, plantilla: null },
  ].map((d) => ({ ...base, ...d }));
  const { filas, invalidos } = leerRenglones(datos.map((d) => JSON.stringify(d)).join('\n'));
  const r = calcular(filas.filter((f) => f.proyecto === 'demo'));
  const dec1 = (x) => Math.round(x * 10) / 10;
  const p = r.porPlantilla['impl-v1'] || {};
  // Un renglón suelto con lo que se le ponga: [campos, tareas juzgadas, peso, sin peso], o el motivo si no se acepta.
  const suelto = (extra) => {
    const x = leerRenglones(JSON.stringify({ ...base, tipo: 'pruebas', modelo: 'sonnet', tokens: 1000, resultado: 'aceptado', ...extra }));
    if (x.invalidos.length) return x.invalidos[0].motivo.split(':')[0];
    const [f, k] = [x.filas[0], calcular(x.filas)];
    return [f.tipo, f.modelo, f.valio, k.juzgadas, k.peso, k.sinPeso].join();
  };
  const comprobaciones = [
    ['renglones válidos', invalidos.length === 0 && filas.length, 4],
    ['tareas', r.tareas, 4], ['agentes', r.agentes, 4], ['tokens', r.tokens, 200000], ['peso', r.peso, 3830000],
    ['peso sonnet', r.porModelo.sonnet.peso, 3000000], ['peso opus', r.porModelo.opus.peso, 800000], ['peso haiku', r.porModelo.haiku.peso, 30000],
    ['minutos', dec1(r.minutos), 4.0], ['aceptadas a la primera', r.primera, 2], ['de total', r.tareas, 4], ['% a la primera', dec1(r.pctPrimera), 50.0],
    ['desperdicio tokens', r.desperdicioTokens, 45000], ['% desperdicio tokens', dec1(r.pctDesperdicioTokens), 22.5],
    ['desperdicio peso', r.desperdicioPeso, 1300000], ['% desperdicio peso', dec1(r.pctDesperdicioPeso), 33.9],
    ['sin valorar', r.sinValorar, 1], ['sin tokens', r.sinTokens, 0],
    ['causa encargo_impreciso tokens', r.porCausa.encargo_impreciso.tokens, 25000], ['causa encargo_impreciso peso', r.porCausa.encargo_impreciso.peso, 500000],
    ['causa decision_cambio tokens', r.porCausa.decision_cambio.tokens, 20000], ['causa decision_cambio peso', r.porCausa.decision_cambio.peso, 800000],
    ['plantilla impl-v1 tareas', p.tareas, 2], ['plantilla impl-v1 % a la primera', dec1(p.pctPrimera), 50.0],
    ['plantilla impl-v1 tokens promedio', p.tokensPromedio, 75000], ['plantilla impl-v1 retrabajo promedio', p.retrabajoPromedio, 0.5],
    ['plantilla impl-v1 pocos datos', p.pocosDatos, true],
    ['tipo diseno', suelto({ tipo: 'diseno' }), 'diseno,sonnet,,1,20000,0'], ['tipo documentacion', suelto({ tipo: 'documentacion' }), 'documentacion,sonnet,,1,20000,0'],
    ['retrabajo no entra en «a la primera»', suelto({ tipo: 'retrabajo' }), 'retrabajo,sonnet,,0,20000,0'],
    ['sin resultado no entra en «a la primera»', suelto({ resultado: null }), 'pruebas,sonnet,,0,20000,0'],
    ['mixto cuenta, pero sin peso', suelto({ modelo: 'mixto' }), 'pruebas,mixto,,1,0,1'], ['sin modelo, sin peso', suelto({ modelo: null }), 'pruebas,,,1,0,1'],
    ['valio true es si', suelto({ valio: true }), 'pruebas,sonnet,si,1,20000,0'], ['valio false es no', suelto({ valio: false }), 'pruebas,sonnet,no,1,20000,0'],
    ['modelo desconocido no entra', suelto({ modelo: 'otro' }), 'modelo desconocido "otro"'],
  ];
  let bien = 0;
  for (const [nombre, obtenido, esperado] of comprobaciones) {
    const ok = obtenido === esperado;
    if (ok) bien++;
    console.log(`${ok ? 'OK   ' : 'FALLA'} ${nombre}: obtenido ${obtenido}, esperado ${esperado}`);
  }
  console.log(`${bien} de ${comprobaciones.length} comprobaciones pasaron`);
  return bien === comprobaciones.length ? 0 : 1;
}

// ---------- Principal ----------
function leerArgumentos(argv) {
  const opc = {};
  const conValor = ['--archivo', '--proyecto', '--desde', '--md'];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--autoprueba' || a === '--ayuda') opc[a.slice(2)] = true;
    else if (conValor.includes(a)) {
      if (i + 1 >= argv.length) throw new Error(`falta el valor de ${a}`);
      opc[a.slice(2)] = argv[++i];
    } else throw new Error(`opción desconocida: ${a}`);
  }
  if (opc.desde !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(opc.desde)) throw new Error('--desde debe ser AAAA-MM-DD');
  return opc;
}

function principal() {
  let opc;
  try { opc = leerArgumentos(process.argv.slice(2)); } catch (e) { console.error(`${e.message}\n${AYUDA}`); return 1; }
  if (opc.ayuda) { console.log(AYUDA); return 0; }
  if (opc.autoprueba) return autoprueba();
  const ruta = opc.archivo || path.join(__dirname, '..', 'metricas', 'tareas.jsonl');
  let texto;
  try { texto = fs.readFileSync(ruta, 'utf8'); } catch (e) { console.error(`No se pudo leer ${ruta}: ${e.message}`); return 1; }
  const { filas, invalidos } = leerRenglones(texto);
  for (const i of invalidos) console.error(`Renglón ${i.numero}: ${i.motivo}`);
  if (!filas.length && !invalidos.length) {
    console.log('Aún no hay tareas registradas en metricas/tareas.jsonl. Cuando una tarea delegada termine, anota su renglón (campos en metricas/LEEME.md) y vuelve a correr este resumen.');
    return 0;
  }
  let validas = opc.desde ? filas.filter((f) => f.fecha >= opc.desde) : filas;
  if (opc.proyecto) validas = validas.filter((f) => f.proyecto === opc.proyecto);
  const grupos = agrupar(validas, (f) => f.proyecto);
  const bloques = [...grupos.keys()].sort().map((p) => bloque(`Proyecto: ${p}`, calcular(grupos.get(p))));
  if (!opc.proyecto) bloques.push(bloque('TOTAL', calcular(validas)));
  if (!validas.length) console.log('No hay tareas que cumplan los filtros.');
  console.log(bloques.map(textoBloque).join('\n'));
  if (opc.md) {
    try { fs.writeFileSync(opc.md, `# Resumen de métricas\n\n${bloques.map(mdBloque).join('\n')}`); } catch (e) { console.error(`No se pudo escribir ${opc.md}: ${e.message}`); return 1; }
  }
  return invalidos.length ? 1 : 0;
}

process.exitCode = principal();
