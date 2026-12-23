# Navidad sobre ruedas · Motoservicio A&R

La portada presenta una moto roja junto a un árbol iluminado, regalos y guirnaldas dentro de un taller. En escritorio, la imagen acompaña al titular y a las acciones comerciales. En teléfono, el árbol y los regalos se ven completos en una imagen horizontal antes del texto. El buscador conserva el acceso por marca y modelo.

## Comparativa visual

Capturas de Chrome a la misma resolución, con 900 píxeles de alto y la página al inicio. La referencia es la revisión `afe0e51`.

- Móvil, 390 px · [Antes](navidad/antes-390.jpg) · [Después](navidad/despues-390.jpg)
- Escritorio, 1280 px · [Antes](navidad/antes-1280.jpg) · [Después](navidad/despues-1280.jpg)

## Auditoría y decisiones

La portada anterior cargaba una foto externa de fondo con varias capas de iluminación y mostraba texto navideño fijo. La decoración superpuesta ocupaba toda la ventana. La navegación, el pie y varios componentes de inicio consultaban la temporada por separado. En móvil, el acceso flotante a WhatsApp podía quedar sobre el extremo derecho del buscador.

- **Escena y materiales.** Se creó la imagen para esta campaña con ImageGen y se guardó en el proyecto como WebP de 1200 × 800 px y 168 KiB. Next.js entrega tamaños adaptativos. La proporción reservada evita que el texto salte al cargar. El verde pino enmarca la moto y el dorado identifica la acción principal.
- **Recorrido comercial.** El titular lleva a combos, categorías y servicios reales. El taller mantiene su enlace a WhatsApp. En el inicio móvil, WhatsApp ocupa un espacio propio en la barra inferior. La escena y sus luces se limitan a la portada. El catálogo, el banner de combos, los estados de carga y el pie continúan el tema con color y contraste.
- **Movimiento.** Una capa de luz varía lentamente en opacidad dentro de la fotografía. El navegador la detiene al salir de pantalla, ocultar la pestaña, seleccionar intensidad sutil, desactivar la animación o solicitar movimiento reducido. El área decorativa deja pasar los eventos de puntero.
- **Componentes.** `SearchHero`, `HolidayLights` y `globals.css` definen la portada. `StorefrontShell` y `SeasonalGlobalTheme` comparten la campaña con `Navbar`, `DynamicFooter`, `AnnouncementBar`, `HomePageOptimized` y `QuickFilters`. `FloatingButtons` ajusta el contacto móvil. Las páginas de taller y carga de productos adoptan los acentos estacionales. Los controles y las reglas de fecha están en `admin/shipping`, `api/admin/store-settings` y `config/shippingRates.ts`.
- **Catálogo y accesibilidad.** En `ProductCard`, favoritos es un botón independiente del enlace de la foto y se hace visible al recibir foco por teclado. Se oscurecieron los textos secundarios y la etiqueta de pocas unidades en el tema claro. Las reglas navideñas de fondo y precio del modo oscuro ahora requieren que ese modo esté activo.
- **Botones visibles.** El 23 de diciembre se corrigieron las reglas de color de los degradados navideños. Usaban el formato de Tailwind 3 y, con Tailwind 4, «Comprar», «Añadir al carrito» y los encabezados quedaban transparentes en el tema de Navidad. `tests/seasonalCampaign.test.ts` vigila ese formato.

## Gestión de la campaña

En **Administración → Envíos → Temporada visual del Home**, selecciona Navidad, habilita la campaña, elige la intensidad y guarda. Las fechas son opcionales e inclusivas, según la hora de Colombia. Un único límite permite fijar solo el inicio o el fin. El interruptor de animación permite mantener una edición estática.

Mientras la campaña está vigente, el visitante puede alternar entre Navidad y el tema clásico desde la cabecera. Su preferencia se conserva en ese navegador. Si se deshabilita la campaña o termina su vigencia, prevalece la configuración de la tienda.

La primera respuesta ya usa la campaña guardada y el día en Colombia. La portada y los colores se deciden antes de pintar, con la fecha del visitante y su preferencia, aunque la página guardada sea de otro día. Las páginas se renuevan cada hora: justo después de terminar la campaña, la primera visita a una página puede ver por un momento los textos navideños de la barra de avisos y del pie. Quien eligió el tema clásico también puede ver esos textos mientras carga la página.

## Pruebas del 5 de diciembre de 2026

- **Compilación y regresión.** `next build` generó 121 de 121 páginas. `npm test` pasó 77 de 77 pruebas, incluidas las de compatibilidad con campañas anteriores, fechas inclusivas, año bisiesto e intervalos inválidos. La compilación conserva advertencias de lint en el proyecto.
- **Tamaños.** Chrome sobre Windows, con ventanas de 320, 390, 768, 1280 y 1920 px de ancho. Ninguna tuvo desplazamiento horizontal. El mayor CLS observado durante estas cargas fue 0,042 a 320 px. En 320 y 390 px se comprobó mediante la posición real de los elementos que el botón de búsqueda recibe el toque al entrar en vista, WhatsApp se puede abrir y tiene espacio propio junto al carrito. En los anchos mayores, Combos y el asistente ocuparon lados distintos.
- **Recorrido de compra.** Se abrió el menú móvil de categorías, se buscó «freno», se visitaron combos y taller y se enfocó el botón de favoritos por teclado. Desde el catálogo se agregó un producto al carrito, se abrió el panel y se siguió «Finalizar compra» hasta el checkout. La prueba terminó antes del pago. Chrome no registró excepciones de JavaScript durante el recorrido.
- **Configuración y movimiento.** Se comprobó el cambio de tema en ambos sentidos, el modo de movimiento reducido y la pausa de la iluminación al desplazar la escena fuera de vista. Las respuestas simuladas de la API pública verificaron una campaña vencida y otra estática de intensidad sutil. Las pruebas conservaron la configuración guardada de la tienda.
- **Fluidez e interacción.** Chrome registró unos 53 cuadros por segundo durante una muestra de 1,8 s. La interacción medida con el selector de tema tardó 248 ms. El objetivo es 60 cuadros por segundo y un INP de hasta 200 ms. Esa interacción puntual permite localizar demora, pero medir el INP del sitio requiere datos de sesiones reales.

## Lighthouse móvil

Comparación de una ejecución por versión con Lighthouse 12.8.2, perfil móvil simulado y servidor local de producción.

- Rendimiento de **46 a 63 sobre 100**. El primer contenido visible pasó de 1,8 a 1,6 s. El contenido principal (LCP) pasó de **4,6 a 3,8 s**, todavía por encima del objetivo de 2,5 s.
- Estabilidad visual (CLS) de **0,062 a 0**, dentro del objetivo de 0,1. El tiempo total de bloqueo pasó de **6210 a 1400 ms**.
- Accesibilidad automatizada de **93 a 100 sobre 100**. En la ejecución final pasaron los controles de contraste, nombre accesible y elementos enfocables dentro de contenido oculto.

Lighthouse advirtió que ambas cargas excedieron su límite de espera y que parte de los resultados podría estar incompleta. En la referencia también advirtió sobre la velocidad de la CPU. Las cifras son de laboratorio. La comparación no incluye dispositivos físicos, datos de visitantes en producción ni una medición de conversión comercial.
