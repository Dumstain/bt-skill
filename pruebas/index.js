// Punto de entrada para "node --test pruebas": desde Node 21 un directorio ya no se recorre solo.
// En Node 18 y 20 "node --test pruebas" ya encuentra los tres archivos .test.mjs por sí mismo, así que aquí no se importan
// otra vez (correría todo dos veces). Al correr uno solo de ellos, este archivo no hace falta.
'use strict';
if (Number(process.versions.node.split('.')[0]) >= 21) {
  import('./setup.test.mjs');
  import('./candado.test.mjs');
  import('./panel.test.mjs');
}
