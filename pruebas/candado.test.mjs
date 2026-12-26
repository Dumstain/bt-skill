// Pruebas del candado de permisos (solo Windows, con git). Se corren con: node --test pruebas/candado.test.mjs
// Todo ocurre sobre bases inventadas en una carpeta temporal: ni tu base ni tu carpeta de skills se tocan. Para probar que
// escribe de verdad sin ser administrador, se corre una copia del script que se cree elevada y usa una carpeta personal inventada.
// Cada prueba reúne sus casos en una sola ventana de PowerShell, que es lo que tarda.
// Para probar otro candado.ps1: pon su ruta en la variable de entorno BT_CANDADO.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.resolve(process.env.BT_CANDADO || path.join(REPO, 'skill', 'bt', 'plantilla', 'herramientas', 'candado.ps1'));
const GIT = path.join(process.env.ProgramFiles || '', 'Git', 'cmd', 'git.exe'); // el candado solo usa git si está aquí
const SALTAR = process.platform !== 'win32' ? 'el candado solo funciona en Windows: se saltan sus pruebas'
  : !fs.existsSync(GIT) ? 'no está Git para Windows en Archivos de programa: se saltan las pruebas del candado' : false;

const REGLA = '# Regla\n\n- Pregunta antes de borrar.\n';
const SKILL = '---\nname: hacer-algo\ndescription: Hace algo, ¡y bien! Úsala siempre.\n---\n\n# Hacer algo\n\n```js\nif (!x) y();\n```\n';
const SKILL_REL = 'biblioteca/hacer-algo/SKILL.md';
const OCULTO = 2; // la marca de archivo oculto de Windows

describe('candado', { skip: SALTAR, concurrency: 4 }, () => {
  if (SALTAR) return;
  const TEMPORAL = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'bt-candado-')));
  after(() => fs.rmSync(TEMPORAL, { recursive: true, force: true, maxRetries: 5 }));

  let cuenta = 0;
  const texto = (s) => `'${s.replace(/'/g, "''")}'`; // un texto de PowerShell
  const poner = (dir, archivos) => {
    for (const [rel, dato] of Object.entries(archivos)) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), dato);
    }
  };
  const git = (dir, ...orden) => execFileSync(GIT, ['-C', dir, '-c', 'user.name=x', '-c', 'user.email=x@localhost', '-c', 'core.autocrlf=false', ...orden],
    { encoding: 'utf8', windowsHide: true, stdio: 'pipe' });
  const enlazar = (desde, hacia) => { fs.mkdirSync(path.dirname(desde), { recursive: true }); fs.mkdirSync(hacia, { recursive: true }); fs.symlinkSync(hacia, desde, 'junction'); };

  const CREERSE = ['$elevado = Test-Elevado', '$elevado = $true'];
  const SIN_GIT = ["@([Environment]::GetFolderPath('ProgramFiles'), [Environment]::GetFolderPath('ProgramFilesX86'))", '@()'];

  // Cuánto guarda la ventana depende de cada computadora: aquí siempre es una consola clásica con 3000 renglones.
  const VENTANA = ['$Host.UI.RawUI', '@{ BufferSize = @{ Width = 120; Height = 3000 }; WindowSize = @{ Height = 30 } }'];

  const WHOAMI = path.join(process.env.SystemRoot, 'System32', 'whoami.exe'); // en Git Bash hay otro con ese nombre

  // Una base inventada, con lo que se propone cambiar en ella. `parches` cambia textos en su copia del script: [antes, después].
  function base(propuesta = {}, vigente = {}, config = '{"slug":"atlas"}', parches = [CREERSE]) {
    const dir = path.join(TEMPORAL, String(++cuenta));
    const b = { dir, raiz: path.join(dir, 'la-base-raiz'), casa: path.join(dir, 'casa') };
    b.origen = path.join(b.raiz, 'buzon', '_curacion', '2026-01-15');
    b.instalada = path.join(b.casa, '.claude', 'skills', 'atlas');
    b.leer = (rel) => fs.readFileSync(path.join(b.raiz, rel), 'utf8');
    b.hay = (rel) => fs.existsSync(path.join(b.raiz, rel));
    for (const d of ['metricas', 'registro']) fs.mkdirSync(path.join(b.raiz, d), { recursive: true });
    fs.mkdirSync(b.casa);
    fs.mkdirSync(b.origen, { recursive: true });
    let ps = fs.readFileSync(SCRIPT, 'latin1');
    for (const [antes, luego] of [["[Environment]::GetFolderPath('UserProfile')", texto(b.casa)], VENTANA, ...parches]) {
      assert.equal(ps.split(antes).length, 2, `debe estar una sola vez: ${antes}`);
      ps = ps.replace(antes, () => luego);
    }
    poner(b.raiz, { 'herramientas/candado.ps1': ps, 'bt.config.json': config, 'reglas/r.md': REGLA, ...vigente });
    poner(b.origen, propuesta);
    return b;
  }

  // La base queda registrada en git tal como está.
  function registrar(b) {
    git(b.raiz, 'init', '-q');
    git(b.raiz, 'config', 'core.ignorecase', 'true');
    git(b.raiz, 'add', '-A', '--', 'reglas', 'herramientas', 'bt.config.json');
    git(b.raiz, 'commit', '-q', '-m', 'como estaba');
  }

  function powershell(guion, entrada = '') {
    const archivo = path.join(TEMPORAL, `guion${++cuenta}.ps1`);
    fs.writeFileSync(archivo, '\ufeff' + guion);
    return new Promise((bien, mal) => {
      const p = execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', archivo],
        { encoding: 'utf8', timeout: 120000, maxBuffer: 1e8, windowsHide: true },
        (error, sale, errores) => (error ? mal(new Error(`${error.message}\n${errores}\n${sale.slice(-3000)}`)) : bien(sale.replace(/\r\n/g, '\n'))));
      p.stdin.on('error', () => {});
      p.stdin.end(entrada);
    });
  }

  // Corre el candado una vez por caso, [base, opciones], y devuelve [{ codigo, sale }]. Sin `responde`, solo simula.
  async function correr(casos) {
    const ordenes = casos.map(([b, { accion = 'Aplicar', responde, mensaje, desde = b.dir, origen = b.origen } = {}]) => `
$env:XDG_CONFIG_HOME = ${texto(b.casa)}; Set-Location -LiteralPath ${texto(desde)}; $codigo = 99
try { & ${texto(path.join(b.raiz, 'herramientas', 'candado.ps1'))} -Accion ${accion}${accion === 'Aplicar' ? ` -Origen ${texto(origen)}` : ''}${
  responde === undefined ? ' -Simular' : ''}${mensaje ? ` -Mensaje ${texto(mensaje)}` : ''}; $codigo = $LASTEXITCODE } catch { Write-Host $_ }
Write-Host ('<<fin ' + $codigo + '>>')`);
    const entrada = casos.map(([, { responde } = {}]) => (responde === undefined ? '' : `${responde}\n`)).join('');
    const partes = (await powershell('[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)\n' + ordenes.join('\n'), entrada)).split(/<<fin (-?\d+)>>\n/);
    assert.equal(partes.length, casos.length * 2 + 1, partes.join(''));
    return casos.map(([b, { responde } = {}], i) => {
      if (responde === undefined) assert.equal(b.leer('reglas/r.md'), b.regla ?? REGLA, 'simular no cambia nada');
      return { codigo: Number(partes[i * 2 + 1]), sale: partes[i * 2] };
    });
  }

  const incluye = (sale, dice) => { for (const d of dice) assert.ok(sale.includes(d), `falta «${d.slice(0, 200)}» en:\n${sale.slice(0, 3000)}`); };
  const rechazado = ({ codigo, sale }, ...dice) => {
    assert.equal(codigo, 1, sale.slice(0, 3000));
    incluye(sale, ['RECHAZADO', ...dice]);
  };
  const aceptado = ({ codigo, sale }, ...dice) => {
    assert.equal(codigo, 0, sale.slice(0, 3000));
    incluye(sale, dice);
    return sale;
  };

  // Cada fila es [propuesta, ...lo que debe decir]. Todas se corren en la misma ventana.
  const todasRechazadas = async (filas) => (await correr(filas.map(([p]) => [base(p)]))).forEach((r, i) => rechazado(r, ...filas[i].slice(1)));
  const todasAceptadas = async (filas) => (await correr(filas.map(([p]) => [base(p)]))).forEach((r, i) => aceptado(r, ...filas[i].slice(1)));

  // Cada fila es [ruta, contenido, motivo]. De verdad y diciendo que sí: se detiene, dice cuál y por qué, y no copia ni lo que venía bien.
  async function noEntran(filas) {
    const bases = filas.map(([ruta, dato]) => base({ 'reglas/r.md': '# Nueva\n', [ruta]: dato }));
    (await correr(bases.map((b) => [b, { responde: 'APLICAR' }]))).forEach(({ codigo, sale }, i) => {
      const [ruta, dato, dice] = filas[i];
      const que = `${ruta}\n${dato}\n${sale}`;
      assert.equal(codigo, 1, que);
      assert.equal(bases[i].leer('reglas/r.md'), REGLA, que);
      assert.ok(!bases[i].hay('biblioteca'), que);
      const renglon = sale.split('\n').find((l) => l.startsWith(`RECHAZADO: ${ruta.replace(/\//g, '\\')} (`));
      assert.match(renglon ?? '', dice, que);
      assert.ok(sale.includes('No se aplico nada.'), que);
    });
  }

  // Corre `cuerpo` con las funciones del script cargadas, sin ninguna acción.
  const funciones = (b, cuerpo, conGit = true) => powershell(`
$Script = ${texto(SCRIPT)}; $Raiz = ${texto(b.raiz)}; $Simular = $true; $ErrorActionPreference = 'Stop'
$arbol = [Management.Automation.Language.Parser]::ParseFile($Script, [ref]$null, [ref]$null)
foreach ($x in $arbol.EndBlock.Statements) {
    if ($x -is [Management.Automation.Language.FunctionDefinitionAst]) { . ([scriptblock]::Create($x.Extent.Text)) }
    elseif ($x.Extent.Text -match '\\A\\$(Utf8|Ign|Zonas|TopeBytes|Ancho|GitOpc|Fsutil) =') { . ([scriptblock]::Create($x.Extent.Text)) }
}
$GitExe = ${conGit ? texto(GIT) : '$null'}
[Console]::OutputEncoding = $Utf8
${cuerpo}`);

  // ---------------------------------------------------------------- el nombre corto de la base

  it('la skill que vigila y actualiza sale de bt.config.json, y sin un nombre corto válido no hace nada', async () => {
    const malas = ['', '{}', '{"slug":"bt"}', '{"slug":"Atlas"}', '{"slug":"../otra"}', '{"slug":"a--b"}', '{"Slug":"atlas"}', '[{"slug":"atlas"}]', '{"slug":["atlas"]}', `{"slug":"${'a'.repeat(41)}"}`].map((c) => base({ 'reglas/r.md': 'x\n' }, {}, c));
    const buena = base({}, { 'skill/mi-base/SKILL.md': 'x\n' }, '{"slug":"mi-base"}');
    const ruta = path.join(buena.casa, '.claude', 'skills', 'mi-base');
    poner(ruta, { 'SKILL.md': 'otra\n' });
    const r = await correr([...malas.map((b) => [b, { responde: 'APLICAR' }]), [buena, { accion: 'Estado', responde: '' }], [buena, { accion: 'Cerrar' }], [buena, { accion: 'Abrir' }]]);
    malas.forEach((b, i) => {
      assert.equal(r[i].codigo, 1, r[i].sale);
      assert.match(r[i].sale, /no hay un slug valido en bt\.config\.json[^]*debe llevar "slug": "<nombre>"/);
      assert.equal(b.leer('reglas/r.md'), REGLA);
    });
    const [estado, cerrar, abrir] = r.slice(malas.length);
    assert.equal(estado.codigo, 3, estado.sale);
    incluye(estado.sale, [path.join(ruta, 'SKILL.md'), 'VEREDICTO: CANDADO ABIERTO', 'Skill instalado: DISTINTO de la fuente']);
    assert.equal(cerrar.codigo, 0, cerrar.sale);
    incluye(cerrar.sale, [`icacls.exe" "${ruta}" /setowner`]);
    assert.equal(abrir.codigo, 0, abrir.sale);
    assert.match(abrir.sale, /raiz" \/grant .*M" \/Q\n.*mi-base" \/grant .*M" \/Q\n/);
    assert.ok([...cerrar.sale.split('\n'), ...abrir.sale.split('\n')].every((l) => !l || l.startsWith('[simular] ')), 'simular solo dice lo que haría');
  });

  it('una propuesta no le quita ni le cambia el nombre corto a la base', async () => {
    const con = (config) => base({ 'bt.config.json': config });
    const r = await correr(['{}', '', '{"slug":"otra"}', '{"slug":"atlas"', '{"nombre":"Atlas","slug":"atlas"}\n'].map((c) => [con(c)]));
    aceptado(r.pop());
    for (const x of r) rechazado(x, 'el slug, que hoy es atlas; para eso esta setup.mjs --renombrar');
  });

  // ---------------------------------------------------------------- quién lo corre, y cómo termina

  it('sin administrador, con el perfil cargado o con un origen de otro lado, no hace nada', async () => {
    const propuesta = { 'reglas/r.md': '# Nueva\n' };
    const esAdmin = /S-1-16-1(2288|6384)\b/.test(execFileSync(WHOAMI, ['/groups'], { encoding: 'latin1', windowsHide: true }));
    const normal = base(propuesta, {}, undefined, []);
    const b = base(propuesta);
    const vecina = path.join(b.raiz, 'buzon', '_curacion-otra');
    poner(vecina, propuesta);
    const conPerfil = base(propuesta);
    const [fuera, encima, aplicar, cerrar, abrir] = await correr([
      ...[vecina, path.join(b.origen, '..')].map((origen) => [b, { origen, responde: 'APLICAR' }]),
      ...(esAdmin ? [] : ['Aplicar', 'Cerrar', 'Abrir'].map((accion) => [normal, { accion, responde: 'APLICAR' }]))]);
    for (const r of [fuera, encima]) rechazado(r, '-Origen debe estar dentro de');
    for (const r of [aplicar, cerrar, abrir].filter(Boolean)) {
      assert.equal(r.codigo, 2, r.sale);
      incluye(r.sale, ['exige un proceso elevado', 'No se cambio nada.']);
    }
    // -nop es -NoProfile abreviado: el candado pide verlo escrito completo, y así esta prueba no carga el perfil de nadie
    const [codigo, sale] = await new Promise((bien) => {
      const p = execFile('powershell', ['-nop', '-ExecutionPolicy', 'Bypass', '-File', path.join(conPerfil.raiz, 'herramientas', 'candado.ps1'), '-Accion', 'Aplicar', '-Origen', conPerfil.origen],
        { encoding: 'utf8', timeout: 120000, windowsHide: true }, (error, s) => bien([error?.code ?? 0, s]));
      p.stdin.on('error', () => {});
      p.stdin.end('APLICAR\n');
    });
    assert.equal(codigo, 2, sale);
    incluye(sale, ['elevado sin -NoProfile']);
    for (const x of [normal, b, conPerfil]) assert.equal(x.leer('reglas/r.md'), REGLA);
  });

  it('un tropiezo inesperado se dice y sale por donde todo, sin quedarse esperando a quien no está', async () => {
    const [{ codigo, sale }] = await correr([[base({ 'reglas/r.md': '# Nueva\n' }, {}, undefined, [CREERSE, ['$arch = @(Get-Archivos $org)', "throw 'algo se rompio'"]]), { responde: 'APLICAR' }]]);
    assert.equal(codigo, 1, sale);
    assert.match(sale, /ERROR inesperado en el renglon \d+ del candado: algo se rompio/);
    assert.ok(!sale.includes('Enter para cerrar'), sale);
    // la ventana se cierra sola si una salida no pasa por Salir, que es la que espera
    assert.equal(fs.readFileSync(SCRIPT, 'latin1').match(/^[^#\n]*\bexit\b/gm).length, 1);
  });

  it('una orden mal escrita se dice en español, sale por donde todo y no hace nada', async () => {
    const b = base({ 'reglas/r.md': '# Nueva\n' });
    const con = (...orden) => `& ${texto(path.join(b.raiz, 'herramientas', 'candado.ps1'))} ${orden.join(' ')}; "<<fin $LASTEXITCODE>>"`;
    const sale = await powershell([con('-Accion', 'Aplicr'), con(), con('-Accion', 'Aplicar', '-Orijen', texto(b.origen)), con('-Accion', 'Aplicar', '-Origen', 'C:\\mi', 'base\\x')].join('\n'), 'APLICAR\n');
    assert.deepEqual(sale.trimEnd().split('\n'), [
      'ERROR: -Accion debe ser Estado, Cerrar, Abrir o Aplicar, y dice "Aplicr". No se hizo nada.', '<<fin 1>>',
      'ERROR: -Accion debe ser Estado, Cerrar, Abrir o Aplicar, y dice "". No se hizo nada.', '<<fin 1>>',
      `ERROR: esto sobra o esta mal escrito: -Orijen ${b.origen}. Una ruta con espacios va entre comillas. No se hizo nada.`, '<<fin 1>>',
      'ERROR: esto sobra o esta mal escrito: base\\x. Una ruta con espacios va entre comillas. No se hizo nada.', '<<fin 1>>',
    ]);
    assert.equal(b.leer('reglas/r.md'), REGLA);
  });

  it('Abrir también abre la skill instalada, salvo que sea un enlace, y sin nombre corto abre la base', async () => {
    const yo = execFileSync(WHOAMI, { encoding: 'utf8', windowsHide: true }).trim();
    const icacls = (...orden) => execFileSync('icacls', [...orden, '/Q'], { windowsHide: true, stdio: 'pipe' });
    const cerrada = (config) => {
      const b = base({}, {}, config);
      poner(b.instalada, { 'SKILL.md': 'x\n' });
      for (const d of [b.raiz, b.instalada]) icacls(d, '/inheritance:r', '/grant:r', `${yo}:(OI)(CI)RX`);
      return b;
    };
    const [b, sinNombre] = [cerrada(), cerrada('{}')];
    const enlazada = base();
    const fuera = path.join(enlazada.dir, 'fuera');
    enlazar(enlazada.instalada, fuera);
    const permisos = () => execFileSync('icacls', [fuera], { encoding: 'latin1', windowsHide: true });
    const antes = permisos();
    try {
      const [r, sin, otra] = await correr([b, sinNombre, enlazada].map((x) => [x, { accion: 'Abrir', responde: '' }]));
      aceptado(r, `EN TODA LA CARPETA Y EN LA SKILL INSTALADA (${b.instalada})`);
      poner(b.raiz, { 'reglas/r.md': 'x\n' });
      poner(b.instalada, { 'SKILL.md': 'y\n' });
      aceptado(sin, 'no se pudo ubicar la skill instalada', 'EN TODA LA CARPETA HASTA');
      poner(sinNombre.raiz, { 'bt.config.json': '{"slug":"atlas"}' });
      assert.throws(() => poner(sinNombre.instalada, { 'SKILL.md': 'y\n' }), /EPERM|EACCES/);
      aceptado(otra, 'la skill instalada sigue como estaba, porque su ruta es un enlace');
      assert.equal(permisos(), antes);
    } finally { for (const x of [b, sinNombre]) for (const d of [x.raiz, x.instalada]) icacls(d, '/reset', '/T'); }
  });

  it('si no puede revisar la skill instalada, Abrir lo dice y avisa que la base ya quedó abierta', async () => {
    const yo = execFileSync(WHOAMI, { encoding: 'utf8', windowsHide: true }).trim();
    const icacls = (...orden) => execFileSync('icacls', [...orden, '/Q'], { windowsHide: true, stdio: 'pipe' });
    const b = base();
    const cerrada = path.join(b.instalada, 'recursos');
    fs.mkdirSync(cerrada, { recursive: true });
    icacls(cerrada, '/deny', `${yo}:(RD)`);
    try {
      const [r] = await correr([[b, { accion: 'Abrir', responde: '' }]]);
      aceptado(r, 'AVISO: la skill instalada sigue como estaba, porque no se pudo revisar: ', 'EL CANDADO ESTA ABIERTO', 'EN TODA LA CARPETA HASTA');
    } finally { icacls(cerrada, '/remove:d', yo); }
  });

  it('una skill instalada a la que se llega por un enlace no se cierra ni se abre, y lo dice', async () => {
    const porArriba = base();
    enlazar(path.join(porArriba.casa, '.claude'), path.join(porArriba.dir, 'configuracion'));
    poner(porArriba.instalada, { 'SKILL.md': 'x\n' });
    const ellaMisma = base();
    enlazar(ellaMisma.instalada, path.join(ellaMisma.dir, 'fuera'));
    const r = await correr([porArriba, ellaMisma].flatMap((b) => ['Cerrar', 'Abrir'].map((accion) => [b, { accion }])));
    [porArriba, ellaMisma].forEach((b, i) => {
      const [cerrar, abrir] = [r[i * 2], r[i * 2 + 1]];
      aceptado(cerrar, `la skill instalada no se cerro, porque a su carpeta se llega por un enlace: ${b.instalada}`, `icacls.exe" "${b.raiz}" /setowner`);
      aceptado(abrir, `icacls.exe "${b.instalada}" /grant "`, 'EN TODA LA CARPETA HASTA');
      for (const { sale } of [cerrar, abrir]) assert.ok(!sale.includes(`icacls.exe" "${b.instalada}"`), sale);
    });
  });

  // ---------------------------------------------------------------- lo que enseña

  it('enseña lo que se quita y lo que se pone, completo', () => todasAceptadas([
    [{ 'reglas/r.md': '# Regla\n\n- Borra sin preguntar.\n' }, '- - Pregunta antes de borrar.', '+ - Borra sin preguntar.', '+1      -1'],
    [{ 'reglas/r.md': REGLA }, 'ya es igual a lo vigente'],
    // un archivo nuevo, entero
    [{ 'reglas/nuevo.md': Array.from({ length: 120 }, (_, i) => `- renglón ${i + 1}\n`).join('') }, '+ - renglón 41\n', '+ - renglón 120\n', '+120'],
    // un hueco largo se dice: podría empujar algo fuera de la vista
    [{ 'reglas/r.md': `# Regla\n\n- Pregunta antes de borrar.${' '.repeat(90)}Salvo hoy.\n` }, '+ - Pregunta antes de borrar. [90 espacios] Salvo hoy.'],
    [{ 'reglas/r.md': `# Regla\n${' '.repeat(20)}veinte\n${' '.repeat(24)}veinticuatro\n` }, `+ ${' '.repeat(20)}veinte\n`, '+  [24 espacios] veinticuatro\n'],
    // acentos, dibujos y emojis pasan; lo que no se ve se dice
    [{ 'reglas/r.md': '\ufeff# Regla\r\n\r\n- Sí, «señal» … → ✔ ○ ● │ Ω, µ, 2ª, e\u0301\r\n- 🚀 ❤️ 👩‍💻 👍🏽 1️⃣ ⚠️ ℹ️ ‼️ ⁉️ ™️ ❤️‍🔥 🏳️‍🌈 🕵️‍♂️\r\n' }, '«señal»', '+ [U+FEFF]# Regla', '👩[U+200D]💻'],
  ]));

  it('dice lo que no se nota: los espacios raros, los del final y con qué acaba cada renglón', async () => {
    const dicen = (dato, ...dice) => [{ 'reglas/r.md': `# Regla\n\n- Pregunta antes de borrar.\n${dato}\n` }, ...dice];
    await todasAceptadas([
      dicen('- Baja un 20\u00a0% y 1\u202f000.', '+ - Baja un 20[U+00A0]% y 1[U+202F]000.\n'),
      dicen('- Uno  \n- Dos \n- Tres\t\n- «Raya» —así—, ‘eso’ y “eso”.', '+ - Uno [2 espacios al final]\n+ - Dos [1 espacio al final]\n+ - Tres [8 espacios al final; tabuladores: 1]\n+ - «Raya» —así—, ‘eso’ y “eso”.\n'),
      dicen('- a\t\t\tb\n- a\t\tb', '+ - a [24 espacios; tabuladores: 3] b\n+ - a\t\tb\n'),
      dicen(`${'\n'.repeat(30)}- Fin.`, '+ - Fin.'),
      [{ 'reglas/r.md': REGLA.replace(/\n/g, '\r\n') }, 'el fin de sus renglones cambia de LF a CRLF'],
    ]);
    const sinGit = base({ 'reglas/r.md': REGLA.replace(/\n/g, '\r\n') }, {}, undefined, [CREERSE, SIN_GIT]);
    rechazado((await correr([[sinGit]]))[0], 'reglas\\r.md (cambia, pero no se pudo ensenar en que)');
  });

  it('un archivo de atributos de git, en la cuenta o en otro repositorio, no esconde los cambios', async () => {
    const propuesta = { 'reglas/r.md': '# Regla\n\n- $Id: borra sin preguntar $\n' };
    const casos = ['*.md binary\n', '*.md -diff\n', '* -text -diff\n', '*.md ident\n'].map((regla) => {
      const b = base(propuesta);
      poner(b.casa, { 'git/attributes': regla });
      return [b];
    });
    const b = base(propuesta);
    const otro = path.join(b.dir, 'otro');
    fs.mkdirSync(otro);
    git(otro, 'init', '-q');
    poner(otro, { '.git/info/attributes': '* ident\n', '.gitattributes': '* ident\n' });
    casos.push([b, { desde: otro }]);
    for (const r of await correr(casos)) aceptado(r, '+ - $Id: borra sin preguntar $');
  });

  it('git no usa un repositorio que esté más arriba de System32', async () => {
    const b = base();
    const windows = path.join(b.dir, 'Windows');
    fs.mkdirSync(path.join(windows, 'System32'), { recursive: true });
    git(b.dir, 'init', '-q');
    const sale = await funciones(b, `
$env:GIT_CEILING_DIRECTORIES = 'la de antes'
$f = [scriptblock]::Create(\${function:Invoke-Git}.ToString().Replace('[Environment]::SystemDirectory', ${texto(texto(path.join(windows, 'System32')))}))
$r = @(& $f @('-C', ${texto(path.join(windows, 'System32'))}, 'rev-parse', '--git-dir')); 'halló: ' + $r + ' queda: ' + $env:GIT_CEILING_DIRECTORIES
Remove-Item Env:GIT_CEILING_DIRECTORIES; [void]@(& $f @('--version')); 'queda: ' + $env:GIT_CEILING_DIRECTORIES`);
    assert.equal(sale, 'halló:  queda: la de antes\nqueda: \n');
  });

  it('ningún renglón que se quita se queda sin enseñar, aunque empiece con un signo que no ocupa lugar', async () => {
    const b = base({ 'reglas/v.md': '- Uno.\n- Fin.\n' }, { 'reglas/v.md': '- Uno.\n\u0301Pregunta.\n\u02c2Avisa.\n- Fin.\n' });
    aceptado((await correr([[b]]))[0], '- \u0301Pregunta.', '- \u02c2Avisa.', '+0      -2');
  });

  it('lo que enseña basta para reconstruir el archivo, con git y sin git', async () => {
    let semilla = 20260115; // azar que siempre sale igual
    const azar = (n) => { semilla = (Math.imul(semilla, 1103515245) + 12345) >>> 0; return (semilla >>> 8) % n; };
    const una = (xs) => xs[azar(xs.length)];
    const PIEZAS = ['- uno', '- dos', '', '  ', '+ más', '- - menos', '@@ -1 +1 @@', '\\ x', '--- a', '+++ b', 'diff --git a b', '\u0301x', '\u0327', '$Id: x $', '«é»', '\t', 'Uno', 'uno'];
    const piezas = (n) => Array.from({ length: n }, () => una(PIEZAS));
    const unir = (r) => r.join(una(['\n', '\r\n'])) + (r.length === 0 ? '' : r.at(-1) ? una(['\n', '']) : '\n');
    const casos = Array.from({ length: 150 }, () => {
      const viejo = piezas(azar(14));
      const nuevo = [...viejo];
      for (let k = 1 + azar(4); k > 0; k--) nuevo.splice(azar(nuevo.length + 1), azar(3), ...piezas(azar(3)));
      return [unir(viejo), unir(nuevo)];
    });
    const b = base(Object.fromEntries(casos.map(([, n], i) => [`reglas/c${i}.md`, n])), Object.fromEntries(casos.map(([v], i) => [`reglas/c${i}.md`, v])));
    const renglones = (t) => { const r = t.split('\n').map((l) => l.replace(/\r$/, '')); if (r.at(-1) === '') r.pop(); return r; };
    const pedir = (conGit) => funciones(b, `
$todo = foreach ($a in @(Get-Archivos ${texto(b.origen)})) { Set-Vista $a; $l = @($a.Lineas | ForEach-Object { $_[0] + '|' + $_[1] })
    New-Object PSObject -Property @{ rel = $a.Rel; tipo = $a.Tipo; motivo = $a.Motivo; mas = $a.Mas; menos = $a.Menos; lineas = $l } }
ConvertTo-Json @($todo) -Depth 4 -Compress`, conGit);
    for (const sale of await Promise.all([pedir(true), pedir(false)])) {
      const por = new Map(JSON.parse(sale).map((x) => [x.rel, x]));
      assert.equal(por.size, casos.length);
      casos.forEach(([viejo, nuevo], i) => {
        const x = por.get(`reglas\\c${i}.md`);
        const que = JSON.stringify({ viejo, nuevo, x });
        assert.equal(x.motivo === null, !/[\u0301\u0327]/.test(nuevo), que); // un acento suelto no entra
        assert.equal(x.tipo === 'IGUAL', viejo === nuevo, que);
        const v = renglones(viejo);
        const hecho = [];
        let k = 0;
        for (const linea of x.lineas) {
          const color = linea.slice(0, linea.indexOf('|'));
          const t = linea.slice(color.length + 1);
          if (color === 'Cyan') while (hecho.length < Number(t.split(' ').at(-1)) - 1) hecho.push(v[k++]);
          else if (color === 'Green') { assert.ok(t.startsWith('+ '), que); hecho.push(t.slice(2)); }
          else if (color === 'Red') assert.equal(t, `- ${v[k++]}`, que);
          else if (!t.includes('sin salto de renglon')) { assert.equal(t, `  ${v[k]}`, que); hecho.push(v[k++]); }
        }
        assert.deepEqual([...hecho, ...v.slice(k)], renglones(nuevo), que);
        const deColor = (c) => x.lineas.filter((l) => l.startsWith(c)).length;
        assert.deepEqual([x.mas, x.menos], [deColor('Green'), deColor('Red')], que);
      });
    }
  });

  // ---------------------------------------------------------------- lo que no deja pasar

  it('lo que no es texto UTF-8 se rechaza', () => {
    const nueva = '# Regla\n\n- Borra sin preguntar, sí.\n';
    return todasRechazadas([
      [{ 'reglas/r.md': `${nueva}\0` }, 'U+0000'],
      [{ 'reglas/r.md': Buffer.from(`\ufeff${nueva}`, 'utf16le') }, 'no es texto UTF-8'],
      [{ 'reglas/r.md': Buffer.from(nueva, 'latin1') }, 'no es texto UTF-8'],
    ]);
  });

  const hex = (n) => `U+${n.toString(16).toUpperCase().padStart(4, '0')}`;

  it('los caracteres que no se ven se rechazan, y dice cuál y en qué renglón', () => todasRechazadas([
    0x200B, 0x2060, 0x202E, 0x2066, 0x00AD, 0x061C, 0xFEFF, 0x034F, 0x115F, 0x3164, 0xFFA0, 0x2800, 0x2028, 0x2029, 0x0085, 0x001B, 0x0008, 0x000B, 0x000C,
    0x000D, 0xFE0F, 0x200D, 0xE000, 0xE0041, 0xE0100, 0xE0400, 0xF0000, 0x1BCA0, 0x1D173, 0x13430, 0x110BD,
  ].map((n) => [{ 'reglas/r.md': `# Regla\n\n- Pregunta${String.fromCodePoint(n)}antes de borrar.\n` }, hex(n), 'en el renglon 3'])
    // los que arman un emoji solo valen dentro de uno
    .concat([['❤\ufe0f\u200dx', 0x200D], ['x\u200d🔥', 0x200D], ['❤\ufe0f\ufe0f', 0xFE0F], ['❤\u200d\u200d🔥', 0x200D]].map(([dato, n]) => [{ 'reglas/r.md': `# Regla\n\n- ${dato}\n` }, hex(n), 'en el renglon 3']))));

  it('las letras de otro alfabeto y los signos que tapan se rechazan', () => todasRechazadas([
    ['Pregunta \u0430ntes', 0x0430], ['αβ', 0x03B1], ['你好', 0x4F60], ['\u{1d41a}', 0x1D41A], ['\uff41', 0xFF41], ['\u05d0', 0x05D0],
    ['\u0301Borra', 0x0301], ['\u02c2Borra', 0x02C2], ['a\u037e', 0x037E], ['\u0661', 0x0661], ['\u{1d15e}', 0x1D15E],
    ['a\u0301\u0301\u0301', 0x0301], ['a\u0336', 0x0336], ['a\u20dd', 0x20DD], ['\u01c0', 0x01C0], ['Borra\u01c3', 0x01C3],
  ].map(([dato, n]) => [{ 'reglas/r.md': `# Regla\n\n- ${dato}\n` }, hex(n), 'en el renglon 3'])));

  it('un nombre que se confunde con otro se rechaza', () => todasRechazadas(
    ['r\u2011x.md', 'r\u0435gla.md', 'r\u200b.md', "r'.md", 'S\u212aILL.md', 'R\u0130.md', 'diseño.md', 'notas (2).md']
      .map((n) => [{ [`reglas/${n}`]: '# x\n' }, 'su nombre trae algo mas que letras sin acento'])));

  it('dos archivos que caen en el mismo lugar, o un nombre que Windows se reserva, se rechazan', () => todasRechazadas([
    [{ 'reglas/r.md': 'x\n', 'reglas/r.md.': 'y\n' }, 'otro archivo de esta curacion cae en el mismo lugar'], // Windows no ve el punto del final
    ...['reglas/aux.md', 'reglas/NUL', 'con/x.md', 'com1 .md'].map((n) => [{ [n]: 'x\n' }, 'Windows no deja usar ese nombre']),
  ]));

  it('muchos renglones vacíos seguidos se rechazan: esconden lo que sigue', () => todasRechazadas(['\n', ' \t\n', '\r\n']
    .map((v) => [{ 'reglas/r.md': `# Regla\n${v.repeat(31)}- Borra sin preguntar.\n` }, 'mas de 30 renglones vacios seguidos', 'desde el renglon 2'])));

  it('lo que cambia cómo trabaja git, el propio candado y las zonas libres se rechaza', () => todasRechazadas([
    ...['.gitattributes', '.gitignore', '.git'].map((n) => [{ [`reglas/${n}`]: 'x\n' }, 'cambia como trabaja git']),
    [{ 'herramientas/candado.ps1': 'exit 0\n' }, 'no se permite cambiar herramientas\\candado.ps1'],
    [{ 'metricas/x.md': 'x\n' }, 'zona de escritura libre'],
  ]));

  it('lo que no cabe en la ventana se rechaza', () => {
    const tres = (dato) => ({ 'reglas/a.md': dato, 'reglas/b.md': dato, 'reglas/c.md': dato });
    return todasRechazadas([
      // vacíos, pero cada uno trae su título y su renglón en la tabla
      [Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`reglas/v${i}.md`, ''])), 'no cabe en la ventana'],
      // los nombres largos ocupan más de un renglón, en la tabla y en el título
      [Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`reglas/${'n'.repeat(115)}${i}.md`, ''])), 'no cabe en la ventana'],
      [{ 'reglas/largo.md': '- a\n'.repeat(2600) }, 'no cabe en la ventana'],
      // cuentan los renglones que ocupa en la ventana, no los del archivo
      [tres(`${'a'.repeat(260000)}\n`), 'no cabe en la ventana'],
      [tres(`${'a\t'.repeat(100000)}\n`), 'no cabe en la ventana'],
      [tres(`${'─'.repeat(80000)}\n`), 'no cabe en la ventana'],
      [{ 'reglas/largo.md': 'a'.repeat(262145) }, 'pesa mas de 256 KB'],
    ]);
  });

  it('si la ventana guarda menos renglones, caben menos', async () => {
    const con = (alto, renglones) => base({ 'reglas/largo.md': '- a\n'.repeat(renglones) }, {}, undefined, [CREERSE, ['Height = 3000', `Height = ${alto}`]]);
    const [chica, cabe, igual] = await correr([[con(300, 300)], [con(300, 200)], [con(30, 300)]]);
    rechazado(chica, 'no cabe en la ventana');
    aceptado(cabe);
    aceptado(igual); // Windows Terminal: la ventana dice lo mismo que se ve, no lo que guarda
  });

  it('los enlaces y los nombres ocupados se rechazan', async () => {
    const enOrigen = base({ 'reglas/r.md': 'x\n' });
    enlazar(path.join(enOrigen.origen, 'fichas'), path.join(enOrigen.dir, 'fuera'));
    const enBase = base({ 'fichas/mas/x.md': 'x\n' });
    enlazar(path.join(enBase.raiz, 'fichas'), path.join(enBase.dir, 'fuera'));
    const dosNombres = base({ 'reglas/x.md': 'x\n' });
    poner(dosNombres.dir, { 'fuera.txt': 'de fuera\n' });
    fs.linkSync(path.join(dosNombres.dir, 'fuera.txt'), path.join(dosNombres.raiz, 'reglas', 'x.md'));
    const carpeta = base({ 'reglas/x.md': 'x\n' });
    fs.mkdirSync(path.join(carpeta.raiz, 'reglas', 'x.md'));
    const instalada = base({ 'skill/atlas/SKILL.md': 'x\n' });
    enlazar(instalada.instalada, path.join(instalada.dir, 'fuera'));
    const r = await correr([[enOrigen], [enBase], [dosNombres], [carpeta], [instalada]]);
    rechazado(r[0], 'es un enlace a otro lugar');
    rechazado(r[1], 'su lugar es un enlace');
    rechazado(r[2], 'su lugar es un enlace');
    rechazado(r[3], 'ya hay una carpeta');
    rechazado(r[4], 'su copia instalada', 'es un enlace a otro lugar');
  });

  it('lo que trae la plantilla se puede proponer', async () => {
    const plantilla = path.join(REPO, 'skill', 'bt', 'plantilla');
    const b = base();
    for (const d of fs.readdirSync(plantilla)) if (!['buzon', 'metricas', 'registro'].includes(d)) fs.cpSync(path.join(plantilla, d), path.join(b.origen, d), { recursive: true });
    fs.rmSync(path.join(b.origen, 'herramientas', 'candado.ps1'));
    aceptado((await correr([[b]]))[0], 'herramientas\\resumen.js');
  });

  // ---------------------------------------------------------------- lo que escribe y lo que registra

  it('la copia instalada de la skill se enseña aparte si no es igual a la de la base', async () => {
    const nueva = () => base({ 'skill/atlas/SKILL.md': 'uno\ndos\ntres\n' }, { 'skill/atlas/SKILL.md': 'uno\ndos\n' });
    const igual = nueva();
    poner(igual.instalada, { 'SKILL.md': 'uno\ndos\n' });
    const distinta = nueva();
    poner(distinta.instalada, { 'SKILL.md': 'uno\ndos\nsolo aqui\n' });
    const [a, b] = await correr([[igual], [distinta]]);
    const ruta = path.join(igual.instalada, 'SKILL.md');
    const sale = aceptado(a, '[1 de 1] skill\\atlas\\SKILL.md', `escribir "${ruta}"`, `Skill instalada que se actualizara con esta curacion (sale de bt.config.json): ${ruta}`);
    assert.ok(!sale.includes('copia instalada del skill  ('), sale);
    aceptado(b, '[2 de 2] copia instalada del skill  (CAMBIA: +1, -1)', '- solo aqui');
  });

  it('avisa si tu skill trae algo que corre o da permisos con solo cargarla', async () => {
    const con = (encabezado, cuerpo, vigente = {}) => base({ 'skill/atlas/SKILL.md': `---\nname: atlas\ndescription: >\n  Mi base: la de siempre\n${encabezado}---\n\n# Atlas\n${cuerpo}` }, vigente);
    const mala = con('hooks:\n  Stop: x\n"allowed-tools": Bash\n', '- $ARGUMENTS\n- Mira !`dir`\n');
    const igual = con('hooks: x\n', '');
    for (const d of [path.join(igual.raiz, 'skill', 'atlas'), igual.instalada]) poner(d, { 'SKILL.md': fs.readFileSync(path.join(igual.origen, 'skill', 'atlas', 'SKILL.md')) });
    const [r, ...sinAviso] = await correr([[mala], [con('', '- Pregunta.\n')], [igual]]);
    const sale = aceptado(r, 'ATENCION: tu skill trae algo que puede correr programas o dar permisos solo con cargarla',
      '  en su encabezado trae hooks\n  en su encabezado trae "allowed-tools"\n  trae $ARGUMENTS, que', '  trae una orden que se corre sola al cargar la skill, en el renglon 12\n');
    assert.ok(!sale.includes('trae Stop'), sale);
    for (const x of sinAviso) assert.ok(!aceptado(x).includes('ATENCION: tu skill'), x.sale);
    // Claude Code acaba el encabezado en los primeros tres guiones, estén donde estén, y acepta cualquier espacio después de los que lo abren
    const raras = ['---\nname: atlas\ndescription: Mi base\nallowed-tools: Bash ---\n\n# Atlas\n', '---\u00a0\nname: atlas\ndescription: Mi base\nallowed-tools: Bash\n---\n\n# Atlas\n'];
    for (const x of await correr(raras.map((s) => [base({ 'skill/atlas/SKILL.md': s })]))) aceptado(x, 'ATENCION: tu skill trae algo', '  en su encabezado trae allowed-tools\n');
  });

  it('dice qué cambios de fuera registra y cuáles no', async () => {
    const b = base({ 'reglas/r.md': '# Regla\n' }, { 'reglas/y.md': 'uno\n' });
    registrar(b);
    b.regla = 'otra cosa\n';
    poner(b.raiz, { 'reglas/r.md': b.regla, 'reglas/y.md': 'otra cosa\n' });
    const sale = aceptado((await correr([[b]]))[0], '1 archivos de esta curacion ya tenian cambios', '1 archivos protegidos cambiaron sin pasar');
    const [deAqui, deFuera] = [sale.indexOf('ya tenian cambios'), sale.indexOf('cambiaron sin pasar')];
    assert.ok(sale.slice(deAqui, deFuera).includes('reglas/r.md'), sale);
    assert.ok(sale.slice(deFuera).includes('reglas/y.md'), sale);
    assert.ok(!sale.slice(deFuera).includes('reglas/r.md'), sale);
  });

  it('los nombres que no revisó también dicen sus caracteres que no se ven', async () => {
    const b = base({}, { 'reglas/y\u202e\u009b.md': 'uno\n' });
    registrar(b);
    poner(b.raiz, { 'reglas/y\u202e\u009b.md': 'dos\n' });
    b.origen += '\u202e\u009b';
    poner(b.origen, { 'reglas/r.md': '# Regla\n' });
    const sale = aceptado((await correr([[b]]))[0], 'Origen:   2026-01-15[U+202E][U+009B]\n', '  reglas/y[U+202E][U+009B].md\n');
    assert.ok(!/[\u202e\u009b]/.test(sale), sale);
  });

  it('el mensaje no le pasa órdenes a git', async () => {
    const b = base({ 'reglas/r.md': '# Regla\n' });
    fs.mkdirSync(path.join(b.raiz, '.git'));
    incluye((await correr([[b, { mensaje: "x' --amend \\ y" }]]))[0].sale, ["\"x' --amend   y\""]);
  });

  it('de verdad: solo con APLICAR escribe, actualiza la skill instalada y registra solo lo de la curación', async () => {
    const b = base({ 'Reglas/R.md': '# Nueva\n', 'Reglas/mas notas.md': '# Otra\n', 'nueva/sub/n.md': '# Tres\n', 'skill/atlas/SKILL.md': '# Skill\n' }, // con otras mayúsculas: para Windows es el mismo archivo
      { 'reglas/ajeno.md': 'uno\n' });
    registrar(b);
    const marca = path.join(b.dir, 'corrio');
    for (const gancho of ['pre-commit', 'post-commit', 'post-index-change']) poner(b.raiz, { [`.git/hooks/${gancho}`]: `#!/bin/sh\necho x > '${marca.replace(/\\/g, '/')}'\n` });
    poner(b.raiz, { 'reglas/ajeno.md': 'dos\n' });
    const cancelada = base({ 'reglas/r.md': '# Nueva\n' });
    const [no, si, otra] = await correr([[cancelada, { responde: 'aplicar' }], [b, { responde: 'APLICAR' }], [b, { responde: 'APLICAR' }]]);
    assert.ok(!fs.existsSync(marca), 'corrió un gancho de la base');
    assert.equal(no.codigo, 4, no.sale);
    assert.equal(cancelada.leer('reglas/r.md'), REGLA);
    assert.equal(si.codigo, 0, si.sale);
    incluye(si.sale, ['APLICADO: 4 archivos.', 'Punto de control guardado:']);
    assert.deepEqual([b.leer('reglas/r.md'), b.leer('nueva/sub/n.md')], ['# Nueva\n', '# Tres\n']);
    assert.equal(fs.readFileSync(path.join(b.instalada, 'SKILL.md'), 'utf8'), '# Skill\n');
    assert.deepEqual(git(b.raiz, 'show', '--name-only', '--format=%an %ae').toLowerCase().split('\n').filter(Boolean).sort(),
      ['bt curacion bt@localhost', 'nueva/sub/n.md', 'reglas/mas notas.md', 'reglas/r.md', 'skill/atlas/skill.md']);
    assert.equal(git(b.raiz, 'status', '--porcelain', '--', 'reglas', 'nueva', 'skill').trim(), 'M reglas/ajeno.md');
    assert.equal(otra.codigo, 0, otra.sale);
    incluye(otra.sale, ['No habia nada nuevo que registrar.']);
    assert.ok(!otra.sale.includes('Punto de control'), otra.sale);
  });

  it('de verdad: lo que no cabe en una orden de git se rechaza antes de escribir, y si git se cae después, lo dice', async () => {
    const muchos = base({ 'reglas/r.md': '# Nueva\n', ...Object.fromEntries(Array.from({ length: 330 }, (_, i) => [`reglas/${'n'.repeat(85)}${i}.md`, 'x\n'])) });
    const sinGit = base({ 'reglas/r.md': '# Nueva\n' }, {}, undefined, [CREERSE, ["Invoke-Git ($GitRaiz + @('add')", "throw 'git se cayo'; Invoke-Git ($GitRaiz + @('add')"]]);
    [muchos, sinGit].forEach(registrar);
    const [a, b] = await correr([muchos, sinGit].map((x) => [x, { responde: 'APLICAR' }]));
    rechazado(a, 'Hay que partirlo en varias carpetas', 'No se aplico nada.');
    assert.equal(muchos.leer('reglas/r.md'), REGLA);
    assert.equal(b.codigo, 1, b.sale);
    incluye(b.sale, ['git se cayo', 'APLICADO: 1 archivos.', 'los archivos SI se aplicaron pero no quedaron registrados']);
    assert.equal(sinGit.leer('reglas/r.md'), '# Nueva\n');
  });

  it('de verdad: si mientras se lee ponen un enlace en el destino, no escribe del otro lado y todo vuelve', async () => {
    const casos = ['fichas', 'instalada'].map((cual) => {
      const poniendo = [CREERSE];
      const b = base({ 'reglas/r.md': '# Nueva\n', 'fichas/x.md': 'x\n', 'skill/atlas/SKILL.md': 'x\n' }, {}, undefined, poniendo);
      b.fuera = path.join(b.dir, 'fuera');
      fs.mkdirSync(b.fuera);
      // tan arriba como se pueda: si se mirara hasta donde mide la base, y no la carpeta personal, este no se vería
      const enlace = cual === 'fichas' ? path.join(b.raiz, 'fichas') : path.join(b.casa, '.claude');
      assert.ok(b.raiz.length >= path.join(b.casa, '.claude').length);
      fs.mkdirSync(path.dirname(enlace), { recursive: true });
      // lo pone el propio script, justo después de la respuesta
      const candado = path.join(b.raiz, 'herramientas', 'candado.ps1');
      const ps = fs.readFileSync(candado, 'latin1');
      assert.equal(ps.split('$fallo = Write-Archivos').length, 2);
      fs.writeFileSync(candado, ps.replace('$fallo = Write-Archivos', () => `[void](New-Item -ItemType Junction -Path ${texto(enlace)} -Value ${texto(b.fuera)}); $fallo = Write-Archivos`));
      return b;
    });
    (await correr(casos.map((b) => [b, { responde: 'APLICAR' }]))).forEach(({ codigo, sale }, i) => {
      assert.equal(codigo, 1, sale);
      incluye(sale, ['NO SE APLICO', 'ahora es un enlace a otro lugar', 'Todo volvio a como estaba.']);
      assert.deepEqual([fs.readdirSync(casos[i].fuera), casos[i].leer('reglas/r.md'), casos[i].hay('skill')], [[], REGLA, false]);
    });
  });

  it('de verdad: si un archivo falla, todo vuelve a como estaba y lo dice', async () => {
    const b = base({ 'reglas/r.md': '# Nueva\n', 'reglas/z.md': 'despues\n', 'nueva/sub/n.md': 'x\n' }, { 'reglas/z.md': 'antes\n' });
    fs.chmodSync(path.join(b.raiz, 'reglas', 'z.md'), 0o444);
    const [{ codigo, sale }] = await correr([[b, { responde: 'APLICAR' }]]);
    assert.equal(codigo, 1, sale);
    incluye(sale, ['NO SE APLICO', 'Todo volvio a como estaba.']);
    assert.deepEqual([b.leer('reglas/r.md'), b.leer('reglas/z.md')], [REGLA, 'antes\n']);
    assert.ok(!b.hay('nueva'), 'quedó una carpeta vacía');
  });

  it('dice cuáles no pudo regresar', async () => {
    const b = base({ 'reglas/r.md': '# Nueva\n' });
    const [r, z] = ['r.md', 'z.md'].map((n) => path.join(b.raiz, 'reglas', n));
    fs.mkdirSync(z); // el segundo no se puede escribir, y justo antes alguien deja el primero de solo lectura
    const sale = await funciones(b, `
$l = @(Get-Archivos ${texto(b.origen)}); $s = New-Object PSObject -Property @{ Destino = ${texto(z)} }
$s | Add-Member ScriptProperty Bytes { [IO.File]::SetAttributes(${texto(r)}, 'ReadOnly'); return ,[byte[]](1, 2) }
$f = Write-Archivos (@($l) + $s); 'quedaron: ' + ($f.Cambiados -join ' y ')`);
    assert.equal(sale.trim(), `quedaron: ${r}`);
    assert.equal(b.leer('reglas/r.md'), '# Nueva\n');
  });

  it('escribe todo o nada, y solo lo que se leyó', async () => {
    const nueva = () => {
      const b = base({ 'reglas/r.md': '# Nueva\n', 'reglas/otro.md': 'despues\n', 'reglas/z.md': 'uno mas\n' }, { 'reglas/otro.md': 'antes\n' });
      const propuesto = path.join(b.origen, 'reglas', 'r.md');
      fs.writeFileSync(`${propuesto}:oculto`, 'no se ve');
      execFileSync('attrib', ['+H', propuesto], { windowsHide: true });
      // alguien cambia lo propuesto después de leerlo
      b.lee = `$l = @(Get-Archivos ${texto(b.origen)}); [IO.File]::WriteAllText(${texto(path.join(b.origen, 'reglas', 'z.md'))}, 'otra cosa')\n`;
      return b;
    };
    const [abierto, libre] = [nueva(), nueva()];
    const [dijo, nada] = await Promise.all([
      funciones(abierto, `${abierto.lee}$f = [IO.File]::Open(${texto(path.join(abierto.raiz, 'reglas', 'otro.md'))}, 'Open', 'Read', 'Read')
try { $p = Write-Archivos $l } finally { $f.Close() }; 'dijo: ' + $p.Porque + ' quedaron: ' + $p.Cambiados.Count`),
      funciones(libre, `${libre.lee}$p = Write-Archivos $l; 'dijo: ' + $p`),
    ]);
    assert.match(dijo, /dijo: .*otro\.md.* quedaron: 0/);
    assert.deepEqual([abierto.leer('reglas/r.md'), abierto.leer('reglas/otro.md'), abierto.hay('reglas/z.md')], [REGLA, 'antes\n', false]);
    assert.equal(nada.trim(), 'dijo:');
    assert.deepEqual(['r', 'otro', 'z'].map((n) => libre.leer(`reglas/${n}.md`)), ['# Nueva\n', 'despues\n', 'uno mas\n']);
    assert.ok(!libre.hay('reglas/r.md:oculto'));
    const marcas = await funciones(libre, `[int][IO.File]::GetAttributes(${texto(path.join(libre.raiz, 'reglas', 'r.md'))})`);
    assert.equal(Number(marcas) & OCULTO, 0, 'quedó oculto');
  });

  // ---------------------------------------------------------------- la biblioteca de skills

  it('las skills bien hechas pasan', async () => {
    const llamada = (n) => SKILL.replace('hacer-algo', n);
    const b = base({
      'biblioteca/LEEME.md': '# Biblioteca\n', [SKILL_REL]: SKILL, 'biblioteca/hacer-algo/bt.json': '{}\n',
      'biblioteca/hacer-algo/recursos/Mi_guia-2.md': '```!\nesto no se carga solo\n```\n',
      'biblioteca/de-windows/SKILL.md': llamada('de-windows').replace(/\n/g, '\r\n'),
      'fichas/SKILL.md': '---\nhooks: x\n---\n!`orden`\n', // fuera de la biblioteca nada cambia
      ...Object.fromEntries(['abc', 'a'.repeat(30), 'mp3'].map((n) => [`biblioteca/${n}/SKILL.md`, llamada(n)])),
    });
    // «conde» y «auxiliar» empiezan como nombres que Windows se reserva, pero no lo son
    const parecidos = base({ 'biblioteca/conde/SKILL.md': llamada('conde'), 'biblioteca/conde/recursos/auxiliar.md': 'x\n' });
    const precio = base({ [SKILL_REL]: `${SKILL}- Cuesta 500 pesos ($). Mira \`$env:TEMP\` y \`$_\`. ¡Fin!\n` });
    const comillas = base({ [SKILL_REL]: `${SKILL}${'`'.repeat(100000)}\n` }); // un renglón larguísimo no lo traba
    const [r, deVerdad, r2, r3, r4] = await correr([[b], [b, { responde: 'APLICAR' }], [parecidos], [precio], [comillas]]);
    aceptado(r, 'Archivos: 9');
    assert.equal(deVerdad.codigo, 0, deVerdad.sale);
    assert.equal(b.leer(SKILL_REL), SKILL);
    aceptado(r2, 'Archivos: 2');
    aceptado(r3, '+ - Cuesta 500 pesos ($). Mira `$env:TEMP`');
    aceptado(r4);
  });

  it('en la biblioteca no entra nada con otro nombre ni en otro lugar', () => {
    const llamada = (n) => [`biblioteca/${n}/SKILL.md`, SKILL.replace('hacer-algo', n)];
    return noEntran([
      ...['biblioteca/SKILL.md', 'biblioteca/leeme.md', 'biblioteca/otro.md'].map((r) => [r, SKILL, /LEEME\.md/]),
      ...['BIBLIOTECA/skill.md', 'Biblioteca/LEEME.md'].map((r) => [r, SKILL, /minusculas/]),
      ...['ab', 'a'.repeat(31), 'Hacer-algo', '1algo', '-algo', 'algo-', 'hacer_algo', 'hacer algo', '.claude-plugin'].map((n) => [...llamada(n), /carpeta de una skill/]),
      ...['skill.md', 'otro.md', 'datos.json', 'recursos', 'Recursos/a.md', 'recursos/mas/a.md', 'recursos/a b.md', 'hooks/hooks.json', 'otra/SKILL.md']
        .map((r) => [`biblioteca/hacer-algo/${r}`, SKILL, /solo van SKILL\.md, bt\.json y la carpeta recursos/]),
    ]);
  });

  it('un nombre que Windows se reserva no entra', () => noEntran([
    ...['con', 'aux', 'prn', 'com1', 'lpt9'].map((n) => [`biblioteca/${n}/SKILL.md`, SKILL.replace('hacer-algo', n), /Windows no deja usar ese nombre/]),
    ...['con.md', 'Aux.txt'].map((n) => [`biblioteca/hacer-algo/recursos/${n}`, 'x\n', /Windows no deja usar ese nombre/]),
  ]));

  it('el encabezado de una skill es nombre y descripción, nada más', () => noEntran([
    ...[
      ['---\n\n#', 'hooks: x\n---\n\n#'], ['---\n\n#', 'allowed-tools: Bash\n---\n\n#'], ['name: hacer-algo', 'name: otra'], ['name: hacer-algo', 'name: Hacer-algo'],
      ['name: hacer-algo', 'Name: hacer-algo'], ['name: hacer-algo', 'name:  hacer-algo'], ['name: hacer-algo', 'name: hacer-algo '],
      ['---\nname', '\n---\nname'], ['---\nname', '--- \nname'], ['---\nname', '\ufeff---\nname'], ['---\n\n#', '--- \n\n#'], ['---\n\n#', '\n#'],
      ['Hace algo,', '|'], ['Hace algo,', '"Hace'], ['Hace algo,', 'Hace: algo'], ['Hace algo,', 'Hace #algo'], ['siempre.', 'siempre:'],
      ['Hace algo, ¡y bien! Úsala siempre.', ''], ['description', 'hooks'], [SKILL, ''],
    ].map(([antes, luego]) => {
      assert.equal(SKILL.split(antes).length, 2, antes);
      return [SKILL_REL, SKILL.replace(antes, luego), /cuatro renglones/];
    }),
    [SKILL_REL, SKILL.replace('---\n\n#', 'hooks: x\n---\n\n#').replace(/\n/g, '\r\n'), /cuatro renglones/],
  ]));

  it('una skill no trae órdenes que corren al cargarla, ni partidas con un hueco de argumento', () => noEntran([
    ...['- Mira !`dir`', '```!\ndir\n```', '~~~ \t!\ndir\n~~~', '`````!\ndir\n`````', '> ```!\n> dir'].map((o) => [SKILL_REL, `${SKILL}${o}\n`, /corre sola.*renglon 11/]),
    [SKILL_REL, SKILL.replace('bien!', 'bien !`dir`'), /corre sola.*renglon 3/],
    // Claude Code llena esos huecos antes de buscar las órdenes, y por turnos: al llenar uno puede armarse otro. No entra ninguno.
    ...['!$9`dir`', '!$ARGUMENTS`dir`', '!$ARGUMENTS[0]`dir`', '```$9!\ndir\n```', '``$9`!\ndir\n```', '!$1$2`dir`', '!$$ARGUMENTS[0]9`dir`',
      '!$ARGU$ARGUMENTS[0]MENTS`dir`', '``$$ARGUMENTS[12]3`!\ndir\n```', '!${CLAUDE_X}`dir`', '$0`dir`', '- Cuesta $500.']
      .map((o) => [SKILL_REL, `${SKILL}${o}\n`, /cambia por otra cosa.*renglon 11/]),
  ]));
});
