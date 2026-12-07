# Catálogo de problemas y soluciones

Antes de pelear con un problema, búscalo aquí por su síntoma. Si lo resuelves y no estaba, déjalo en el buzón como
«problema y solución». Si una solución de aquí te sirvió, dilo en la retrospectiva: así se cuenta cuántas veces se
reutiliza. Resolver una vez y reutilizar muchas es una de las formas más claras de gastar menos.

Cada entrada dice cómo se ve, por qué pasa, cómo se arregla y cómo comprobar que quedó. «Visto» dice dónde y cuándo.

| Id | Síntoma (búscalo por estas palabras) | Tema |
|---|---|---|
| EJ-1 | (Ejemplo inventado) El script falla con «archivo no encontrado» solo cuando la ruta tiene espacios | Terminal |

## EJ-1 · (Ejemplo inventado) El script falla solo con rutas con espacios

- **Síntoma:** `archivo no encontrado` al ejecutar un script, aunque la ruta existe. Con otra carpeta sin espacios funciona.
- **Causa:** la ruta se pasó sin comillas y la terminal la partió en dos argumentos.
- **Solución:** poner la ruta entre comillas, o guardar el script en un archivo y ejecutarlo desde ahí.
- **Cómo comprobar:** repetir el comando con una carpeta de prueba que tenga espacios en el nombre; debe funcionar.
- **Visto:** ejemplo de formato. Borra esta entrada cuando tengas la primera real.
