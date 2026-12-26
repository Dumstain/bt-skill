"""Herramienta del repaso del buzón de una base BT. Lee la base y nunca escribe en ella.

  python -X utf8 -I repaso.py texto    <repaso.json>                        comprueba el repaso, pone en cada entrada su `texto` y dice su clave
  python -X utf8 -I repaso.py preparar <repaso.json> <salida> id=huella …   deja en <salida> los archivos como quedan con lo que él aprobó
  python -X utf8 -I repaso.py ensayar  <repaso.json> <salida>               lo mismo con todo el repaso, solo para mirar cómo quedaría

`preparar` y `ensayar` aceptan --todo (enseña cada renglón que cambia) y --clave=1a2b3c4d (se detiene si el repaso no es ese).
La base es la que dice el bt.config.json de la skill de arranque; con --base <carpeta>, otra.

`cambios` es lo que se aplica y `texto` es lo que el piloto lee y aprueba. El texto sale de los cambios y dice todo lo que hacen. Si
algo no cuadra, la herramienta se detiene, dice por qué y no deja nada escrito. La forma de cada cambio está en REPASO.md.
"""
import difflib, functools, hashlib, itertools, json, os, re, shutil, stat, subprocess, sys, tempfile, textwrap
from datetime import date
from unicodedata import category, normalize

# La carpeta de la base. La pone `correr`: antes de saber cuál es no se hace nada.
BT = ''
CATALOGO = r'soluciones\CATALOGO.md'
# Aquí escriben los agentes: nada de esto se cura.
LIBRES = ('buzon', 'metricas', 'registro')
# A este ancho van los renglones de la plantilla.
ANCHO = 118
# Los límites del panel (hooks/base.ts): lo que pase de aquí él no lo vería completo.
MAX_LETRAS, MAX_RENGLONES, MAX_TITULO, MAX_MOTIVO, MAX_NOMBRE, MAX_COMO = 12_000, 200, 110, 400, 120, 300
# Una skill va entera, y su versión nueva lleva además lo que sale de la anterior.
DE_SKILL = re.compile(r'(?:Skill nueva para la biblioteca:|Cambia la skill) `')
MAX_LETRAS_DE_SKILL, MAX_RENGLONES_DE_SKILL = 24_000, 500


def falla(motivo):
    sys.exit(f'ALTO: {motivo}')


def leer(ruta, forma='utf-8'):
    try:
        with open(ruta, encoding=forma, newline='') as f:
            return f.read()
    except UnicodeError:
        falla(f'{ruta} no está en UTF-8')


def hallar_base(dada):
    """La carpeta que se dio, o la que setup.mjs dejó escrita junto a la skill de arranque."""
    config = os.path.join(dada or os.path.join(os.path.expanduser('~'), '.claude', 'skills', 'bt'), 'bt.config.json')
    if not os.path.isfile(config):
        falla(f'no encuentro tu base: no está {config}. Se crea con «configura mi BT»; si está en otra carpeta, dila con --base')
    try:
        ruta = os.path.abspath(dada) if dada else json.loads(leer(config, 'utf-8-sig'))['ruta']
        # En la base hay otro: sin él, esa carpeta es otra cosa.
        if re.match(r'[A-Za-z]:[\\/]', ruta) and os.path.isfile(os.path.join(ruta, 'bt.config.json')):
            return os.path.normpath(ruta)
    except (KeyError, TypeError, ValueError):
        falla(f'{config} no dice dónde está tu base')
    falla(f'en «{ruta}» no está tu base. Si la moviste, di «mueve mi base»')


def huella(texto):
    """La misma que calcula el panel: 32 dígitos del SHA-256, con saltos LF y sin espacios al final."""
    return hashlib.sha256(texto.replace('\r\n', '\n').replace('\r', '\n').rstrip().encode('utf-8', 'surrogatepass')).hexdigest()[:32]


# ---------- Lo que se puede leer completo: las reglas del panel (hooks/texto.ts) ----------
OCULTOS = re.compile('[\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u2028\u2029\u2800\u3164\ufe00-\ufe0f\uffa0\U00016fe4\U0001d159\U000e0100-\U000e01ef]')
# Signos y números de otros alfabetos, y de lo que está fuera del plano básico todo lo que no es un emoji. Las letras las mira `ajena`.
ENGANOSOS = re.compile('[\u02b0-\u02ff\u0370-\u0390\u03ca-\u1dff\U00010000-\U0001efff\U0001fc00-\U0010ffff]')
# Lo que compone un emoji, como lo reconoce el candado: vale en un archivo que ya lo traía.
_EMOJI = '[\u00a9\u00ae\u203c\u2049\u2122\u2139\u2190-\u2bff\u3030\u303d\u3297\u3299\U0001f000-\U0001fbff]'
COMPUESTO = re.compile(f'[0-9#*]\ufe0f\u20e3|(?<={_EMOJI})\ufe0f|(?:(?<={_EMOJI})|(?<={_EMOJI}\ufe0f))\u200d(?={_EMOJI})')
ACENTO = re.compile('[\u0300-\u0333\u0339-\u036f]')
NUESTRAS = re.compile('[A-Za-zªµº\u00c0-\u024f\u1e00-\u1eff]')
_ABRE, _DENTRO, _CIERRA = r'(?<![^\s(«“"¿¡])', r'(?=[^\W_]|[¿¡«“"(])', r'(?=\Z|\s|[.,;:)»”"?!…]+(?:\s|\Z))'
MARCA = re.compile(rf'`[^`]*[^`\s][^`]*`|{_ABRE}\*\*{_DENTRO}[^*`]*[^*`\s\\/]\*\*{_CIERRA}|{_ABRE}\*{_DENTRO}(?=[^*`]*[\s:])[^*`]*[^*`\s\\/]\*{_CIERRA}')


def invisibles(texto):
    """El primer carácter que no se ve, o que engaña, y dónde está; None si no hay. El panel perdona los emojis compuestos; en lo
    que se propone no entra ninguno."""
    clases = ''.join(category(c)[0] for c in texto.replace('\n', ' ').replace('\t', ' '))
    # De lo que se dibuja encima solo valen los acentos, y uno o dos sobre una letra.
    sitios = [m.start() for m in (*re.finditer('C|(?<!L)(?<!LM)M', clases), *OCULTOS.finditer(texto))]
    sitios += [m.start() for m in re.finditer('M', clases) if not ACENTO.match(texto, m.start())]
    sitios += [m.start() for m in ENGANOSOS.finditer(texto) if clases[m.start()] != 'L']
    if sitios:
        return f"U+{ord(texto[min(sitios)]):04X} en el renglón {texto.count('\n', 0, min(sitios)) + 1}"


def ajena(texto):
    """La primera palabra con letras de otro alfabeto, o None. Una letra griega suelta, o ℹ, sí vale: es un símbolo."""
    for es_palabra, letras in itertools.groupby(texto, lambda c: category(c)[0] in 'LM'):
        p = ''.join(letras)
        if es_palabra and any(category(c)[0] == 'L' and not NUESTRAS.match(c) for c in p) and not re.fullmatch('[\u0391-\u03c9\u2139]', p):
            return p


def sin_marcas(texto):
    """El texto sin las marcas de negrita, cursiva y código."""
    return MARCA.sub(lambda m: m[0][2:-2] if m[0].startswith('**') else m[0][1:-1], texto)


def huecos(texto):
    """El renglón con lugar para esconder algo, o None: más de tres seguidos sin una letra ni un número, o más de veinte espacios, ya
    sin marcas."""
    vacios = 0
    for n, renglon in enumerate(texto.split('\n'), 1):
        visto = sin_marcas(renglon)
        vacios = 0 if any(category(c)[0] in 'LN' for c in visto) else vacios + 1
        if vacios > 3 or re.search(r'\s{21}', visto):
            return n


def se_lee(quien, texto):
    """Se detiene si el piloto no podría ver este texto completo en el panel."""
    if invisibles(texto):
        falla(f'{quien}: su texto trae caracteres que no se ven, o que tapan a otros: {invisibles(texto)}')
    if ajena(texto):
        falla(f'{quien}: «{ajena(texto)}» trae letras de otro alfabeto')
    if huecos(texto):
        falla(f'{quien}: su texto trae huecos grandes, en el renglón {huecos(texto)}')
    letras, renglones = len(texto.encode('utf-16-le')) // 2, texto.count('\n') + 1
    tope, tope_renglones = (MAX_LETRAS_DE_SKILL, MAX_RENGLONES_DE_SKILL) if DE_SKILL.match(texto) else (MAX_LETRAS, MAX_RENGLONES)
    if letras > tope or renglones > tope_renglones:
        falla(f'{quien}: su texto es demasiado largo para enseñarlo completo: {letras} letras y {renglones} renglones, '
              f'y el tope es {tope} y {tope_renglones}')


# ---------- Markdown ----------
TITULO = re.compile(r'(#{1,6}) +(.*?) *')
LISTA = re.compile(r'\s*(?:[-*+]|\d+[.)])\s')
# Un párrafo que encabeza lo que sigue: acaba en dos puntos, o va entero en negritas.
ROTULO = re.compile(r'.*:(?:\*\*|__)?|(\*\*|__)(?:(?!\1).)+\1')
SEPARADOR = re.compile(r'\s*\|?(?:\s*:?-+:?\s*\|)+(?:\s*:?-+:?)?\s*')
# Puede abrir junto a una viñeta. «```npm test``` sirve» es código dentro de una frase: no abre una cerca.
CERCA = re.compile(r'\s*((?:[-*+]|\d+[.)])\s+)?(`{3,}(?=[^`]*$)|~{3,})(.*)')


def renglones_de(texto, entero=False):
    """Cada renglón, con la cerca de código que hay abierta antes de él y después de él. Si es un archivo `entero`, su encabezado (lo que
    va entre `---` al principio, como en un SKILL.md) cuenta como una: ahí tampoco se corta ni se busca nada."""
    renglones = texto.split('\n')
    fuera, abierta = [], None
    for i, r in enumerate(renglones):
        antes, m = abierta, CERCA.fullmatch(r)
        if abierta is None:
            abierta = '---' if entero and i == 0 and r == '---' and '---' in renglones[1:] else m and m[2]
        elif r == '---' == abierta or m and not m[1] and m[2].startswith(abierta) and not m[3].strip():
            abierta = None
        fuera.append((r, antes, abierta))
    return fuera


def titulos_de(texto):
    return [(i, len(m[1]), m[2]) for i, (r, dentro, _) in enumerate(renglones_de(texto, True)) if not dentro and (m := TITULO.fullmatch(r))]


def bajo_que(texto):
    """Cada palabra con lo que tiene encima: sus títulos y el rótulo que la encabeza. Bajo otros, el mismo renglón puede decir lo contrario.
    No mira de qué punto cuelga un subpunto: `agregar` no mete nada entre un punto y los suyos."""
    titulos = {i: (nivel, nombre) for i, nivel, nombre in titulos_de(texto)}
    pila, rotulo, parrafo, hubo_lista, salen = [], '', [], False, []
    for i, (r, antes, despues) in enumerate([*renglones_de(texto, True), ('', None, None)]):
        if r.strip() and i not in titulos and not (antes or despues or r[0] in ' \t|>' or LISTA.match(r)):
            parrafo += r.split()
            continue
        if parrafo:
            dice = ' '.join(parrafo)
            encabeza = ROTULO.fullmatch(dice)
            # Un rótulo nuevo, o un párrafo después de una lista, ya habla de otra cosa.
            if encabeza or hubo_lista:
                rotulo = ''
            salen += [(*pila, rotulo, palabra) for palabra in parrafo]
            rotulo, parrafo, hubo_lista = dice if encabeza else rotulo, [], False
        if i in titulos:
            pila, rotulo, hubo_lista = [t for t in pila if t[0] < titulos[i][0]] + [titulos[i]], '', False
        elif r.strip():
            hubo_lista = True
        salen += [(*pila, rotulo, palabra) for palabra in r.split()]
    return sorted(salen, key=str)


def enteros(renglones):
    """Cuáles de estos renglones (como los da `renglones_de`) no se cortan. Solo aquí se decide."""
    quietos = set()
    # Una tabla sin «|» al principio se reconoce por su renglón separador.
    for hay, grupo in itertools.groupby(range(len(renglones)), lambda i: bool(renglones[i][0].strip())):
        grupo = list(grupo)
        if hay and any(SEPARADOR.fullmatch(renglones[i][0]) for i in grupo):
            quietos.update(grupo)
    lista = codigo = blanco = False
    for i, (r, antes, despues) in enumerate(renglones):
        if not r.strip():
            blanco = True
            continue
        # Con sangría es código. Si parece punto de lista, solo lo es tras un blanco (o más código) y sin una lista arriba.
        codigo = bool(re.match(r' {4}| *\t', r)) and (not LISTA.match(r) or not lista and (blanco or codigo))
        if antes or despues or codigo or r.lstrip().startswith(('|', '#', '>')):
            quietos.add(i)
        if not codigo and not antes:
            if LISTA.match(r):
                lista = True
            elif not r[0].isspace() and (blanco or despues or r[0] in '#|>'):
                lista = False
        blanco = False
    return quietos


def cortar(r):
    """Un renglón largo en varios, como los demás, sin cambiar una palabra. Los que no se tocan los dice `enteros`."""
    if len(r) <= ANCHO:
        return [r]
    sangria = ' ' * len(re.match(r'\s*(?:(?:[-*+]|\d+[.)]) )?', r)[0])
    # Lo que va entre comillas invertidas no se parte: es un comando o una ruta que alguien va a copiar. Ningún renglón nuevo empieza con
    # algo que Markdown leería como lista, título, cita o raya, y una viñeta no se queda sola.
    junto = re.sub(r'``.+?``|(?<!`)`(?=\S)[^`]+(?<=\S)`(?!`)', lambda m: m[0].replace(' ', '\0'), r)
    junto = re.sub(r'(?<=\S) +(?=[>|<]|`{3}|~{3}|(?:[*+]|[-=]+|#+|\d+[.)])(?: |$))', lambda m: '\0' * len(m[0]), junto)
    junto = re.sub(r'^(\s*(?:[-*+]|\d+[.)])) ', '\\1\0', junto)
    cortado = [x.replace('\0', ' ') for x in textwrap.wrap(junto, ANCHO, subsequent_indent=sangria, break_long_words=False,
                                                         break_on_hyphens=False, expand_tabs=False, replace_whitespace=False)]
    if '\n'.join(cortado).split() != r.split():
        falla(f'al cortar este renglón cambió una palabra: «{r[:60]}…»')
    return cortado


def doblar(texto, entero=False):
    renglones = renglones_de(texto, entero)
    quietos = enteros(renglones)
    return '\n'.join(x for i, (r, _, _) in enumerate(renglones) for x in ([r] if i in quietos else cortar(r)))


def hallar(pedazo, texto):
    """Dónde está el pedazo, como (inicio, fin), sin importar cómo esté cortado el renglón. Un renglón en blanco solo vale por sí mismo."""
    partes = re.split(r'(\s+)', pedazo)
    for i in range(1, len(partes), 2):
        suelto = partes[i - 1] and partes[i].count('\n') < 2
        partes[i] = r'(?:[^\S\n]+|[^\S\n]*\n[^\S\n]*)' if suelto else re.escape(partes[i])
    partes[::2] = map(re.escape, partes[::2])
    return [m.span(1) for m in re.finditer(f"(?=({''.join(partes)}))", texto)]


def completo(pedazo, texto):
    """¿Está el pedazo ahí, ocupando sus renglones completos?"""
    return any((i == 0 or texto[i - 1] == '\n') and texto[f:f + 1] in ('', '\n') for i, f in hallar(pedazo, texto))


def tal_cual(pedazo, texto):
    """¿Está con su misma sangría y sus mismos renglones en blanco, aunque ya se haya cortado a lo ancho?"""
    return any(f'\n{p}' in f'\n{texto}' for p in (pedazo, doblar(pedazo)))


def interrumpe(renglon, en_lista):
    """¿Este renglón empieza algo nuevo, aunque el de arriba sea un párrafo? «2024. Desde entonces» y «#5 de la lista» no."""
    m = LISTA.match(renglon)
    return bool(renglon.startswith('|') or TITULO.fullmatch(renglon) or CERCA.fullmatch(renglon)
                or m and (en_lista or not re.match(r'\s*\d', renglon) or re.match(r'\s*1[.)]', renglon)))


def seguidos(arriba, abajo):
    """¿Lo de abajo sigue la misma tabla o la misma lista? Entonces van sin renglón en blanco."""
    if abajo[0].startswith('|'):
        return arriba[-1].startswith('|')
    return bool(LISTA.match(abajo[0])) and any(LISTA.match(r) for r in itertools.takewhile(str.strip, reversed(arriba)))


# ---------- Los cambios ----------
FORMAS = {
    'agregar': ({'archivo', 'contenido'}, {'seccion', 'nueva', 'tras'}),
    'crear': ({'archivo', 'contenido'}, set()),
    'reemplazar': ({'archivo', 'antes', 'despues'}, set()),
    'solucion': ({'id', 'tema', 'sintoma', 'contenido'}, {'nueva'}),
    'skill': ({'nombre'}, set()),
}
# El Id de una solución, como EJ-1: el que reconoce el panel (hooks/texto.ts).
ID_SOLUCION = re.compile(r'([A-Z]{1,6})-(?=\d{1,4}\Z)0*([1-9]\d*)')
# La tabla del catálogo, por su encabezado.
TABLA = re.compile(r'\|[^|]+\| *Síntoma\b[^|]*\| *Tema *\|\s*', re.I)
# Los renglones con los que `describir` anuncia cada parte. Un contenido que traiga uno igual, o que se vea igual, se leería como otro cambio.
ANUNCIA = re.compile(r'^\W*(?:\d+[.)]\W*)?(?:(?:\w+\W+){0,2}en(?=\W)(?:\s+[^\s,]+){0,3}?\s*[^\s,]*\.md\b[^\w,]*,.*:\W*$|va\s+a\s+decir\W*$)'
                     r'|\barchivo\s+nuevo\s+[^\s,:]*\.md\b|\by\s+en\s+su\s+tabla\W+el\s+s[ií]ntoma\b', re.I)


def anuncio(texto):
    """El primer renglón, o par de renglones seguidos, que él leería como el anuncio de otro cambio; None si no hay."""
    renglones = [r.strip() for r in texto.split('\n')]
    for r in (*renglones, *(f'{x} {y}' for x, y in itertools.pairwise(renglones) if x and y)):
        # Un nombre con espacios entre comillas invertidas sigue siendo un solo nombre.
        visto = re.sub(r'`[^`]*\.md`', lambda m: m[0].replace(' ', '_'), r)
        # Dos pasadas: una marca puede ir dentro de otra.
        visto = sin_marcas(sin_marcas(visto))
        if ANUNCIA.search(normalize('NFKC', visto)):
            return r


def revisar_cambio(quien, c):
    """Se detiene si un cambio trae algo que la herramienta no entiende: tampoco saldría en el texto."""
    def no(motivo):
        falla(f'{quien}: {motivo}')

    tipo = c.get('tipo') if isinstance(c, dict) else None
    if not isinstance(tipo, str) or tipo not in FORMAS:
        no(f'no conozco el cambio «{tipo}»')
    piden, pueden = FORMAS[tipo]
    llaves = set(c) - {'tipo'}
    if piden - llaves or llaves - piden - pueden:
        no(f'un cambio «{tipo}» lleva {sorted(piden)} y puede llevar {sorted(pueden)}; este trae {sorted(llaves)}')
    for k in sorted(llaves - {'nueva'}):
        if not isinstance(c[k], str) or not c[k].strip() or c[k] != c[k].rstrip() or c[k].startswith('\n'):
            no(f'`{k}` está vacío, o le sobran espacios o renglones')
        if r := anuncio(c[k]):
            no(f'`{k}` trae un renglón que parece anunciar otro cambio: «{r[:80]}». Dilo de otra manera')
    for k in sorted(llaves & {'seccion', 'tras', 'tema', 'sintoma'}):
        if '\n' in c[k] or c[k] != c[k].strip() or (k != 'sintoma' and '`' in c[k]):
            no(f'`{k}` va en un solo renglón y sin comillas invertidas')
    if {'seccion', 'tras'} <= llaves:
        no('`seccion` y `tras` no van juntas')
    if 'nueva' in c and (c['nueva'] is not True or not llaves & {'seccion', 'tema'}):
        no('`nueva` solo puede ser true, y va con el nombre de una sección')
    if tipo == 'solucion':
        if not ID_SOLUCION.fullmatch(c['id']) or not c['contenido'].startswith((f"## {c['id']} · ", f"**{c['id']} · ")):
            no('`id` va en mayúsculas y con su número, como RED-3, y su contenido empieza con «## RED-3 · »')
        if 'nueva' in c and c['contenido'].startswith('#'):
            no('`nueva` es para las soluciones que van en la sección de su tema; esta abre la suya')
        if any(i and nivel < 3 for i, nivel, _ in titulos_de(c['contenido'])):
            no('su contenido trae otro título «#» o «##»: cada solución va en su cambio, con su síntoma en la tabla')
        if '|' in c['sintoma'] + c['tema']:
            no('ni el síntoma ni el tema pueden llevar «|»: partiría la tabla')
    if tipo == 'reemplazar' and c['antes'] == c['despues']:
        no('`antes` y `despues` dicen lo mismo')
    if tipo == 'skill' and not NOMBRE_SKILL.fullmatch(c['nombre']):
        no('el `nombre` de una skill va de 3 a 30: minúsculas, números y guiones; empieza con letra y no acaba en guion')


def describir(c):
    """Un cambio en palabras: todo lo que hace y dónde, porque es lo único que el piloto ve de él."""
    if c['tipo'] == 'skill':
        return skill_de(c['nombre'])[0]
    if c['tipo'] == 'solucion':
        donde = 'al final, con el tema' if c['contenido'].startswith('#') else 'sección nueva' if 'nueva' in c else 'sección'
        return f"En `{CATALOGO}`, {donde} «{c['tema']}»:\n\n{c['contenido']}\n\nY en su tabla, el síntoma: «{c['sintoma']}»."
    a = f"`{c['archivo']}`"
    if c['tipo'] == 'crear':
        return f"Archivo nuevo {a} (si todavía no existe), que empieza así:\n\n{c['contenido']}"
    if c['tipo'] == 'reemplazar':
        return f"En {a}, donde dice:\n\n{c['antes']}\n\nVa a decir:\n\n{c['despues']}"
    donde = 'al final'
    if 'tras' in c:
        donde = f"después del renglón que empieza con «{c['tras']}»"
    elif 'seccion' in c:
        donde = f"{'sección nueva' if 'nueva' in c else 'al final de'} «{c['seccion']}»"
    return f"En {a}, {donde}:\n\n{c['contenido']}"


# Los signos de la paleta. Su explicación está en otra parte del archivo, y él decide con lo que tiene delante.
SIGNOS = ('En la paleta, ● quiere decir que ya está instalada en tu equipo; ○, que está disponible, sin activar; y ◇, que es de fuera y se '
          'usa solo con tu permiso.')


def skill_propia():
    """La skill de la base. El candado la escribe también donde está instalada."""
    try:
        return f"skill\\{json.loads(leer(os.path.join(BT, 'bt.config.json'), 'utf-8-sig'))['slug']}\\SKILL.md"
    except (KeyError, TypeError, ValueError):
        falla('el bt.config.json de tu base no dice el nombre corto de su skill (`slug`), y sin él el candado no aplica nada')


def texto_de(entrada):
    partes = [describir(c) for c in entrada['cambios']]
    if any(c.get('archivo') == 'PALETA.md' and re.search('[●○◇]', c.get('contenido', '') + c.get('despues', '')) for c in entrada['cambios']):
        partes.append(SIGNOS)
    if any(c.get('archivo') == skill_propia() for c in entrada['cambios']):
        partes.append('Es la skill de tu base: al aplicarlo cambia también la copia instalada, la que Claude carga en tus conversaciones.')
    return '\n\n'.join(partes) or None


# ---------- Los archivos ----------
def dentro_de_bt(ruta):
    """Se compara carpeta por carpeta, no la ruta escrita: la misma carpeta se puede escribir de muchas maneras."""
    if os.path.abspath(ruta).startswith('\\\\'):
        falla(f'«{ruta}»: escribe la ruta desde su letra de unidad, como C:\\…')
    ruta = os.path.realpath(ruta)
    while not (os.path.exists(ruta) and os.path.samefile(ruta, BT)):
        ruta, de_antes = os.path.dirname(ruta), ruta
        if ruta == de_antes:
            return False
    return True


_LETRA = 'A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ_'
# Ni «.git», ni «buzon.» o «buzon » (Windows les quita el final), ni los nombres que Windows reserva para aparatos.
# Sin acentos: el candado no aplica un archivo que los lleve en su nombre.
PARTE = re.compile(r'(?!(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$))[A-Za-z0-9_](?:[A-Za-z0-9_ .-]*[A-Za-z0-9_-])?', re.I)


def en_bt(quien, archivo):
    """La ruta de un archivo que se puede curar: un .md fuera de las zonas de los agentes, escrito como está en el disco."""
    partes = archivo.split('\\')
    if not archivo.endswith('.md') or '..' in archivo or not all(PARTE.fullmatch(p) for p in partes) or partes[0].lower() in LIBRES:
        falla(f'{quien}: «{archivo}» no es un archivo que se pueda curar: un .md de la base, fuera de {", ".join(LIBRES)}, con su ruta como '
              'reglas\\nombre.md y sin acentos en ella')
    # Un SKILL.md suelto se usaría sin que nadie lo hubiera revisado.
    if partes[0].lower() == 'biblioteca' and archivo != 'biblioteca\\LEEME.md':
        falla(f'{quien}: «{archivo}»: en la biblioteca, suelto solo va LEEME.md; una skill entra completa, con el cambio «skill»')
    ruta = BT
    for p in partes:
        if not os.path.isdir(ruta):
            # La biblioteca nace con su primera curación.
            if ruta == os.path.join(BT, 'biblioteca'):
                return os.path.join(ruta, p)
            falla(f'{quien}: «{archivo}»: su carpeta no existe')
        suyo = next((x for x in os.listdir(ruta) if x.lower() == p.lower()), p)
        if suyo != p:
            falla(f'{quien}: «{archivo}»: en el disco se escribe «{suyo}»')
        ruta = os.path.join(ruta, p)
    if os.path.normcase(os.path.realpath(ruta)) != os.path.normcase(os.path.join(os.path.realpath(BT), archivo)):
        falla(f'{quien}: «{archivo}» lleva a otro lugar')
    return ruta


# ---------- La biblioteca: una skill entra completa ----------
# Ni los nombres que Windows reserva para aparatos.
NOMBRE_SKILL = re.compile(r'(?!(?:con|prn|aux|nul|com\d|lpt\d)\Z)[a-z][a-z0-9-]{1,28}[a-z0-9]')
NOMBRE_RECURSO = re.compile(r'(?!(?i:con|prn|aux|nul|com\d|lpt\d)(?:\.|\Z))[A-Za-z0-9._-]+')
MAX_LETRAS_SKILL, MAX_RENGLONES_SKILL, MAX_BYTES = 9000, 150, 256 * 1024
# Lo que no sale de un proyecto a los demás: una unidad con carpeta, y lo que tiene forma de clave.
RUTA_LOCAL = re.compile(r'(?<![A-Za-z0-9])[A-Za-z]:(?:\\{1,2}|/)(?=[^\s\\/"\'`<>|*?:;,)\]}])')
# Direcciones y órdenes que traen algo de fuera: las mismas que reconoce el panel (hooks/base.ts).
DIRECCION = re.compile(r'(?:(?:https?|ftp)://|www\.)[^\s`}»")]+', re.I)
ORDEN = re.compile(
    r'(?<![\w.\\/-])(?:(?:npx|pnpx|bunx|pipx|uvx|curl|wget|iwr|irm|invoke-(?:webrequest|restmethod)|install-(?:module|package|script)'
    r'|git clone|docker (?:pull|run))|(?:npm|pnpm|yarn|bun|pip3?|uv|winget|choco|scoop|cargo|gem|brew|apt(?:-get)?|go|dotnet tool) '
    r'(?:install|i|add|ci|dlx|create|init|get|update|upgrade|exec|x))(?![\w-])[^\n`}»;]{0,60}', re.I)
# En un SKILL.md, lo que Claude Code corre al cargarlo, antes de que nadie lo lea: !`orden` y un bloque ```!.
AL_CARGAR = re.compile(r'!`|(?:```|~~~)[ \t]*!')
# Y los huecos que llena él solo, por turnos: «$500» se borra, y `!$1` con una comilla invertida se vuelve una orden.
HUECO = re.compile(r'\$(?:ARGUMENTS|\d|\{)')
CLAVE = re.compile(
    r'-----BEGIN [A-Z ]*PRIVATE KEY'
    r'|(?<![A-Za-z0-9])(?:sk-[\w-]{20,}|(?:sk|rk)_(?:live|test)_\w{16,}|gh[pousr]_\w{30,}|github_pat_\w{30,}|(?:AKIA|ASIA)[0-9A-Z]{16}'
    r'|AIza[\w-]{30,}|xox[abprs]-[\w-]{10,}|sb_secret_[\w-]{20,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,})'
    # Un valor largo, con letras y números, puesto a algo que se llama como una clave.
    r'|(?i:api[_-]?key|token|secret|passw(?:or)?d|contraseña|clave)["\']?\s*[:=]\s*["\']?(?=[\w+/=-]*\d)(?=[\w+/=-]*[A-Za-z])[\w+/=-]{16,}(?![\w+/=-]|[(\[]|\.\w)')


def es_enlace(ruta):
    """¿Lleva a otro lugar, o es un archivo con dos nombres?"""
    s = os.lstat(ruta)
    return bool(s.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT) or stat.S_ISREG(s.st_mode) and s.st_nlink > 1


def sin_lo_de_aqui(quien, nombre, texto):
    for que, forma in (('una ruta de esta computadora', RUTA_LOCAL), ('algo con forma de clave', CLAVE)):
        if m := forma.search(texto):
            # Sin repetir lo hallado: si es una clave, no va a una pantalla.
            falla(f"{quien}: `{nombre}` trae {que}, en el renglón {texto.count(chr(10), 0, m.start()) + 1}")


def archivo_de_skill(quien, raiz, nombre):
    """Sus bytes, y su texto si se puede enseñar entero y no trae nada de esta computadora."""
    ruta = os.path.join(raiz, nombre)
    if es_enlace(ruta) or not os.path.isfile(ruta):
        falla(f'{quien}: `{nombre}` es un enlace o no es un archivo')
    if os.path.getsize(ruta) >= MAX_BYTES:
        falla(f'{quien}: `{nombre}` pesa {MAX_BYTES // 1024} KB o más')
    with open(ruta, 'rb') as f:
        crudo = f.read()
    try:
        texto = crudo.decode('utf-8-sig').replace('\r\n', '\n')
    except UnicodeError:
        falla(f'{quien}: `{nombre}` no es texto en UTF-8')
    if malo := invisibles(texto):
        falla(f'{quien}: `{nombre}` trae caracteres que no se ven, o que tapan a otros: {malo}')
    if palabra := ajena(texto):
        falla(f'{quien}: `{nombre}`: «{palabra}» trae letras de otro alfabeto')
    sin_lo_de_aqui(quien, nombre, texto)
    return crudo, texto


def revisar_skill(quien, nombre, texto):
    """La forma de un SKILL.md."""
    renglones = texto.rstrip('\n').split('\n')
    if len(renglones) > MAX_RENGLONES_SKILL or len(texto.encode('utf-16-le')) // 2 > MAX_LETRAS_SKILL:
        falla(f'{quien}: SKILL.md pasa de {MAX_RENGLONES_SKILL} renglones o de {MAX_LETRAS_SKILL} letras')
    if renglones[0] != '---' or '---' not in renglones[1:]:
        falla(f'{quien}: a SKILL.md le falta su encabezado entre ---')
    # Con otro campo, una skill puede correr programas o darse permisos en todos los hilos.
    cabeza = renglones[1:renglones.index('---', 1)]
    if len(cabeza) != 2 or not cabeza[0].startswith('name: ') or not cabeza[1].startswith('description: '):
        falla(f'{quien}: entre los --- de SKILL.md van dos renglones, `name` y `description`, y nada más')
    if cabeza[0] != f'name: {nombre}':
        falla(f'{quien}: el `name` de SKILL.md tiene que ser «{nombre}», como su carpeta')
    # Lo que en YAML dejaría de ser una frase: empezar con un signo suyo, o llevar «: » o « #» dentro.
    if not re.fullmatch(r'[^\W_](?:(?!:\s| #).)*[^\s:]', cabeza[1].removeprefix('description: ')):
        falla(f'{quien}: la `description` de SKILL.md es una frase: empieza con letra y no lleva «: » ni « #»')
    if m := AL_CARGAR.search(texto):
        falla(f"{quien}: SKILL.md trae una orden que se corre sola al cargarlo, en el renglón {texto.count(chr(10), 0, m.start()) + 1}")
    if m := HUECO.search(texto):
        falla(f"{quien}: SKILL.md trae «{m.group()}», que Claude Code cambia por otra cosa al cargarlo, en el renglón {texto.count(chr(10), 0, m.start()) + 1}. "
              "Un precio se escribe «500 pesos»; un programa va en recursos\\")
    apartados = {titulo for _, nivel, titulo in titulos_de(texto) if nivel == 2}
    for a in ('La vara', 'El camino', 'Al terminar'):
        if a not in apartados:
            falla(f'{quien}: a SKILL.md le falta el apartado «## {a}»')
    if r := anuncio(texto):
        falla(f'{quien}: SKILL.md trae un renglón que parece anunciar otro cambio: «{r[:80]}». Dilo de otra manera')


def dice_de(skill, archivo):
    """Lo que el apartado «Recursos» dice de ese archivo: el punto, fila o párrafo que lo nombra. None si no lo nombra."""
    titulos = titulos_de(skill)
    renglones = skill.split('\n')
    trozos = []
    for i, nivel, titulo in titulos:
        if nivel != 2 or titulo != 'Recursos':
            continue
        fin = next((k for k, n, _ in titulos if k > i and n <= 2), len(renglones))
        solo = True
        for r in (x.strip() for x in renglones[i + 1:fin]):
            if r and (solo or LISTA.match(r) or r.startswith(('|', '#'))):
                trozos.append(r)
            elif r:
                trozos[-1] += f' {r}'
            # Lo que venga después de un blanco, una fila o un título empieza otro trozo.
            solo = not r or r.startswith(('|', '#'))
    nombrado = rf'(?<![\w.-]){re.escape(archivo)}(?![\w-]|\.\w)'
    if suyo := next((t for t in trozos if re.search(nombrado, t)), None):
        suyo = re.sub(r'^(?:[-*+]|\d+[.)]) +', '', suyo)
        # El nombre ya va al principio del renglón: no se repite.
        return re.sub(rf'^`?(?:recursos[\\/])?{re.escape(archivo)}`? *[:—–-]? *', '', suyo) or suyo


def principio(renglon):
    return renglon if len(renglon) <= 40 else renglon[:39].rstrip() + '…'


def trae_de(texto):
    """Lo que un recurso baja o instala, sin repetir. Las órdenes se buscan también escritas por partes: ['pip', 'install', 'x']."""
    junto = re.sub(r'[ \t"\'`,()\[\]]+', ' ', re.sub(r'(?<=[,(\[])\s*\n\s*', ' ', texto))
    hallado = [*DIRECCION.findall(texto), *ORDEN.findall(junto)]
    return list(dict.fromkeys(x[:120].strip().rstrip('.,:\'') for x in hallado))


def datos_de(quien, texto):
    """El bt.json, con sus límites."""
    def sin_repetidas(pares):
        if len(dict(pares)) != len(pares):
            falla(f'{quien}: bt.json trae dos veces la misma llave')
        return dict(pares)

    def frase(v, minimo, maximo):
        return isinstance(v, str) and v == v.strip() and not re.search(r'[`\t\n\r]', v) and minimo <= len(v) <= maximo

    def se_dice(p):
        # Como las compara el panel, sin acentos ni signos: «c++» sería una «c» suelta.
        return len(re.sub(r'[\W_]+', ' ', ''.join(c for c in normalize('NFD', p) if category(c)[0] != 'M')).strip()) >= 3

    try:
        d = json.loads(texto, object_pairs_hook=sin_repetidas)
    except ValueError as e:
        falla(f'{quien}: bt.json no es un JSON completo: {e}')
    if not isinstance(d, dict) or set(d) != {'version', 'fecha', 'para', 'palabras', 'de'}:
        falla(f'{quien}: bt.json lleva `version`, `fecha`, `para`, `palabras` y `de`, y nada más')
    # Con escapes, el archivo puede decir lo que a la vista no dice.
    sin_lo_de_aqui(quien, 'bt.json', json.dumps(d, ensure_ascii=False))
    if type(d['version']) is not int or not 1 <= d['version'] <= 999:
        falla(f'{quien}: en bt.json, `version` es un entero de 1 a 999')
    try:
        date.fromisoformat(d['fecha'] if re.fullmatch(r'\d{4}-\d\d-\d\d', str(d['fecha'])) else '')
    except ValueError:
        falla(f'{quien}: en bt.json, `fecha` va como 2026-12-24')
    if not frase(d['para'], 1, 120) or not re.search(r'[^\W_]', d['para']):
        falla(f'{quien}: en bt.json, `para` va en un renglón de hasta 120 letras, sin comillas invertidas')
    if not isinstance(d['palabras'], list) or not 1 <= len(d['palabras']) <= 12 or not all(frase(p, 3, 30) and se_dice(p) for p in d['palabras']):
        falla(f'{quien}: en bt.json, `palabras` son de 1 a 12, de 3 a 30 letras o números cada una, sin comillas invertidas')
    # Como los acepta el panel (hooks/texto.ts).
    if not isinstance(d['de'], list) or not 1 <= len(d['de']) <= 8 or not all(
            isinstance(p, str) and re.fullmatch(rf'(?![_.-])[{_LETRA}.-]{{1,40}}', p) for p in d['de']):
        falla(f'{quien}: en bt.json, `de` son de 1 a 8 nombres de proyecto, de hasta 40 letras y sin espacios')
    return d


def propuesta_de(quien, nombre):
    """Los archivos de la skill que está en el buzón, ya revisados: sus bytes, su SKILL.md, su bt.json si lo trae, y de cada recurso lo
    que dice y lo que trae de fuera."""
    raiz = os.path.join(BT, 'buzon', '_biblioteca', nombre)
    if not os.path.isdir(raiz):
        falla(f'{quien}: no está buzon\\_biblioteca\\{nombre}')
    if (suyo := next((x for x in os.listdir(os.path.dirname(raiz)) if x.lower() == nombre), nombre)) != nombre:
        falla(f'{quien}: la carpeta y el `nombre` van iguales: en el disco se escribe «{suyo}»')
    if os.path.normcase(os.path.realpath(raiz)) != os.path.normcase(os.path.join(os.path.realpath(BT), 'buzon', '_biblioteca', nombre)):
        falla(f'{quien}: buzon\\_biblioteca\\{nombre} lleva a otro lugar')
    hay = os.listdir(raiz)
    if sobra := sorted(set(hay) - {'SKILL.md', 'bt.json', 'recursos'}):
        falla(f'{quien}: en la carpeta de la skill sobra «{sobra[0]}»: van SKILL.md, bt.json y recursos\\')
    if 'SKILL.md' not in hay:
        falla(f'{quien}: falta SKILL.md')
    recursos = []
    if 'recursos' in hay:
        carpeta = os.path.join(raiz, 'recursos')
        if es_enlace(carpeta) or not os.path.isdir(carpeta):
            falla(f'{quien}: `recursos` es un enlace o no es una carpeta')
        for a in sorted(os.listdir(carpeta)):
            if not NOMBRE_RECURSO.fullmatch(a):
                falla(f'{quien}: «{a}»: un recurso se nombra con letras sin acento, números, puntos, guiones y guion bajo, y no con un nombre que Windows reserva')
            if os.path.isdir(os.path.join(carpeta, a)):
                falla(f'{quien}: recursos\\ no trae carpetas dentro, y trae «{a}»')
            recursos.append(a)
    archivos, textos = {}, {}
    for a in ('SKILL.md', *(['bt.json'] if 'bt.json' in hay else []), *(f'recursos\\{r}' for r in recursos)):
        archivos[a], textos[a] = archivo_de_skill(quien, raiz, a)
    revisar_skill(quien, nombre, textos['SKILL.md'])
    dicen = {r: dice_de(textos['SKILL.md'], r) for r in recursos}
    for r, dice in dicen.items():
        if dice is None:
            falla(f'{quien}: el apartado «## Recursos» de SKILL.md no nombra «{r}»')
    trae = {r: trae_de(textos[f'recursos\\{r}']) for r in recursos}
    return archivos, textos['SKILL.md'].rstrip('\n'), datos_de(quien, textos['bt.json']) if 'bt.json' in hay else None, dicen, trae


def cercado(renglones, clase=''):
    """En un bloque de código que no se puede cerrar desde dentro: sus comillas son más que las más largas que haya ahí."""
    cerca = '`' * max([3, *(len(m) + 1 for r in renglones for m in re.findall('`+', r))])
    return '\n'.join([cerca + clase, *renglones, cerca])


@functools.lru_cache(maxsize=None)
def skill_de(nombre):
    """Lo que el piloto lee de una skill, sus archivos y los que hoy tiene la biblioteca. Se lee una vez por orden: lo que se copia es
    lo mismo de lo que salió el texto."""
    quien = f'la skill «{nombre}»'
    archivos, skill, datos, dicen, trae = propuesta_de(quien, nombre)
    raiz = os.path.join(BT, 'biblioteca', nombre)
    vigentes = {}
    for carpeta, _, sueltos in os.walk(raiz):
        for a in sueltos:
            with open(os.path.join(carpeta, a), 'rb') as f:
                vigentes[os.path.relpath(os.path.join(carpeta, a), raiz)] = f.read()
    if vigentes == archivos:
        falla(f'{quien}: la biblioteca ya la tiene así. Un repaso se arma con lo que cambia')
    # Sin bt.json, una skill es la versión 1: así la enseña el panel.
    version, antes, datos_antes = datos['version'] if datos else 1, 0, None
    if vigentes:
        try:
            datos_antes = json.loads(vigentes['bt.json'].decode('utf-8-sig')) if 'bt.json' in vigentes else None
            antes = datos_antes['version'] if datos_antes is not None else 1
            anterior = vigentes['SKILL.md'].decode('utf-8-sig').replace('\r\n', '\n').rstrip('\n')
        except (KeyError, TypeError, ValueError):
            antes = None
        if type(antes) is not int:
            falla(f'{quien}: no entiendo la versión de la que está en biblioteca\\{nombre}')
        if datos_antes is not None and not datos:
            falla(f'{quien}: falta bt.json: la de la biblioteca lo trae, y se quedaría con los datos de antes')
        if datos and version != antes + 1:
            falla(f'{quien}: la versión sube de uno en uno: la de la biblioteca es la {antes} y esta dice {version}')
        de_cual = f' de la versión {antes} a la {version}' if datos else ''
        cabeza = f'Cambia la skill `{nombre}`{de_cual}, en `biblioteca\\{nombre}\\`.'
    elif version != 1:
        falla(f'{quien}: todavía no está en la biblioteca: empieza en la versión 1')
    else:
        cabeza = f'Skill nueva para la biblioteca: `{nombre}`, versión 1. Va en `biblioteca\\{nombre}\\`.'
    if datos:
        partes = [cabeza, f"Para qué: {datos['para'].rstrip('.')}.",
                  f"El panel se la recuerda a Claude cuando dices: {', '.join(datos['palabras'])}. Sale de: {', '.join(datos['de'])}."]
    else:
        partes = [cabeza, 'No trae `bt.json`: el panel la enseña, pero no se la recuerda a Claude.']
    partes.append(cercado(skill.split('\n'), 'md'))
    corta = {a: hashlib.sha256(crudo).hexdigest()[:8] for a, crudo in archivos.items()}
    if dicen:
        fichas = []
        for r, dice in dicen.items():
            a = f'recursos\\{r}'
            como = '' if not vigentes else ' · nuevo' if a not in vigentes else ' · igual' if vigentes[a] == archivos[a] else ' · cambia'
            fuera = f" · direcciones escritas en él: {', '.join(f'`{x}`' for x in trae[r])}" if trae[r] else ''
            fichas.append(f'- `biblioteca\\{nombre}\\{a}`{como} · {len(archivos[a])} bytes · {dice}{fuera} · huella {corta[a]}')
        partes += ['\n'.join(fichas), 'La ventana del candado los enseña completos.']
    if vigentes:
        # Lo que sale va entero, porque ya no está en otra parte. De lo que entra basta el principio.
        cambian = [f'- {r[1:]}' if r[0] == '-' else f'+ {principio(r[1:].strip())}'
                   for r in list(difflib.unified_diff(anterior.split('\n'), skill.split('\n'), lineterm='', n=0))[2:]
                   if r[0] in '+-' and r[1:].strip()]
        partes.append(f'Renglones de `SKILL.md` que salen (-) y cómo empiezan los que entran (+), que arriba están enteros:\n\n{cercado(cambian)}'
                      if cambian else '`SKILL.md` no cambia.')
        otros = [f"`{k}`, que decía «{', '.join(map(str, v)) if isinstance(v, list) else v}»" for k in ('para', 'palabras', 'de', 'fecha')
                 if datos_antes is not None and (v := datos_antes.get(k)) != datos[k]]
        if datos:
            partes.append('`bt.json` es nuevo.' if datos_antes is None else f"En `bt.json` cambia: {'; '.join(otros)}." if otros else
                          'En `bt.json` solo cambia la versión.')
        if fuera := sorted(set(vigentes) - set(archivos)):
            partes.append(f"Ya no se usa: {', '.join(f'`{a}`' for a in fuera)}.")
    # Lo que el texto no enseña byte por byte: con esto la huella que él aprueba también lo cubre.
    sellos = ', '.join(f'`{a}` {corta[a]}' for a in ('SKILL.md', 'bt.json') if a in corta)
    partes.append(f'Sello: si un archivo cambia después de tu sí, no se aplica. No tienes que revisarlo. {sellos}.')
    return '\n\n'.join(partes), archivos, vigentes


class Copia:
    """Los archivos de la base que se tocan, en memoria. Lo que no se toca sale igual: los saltos de línea, la marca del principio y el final.

    `estricta` es para armar el repaso: lo que se propone no puede estar ya en la base, o sería mentira lo que él va a leer. Al preparar sí
    puede: entró con otra que aprobó antes.

    `de` es la copia de una tanda anterior, de la que se parte. `otras` son las propuestas del repaso que no van en esta: algunas
    pudieron entrar antes.
    """

    def __init__(self, estricta=False, de=None, otras=()):
        self.estricta, self.otras = estricta, [c for e in otras for c in e['cambios'] if c['tipo'] != 'skill']
        self.textos, self.forma = (dict(de.textos), dict(de.forma)) if de else ({}, {})
        self.antes = dict(self.textos)
        # Los archivos de las skills, byte por byte: cada uno con lo que hoy hay en su lugar, o None.
        self.crudos = dict(de.crudos) if de else {}
        # `lugares`: qué pedazo de cada archivo, como está en la base, cambia cada propuesta. `ids`: quién puso cada solución.
        self.lugares, self.ids, self.hechos, self.ya = {}, {}, [], []

    def ya_estaba(self, que):
        if self.estricta:
            falla(f'{que}. Un repaso se arma con lo que la base dice hoy: corrige ese cambio')
        self.ya.append(que)

    def abrir(self, quien, a):
        if a not in self.textos:
            ruta = en_bt(quien, a)
            if not os.path.isfile(ruta):
                falla(f'{quien}: {a} no existe')
            crudo = leer(ruta)
            bom = crudo[:1] if crudo.startswith('\ufeff') else ''
            t = crudo[len(bom):].replace('\r\n', '\n')
            if crudo.count('\r\n') not in (0, t.count('\n')):
                falla(f'{quien}: {a} mezcla dos clases de saltos de línea')
            self.textos[a] = self.antes[a] = t.rstrip('\n')
            self.forma[a] = bom, '\r\n' if '\r\n' in crudo else '\n', t[len(t.rstrip('\n')):]
        return self.textos[a]

    def tiene(self, a, texto, ini=0, fin=None):
        """¿Ya están ahí, entre esos dos renglones, los del texto, completos?"""
        ahi = '\n'.join(self.textos[a].split('\n')[ini:fin])
        return any(f'\n{t}\n' in f'\n{ahi}\n' for t in (texto, doblar(texto)))

    def citado(self, a, texto, ini, fin):
        """¿Ese sitio cae dentro de lo que pone una de las otras propuestas?"""
        return any(i <= ini and fin <= f for c in self.otras if c.get('archivo', CATALOGO) == a
                   for i, f in hallar(c.get('contenido') or c['despues'], texto))

    def sin_citas(self, a, texto, sitios):
        """De varios sitios, el único que no puso otra propuesta, que pudo entrar en una tanda anterior. Si no es uno solo, todos."""
        suyos = [s for s in sitios if not self.citado(a, texto, *s)]
        return suyos if len(suyos) == 1 else sitios

    def aplicar(self, quien, entrada):
        for c in entrada['cambios']:
            # Dos propuestas pueden traer el mismo cambio: entra una vez.
            if c in self.hechos:
                continue
            self.hechos.append(c)
            getattr(self, c['tipo'])(quien, c)
            if c['tipo'] == 'skill':
                continue
            # El panel no ofrece aplicar un archivo que no se vea completo.
            a = c.get('archivo', CATALOGO)
            visto = COMPUESTO.sub(' ', self.textos[a])
            if invisibles(visto):
                falla(f'{quien}: {a} trae caracteres que no se ven, o que tapan a otros: {invisibles(visto)}')
            if ajena(visto):
                falla(f'{quien}: {a}: «{ajena(visto)}» trae letras de otro alfabeto')
            if huecos(self.textos[a]) and not huecos(self.antes[a] or ''):
                falla(f'{quien}: {a} quedaría con huecos grandes, en el renglón {huecos(self.textos[a])}')
            if len(self.en_bytes(a)) > MAX_BYTES:
                falla(f'{quien}: {a} pasaría de {MAX_BYTES // 1024} KB, y el candado no lo acepta')

    def skill(self, quien, c):
        _, archivos, vigentes = skill_de(c['nombre'])
        for a, crudo in archivos.items():
            self.crudos[os.path.join('biblioteca', c['nombre'], a)] = crudo, vigentes.get(a)

    def crear(self, quien, c):
        a, nuevo = c['archivo'], doblar(c['contenido'], entero=True)
        if any(x != a and x.lower() == a.lower() for x in self.textos):
            falla(f'{quien}: otra propuesta crea {a} con otras mayúsculas, y para Windows es el mismo archivo')
        if a in self.textos or os.path.exists(en_bt(quien, a)):
            if not f'{self.abrir(quien, a)}\n'.startswith(f'{nuevo}\n'):
                falla(f'{quien}: {a} ya existe y empieza de otra manera')
            if self.antes[a] is not None:
                self.ya_estaba(f'{quien}: {a} ya existía')
        elif renglones_de(nuevo, True)[-1][2]:
            falla(f'{quien}: {a} quedaría con una cerca de código sin cerrar')
        else:
            self.textos[a], self.antes[a], self.forma[a] = nuevo, None, ('', '\n', '\n')

    def reemplazar(self, quien, c):
        a, antes, despues = c['archivo'], c['antes'], c['despues']
        t = self.abrir(quien, a)
        base = self.antes[a] or ''
        en_base = self.sin_citas(a, base, hallar(antes, base))
        # Con dos cambios en el mismo lugar saldría una mezcla que nadie leyó.
        if len(en_base) == 1:
            ini, fin = en_base[0]
            otra = next((q for q, i, f in self.lugares.get(a, []) if ini < f and i < fin), None)
            if otra:
                falla(f'{otra} y {quien} cambian el mismo lugar de {a}: «{antes[:60]}». Junta las dos en una')
        # Ya está hecho si lo nuevo está y lo de antes no queda fuera de él. Un pedazo suelto pudo estar desde siempre: solo cuenta si
        # lleva dentro lo de antes, si llena sus renglones o si otra propuesta trae este mismo cambio. Si solo cambian los espacios,
        # tiene que estar con esos.
        nuevos = hallar(despues, t)
        if (nuevos and all(any(i <= x and y <= f for i, f in nuevos) for x, y in hallar(antes, t))
                and (hallar(antes, despues) or completo(despues, t) or c in self.otras)
                and (antes.split() != despues.split() or tal_cual(despues, t))):
            self.ya_estaba(f'{quien}: {a} ya decía lo nuevo')
            return
        # Al armar el repaso, además, tiene que estar letra por letra.
        veces = 0 if self.estricta and len(en_base) == 1 and base[ini:fin] != antes else len(en_base)
        if veces != 1:
            falla(f'{quien}: en {a} hay {veces} veces «{antes[:60]}», y tiene que haber una')
        if self.citado(a, base, ini, fin) and any(f <= ini or i >= fin for i, f in hallar(despues, base)):
            falla(f'{quien}: en {a}, «{antes[:60]}» está en lo que pone otra propuesta, y lo nuevo en otra parte: revisa si ya entró')
        hay = self.sin_citas(a, t, hallar(antes, t))
        if len(hay) != 1:
            falla(f'{quien}: en {a}, otra propuesta repite o mueve «{antes[:60]}». Junta las dos en una')
        self.lugares.setdefault(a, []).append((quien, ini, fin))
        # Se corta otra vez el renglón completo, no solo el pedazo nuevo.
        i, f = hay[0]
        arriba, abajo = t.rfind('\n', 0, i) + 1, f'{t}\n'.index('\n', f)
        nuevos = (t[arriba:i] + despues + t[f:abajo]).split('\n')
        self.cambiar(quien, a, t.count('\n', 0, arriba), t.count('\n', 0, abajo) + 1, nuevos)

    def agregar(self, quien, c):
        a, renglones = c['archivo'], renglones_de(self.abrir(quien, c['archivo']), True)
        titulos = titulos_de(self.textos[a])
        # `ini` y `fin`: entre qué renglones contaría como ya puesto. El mismo renglón en otra sección es otra cosa.
        ini, fin, donde = 0, len(renglones), len(renglones)
        if 'seccion' in c:
            ini, donde = self.seccion(quien, a, c['seccion'], 'nueva' in c)
            fin = donde
        elif 'tras' in c:
            lineas = [r for r, _, _ in renglones]
            son = [i for i, r in enumerate(lineas) if r.strip().startswith(c['tras'])]
            if len(son) > 1:
                empieza = [0, *itertools.accumulate(len(r) + 1 for r in lineas)]
                sitios = self.sin_citas(a, self.textos[a], [(empieza[i], empieza[i] + len(lineas[i])) for i in son])
                son = [empieza.index(p) for p, _ in sitios]
            if len(son) != 1:
                falla(f"{quien}: en {a} hay {len(son)} renglones que empiezan con «{c['tras']}», y tiene que haber uno")
            i = son[0]
            suyo, _, en_cerca = renglones[i]
            if en_cerca == '---':
                falla(f"{quien}: en {a}, «{c['tras']}» está en el encabezado entre --- del principio: ahí usa `reemplazar`")
            donde = i + 1
            # Si una tanda anterior alargó ese renglón y lo cortó, sus pedazos siguen siendo uno solo.
            if not self.estricta and not en_cerca:
                hasta = donde
                while hasta < len(lineas) and lineas[hasta].strip() and not interrumpe(lineas[hasta], True):
                    hasta += 1
                if cortar(' '.join([suyo, *map(str.strip, lineas[donde:hasta])])) == lineas[i:hasta]:
                    donde = hasta
            ini = donde
            fin = next((k for k, _, _ in titulos if k >= ini), fin)
            sigue = lineas[donde] if donde < len(lineas) else ''
            if not en_cerca and sigue.strip() and (sigue[0].isspace() or not interrumpe(sigue, bool(LISTA.match(suyo)) or suyo[:1].isspace())):
                falla(f"{quien}: en {a}, lo que empieza con «{c['tras']}» sigue en el renglón de abajo: usa el último de los suyos")
            if suyo.startswith('|') and sigue.startswith('|') and not c['contenido'].startswith('|'):
                falla(f"{quien}: en {a}, después de «{c['tras']}» sigue la tabla: solo puede entrar otra fila")
        elif titulos and not titulos_de(c['contenido']) and c not in self.otras:
            # Al final del archivo es en su última sección. Lo que trae títulos propios, o viene también en otra propuesta, se busca en
            # todo: después de entrar pudo quedar otra sección debajo.
            ini = titulos[-1][0]
        if self.tiene(a, c['contenido'], ini, fin):
            self.ya_estaba(f'{quien}: {a} ya lo decía')
        else:
            self.poner(quien, a, donde, c['contenido'])

    def solucion(self, quien, c):
        letras, n = ID_SOLUCION.fullmatch(c['id']).groups()
        fila = f"| {c['id']} | {c['sintoma']} | {c['tema']} |"
        renglones = self.abrir(quien, CATALOGO).split('\n')
        otra = self.ids.setdefault((letras, n), quien)
        if otra != quien:
            falla(f"{otra} y {quien} usan la {c['id']}: cambia el número de una")
        if any(re.match(rf'(?:\| *|\*\*|#+ +){letras}-0*{n} *[|·]', r, re.I) for r in renglones):
            if self.estricta or fila not in renglones or not self.tiene(CATALOGO, c['contenido']):
                falla(f"{quien}: la {c['id']} ya existe")
            self.ya_estaba(f"{quien}: la {c['id']} ya estaba")
            return
        # Cada catálogo tiene su forma: una sección por solución, como el de la plantilla, o párrafos bajo el tema de cada una.
        en_parrafos, aparte = any(re.match(r'\*\*[^\W\d_]+-\d+ · ', r) for r in renglones), c['contenido'].startswith('#')
        if en_parrafos == aparte:
            como = 'un párrafo que empieza con «**' if en_parrafos else 'una sección que empieza con «## '
            falla(f"{quien}: en este catálogo cada solución es {como}{c['id']} · »")
        tabla = next((i + 2 for i, r in enumerate(renglones[:-1]) if TABLA.fullmatch(r) and SEPARADOR.fullmatch(renglones[i + 1])), None)
        if tabla is None:
            falla(f'{quien}: no encuentro la tabla del catálogo, con sus columnas Id, Síntoma y Tema')
        final = next((i for i in range(tabla, len(renglones)) if not renglones[i].startswith('|')), len(renglones))
        # En orden de número entre las que llevan sus mismas letras; si es la primera con ellas, al final de la tabla.
        suyas = [(i, int(m[1])) for i in range(tabla, final) if (m := re.match(rf'\| *{letras}-(\d+) *\|', renglones[i], re.I))]
        renglones.insert(max((i + 1 for i, k in suyas if k < int(n)), default=suyas[0][0] if suyas else final), fila)
        self.textos[CATALOGO] = '\n'.join(renglones)
        donde = len(renglones) if aparte else self.seccion(quien, CATALOGO, c['tema'], 'nueva' in c)[1]
        self.poner(quien, CATALOGO, donde, c['contenido'])

    def seccion(self, quien, a, titulo, nueva):
        """Entre qué renglones va esa sección, sin su título. Si puede ser nueva y no está, la abre al final del archivo."""
        renglones, titulos = self.textos[a].split('\n'), titulos_de(self.textos[a])
        suyos = [(i, nivel) for i, nivel, t in titulos if t == titulo]
        if nueva and not suyos:
            self.textos[a] += f'\n\n## {titulo}'
            return len(renglones) + 2, len(renglones) + 2
        if len(suyos) != 1:
            falla(f'{quien}: en {a} hay {len(suyos)} secciones «{titulo}», y tiene que haber una')
        inicio, nivel = suyos[0]
        if nueva and any(t == titulo for _, _, t in titulos_de(self.antes[a] or '')):
            self.ya_estaba(f'{quien}: la sección «{titulo}» de {a} ya existía, y esto entra a su final')
        fin = next((i for i, n, _ in titulos if i > inicio and n <= nivel), len(renglones))
        while not renglones[fin - 1].strip():
            fin -= 1
        return inicio + 1, fin

    def poner(self, quien, a, donde, contenido):
        """Mete el contenido antes del renglón `donde`, con los renglones en blanco que hagan falta."""
        renglones, nuevos = renglones_de(self.textos[a], True), contenido.split('\n')
        arriba, abajo = ([r for r, _, _ in x] for x in (renglones[:donde], renglones[donde:]))
        if not renglones[donde - 1][2]:
            hueco_arriba = arriba[-1].strip() and not seguidos(arriba, nuevos)
            hueco_abajo = abajo and abajo[0].strip() and not seguidos(nuevos, abajo)
            nuevos = [*([''] if hueco_arriba else []), *nuevos, *([''] if hueco_abajo else [])]
        self.cambiar(quien, a, donde, donde, nuevos)

    def cambiar(self, quien, a, ini, fin, nuevos):
        """Pone esos renglones, cortados a lo ancho, en lugar de los que van de `ini` a `fin`."""
        como_esta = renglones_de(self.textos[a], True)
        renglones = [r for r, _, _ in como_esta]
        como_queda = renglones_de('\n'.join([*renglones[:ini], *nuevos, *renglones[fin:]]), True)
        # Lo de abajo tiene que seguir dentro o fuera de un bloque de código, como estaba.
        if como_queda[ini + len(nuevos) - 1][2] != como_esta[fin - 1][2]:
            falla(f'{quien}: {a} quedaría con una cerca de código sin cerrar')
        quietos = enteros(como_queda)
        puestos = [x for i in range(ini, ini + len(nuevos)) for x in ([como_queda[i][0]] if i in quietos else cortar(como_queda[i][0]))]
        self.textos[a] = '\n'.join([*renglones[:ini], *puestos, *renglones[fin:]])

    def cambian(self):
        return {a: t for a, t in self.textos.items() if t != self.antes[a]}

    def en_bytes(self, a):
        bom, salto, fin = self.forma[a]
        return (bom + (self.textos[a] + fin).replace('\n', salto)).encode()

    def guardar(self, salida):
        """O salen todos los archivos, o no sale ninguno."""
        a_medias = f'{salida}.a-medias'
        os.makedirs(a_medias)
        try:
            for a, crudo in [*((a, self.en_bytes(a)) for a in self.cambian()), *((a, crudo) for a, (crudo, _) in self.crudos.items())]:
                destino = os.path.join(a_medias, a)
                os.makedirs(os.path.dirname(destino), exist_ok=True)
                with open(destino, 'wb') as f:
                    f.write(crudo)
            if os.path.isdir(salida):
                os.rmdir(salida)
            os.rename(a_medias, salida)
        except BaseException:
            shutil.rmtree(a_medias, ignore_errors=True)
            raise


# ---------- El repaso ----------
# El nombre de una propuesta: el mismo que acepta el panel (hooks/texto.ts).
ID = re.compile(rf'(?:[{_LETRA}.-]{{1,80}}/)?[{_LETRA}.-]{{1,140}}')


def sin_repetir(pares):
    if len(dict(pares)) != len(pares):
        falla('el repaso trae dos veces la misma llave')
    return dict(pares)


def cargar(ruta):
    """Las entradas y la clave de un repaso. Se detiene con lo que el panel cortaría o no entendería."""
    # Las skills se leen de nuevo en cada orden.
    skill_de.cache_clear()
    contenido = leer(ruta, 'utf-8-sig')
    try:
        repaso = json.loads(contenido, object_pairs_hook=sin_repetir)
    except ValueError as e:
        falla(f'{ruta} no es un JSON completo: {e}')
    if not isinstance(repaso, dict) or list(repaso) != ['entradas'] or not isinstance(repaso['entradas'], dict):
        falla('un repaso lleva `entradas`, y nada más')
    corta = lambda v, tope: isinstance(v, str) and 0 < len(v.strip()) <= tope and not invisibles(v)
    skills = {}
    for quien, e in repaso['entradas'].items():
        if not ID.fullmatch(quien) or '..' in quien:
            falla(f'{ascii(quien)} no es el nombre de una propuesta')
        if not isinstance(e, dict) or set(e) - {'titulo', 'recomienda', 'motivo', 'cambios', 'nombres', 'texto'}:
            falla(f'{quien}: una entrada lleva `titulo`, `recomienda`, `motivo`, `cambios`, `nombres` y `texto`, y nada más')
        if 'titulo' in e and (not corta(e['titulo'], MAX_TITULO) or re.search(r'[`\n]', e['titulo'])):
            falla(f'{quien}: `titulo` es un renglón de 1 a {MAX_TITULO} letras, sin código; si el que trae la propuesta se entiende, no lo pongas')
        if e.get('recomienda') not in ('aprobar', 'luego', 'descartar'):
            falla(f'{quien}: `recomienda` es aprobar, luego o descartar')
        if not corta(e.get('motivo'), MAX_MOTIVO):
            falla(f'{quien}: el motivo va de 1 a {MAX_MOTIVO} letras, todas visibles')
        if not isinstance(e.get('texto'), str | None) or not isinstance(e.get('nombres', []), list):
            falla(f'{quien}: `texto` lo pone la herramienta y `nombres` es una lista')
        if not isinstance(e.get('cambios'), list) or (e['recomienda'] == 'aprobar' and not e['cambios']):
            falla(f'{quien}: `cambios` es una lista, y si recomienda aprobar no puede ir vacía')
        for i, c in enumerate(e['cambios']):
            revisar_cambio(quien, c)
            if c in e['cambios'][:i]:
                falla(f'{quien}: trae dos veces el mismo cambio')
            if c['tipo'] == 'skill' and (otra := skills.setdefault(c['nombre'], quien)) != quien:
                falla(f"{otra} y {quien} traen la misma skill «{c['nombre']}»: junta las dos en una")
        for n in e.get('nombres', []):
            if (not isinstance(n, dict) or set(n) != {'nombre', 'comprobado', 'como'} or type(n['comprobado']) is not bool
                    or not corta(n['nombre'], MAX_NOMBRE) or not corta(n['como'], MAX_COMO)):
                falla(f'{quien}: cada nombre lleva `nombre` (hasta {MAX_NOMBRE} letras), `comprobado` y `como` (hasta {MAX_COMO})')
    return repaso['entradas'], huella(contenido)[:8]


def en_el_buzon():
    """Los ids de lo que hay en el buzón, contado como lo cuenta el panel."""
    raiz = os.path.join(BT, 'buzon')
    carpetas = [d for d in os.listdir(raiz) if os.path.isdir(os.path.join(raiz, d)) and d[0] != '_' and d.lower() != 'descartadas']
    return {(f'{d}/' if d else '') + f[:-3] for d in ['', *carpetas] for f in os.listdir(os.path.join(raiz, d))
            if f.lower().endswith('.md') and f.lower() != 'plantilla.md' and os.path.isfile(os.path.join(raiz, d, f))}


def de_dos_en_dos(entradas):
    """Él puede aprobar una hoy y otra mañana: cada par que comparte un archivo tiene que quedar igual en los dos órdenes."""
    def tanda(quien, de=None):
        copia = Copia(de=de, otras=[e for q, e in entradas.items() if q != quien])
        copia.aplicar(quien, entradas[quien])
        return copia

    # Las skills no se cruzan: dos entradas no traen la misma, y sus archivos no se cambian de otra manera.
    toca = {q: {c.get('archivo', CATALOGO) for c in e['cambios'] if c['tipo'] != 'skill'} for q, e in entradas.items()}
    solas = {q: tanda(q) for q in entradas}
    for a, b in itertools.combinations(entradas, 2):
        if not toca[a] & toca[b]:
            continue
        no = f'{a} y {b} no se pueden aprobar por separado'
        try:
            dos = tanda(b, solas[a]), tanda(a, solas[b])
        except SystemExit as x:
            falla(f"{no}: {str(x.code).removeprefix('ALTO: ').removesuffix('. Junta las dos en una')}. Junta las dos en una")
        for f in sorted(toca[a] | toca[b]):
            # El orden en que entran y dónde se cortan los renglones no dicen nada; bajo qué quedó cada palabra, sí.
            if bajo_que(dos[0].textos[f]) != bajo_que(dos[1].textos[f]):
                falla(f'{no}: según cuál apruebe primero, {f} queda distinto. Junta las dos en una')


def poner_texto(ruta):
    if dentro_de_bt(ruta):
        falla('el repaso se arma fuera de la base y se lleva al buzón ya terminado: si no, el piloto lo vería a medias')
    entradas, _ = cargar(ruta)
    for quien, e in entradas.items():
        e['texto'] = texto_de(e)
        se_lee(quien, e['texto'] or '')
        # Cada una tiene que poder aplicarse sola: él puede aprobar esa y no las demás.
        Copia(estricta=True).aplicar(quien, e)
        en_tandas([quien], entradas)
    juntas = Copia()
    for quien, e in entradas.items():
        juntas.aplicar(quien, e)
    de_dos_en_dos(entradas)
    contenido = json.dumps({'entradas': entradas}, ensure_ascii=False, indent=1) + '\n'
    a_medias = f'{ruta}.a-medias'
    try:
        with open(a_medias, 'w', encoding='utf-8', newline='\n') as f:
            f.write(contenido)
        os.replace(a_medias, ruta)
    finally:
        if os.path.exists(a_medias):
            os.remove(a_medias)
    print(f'{len(entradas)} entradas con su texto; todas se pueden aplicar: solas, juntas y de dos en dos.')
    print(f'Dile al piloto: repaso {os.path.basename(ruta)}, clave {huella(contenido)[:8]}.')
    if os.path.isdir(os.path.join(BT, 'buzon')):
        hay = en_el_buzon()
        for que, cuales in (('Siguen en el buzón y no están en el repaso', hay - set(entradas)), ('Ya no están en el buzón', set(entradas) - hay)):
            if cuales:
                print(f"{que}: {', '.join(sorted(cuales))}")


# El candado enseña completo lo que cambia, y si no cabe en su ventana no aplica nada: 2500 renglones de 80 letras, con títulos y
# avisos. Aquí el tope es menor porque sus avisos no se conocen.
TOPE_DE_VENTANA, ANCHO_DE_VENTANA = 2400, 80
GIT = next((g for v in ('ProgramFiles', 'ProgramFiles(x86)') if os.path.isfile(g := os.path.join(os.environ.get(v, ''), 'Git', 'cmd', 'git.exe'))), '')


def diferencias(parejas):
    """De cada pareja (lo que hay, lo que habría), los renglones que enseña el candado: los del mismo `git diff`, con sus opciones."""
    bloque = []
    for viejo, nuevo in parejas:      # como el candado si no hay git: del primer renglón distinto al último
        v, n = ([r.rstrip('\r') for r in t.removesuffix('\n').split('\n')] for t in (viejo, nuevo))
        a = next((i for i, (x, y) in enumerate(zip(v, n)) if x != y), min(len(v), len(n)))
        z = next((i for i, (x, y) in enumerate(zip(v[a:][::-1], n[a:][::-1])) if x != y), min(len(v), len(n)) - a)
        bloque.append(['@@', *v[a:len(v) - z], *n[a:len(n) - z]])
    if not parejas or not os.path.isfile(GIT):
        return bloque
    with tempfile.TemporaryDirectory(prefix='repaso-', ignore_cleanup_errors=True) as raiz:
        for lado, cual in (('a', 0), ('b', 1)):
            os.mkdir(os.path.join(raiz, lado))
            for i, p in enumerate(parejas):
                with open(os.path.join(raiz, lado, f'{i:04}'), 'w', encoding='utf-8', newline='') as f:
                    f.write(p[cual])
        limpio = {k: v for k, v in os.environ.items() if not k.upper().startswith('GIT_')} | {'GIT_CONFIG_GLOBAL': 'NUL', 'GIT_CONFIG_NOSYSTEM': '1'}
        r = subprocess.run([GIT, '-c', 'core.fsmonitor=false', '-c', 'diff.external=', '--no-pager', 'diff', '--no-color', '--no-ext-diff', '--no-textconv',
                            '--no-prefix', '--text', '--no-index', '-U1', '--', 'a', 'b'], cwd=raiz, env=limpio, capture_output=True, timeout=60)
    if r.returncode not in (0, 1):
        return bloque
    salen, van = [[] for _ in parejas], None
    for x in r.stdout.decode('utf-8', 'replace').split('\n'):
        if x.startswith('diff --git a/'):
            van, dentro = salen[int(x[13:17])], False
        elif x.startswith('@@'):
            van.append('@@')
            dentro = True
        elif x and dentro:
            van.append(x[1:])
    return salen


def alto(r):
    """Cuántos renglones de esa ventana ocupa uno. Para el candado un emoji son dos letras anchas."""
    largo = 2 + len(r.rstrip('\r')) + 7 * r.count('\t') + sum(3 if c > '\uffff' else c >= '\u1100' for c in r)
    return -(-largo // ANCHO_DE_VENTANA)


def altos(parejas):
    """Cuántos ocupa cada archivo: entero si es nuevo; si no, lo que cambia con un renglón de cada lado."""
    cambian = iter(diferencias([p for p in parejas if p[0] is not None]))
    return [6 + sum(alto(r) for r in (nuevo.removesuffix('\n').split('\n') if viejo is None else next(cambian))) for viejo, nuevo in parejas]


def lo_que_sale(copia):
    """Cada archivo que cambia: su nombre, lo que decía (None si es nuevo) y lo que va a decir, con sus saltos como están."""
    def de_skill(crudo):
        return crudo.decode('utf-8-sig', 'replace')

    def de_bt(texto):
        return None if texto is None else f'{texto}\n'

    return [*((a, de_bt(copia.antes[a]), de_bt(t)) for a, t in copia.cambian().items()),
            *((a, None if hoy is None else de_skill(hoy), de_skill(crudo)) for a, (crudo, hoy) in copia.crudos.items())]


# Los títulos y avisos de la ventana, una vez por carpeta.
ENCABEZADO = 30


def ocupa_de(copia):
    return ENCABEZADO + sum(altos([(viejo, t) for _, viejo, t in lo_que_sale(copia)]))


def cuando_mucho(parejas):
    """Lo más que podrían ocupar: todo lo que había y todo lo nuevo, y sobre cada renglón el aviso de dónde está."""
    return sum(8 + sum(1 + alto(r) for t in p if t is not None for r in t.split('\n')) for p in parejas)


def cabe(copia):
    """¿Cabe en la ventana? La cuenta exacta corre git, y tarda: solo se hace si contando de más se pasa."""
    return (ENCABEZADO + cuando_mucho([(viejo, t) for _, viejo, t in lo_que_sale(copia)]) <= TOPE_DE_VENTANA
            or ocupa_de(copia) <= TOPE_DE_VENTANA)


def en_tandas(van, entradas):
    """Las propuestas repartidas en las menos carpetas que se pueda; dentro de cada una, en el orden del repaso."""
    def aplicadas(suyas, de=None):
        copia = Copia(de=de, otras=[e for q, e in entradas.items() if q not in suyas])
        for quien in suyas:
            copia.aplicar(quien, entradas[quien])
        return copia

    if cabe(aplicadas(van)):
        return [van]
    # Las que traen un mismo cambio van juntas: en otra carpeta habría que reconocerlo entre lo que ya pusieron las demás.
    grupos = []
    for quien in van:
        iguales = [g for g in grupos if any(c in entradas[q]['cambios'] for q in g for c in entradas[quien]['cambios'])]
        grupos = [g for g in grupos if g not in iguales] + [[*sum(iguales, []), quien]]
    # Si juntas no caben se prueban por separado, y el ensayo del final dice si se puede.
    piezas = [(suyas, ocupa_de(aplicadas(suyas))) for suyas in (sorted(g, key=van.index) for g in grupos)]
    piezas = [x for suyas, n in piezas for x in ([(suyas, n)] if n <= TOPE_DE_VENTANA or len(suyas) == 1 else [([q], ocupa_de(aplicadas([q]))) for q in suyas])]
    piezas.sort(key=lambda p: van.index(p[0][0]))
    for suyas, ocupa in piezas:
        if ocupa > TOPE_DE_VENTANA:
            falla(f'{suyas[0]}: ocuparía {ocupa} renglones en la ventana del candado, que enseña hasta {TOPE_DE_VENTANA}. Recórtala o pártela en dos')

    def en_la_primera_que_quepa(piezas):
        carpetas = []
        for suyas, ocupa in piezas:
            cabe = next((c for c in carpetas if c[0] + ocupa - ENCABEZADO <= TOPE_DE_VENTANA), None)
            if cabe:
                cabe[0] += ocupa - ENCABEZADO
                cabe[1] += suyas
            else:
                carpetas.append([ocupa, [*suyas]])
        return sorted((sorted(suyas, key=van.index) for _, suyas in carpetas), key=lambda c: van.index(c[0]))

    # En el orden del repaso; o las grandes primero, si así salen menos carpetas.
    tandas = min(en_la_primera_que_quepa(piezas), en_la_primera_que_quepa(sorted(piezas, key=lambda p: -p[1])), key=len)
    # Carpeta por carpeta tiene que quedar lo mismo que todas a la vez.
    if len(tandas) > 1:
        no, juntas, copia = 'no se pueden repartir en carpetas', aplicadas(van), None
        for suyas in tandas:
            try:
                copia = aplicadas(suyas, copia)
            except SystemExit as x:
                falla(f"{no}: {str(x.code).removeprefix('ALTO: ')}. Junta en una las que cambian ese archivo")
        for a in juntas.textos:
            if bajo_que(copia.textos[a]) != bajo_que(juntas.textos[a]):
                falla(f'{no}: {a} quedaría distinto que si entraran a la vez. Junta en una las que lo cambian')
    return tandas


def sin_aplicar(archivos):
    """Las carpetas ya preparadas que traen alguno de estos archivos y siguen sin aplicarse."""
    def bytes_de(*partes):
        ruta = os.path.join(BT, *partes)
        if os.path.isfile(ruta):
            with open(ruta, 'rb') as f:
                return f.read()

    raiz = os.path.join(BT, 'buzon', '_curacion')
    return [d for d in (sorted(os.listdir(raiz)) if os.path.isdir(raiz) else [])
            if any(bytes_de('buzon', '_curacion', d, a) not in (None, bytes_de(a)) for a in archivos)]


def armar(ruta, salida, pedidas, clave, todo):
    """Aplica en memoria lo pedido (o todo, si `pedidas` es None) y lo deja en la carpeta de salida."""
    entradas, suya = cargar(ruta)
    if clave not in (None, suya):
        falla(f'la clave de este repaso es {suya}, no {clave}. No se usa, y se le dice al piloto')
    salida = os.path.abspath(salida)
    if dentro_de_bt(salida):
        falla('la salida va fuera de la base')
    if os.path.exists(salida) and (not os.path.isdir(salida) or os.listdir(salida)):
        falla(f'{salida} no está vacía')
    if os.path.exists(f'{salida}.a-medias'):
        falla(f'{salida}.a-medias quedó de un intento interrumpido: revísala y quítala')
    for quien, e in entradas.items():
        if e['cambios'] and e.get('texto') is None:
            falla(f'{quien}: le falta su texto. Corre primero la orden `texto`')
    ids = [q for q, _ in pedidas or []]
    for quien, h in pedidas or []:
        if ids.count(quien) > 1:
            falla(f'{quien} está pedida dos veces')
        if quien not in entradas:
            falla(f'{quien} no está en el repaso')
        if not entradas[quien]['cambios']:
            falla(f'{quien}: no trae nada que aplicar')
        if huella(entradas[quien]['texto']) != h:
            falla(f'{quien}: la huella no coincide. No se usa, y se le dice al piloto')
    van = [q for q in entradas if pedidas is None or q in dict(pedidas)]
    copia = Copia(otras=[e for q, e in entradas.items() if q not in van])
    for quien in van:
        e = entradas[quien]
        # Lo que se aplica tiene que ser, palabra por palabra, lo que el piloto leyó, y él tuvo que poder leerlo completo.
        if texto_de(e) != e.get('texto'):
            cambio = ': un archivo de su skill, o la de la biblioteca, cambió' if any(c['tipo'] == 'skill' for c in e['cambios']) else ''
            falla(f'{quien}: sus `cambios` no dicen lo mismo que su `texto`{cambio}')
        se_lee(quien, e['texto'] or '')
        copia.aplicar(quien, e)
    salen = lo_que_sale(copia)
    tandas = [] if cabe(copia) else en_tandas(van, entradas)
    if tandas:
        no_cabe = (f'ocuparía {ocupa_de(copia)} renglones en la ventana del candado, que enseña hasta {TOPE_DE_VENTANA}. Va en {len(tandas)} carpetas, una a la vez: '
                   'se prepara, él la aplica y se cierra antes de preparar la que sigue.\n'
                   + '\n'.join(f"  {i}. {' '.join(suyas)}" for i, suyas in enumerate(tandas, 1)))
        if pedidas is not None:
            falla(no_cabe)
        print(f'OJO: si las aprobara todas juntas, {no_cabe}')
    copia.guardar(salida)
    for a, viejo, t in salen:
        antes, despues = ([] if x is None else x.removesuffix('\n').split('\n') for x in (viejo, t))
        d = list(difflib.unified_diff(antes, despues, lineterm='', n=0))[2:]
        mas, menos = (sum(r.startswith(s) for r in d) for s in '+-')
        print(f"{a}: {len(antes)} -> {len(despues)} renglones (+{mas} -{menos}){' NUEVO' if viejo is None else ''}")
        if todo:
            print('\n'.join(d), '\n')
    for x in copia.ya:
        print(f'Ya estaba. {x}')
    for d in sin_aplicar([a for a, _, _ in salen]):
        print(f'OJO: buzon\\_curacion\\{d} trae cambios sin aplicar en estos mismos archivos. Va una sola carpeta con todo: si no, una borra a la otra.')
    print(f'{len(van)} propuestas, {len(salen)} archivos en {salida}. Repaso {os.path.basename(ruta)}, clave {suya}.')
    if pedidas is None:
        print('ENSAYO de todo el repaso, sin aprobación: esto no se lleva a la base.')


def correr(args):
    global BT
    dada = None
    if '--base' in args:
        i = args.index('--base')
        args, dada = args[:i] + args[i + 2:], ' '.join(args[i + 1:i + 2])
        if not dada or dada.startswith('--'):
            sys.exit(__doc__)
    opciones = [a for a in args if a.startswith('--')]
    orden, *resto = [a for a in args if not a.startswith('--')] or ['']
    claves = [o.removeprefix('--clave=') for o in opciones if o.startswith('--clave=')]
    if len(claves) > 1 or any(o != '--todo' and not o.startswith('--clave=') for o in opciones):
        sys.exit(__doc__)
    clave, todo = next(iter(claves), None), '--todo' in opciones
    if orden:
        BT = hallar_base(dada)
    if orden == 'texto' and len(resto) == 1 and not opciones:
        poner_texto(resto[0])
    elif orden == 'ensayar' and len(resto) == 2:
        armar(*resto, None, clave, todo)
    elif orden == 'preparar' and len(resto) >= 2:
        if len(resto) == 2:
            falla('di qué propuestas aprobó el piloto, cada una con su huella: id=huella')
        pedidas = [tuple(a.split('=', 1)) if '=' in a else falla(f'a {a} le falta su huella') for a in resto[2:]]
        armar(*resto[:2], pedidas, clave, todo)
    else:
        sys.exit(__doc__)


def principal(args):
    try:
        correr(args)
    except OSError as e:
        falla(f'no pude con {e.filename}: {e.strerror}')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    principal(sys.argv[1:])
