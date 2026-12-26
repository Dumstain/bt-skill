// En cuántos mensajes distintos ha usado el piloto cada palabra, y en qué frases. Sirve para elegir las que anuncian una skill.
// Solo lee las conversaciones guardadas en esta computadora: no guarda ni manda nada. Usa hilos.mjs, que está al lado.
import { argumentos, aviso, conversaciones, huella, llano, mensajes, morir, pedazo } from './hilos.mjs';

const AYUDA = `En cuántos mensajes distintos has usado cada palabra.

  node palabras.mjs video tráiler "página web"      solo cuenta; las de dos palabras, entre comillas
  node palabras.mjs tablero --frases 15             además enseña hasta 15 pedazos de cada una
  --carpeta   otra carpeta de conversaciones

Busca la palabra completa y su plural, sin fijarse en acentos ni mayúsculas.
Tapa los correos y claves que reconoce, no los nombres (hilos.mjs --ayuda dice qué no reconoce): lo que enseña no se copia a una skill.`;

const o = argumentos(['frases', 'carpeta'], AYUDA);
const LETRA = '[\\p{L}\\p{N}]';
const buscadas = o._.map((palabra) => {
  const partes = llano(palabra.normalize('NFC')).toLowerCase().match(/[\p{L}\p{N}]+/gu) || morir(AYUDA);
  const conPlural = partes.map((p) => `(?:${p}(?:e?s)?${p.endsWith('z') ? `|${p.slice(0, -1)}ces` : ''})`);
  return { palabra, re: new RegExp(`(?<!${LETRA})${conPlural.join('[^\\p{L}\\p{N}]+')}(?!${LETRA})`, 'iu'), hay: [] };
});
if (!buscadas.length) morir(AYUDA);

const vistos = new Set(); // el mismo mensaje puede estar en varias conversaciones: cuenta una vez
const fallaron = [];
for (const c of conversaciones(o, fallaron)) {
  try {
    for (const { t, fecha } of mensajes(c.ruta, true)) {
      const k = huella(t);
      if (vistos.has(k)) continue;
      vistos.add(k);
      const plano = llano(t);
      for (const b of buscadas) {
        const i = plano.search(b.re);
        if (i >= 0) b.hay.push({ proyecto: c.proyecto, fecha: fecha.slice(0, 10), frase: o.frases ? pedazo(t, Math.max(0, i - 60), i + 80) : '' });
      }
    }
  } catch (e) { fallaron.push(`${c.id} (${e.code || e.message})`); }
}
console.log(`${vistos.size} mensajes distintos`);
for (const { palabra, hay } of buscadas) {
  console.log(`\n${palabra}: ${hay.length} mensajes en ${new Set(hay.map((h) => h.proyecto)).size} carpetas`);
  const n = Math.min(hay.length, Number(o.frases || 0));
  for (let i = 0; i < n; i++) { // repartidos en el tiempo, no solo los primeros
    const h = hay[Math.floor((i * hay.length) / n)];
    console.log(`  ${h.fecha} ${h.proyecto.slice(-20)}: …${h.frase}…`);
  }
}
if (fallaron.length) console.log(aviso(fallaron));
