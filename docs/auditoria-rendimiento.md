# Auditoría de rendimiento de Motoservicio A&R

4 de diciembre de 2026 · Next.js App Router · Referencia de Git `86c35ad`

**Nota de integración en main.** Las mediciones se tomaron antes de incorporar `a9b705e`. Ese commit trasladó los proveedores de la tienda a `StorefrontShell`, añadió una pantalla de carga para administración y cambió la consulta de las insignias y el renderizado de la barra lateral. Los hallazgos sobre el panel describen la versión que se midió.

Las 20 tarjetas del catálogo pasaron de 20 a 1 GET de ofertas. Al cerrar el carrito, las tarjetas con trabajo pasaron de 20 a 0.

Los controles conservaron las reglas de precio y los datos públicos continúan actualizándose al volver a montar una lista. El beneficio más consistente es la reducción del trabajo al hidratar y al cambiar el estado del carrito.

La primera portada móvil registró LCP 6.060 → 9.000 ms. En otra visita con el servidor ya activo registró 1.260 → 864 ms. El coste de inicio del servidor y la variabilidad entre cargas limitan la conclusión sobre velocidad de pintura.

Portada → primera tarjeta visible. 1261, 1911, 1396 ms antes y 1314, 1253, 869 ms después. Medianas de 1396 y 1253 ms.

Con tres cargas alternadas del catálogo móvil por versión, la mediana de FCP pasó de 792 a 564 ms y la de LCP de 2.480 a 2.512 ms.

Los registros de Chrome, los recuentos y las métricas de Lighthouse acompañan este informe. [Mediciones del laboratorio](./mediciones-rendimiento.json)

## Diagnóstico y alcance

La ráfaga más costosa en número de lecturas empezaba después de hidratar el catálogo. Cada tarjeta llamaba a una API que leía todas las ofertas activas. Otra cadena independiente unía el modal del carrito con las 20 tarjetas. Eliminar ambas redujo trabajo de red y de React incluso en páginas que el router ya había visitado.

Se inspeccionaron 39 páginas y 95 manejadores de ruta del App Router, sus layouts, consultas, hooks y dependencias. Se ejercitaron las rutas públicas en Chrome. Administración se evaluó mediante código y tamaños compilados. No se ejecutaron operaciones sobre pedidos reales.

El layout raíz conserva los proveedores. El catálogo y la ficha tienen loading.tsx. La portada obtiene cuatro conjuntos independientes con Promise.all y usa revalidación de una hora. La ficha comparte la lectura del producto entre metadata y página con React.cache. El único router.refresh() encontrado está tras el login administrativo. Las trazas de catálogo no sugieren un ciclo global de refresh.

Los Link públicos mantienen el prefetch de producción de Next. La búsqueda del catálogo usa historial del navegador, estado de filtros y debounce de 400 ms. El cierre del panel móvil mantiene su transición. Los tiempos de esas acciones incluyen sus esperas deliberadas cuando el criterio de fin es la desaparición del panel.

## Solicitudes y actualizaciones por interacción

Un montaje de página o una apertura/cierre en Chrome. Las dos últimas filas cuentan fibras de tarjetas, las demás cuentan peticiones.

- **Ofertas al abrir catálogo · 390 px** — 20 → 1
- **Ofertas al abrir portada · 390 px** — 12 → 1
- **Configuración al abrir portada · 390 px** — 3 → 1
- **PUT al entrar con carrito vacío · 390 px** — 2 → 0
- **Combos flotantes en catálogo · 390 px** — 1 → 0
- **Lecturas de productos en URL con búsqueda** — 2 → 1
- **Tarjetas con trabajo al abrir carrito** — 20 → 0
- **Tarjetas con trabajo al cerrar carrito** — 20 → 0

## Carga por ruta y ancho

Comparación inicial de red y renders, previa al ajuste final de prioridad de imagen. Una visita por combinación. La flecha indica antes → después. La redirección de categoría se mide sobre el documento de destino.

- **/ · 390 px** — TTFB ms 307 → 6392 · FCP ms 3016 → 7424 · LCP ms 6060 → 9000 · CLS 0.0002 → 0.1814 · Bloqueo CDP ms 645 → 1237 · JS KiB 232,5 → 325,5
- **/products · 390 px** — TTFB ms 82 → 95 · FCP ms 488 → 604 · LCP ms 1976 → 3496 · CLS 0.0003 → 0.0003 · Bloqueo CDP ms 245 → 315 · JS KiB 355 → 343,3
- **/products · 1280 px** — TTFB ms 49 → 206 · FCP ms 1300 → 2812 · LCP ms 4340 → 5176 · CLS 0.0028 → 0.0028 · Bloqueo CDP ms 293 → 579 · JS KiB 358,4 → 346,7
- **/products?category=frenos · 390 px** — TTFB ms 125 → 189 · FCP ms 420 → 736 · LCP ms 1552 → 1360 · CLS 0.0018 → 0 · Bloqueo CDP ms 118 → 69 · JS KiB 355 → 343,3
- **/combos · 390 px** — TTFB ms 12 → 15 · FCP ms 672 → 596 · LCP ms 1760 → 872 · CLS 0 → 0.0003 · Bloqueo CDP ms 149 → 105 · JS KiB 322,3 → 318
- **/taller · 390 px** — TTFB ms 14 → 13 · FCP ms 432 → 532 · LCP ms 432 → 532 · CLS 0.0003 → 0 · Bloqueo CDP ms 17 → 87 · JS KiB 325,1 → 321
- **/about · 390 px** — TTFB ms 8 → 19 · FCP ms 460 → 516 · LCP ms 460 → 516 · CLS 0.0002 → 0.0002 · Bloqueo CDP ms 8 → 124 · JS KiB 317,5 → 313,1
- **/ · 1280 px** — TTFB ms 39 → 19 · FCP ms 1132 → 1340 · LCP ms 2252 → 1340 · CLS 0.0001 → 0.0026 · Bloqueo CDP ms 209 → 485 · JS KiB 332,5 → 328,8
- **/products?q=freno · 390 px** — TTFB ms 139 → 62 · FCP ms 1180 → 584 · LCP ms 2748 → 1856 · CLS 0.0219 → 0.0177 · Bloqueo CDP ms 410 → 478 · JS KiB 355 → 343,3
- **/products/category/frenos · 390 px** — TTFB ms 74 → 55 · FCP ms 540 → 676 · LCP ms 1508 → 1372 · CLS 0.0003 → 0.0003 · Bloqueo CDP ms 198 → 62 · JS KiB 355 → 343,3
- **Ficha de bomba de freno · 390 px** — TTFB ms 18 → 15 · FCP ms 416 → 344 · LCP ms 1328 → 1052 · CLS 0.0004 → 0.0003 · Bloqueo CDP ms 272 → 49 · JS KiB 347,2 → 335,4

## Recursos y CPU observados

Comparación inicial, previa al ajuste final de prioridad de imagen. Una visita por combinación. La flecha indica antes → después. Bytes de recursos completados; tamaños acumulados y memoria observados en el momento de la lectura.

- **/ · 390 px** — HTML KiB 48,2 → 44,2 · Imágenes KiB 80,1 → 80,1 · Script ms 1.457 → 1.439 · Heap MiB 7,7 → 10,1
- **/products · 390 px** — HTML KiB 34,5 → 34,7 · Imágenes KiB 160,5 → 160,5 · Script ms 656 → 1.091 · Heap MiB 15,3 → 11,4
- **/products · 1280 px** — HTML KiB 34,5 → 34,7 · Imágenes KiB 270,8 → 270,8 · Script ms 605 → 501 · Heap MiB 22,8 → 14,1
- **/products?category=frenos · 390 px** — HTML KiB 26,1 → 26,4 · Imágenes KiB 74,8 → 74,8 · Script ms 402 → 347 · Heap MiB 13,6 → 20,5
- **/combos · 390 px** — HTML KiB 18,6 → 18,8 · Imágenes KiB 107,1 → 107,1 · Script ms 273 → 192 · Heap MiB 19 → 25,8
- **/taller · 390 px** — HTML KiB 11,3 → 11,5 · Imágenes KiB 8 → 8 · Script ms 181 → 197 · Heap MiB 19,7 → 31,6
- **/about · 390 px** — HTML KiB 16,1 → 16,1 · Imágenes KiB 0,7 → 0,7 · Script ms 204 → 437 · Heap MiB 13,2 → 14,7
- **/ · 1280 px** — HTML KiB 48,2 → 44,2 · Imágenes KiB 336,2 → 336,2 · Script ms 499 → 341 · Heap MiB 11,6 → 23,8
- **/products?q=freno · 390 px** — HTML KiB 34,7 → 35 · Imágenes KiB 216 → 216 · Script ms 971 → 653 · Heap MiB 10,9 → 11,8
- **/products/category/frenos · 390 px** — HTML KiB 26,1 → 26,4 · Imágenes KiB 74,8 → 74,8 · Script ms 408 → 305 · Heap MiB 17 → 15,3
- **Ficha de bomba de freno · 390 px** — HTML KiB 24,7 → 24,7 · Imágenes KiB 120,2 → 120,2 · Script ms 358 → 242 · Heap MiB 21,1 → 14,2

## Tiempo hasta la respuesta observada

Una interacción por versión en el guion de prueba. Búsqueda termina al recibir la API; el resto usa estado del DOM. El clic del modal se validó por su clase de visibilidad.

- **menú abrir** — 56 → 93 ms
- **menú cerrar** — 32 → 105 ms
- **catálogo SPA** — 953 → 1701 ms
- **regreso a portada** — 510 → 429 ms
- **filtros abrir** — 107 → 88 ms
- **filtros cerrar** — 413 → 342 ms
- **búsqueda** — 1440 → 1493 ms
- **abrir carrito** — 282 → 70 ms
- **cerrar carrito** — 70 → 35 ms

## Lighthouse móvil del catálogo

Auditoría móvil simulada de /products. Una ejecución por versión; una celda sin medición identifica una auditoría no disponible.

- **LCP (ms)** — 9.167 → 6.736
- **FCP (ms)** — 1.638 → 1.688
- **TBT (ms)** — 6.862 → 7.922
- **CLS** — 0,0008 → 0,0008
- **Speed Index (ms)** — 7.078 → 8.522

## Tamaño del bundle de producción

Informe de next build. El tamaño propio de una ruta se informa separado de sus dependencias compartidas.

- **/** — Propio antes 20.4 kB · Propio después 18.3 kB · First Load antes 193 kB · First Load después 192 kB
- **/products** — Propio antes 149 B · Propio después 149 B · First Load antes 177 kB · First Load después 177 kB
- **/products/[id]** — Propio antes 30.6 kB · Propio después 23 kB · First Load antes 155 kB · First Load después 156 kB
- **/combos** — Propio antes 5.08 kB · Propio después 5.25 kB · First Load antes 167 kB · First Load después 167 kB
- **/about** — Propio antes 179 B · Propio después 179 B · First Load antes 112 kB · First Load después 112 kB
- **/taller** — Propio antes 388 B · Propio después 388 B · First Load antes 103 kB · First Load después 103 kB
- **/admin/analytics** — Propio antes 116 kB · Propio después 116 kB · First Load antes 482 kB · First Load después 482 kB
- **/admin/meli** — Propio antes 33.5 kB · Propio después 33.5 kB · First Load antes 448 kB · First Load después 448 kB
- **/admin/products** — Propio antes 43.9 kB · Propio después 43.9 kB · First Load antes 448 kB · First Load después 448 kB

## Catálogo móvil con versiones alternadas

Mediana de tres cargas por versión, Chrome de escritorio a 390 px y caché HTTP de navegador vacía. El orden de puertos alternó 1–2–2–1–1–2 y todas las muestras mostraron 20 artículos.

- **TTFB (ms)** — Antes 72 · Después 64
- **FCP (ms)** — Antes 792 · Después 564
- **LCP (ms)** — Antes 2.480 · Después 2.512
- **Bloqueo CDP (ms)** — Antes 489 · Después 168
- **JS transferido (KiB)** — Antes 355,9 · Después 343,4

## Método y límites de lectura

Base de Git 86c35ad. Compilación de Next 15.5.18 con React 19.1.0, Windows, Chrome headless local, sin simulación de pérdida de red en las pasadas CDP. Viewports de 390 × 860 y 1280 × 860, DPR 1. Móvil equivale a ancho reducido en Chrome de escritorio. El servidor local accedió a la base configurada para lecturas de catálogo.

Comparación fría de documento. Se vació la caché HTTP del navegador antes de cada visita y se leyó la métrica unos cinco segundos después de que el documento estuviera listo. Las cachés del proceso, CDN de imágenes y del sistema operativo pueden diferir. FCP y LCP son tiempos desde el inicio de la navegación. TTFB aquí mide desde requestStart hasta responseStart de la respuesta final, incluido el servidor.

JS e imágenes representan el cuerpo codificado de recursos completados y observables dentro de esa ventana. Next informa First Load JS con su propia agrupación de chunks. Las cifras miden conceptos distintos. CPU de scripts y heap de V8 pertenecen al documento en la muestra de DevTools y pueden variar por compilación, prefetch y recolección de basura. No hay atribución precisa de memoria a un componente.

Bloqueo CDP suma el exceso sobre 50 ms de las tareas largas observadas en la ventana. CLS en CDP acumula cambios sin interacción reciente durante esa ventana. Lighthouse aplica sus propias ventanas y simulación. Para los renders se instaló el hook de DevTools y se contaron fibras memoizadas de tarjetas con trabajo en commits durante apertura/cierre. Se excluyeron subárboles conservados por referencia.

INP de usuarios reales requiere datos de campo. Este informe mide clics de laboratorio y duración hasta la condición visible o respuesta HTTP; no dispone de una distribución p75 de usuarios. No se desplegó el código.

Para la comparación repetida se ejecutaron dos servidores de producción locales con la base de Git original y el árbol corregido, sucesivamente en el mismo equipo. Se precalentaron portada y catálogo antes de recorrer tres ciclos de ida y vuelta por versión. Se midió desde el clic hasta el primer artículo con opacidad visible y desde Atrás hasta la aparición del buscador.

## Recorridos repetidos

Portada → primera tarjeta visible. 1261, 1911, 1396 ms antes y 1314, 1253, 869 ms después. Medianas de 1396 y 1253 ms.

Regreso al buscador de portada. 1061, 402, 352 ms antes y 423, 337, 356 ms después. Medianas de 402 y 356 ms.

El navegador comenzó las visitas con 14 artículos en la portada de referencia y 14 en la corregida. Se contrastó el contenido antes de interpretar los tiempos.

## Desarrollo frente a producción

/ · 390 px. Desarrollo y producción respectivamente. TTFB 50264 / 6392 ms, FCP 51988 / 7424 ms y JS observado 1.214,2 / 325,5 KiB.

/products · 390 px. Desarrollo y producción respectivamente. TTFB 17406 / 95 ms, FCP 20036 / 604 ms y JS observado 1.017,9 / 343,3 KiB.

/taller · 390 px. Desarrollo y producción respectivamente. TTFB 23223 / 13 ms, FCP 25224 / 532 ms y JS observado 1.161,9 / 321 KiB.

/about · 390 px. Desarrollo y producción respectivamente. TTFB 19945 / 19 ms, FCP 21800 / 516 ms y JS observado 1.162,1 / 313,1 KiB.

Desarrollo incorpora compilación bajo demanda, HMR y verificaciones adicionales. La sesión de producción se hace con next build y next start. El origen local y la carga del equipo afectan ambas muestras.

El servidor de desarrollo se ejecutó con --turbopack en una copia aislada de las mismas fuentes, dependencias y configuración. El primer acceso puede incluir compilación de ruta. Se descartaron los intentos con el catálogo vacío y las pasadas con instrumentación incompatible con el overlay de desarrollo.

## Hilo principal y Lighthouse

Perfil Lighthouse móvil del catálogo. Other 7.995 ms, Style & Layout 7.420 ms, Script Evaluation 6.438 ms, Rendering 1.439 ms. Estos tiempos pertenecen al perfil de Lighthouse.

Lighthouse avisó que la carga superó su límite de tiempo en al menos una ejecución. Las estimaciones pueden estar incompletas.

El equipo tenía una CPU efectiva más lenta que la calibración esperada por Lighthouse. Estas cifras sirven como diagnóstico de laboratorio y tienen variabilidad considerable.

Imagen LCP en la última medición móvil: ACEITE DE MOTOR PARA MOTOCICLETA 10W-30 DT-SI. TTFB 513 ms, Load Delay 3.407 ms, Load Time 1.842 ms, Render Delay 975 ms.

El catálogo obtuvo 38 → 38 puntos de rendimiento. El LCP simulado pasó de 9.167 a 6.736 ms y el TBT de 6.862 a 7.922 ms. La primera pintura y el bloqueo de la prueba alternada en Chrome mejoraron, mientras que la mediana de LCP quedó cerca de 2,5 s. El trabajo de estilos, layout y JavaScript sigue siendo una prioridad para móviles lentos.

## API y PostgreSQL

Prisma observó 128 productos. El primer count tardó 1.335 ms desde Node y el siguiente 347 ms. La consulta de los datos del buscador tardó 570 ms de pared y la lectura de dos ofertas activas 404 ms. Los eventos Prisma incluyen varias operaciones del protocolo; la espera de extremo a extremo también incluye conexión y transporte.

Consulta de búsqueda «freno». PostgreSQL hizo un Seq Scan con 6 coincidencias, 122 descartes y 20 bloques en caché. Planificación 3,079 ms, ejecución 1,271 ms y duración externa desde un nuevo cliente 1.555 ms. Conviene atacar la multiplicación de viajes antes de proponer un índice.

Catálogo serializado de sugerencias con las mismas 128 filas. Antes 77.600 B JSON y 22.030 B gzip. Después 46.774 B JSON y 13.770 B gzip verificados desde la función del proyecto.

Comprobación HTTP final. 2 ofertas en 683 B, GET conjunto 651 ms y 8 coincidencias con la API individual en ocho productos. Búsqueda «freno» devolvió 6 resultados en 898 ms.

El catálogo cambió durante la auditoría. La comparación de serialización usa exactamente las mismas 128 filas. En el tramo final hubo 130 productos, ocho en frenos y dos en frenos con precio máximo de 50.000 COP. Los tiempos alternados y el recorrido final usan ambos builds sobre el mismo inventario vigente.

## Imágenes, animaciones y bibliotecas

El catálogo usa next/image con tamaños 50vw / 33vw / 25vw, contenedor con relación de aspecto y carga diferida habitual. El hero usa una imagen remota optimizada, prioridad y sizes=100vw. El logotipo pesa 850.360 B en origen. El navegador recibe variantes según tamaño, formato y caché. La tabla de recursos informa los bytes efectivamente observados.

Inter se sirve con next/font y display swap. Los iconos Heroicons y Framer Motion cuentan con optimizePackageImports. La portada difiere modales y otros bloques con dynamic. Los widgets flotantes comparten el layout y la animación estacional puede generar trabajo adicional. La muestra de memoria no permite identificar por sí sola una fuga.

La ruta administrativa con el mayor First Load JS de la compilación base fue /admin/analytics con 482 kB. /admin/meli y /admin/products alcanzaron 448 kB. Esto prioriza el análisis de gráficos, tablas y modales pesados en sesiones autenticadas. Los bytes compilados no determinan el tiempo de apertura de ventas.

## Validación funcional y visual

Build de producción completado en ambas versiones. El build final generó 121/121 páginas. 75 pruebas aprobadas, incluidas reglas de alcance y precio fijo. Avisos de ESLint durante el build 65 antes y 65 después.

Comparación DOM y búsqueda. portada coincide, sugerencias coincide, catálogo filtrado coincide, categoría coincide, ficha coincide. Se compararon encabezados, clases de secciones, primer producto, número de artículos y desbordamiento. La búsqueda comparó el texto y el orden de las sugerencias. Esta comprobación cubre estructura y comportamiento; no compara píxeles de cada estado.

Chrome en las pasadas finales registró 0 excepciones JavaScript y 0 llamadas a console.error capturadas. Respuestas HTTP registradas de 4xx/5xx: 401 /api/auth/me, 404 /_vercel/insights/script.js, 404 /_vercel/speed-insights/script.js, 400 /_next/image. Un 401 en /api/auth/me corresponde al visitante anónimo. Los scripts de Vercel se sirven en su plataforma y el origen local puede devolver 404.

hidratación y compra local concurrentes. Verificado. PUT antes de responder el GET 0, líneas conservadas 2.

persistencia al recargar. Verificado.

combos al ampliar pantalla. Verificado.

Se compiló de nuevo tras restaurar la bandera, resolver la ruta del icono y priorizar la primera imagen del catálogo. La auditoría de rutas y los controles funcionales se hicieron sobre la misma implementación de catálogo y carrito.

Comprobación HTTP de recursos después de la corrección. /icon.svg 200 (6022 B), /images/colombia-flag.png 200 (150 B), /_next/image 200 (179 B). El SVG de producción coincide byte por byte con public/icon.svg.

categoría desde menú móvil. Verificado.

filtro de precio y regreso dentro de categoría. Verificado. Artículos con el filtro 2. El historial recuperó la categoría completa correctamente.

Carga de imágenes final. Chrome encontró la primera foto del catálogo sin loading=lazy en 3 de 3 cargas. Las listas siguieron mostrando 20 artículos.

El caso de precio en frenos mostró 20 artículos en la versión de referencia y 2 en la final. La API devolvió dos coincidencias y ocho artículos después de quitar el filtro.

## Cobertura y límites

Se priorizaron las rutas públicas y el checkout compartido del carrito. Las lecturas autenticadas de ventas, credenciales del proveedor, transacciones de pago, envíos y pruebas de carga concurrente masiva quedaron fuera de las mediciones. La auditoría inspeccionó su arquitectura de código.

Las métricas de una visita representan esa sesión. Para decisiones sobre despliegue y experiencia real deben contrastarse con INP, LCP y CLS p75 de visitantes, separados por dispositivo y ruta. Los resultados de TTFB y LCP que suben en la muestra también se incluyen.

## Cómo reproducir

Referencia de código 86c35ad y árbol corregido. Usar la misma configuración de base, versiones del lockfile y datos públicos de catálogo. Compilar con npm run build y servir con npm start en cada copia. npm test ejecuta la suite. Para desarrollo se usó Next con --turbopack.

En Chrome a 390 × 860, vaciar caché HTTP y medir portada, /products y /products?q=freno. Contar GET de ofertas y PUT del carrito antes de hacer clic. Abrir y cerrar el carrito con 20 tarjetas y observar commits de React. Comprobar Atrás con un filtro y contar las tarjetas recuperadas. Repetir a 1280 × 860.

En la prueba móvil alternada se verificaron veinte productos por muestra. Lighthouse 12.8.2 se instaló fuera del proyecto. Se ejecutó su categoría performance en modo móvil simulado sobre /products y se conservaron los avisos del motor.

## Correcciones y prioridades

### Alto · Ofertas en listas

`src/hooks/useProductPrice.ts:11` · `src/app/api/flash-sales/applicable/route.ts:19` · `src/lib/store/productPrices.ts:33`

Cada tarjeta consultaba las mismas ofertas activas y el servidor volvía a leer la colección antes de elegir una. El catálogo montaba 20 tarjetas y enviaba 20 GET. En portada se observaron 12.

Aplicado. Las tarjetas que coinciden en el tiempo comparten una lectura. El listado público y el cálculo del carrito usan el mismo predicado de alcance. La selección individual de la API sigue disponible.

Riesgo medio por la prioridad entre ofertas y los precios fijos. Se conserva el orden del servidor y se descarta la promesa al terminar. Se reduce la presión sobre las conexiones sin añadir un periodo de precios obsoletos.

### Alto · Tarjetas suscritas al modal

`src/components/ProductCard.tsx:23` · `src/context/CartContext.tsx:278`

La tarjeta usaba dos acciones del contexto completo. Cada cambio de visibilidad publicaba otro objeto y atravesaba React.memo. En una apertura y un cierre se observaron 20 tarjetas con trabajo en cada commit.

Aplicado. Un contexto de acciones comparte referencias entre cambios de visibilidad. El estado del modal y los totales siguen disponibles para los consumidores que los leen.

Riesgo bajo. Reduce el trabajo al abrir y cerrar. La transición desde un carrito vacío todavía puede actualizar las acciones para conservar la analítica de inicio de carrito.

### Alto · Hidratación y escritura del carrito

`src/context/CartContext.tsx:101` · `src/context/CartContext.tsx:149`

Sin artículos locales, el proveedor habilitaba la persistencia antes de resolver el GET. Chrome registró un GET y dos PUT al abrir una página. Una respuesta tardía también podía sustituir artículos recién añadidos.

Aplicado. Completar la hidratación antes de persistir, omitir el eco de la lectura inicial y repetir sobre el resultado las ediciones hechas durante la espera.

Riesgo medio por persistencia y carreras. Beneficia a visitantes con almacenamiento vacío y conserva la sincronización del carrito local existente.

### Alto · Búsqueda al entrar por URL

`src/app/products/products-client.tsx:119` · `src/app/products/products-client.tsx:215`

Entrar por /products?q=freno iniciaba una lectura con los valores por defecto y otra con el término. Las tarjetas de los resultados intermedios también pedían sus precios.

Aplicado. Esperar los parámetros reales y el valor estabilizado de búsqueda. Reutilizar el lote SSR cuando corresponde y sincronizar los controles al volver con el navegador.

Riesgo medio por categorías, historial y filtros combinados. Elimina la primera petición descartable y conserva el debounce de 400 ms durante la escritura.

### Alto · Pedidos administrativos de Mercado Libre

`src/app/api/admin/meli/orders/route.ts:32` · `src/app/api/admin/meli/orders/route.ts:73` · `src/app/api/admin/meli/orders/route.ts:88`

La lectura lista hasta 50 órdenes, resuelve packs y puede esperar la actualización de costes de hasta diez pedidos antiguos en paralelo antes de responder. El tiempo al abrir ventas depende también de servicios externos.

Pendiente. Medir tiempos de packs y actualización por separado con una cuenta autorizada y evaluar la actualización idempotente en segundo plano con estado explícito de costes.

Riesgo alto por conciliación financiera. Sacar trabajo del GET puede acelerar el panel si se mantiene la trazabilidad de importes. No se ejercitaron escrituras de pedidos comerciales.

### Alto · Carga de la primera imagen del catálogo

`src/app/products/products-client.tsx:485` · `src/components/ProductCard.tsx:125`

Lighthouse identificó como LCP la foto del primer artículo en los dos builds de control. El HTML marcaba esa imagen como lazy. En la pasada intermedia, la espera para iniciar la descarga fue de 4,76 s dentro de la simulación.

Aplicado. El catálogo marca únicamente la imagen del artículo de índice cero con la prioridad de next/image. Las otras tarjetas conservan la carga diferida y sus tamaños responsivos.

Riesgo bajo. Adelantar la primera imagen puede competir por ancho de banda con otros recursos. Las pasadas alternadas y el informe Lighthouse muestran el efecto observado con la red y CPU de prueba.

### Medio · Carga e hidratación del buscador

`src/lib/seo/queries.ts:106` · `src/components/home/InstantSearch.tsx:48` · `src/components/home/SearchHero.tsx:112` · `src/app/page.tsx:59`

La carga inicial incluía la descripción de 128 productos. Fuse consultaba nombre, categoría, marca y etiquetas. Además construía su índice al renderizar aun sin usar el buscador.

Aplicado. Acotar la selección de Prisma, construir el índice al usar la búsqueda y renderizar la estructura estática del hero desde el servidor. Los filtros rápidos y el buscador continúan siendo interactivos.

Riesgo bajo. Menos serialización e hidratación. La primera interacción asume el pequeño coste de crear el índice. El ahorro del JSON aislado y el del documento HTML se miden por separado.

### Medio · Configuración pública y combos en móvil

`src/lib/store/publicSettings.ts:10` · `src/components/FloatingCombos.tsx:52` · `src/components/SeasonalGlobalTheme.tsx:46` · `src/hooks/useShippingConfig.ts:15`

Tema, portada y cálculo de envío consultaban la misma configuración. El botón de combos estaba oculto por CSS en móvil pero montaba un observador del documento y pedía inventario.

Aplicado. Compartir la configuración en curso. Activar la lectura de combos y el observador cuando se puede ver el control o hay un panel abierto. El distintivo de escritorio sigue obteniendo el inventario.

Riesgo bajo. Reduce solicitudes y trabajo del DOM en móvil. La transición a escritorio y el panel ya abierto conservan su acceso a los datos.

### Medio · Cascada de lecturas en la ficha

`src/app/products/[id]/page.tsx:255` · `src/components/ProductReviews.tsx:82`

Tras resolver el producto, se esperaban los relacionados antes de iniciar los dos SELECT de reseñas. Las tres lecturas dependen del producto y son independientes entre sí. El cliente vuelve a pedir reseñas para su vista completa.

Aplicado el paralelismo del servidor, conservando el manejo de errores de cada consulta. Pendiente evaluar un primer lote público común para la vista de reseñas y el JSON-LD.

Riesgo bajo para el paralelismo. Acorta el camino crítico cuando hay suficientes conexiones libres. Las reseñas completas, la paginación y la verificación de compra requieren contratos distintos.

### Medio · Catálogo administrativo y navegación interna

`src/app/admin/products/page.tsx:237` · `src/app/admin/products/page.tsx:293` · `src/app/admin/layout.tsx:131` · `src/app/admin/layout.tsx:173`

El administrador descarga el catálogo y filtra en el navegador. El layout consulta estadísticas al cambiar de ruta y define SidebarContent dentro de AdminShell, lo que cambia el tipo del componente en cada render del padre.

Pendiente. Perfilar con una sesión administrativa, extraer la definición de la barra lateral y paginar los productos en el servidor preservando búsqueda, selección y edición.

Riesgo medio. Puede reducir memoria y remontajes en administración. La evidencia actual es de código y tamaño compilado, sin latencia autenticada.

### Medio · SQL de búsqueda y filtro de precio

`src/app/api/products/route.ts:34` · `src/app/api/products/route.ts:55` · `src/app/api/products/route.ts:78`

El texto se compara con strpos sobre columnas concatenadas. El precio efectivo se calcula sobre los candidatos antes de paginar. EXPLAIN ANALYZE para «freno» recorrió 128 filas, encontró seis y ejecutó en 1,271 ms en PostgreSQL, con los bloques en caché.

Pendiente según crecimiento. Medir términos y precios representativos, después considerar una proyección de búsqueda indexada y una consulta paginada que respete descuentos.

Riesgo medio por equivalencia comercial. En este catálogo el plan de texto por sí solo no explica segundos de espera. Una migración de índices necesita evidencia a mayor volumen.

### Medio · Secuencia visual de las tarjetas

`src/components/ProductCard.tsx:107` · `src/components/ProductCard.tsx:111` · `src/components/ProductCard.tsx:129`

La espera de entrada crece 40 ms por posición global. La tarjeta de índice 99 empieza a animarse a los 3,96 s aunque sus datos ya estén disponibles. Framer Motion también calcula layout en los artículos.

Pendiente de validación visual. Limitar el escalonado a cada lote si se decide ajustar la animación y medir con scroll prolongado.

Riesgo visual medio. Permitiría mostrar antes los siguientes lotes. La cifra es la demora configurada en código, no un tiempo de red medido.

### Medio · Recursos que devolvían error

`src/app/about/page.tsx:110` · `src/app/layout.tsx:99` · `public/icon.svg` · `src/assets/icon.svg`

El optimizador de imágenes registró un 400 para la bandera de Colombia porque faltaba el archivo. Además, next dev detectó dos archivos distintos para /icon.svg y devolvió 500. Se comprobó por contenido cuál servía producción.

Aplicado. Se restauró la bandera PNG en la ruta existente y se conservó fuera del App Router la variante del icono que competía con el recurso público.

Riesgo bajo. El mismo SVG continúa en la dirección pública y la etiqueta de la bandera conserva dimensiones, texto alternativo y estilos.

### Bajo · Recursos compartidos de portada y layout

`src/app/layout.tsx:22` · `src/app/layout.tsx:161` · `src/components/home/SearchHero.tsx:35` · `public/logo.png`

La imagen principal usa next/image con prioridad y sizes. Las tarjetas usan tamaños responsivos y reserva de espacio. Inter usa swap. El PNG fuente del logotipo ocupa 850.360 B. Widgets, analítica y tema se montan en el layout global.

Pendiente. Medir por dispositivo las variantes de imagen realmente transferidas y atribuir trazas a widgets, partículas y scripts antes de sustituir recursos visuales.

Riesgo bajo para medir, medio al ajustar calidad o animaciones. El peso del archivo fuente es distinto de los bytes optimizados por Next.

## Referencias técnicas

La interpretación de la capacidad de respuesta usa la definición de INP de Web Vitals. [INP y datos de campo](https://web.dev/articles/inp)

El bloqueo total se interpreta según el protocolo de Lighthouse. [Total Blocking Time](https://developer.chrome.com/docs/lighthouse/performance/lighthouse-total-blocking-time)

La evaluación del prefetch se hizo sobre el comportamiento de producción del App Router. [Next.js 15 Link](https://nextjs.org/docs/15/app/api-reference/components/link)
