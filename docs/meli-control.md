# Control de Mercado Libre Colombia

## Activación de la fase 1

1. Con respaldo y en la base de destino correcta, revisar las migraciones pendientes con `npx prisma migrate status`. La migración de este módulo es `20261222160000_meli_control`. Aplicar con `npx prisma migrate deploy` como parte del despliegue y generar el cliente con `npx prisma generate`. El código necesita las nuevas columnas antes de recibir órdenes.
2. Configurar `CRON_SECRET` en el servidor. El bloque `schedules` de `vercel.json` solicita `/api/cron/meli-sync` cada quince minutos, la frecuencia máxima de [Vercel Schedules](https://vercel.com/docs/schedules/limits) en el plan Hobby. El horario puede variar hasta quince minutos. Vercel envía `CRON_SECRET` en la cabecera `Authorization` y la ruta rechaza las solicitudes sin esa clave. Fuera de Vercel, usar un programador compatible con la misma ruta y cabecera `Authorization: Bearer <CRON_SECRET>`, sin duplicar programadores. Verificar la última ejecución en el panel. Confirmar que la aplicación de MeLi esté conectada y revisar la recepción de los temas `orders_v2`, `shipments` e `items` en `/api/webhooks/meli`.
3. En **Ajustes**, elegir en **¿Qué cubre el costo fijo?** a qué corresponde el importe. **Preparar el paquete (bolsa, caja)** se cobra una vez por orden y se suma al envío. **El envío, hasta saber cuánto cuesta de verdad** reserva un importe que se sustituye por el cargo informado. Elegir la logística de la cuenta para las publicaciones nuevas. Mientras el importe siga pendiente, la cotización y la publicación de precios quedan bloqueadas.
4. En **Control**, registrar costos unitarios de compra en COP. Un cambio de costo afecta las ventas futuras. Para completar los costos de una venta anterior, usar **Lo que costó una venta** con los totales de compra y preparación de esa orden.
5. Comparar una orden pagada individual, un pedido de varias unidades y un envío compartido con los movimientos de la cuenta. Cotizar una publicación vinculada desde Control antes de sincronizar precios. Las acciones de publicación y sincronización comercial en **Productos** o **Combos** pueden modificar el catálogo remoto. El cron concilia pedidos y stock vinculado.

## Criterios de cálculo

- El objetivo de ingreso es el mayor entre precio base y compra conocida. Para un combo se suman los costos conocidos multiplicados por las cantidades. Si faltan costos, la protección y las estimaciones son incompletas.
- El precio sugerido se redondea hacia arriba a centenas de COP. Se comprueba que al restar comisión, flete y preparación cubra el objetivo de ingreso más el porcentaje adicional calculado sobre el precio final. La tarifa de venta incluye su componente fijo. El importe de preparación es independiente.
- La simulación local usa tasas de referencia. La cotización de publicación consulta tarifas por categoría y logística. El flete puede ser estimado, especialmente en publicaciones nuevas. La simulación de descuento recalcula la comisión de referencia y mantiene la previsión de envío al bajar del umbral. Cotizar el precio final permite consultar los cargos de ese valor en MeLi.
- El neto de venta resta comisión y flete del vendedor al valor de la mercancía. Para el cálculo confirmado de contribución también se restan compra y preparación de la orden. El margen es la contribución dividida entre la venta bruta. La contribución no incluye otros gastos generales, publicidad, impuestos ni retenciones.
- Ejemplo de prueba en COP con provisión de envío y preparación cero. Una venta de 12.100 menos 1.936 de comisión y 8.200 de flete deja 1.964. Con una compra de 1.200, la contribución es 764. Si esos 8.200 fueran adicionalmente preparación, la contribución sería −7.436.
- El flete compartido se distribuye según el importe de cada orden de un paquete verificado. Se conserva el total al redondear. Si faltan miembros o hay importes incompatibles, el cargo queda pendiente. Las órdenes con reembolsos se excluyen del resultado de ventas pagadas. La comparación de períodos y las conversiones solo cubren las órdenes importadas.

## Operación y recuperación

- La primera conciliación busca cambios de las últimas 48 horas. Las siguientes retoman la última búsqueda persistida con un minuto de solapamiento. Se encolan todas las páginas antes de avanzar la fecha. El cron y los avisos comparten la misma cola.
- Las ventas existentes marcadas como históricas por la migración conservan el inventario. Lo mismo ocurre con las que la versión anterior guarde después de migrar y antes de publicar esta: ya descontó sus existencias. Una orden nueva ya pagada con fecha de creación desconocida o anterior a siete días queda en revisión. Comparar el inventario físico antes de marcarla como contabilizada.
- Si una línea no tiene vínculo o falta stock se evita el descuento parcial. Corregir el vínculo o la cantidad y usar **Descontar las unidades**, o **Ya las desconté** si el conteo físico ya incluye la salida. En **Revisar la devolución**, registrar las piezas inspeccionadas y dejar pendientes las que aún puedan llegar.
- La cola reintenta los errores hasta seis veces con esperas crecientes. Consultar las tareas fallidas en **Control** y reintentar después de corregir la causa.
- Si falla la respuesta al crear una publicación, el bloqueo impide repetir la creación. Buscar primero el artículo en la cuenta y verificar el identificador remoto. La corrección del vínculo y el desbloqueo requieren conciliación técnica. Evitar borrar el bloqueo sin confirmar el resultado remoto.

## Fase 2 · Análisis comercial

Abrir **Mercado Libre → Control**. El período se comparte con **Reporte** y su Excel. La vista inicial cubre 30 días y también permite 7 días, 90 días o el historial importado.

- El período empieza a medianoche de Bogotá e incluye hoy hasta el instante de la consulta. La comparación termina a la misma hora del período anterior. Las ventas sin fecha de creación ni cierre se conservan en el historial y quedan fuera de las gráficas. No se reemplaza la fecha de venta por la de importación.
- Seleccionar **Vendido**, **Recibes**, **Ganancia** o **Ganancia sobre lo vendido** para cambiar la gráfica. Seleccionar una barra para comparar el intervalo. El ticket promedio divide ventas brutas entre órdenes pagadas sin reembolso. El margen ponderado divide la suma de contribuciones entre el valor vendido de esas mismas órdenes con costos completos.
- No se calcula crecimiento con bases incompletas. Si la contribución anterior es cero o negativa, el cambio se expresa en COP. Los cambios de margen se expresan en puntos porcentuales. La cobertura histórica depende de las órdenes importadas en el sistema.
- En **Por revisar**, revisar pérdidas, márgenes bajos y cargos sin confirmar. Se incluyen los productos del catálogo con costo pendiente independientemente del período. El margen objetivo inicial de 10 % es una referencia ajustable que se conserva en la pestaña del navegador. No cambia el margen de seguridad para publicar.
- **Qué deja cada una** agrupa por publicación. Las ventas que mezclan referencias se muestran juntas, sin distribuir costos desconocidos ni repetir el valor de la orden. El archivo Excel incluye el detalle de ventas y una segunda hoja por publicación. Los totales de contribución de la primera hoja quedan vacíos si falta algún costo. La segunda hoja identifica cuántas órdenes se pudieron confirmar.
- **Visitas y ventas** cuenta las órdenes pagadas distintas por publicación y las divide por las visitas de los 30 días anteriores a la fecha de corte UTC de cada lectura. Las cantidades vendidas no multiplican las conversiones. Una lectura de más de 48 horas se señala como antigua. Con cero visitas, se omite el porcentaje. Las publicaciones sin lecturas se pueden consultar con **Actualizar las visitas**.
- En **Prueba un precio**, probar un descuento sobre el precio registrado o el sugerido. El mínimo indicado supone que los cargos de la simulación se mantienen y se redondea al peso superior. Se puede **Consultar los cobros** para consultar esos cargos a MeLi o **Pedir un precio sugerido** para calcular un nuevo precio objetivo con el costo guardado. Ninguna consulta publica el precio ni activa una promoción.

## Fase 3 · Fichas, atención y campañas

La migración adicional `20261222233000_meli_editorial` crea las fichas y el registro de envíos de respuestas. Revisar las migraciones pendientes antes del despliegue, aplicar con `npx prisma migrate deploy` y regenerar el cliente con `npx prisma generate`. La aplicación y el worker necesitan el mismo esquema. Confirmar que la cuenta de MeLi esté conectada a Colombia y tenga permisos sobre los recursos utilizados.

### Preparar una ficha

1. En **Productos**, abrir el repuesto y usar **Abrir su ficha**. En **Fichas** también se puede buscar por nombre o ID de publicación, incluidos los combos.
2. Revisar la categoría, los campos obligatorios, las fotos y el stock disponible. Cada combo tiene su propia ficha. El SKU interno no sustituye al GTIN. El dígito de control verifica el formato del código, sin acreditar que corresponda al repuesto.
3. **Proponer un texto con IA** usa el proveedor de IA configurado en la tienda. Se envían el nombre, la descripción, la marca y las referencias del catálogo, los datos de la ficha y los campos que faltan. El borrador requiere revisión manual. Se puede editar sin IA.
4. **Guardar la ficha** registra una versión local. Si alguien guarda otra versión, recargar antes de editar de nuevo. Las ediciones sin guardar se pierden al cambiar de ficha o salir de la pestaña.
5. Para un artículo nuevo, la sincronización usa el nombre de familia, la descripción y los atributos revisados. Para un artículo vinculado, revisar la comparación y elegir los cambios como se explica en la fase 13. La sincronización comercial completa también usa la descripción aprobada. El envío automático de stock opera por separado.

[Compatibilidades de Mercado Libre](https://developers.mercadolibre.com.co/es_co/compatibilidades-entre-items-y-productos) muestra las asociaciones que admite cada publicación. Una fila resumida por marca no certifica un año, motor ni versión. Ante sugerencias pendientes, revisar el conjunto en MeLi antes de aceptarlo completo. Los cambios de catálogo y las correcciones de asociaciones se gestionan en la plataforma. Sin respaldo de la referencia del fabricante, pedir al cliente los datos de su moto antes de confirmar compatibilidad.

### Atención

La [bandeja de preguntas](https://developers.mercadolibre.com.co/es_ar/gestiona-ventas/gestiona-preguntas-respuestas) se consulta al abrir Atención, cambiar de página o actualizar manualmente. La plantilla para solicitar los datos de la moto es editable. Solo **Publicar** y la confirmación posterior envían el texto. En un fallo de red con resultado incierto, comprobar primero la bandeja de respondidas. El servidor vuelve a verificar la cuenta y la pregunta y espera tres minutos antes de permitir otro intento sin confirmar.

La [reputación](https://developers.mercadolibre.com.co/es_co/reputacion-de-vendedores) conserva el período de cada métrica. Las cifras ausentes se muestran con un guion. Las ventas del indicador pueden cubrir un intervalo distinto del tablero de Control.

### Campañas

- [Product Ads](https://developers.mercadolibre.com.co/es_co/product-ads-para-catalogo-y-user-products-lectura) permite consultar por anunciante MCO y ventana de 7 o 30 días. ROAS divide ventas atribuidas entre inversión. El costo sobre ventas divide inversión entre ventas atribuidas. CTR divide clics entre impresiones. CPC divide inversión entre clics. Un denominador cero o ausente deja el cálculo pendiente. Las ventas atribuidas nunca se agregan al total vendido en Control.
- [Promociones](https://developers.mercadolibre.com.co/es_ar/gestiona-preguntas-respuestas/central-de-promociones) muestra fechas, estado y aportes del vendedor y de la plataforma si están informados. Estos paneles no ajustan presupuestos ni activan descuentos.
- Los permisos para campañas y promociones pueden ser diferentes. Si un recurso no está disponible, se muestra el aviso en su propio panel.

## Fase 4 · Plan comercial

### Activación

Revisar el destino y las migraciones pendientes con `npx prisma migrate status`. Tras las migraciones de Control y Fichas, `20261223013000_meli_plan` agrega el historial de revisiones y los campos de protección de precio. Con respaldo de la base de destino, aplicar las migraciones revisadas con `npx prisma migrate deploy` y generar el cliente con `npx prisma generate` antes de servir la nueva versión. Confirmar en **Plan** que cargan el catálogo y los pedidos importados de la cuenta MCO. Verificar el período cubierto por la importación antes de tomar decisiones.

### Reposición y clasificación

- Los períodos de 7, 30 o 90 días terminan al inicio del día de hoy en Bogotá. La demanda se compara con el período inmediatamente anterior de igual duración. Las órdenes sin fecha válida quedan fuera.
- La reposición usa las piezas registradas al vender, incluidas las de combos. Si falta la composición histórica, solo se reconstruye cuando se pueden vincular todas las líneas y se marca la estimación. Revisar los pedidos sin composición y las referencias sin costo.
- El consumo diario es el total de piezas del período dividido por los días completos. El punto de pedido cubre entrega y reserva. El stock objetivo suma también un ciclo de compra. Ambas cantidades se redondean hacia arriba en unidades enteras. Si coinciden, como pasa con lo que se vende poco, el punto de pedido baja una unidad para que el aviso y la compra digan lo mismo. Si el stock llega al punto de pedido o queda por debajo, la necesidad bruta es la diferencia positiva entre el objetivo y las existencias. Desde la fase 7 se descuentan las entregas pendientes dentro del plazo para calcular la compra neta. Se guardan en el navegador 7 días de entrega, 3 de reserva y 14 de ciclo como valores iniciales ajustables.
- Ejemplo con 30 piezas vendidas en 30 días, 2 disponibles y costo de $1.200 COP por pieza. El punto de pedido es 10 y el objetivo 24. Sin compras en tránsito se sugieren 22 por $26.400 COP. La demanda solo cubre MeLi y las existencias se comparten con la tienda. Revisar pedidos en tránsito, ventas de otros canales y posibles faltantes previos antes de comprar. El plan no realiza compras.
- El ABC ordena por ventas brutas asignadas a cada publicación. A incluye el grupo que alcanza el 80 %, B llega al 95 % y C cubre el resto. Los empates se agrupan. Una venta de combo conserva su ingreso completo en la publicación del combo. En órdenes mixtas se asignan ventas solo cuando las líneas concilian con el total. El margen de contribución divide la contribución confirmada entre la venta bruta de esas mismas órdenes de una sola publicación. No mide la utilidad neta del negocio.
- **Avisos** destaca pérdidas, faltantes, datos incompletos y publicaciones activas con stock y al menos 30 visitas sin venta importada en la última lectura reciente de 30 días. Señala caídas del 50 % o más desde 5 unidades previas y aumentos de al menos el doble desde 3 unidades previas con 5 unidades adicionales o más.
- **Descargar en Excel** incluye las hojas Resumen, Qué comprar, Más vendido, Avisos, Qué deja más, Unidades por día y Pedidos. La última hoja incluye las compras abiertas y los últimos 30 pedidos cerrados, aunque se hayan registrado fuera del período de demanda. Los filtros de búsqueda solo afectan la pantalla.

### Ajuste protegido de precios

1. Clasificar el costo fijo y revisar costos, tipo de publicación y envío. En **Cambiar un precio**, elegir una publicación. El margen mínimo inicial es 10 % sobre el precio final y la variación máxima inicial es 15 % en ambos sentidos. Los límites admiten de 0 a 60 % y de 1 a 30 %, respectivamente.
2. El precio sugerido en múltiplos de $100 COP debe cubrir simultáneamente el ingreso base más el margen adicional configurado y el costo de compra más el margen mínimo, después de descontar comisión, flete y preparación. Revisar si el flete figura como estimado. La contribución prevista puede variar con los cargos definitivos.
3. Se verifica el [precio de venta de Mercado Libre](https://developers.mercadolibre.com.co/es_ar/guia-para-inmuebles/api-de-precios). Se bloquean promociones detectadas, variantes, restricciones, falta de stock o costo y diferencias de cuenta o moneda. La propuesta vence en diez minutos. Se requiere confirmación individual y se vuelven a consultar los importes antes de enviar únicamente el precio. Las propuestas sin usar de más de un día se depuran al guardar otra.
4. Tras aprobar, la sincronización habitual conserva el precio protegido y puede seguir actualizando existencias. Si se pierde la respuesta, esperar un minuto y usar **Comprobar el precio** para consultar el resultado sin repetir el envío. Comparar el precio con MeLi si hay cambios externos. **Dejar de fijarlo** permite que una futura sincronización comercial recalcule el precio. La protección local no impide cambios directos en Mercado Libre.

## Fase 5 · Costos por Excel y rentabilidad por rotación

Esta fase reutiliza los campos de compra y preparación de Control y la tabla `AuditLog`. Requiere las migraciones de las fases anteriores y no añade otra migración.

### Cargar y verificar costos

1. Entrar por **Control → Costos por Excel** o **Plan → Costos por Excel**. Elegir el período de las ventas y descargar la plantilla. La cobertura de productos incluye los repuestos exportables y las piezas vinculadas a publicaciones y combos. La cobertura histórica cuenta órdenes pagadas con compra y preparación registradas. Para confirmar la contribución también se necesitan comisión y flete definitivos.
2. En **Repuestos**, completar la columna verde con el costo de compra por unidad en COP. Un cambio afecta a toda la ficha local del producto, al cálculo de combos y a cotizaciones posteriores. Los costos de las ventas anteriores permanecen intactos.
3. En **Ventas**, registrar la compra total de cada orden y la preparación total que correspondía en esa fecha. Excluir el flete y la comisión de MeLi. Si no hubo preparación, escribir 0. Una celda verde vacía conserva el valor anterior. Al editar una orden deben quedar ambos importes completos. Usar facturas o comprobantes históricos, sin extrapolar automáticamente costos actuales.
4. Conservar las dos hojas y sus columnas, nombres, SKU e identificadores como texto. Usar números enteros en pesos, con compra positiva y preparación desde cero. El máximo es 100.000.000.000 COP por importe. Se rechazan fórmulas, valores de texto con separadores ambiguos e identificadores duplicados. La plantilla admite archivos XLSX de hasta 3 MB, 20.000 filas de datos por hoja y 500 cambios por lote.
5. Elegir **Cargar el Excel**. Contrastar los importes anteriores y nuevos y la contribución prevista. Corregir cualquier error y volver a revisar el archivo. Al cambiar de período se descarta la vista previa. Revisar el archivo no escribe en la base.
6. Pulsar **Guardar** y confirmar. El servidor recibe solo los cambios, valida el canal, el vendedor y la moneda de las ventas, el estado de pago, la identidad de cada fila y los valores anteriores. Si hay un conflicto, volver a descargar la plantilla. Los cambios y su registro de auditoría se guardan en una única transacción. La acción `MELI_COST_IMPORT` registra el número de lote, el usuario y los importes previos y finales. La importación no publica precios ni modifica existencias. Una futura sincronización comercial puede usar los costos nuevos para calcular precios.

### Analizar la rentabilidad de cada publicación

En **Plan → Qué deja más**, ajustar el margen mínimo y elegir la base de clasificación. Los objetivos iniciales son 10 % de contribución, 5 unidades por 30 días y una rotación por período. Son criterios de análisis editables y no cambian las reglas de precios.

- **Unidades al mes** calcula unidades vendidas × 30 ÷ días del período. Es la vista inicial y permite comparar períodos de distinta duración.
- **Rotación** divide las unidades vendidas en MeLi entre las existencias promedio de esa publicación durante el período. Usar el promedio de saldos diarios si está disponible y expresar los combos en kits completos. Un promedio de 10 unidades con 30 vendidas equivale a 3 rotaciones. Si el stock es compartido, el indicador representa únicamente el consumo del canal. El stock actual por sí solo no determina el promedio histórico. Con la fase 6 se usa el historial horario completo. Si faltan lecturas se conserva el promedio manual por publicación y fechas en este navegador.
- **Ganancia sobre lo vendido** divide la suma de contribuciones confirmadas entre la venta bruta correspondiente. Una compra en cero queda pendiente. Si faltan cargos, costos o una atribución fiable de las órdenes mixtas, la publicación pasa a **Falta algún costo**. La categoría **No se sabe cuántas sueles tener** incluye publicaciones con promedio ausente o cero.
- Seleccionar una tarjeta para filtrar publicaciones. La hoja **Qué deja más** del Excel del plan muestra todas las publicaciones del período, las metas utilizadas, los valores de rotación disponibles, la contribución y la acción sugerida.

## Fase 6 · Historial de inventario y rotación automática

### Activación

1. Verificar la base de destino y el respaldo. Revisar con `npx prisma migrate status` las migraciones de las fases anteriores y `20261223033500_meli_stock_history`. Aplicar las migraciones revisadas con `npx prisma migrate deploy` y generar el cliente con `npx prisma generate` antes de servir la nueva versión. La tabla `MeliStockDay` conserva las lecturas por vendedor, fecha y publicación.
2. Verificar la cuenta MCO y la programación de `/api/cron/meli-sync` de la fase 1. El calendario existente solicita la ruta cada quince minutos. Se guarda la primera lectura disponible de cada hora en Bogotá. Los demás intentos de la misma hora respetan el valor registrado, incluso si se ejecutan simultáneamente. La captura lee el inventario local al inicio del proceso, antes de conciliar órdenes y enviar cambios al canal. Un fallo de captura se reporta y permite continuar el resto de la sincronización.
3. En **Plan → Unidades por día** comprobar la hora de la última lectura, el conteo de la hora en curso y el progreso del historial. **Anotar ahora** permite solicitar una captura local para las publicaciones vinculadas que aún no tengan muestra en esa hora. Esta acción no fuerza una sincronización comercial, no consulta a MeLi y no cambia stock ni precios. No rellena horas pasadas.
4. Al activar el módulo, las lecturas de hoy cuentan desde el siguiente corte de medianoche. Para observar la primera rotación automática, elegir 7 días cuando se cuente con siete días completos. Una pausa del programador puede producir huecos. Verificar la ejecución periódica aunque el administrador esté cerrado.

### Interpretar los resultados

- La lectura describe el stock local compartido. No mide cuántas unidades permitió comprar MeLi ni el tiempo exacto sin stock. En combos se cuenta el menor valor entre el límite del combo y los kits posibles según sus piezas. Las líneas repetidas del mismo repuesto comparten existencias. Los combos inactivos o vencidos con composición válida cuentan como cero.
- Una publicación requiere 168, 720 o 2.160 lecturas para obtener el promedio automático de 7, 30 o 90 días. Se suman las unidades y se dividen entre las lecturas del período completo. El día corriente queda fuera. Si faltan horas o se detecta un cambio de vínculo o composición, el historial no proporciona un promedio automático. Se puede utilizar un promedio manual verificado en **Qué deja más**. Un promedio automático de cero queda visible y la rotación permanece sin calcular, incluso si antes existía un valor manual.
- El gráfico muestra las medias por día de las observaciones disponibles. Seleccionar una barra revela mínimos, máximos y lecturas en cero. Un día sin lecturas queda diferenciado de un día con stock cero. En la ventana de 90 días se navega en grupos de 30 días.
- **Avisos** indica publicaciones con ventas y muestras sin existencias, además de cambios en la composición. Estas alertas ayudan a revisar posibles faltantes. No se suman ventas hipotéticas a la reposición.
- En el Excel, **Unidades por día** muestra los días observados y su cobertura. Las fechas ausentes carecen de lecturas. **Qué deja más** identifica el promedio como automático, manual o pendiente y conserva los recuentos del período junto a los resultados.

## Fase 7 · Compras en tránsito y entregas

### Activación

Revisar el respaldo de la base de destino y las migraciones pendientes con `npx prisma migrate status`. Después de las migraciones anteriores, `20261223034500_meli_inbound` crea los pedidos, sus líneas y los eventos de recepción. Desplegar las migraciones revisadas con `npx prisma migrate deploy` y generar el cliente con `npx prisma generate`. El catálogo del Plan requiere estas tablas. Verificar que la cola de stock de la fase 1 se procese periódicamente.

### Registrar un pedido

1. En **Plan → Pedidos a proveedores → Anotar un pedido** ingresar una compra ya acordada con el proveedor. El formulario también se abre desde **Qué comprar**. El sistema no envía solicitudes al proveedor ni ejecuta pagos.
2. Indicar proveedor, número de pedido y fecha prevista. Dentro de cada cuenta la combinación de proveedor y número de pedido es única, incluso tras cerrar la compra. Usar una referencia distinta para cada pedido real.
3. Agregar los repuestos por nombre o SKU. El formulario sugiere la necesidad neta cuando existe y una unidad en los demás casos. Revisar las unidades solicitadas y el costo unitario en pesos enteros. Se admiten hasta 80 referencias distintas por pedido. Si se desconoce un importe, dejarlo vacío. El total conocido se marcará como parcial. No se actualizan automáticamente los costos del catálogo ni los de ventas históricas.
4. Guardar y confirmar. El registro inicial deja intactas las existencias. **Pedidos a proveedores** muestra todos los pedidos abiertos y los últimos 30 cerrados. Los filtros permiten localizar pedidos por proveedor, referencia, nombre o SKU. Los registros cerrados anteriores se conservan en la base.

### Interpretar el plan de reposición

- El horizonte comienza hoy en Bogotá e incluye tantos días como la suma de entrega, reserva y ciclo. Si son 24 días, se incluyen las entregas de hoy a los siguientes 23 días. Las compras atrasadas o posteriores al plazo se separan para que el responsable pueda verificar con el proveedor si conviene cambiar la fecha antes de pedir más.
- El saldo en tránsito es la cantidad pedida menos lo recibido de cada línea abierta. La compra neta descuenta de la necesidad bruta solo el saldo en plazo, con mínimo cero. La cobertura física sigue usando el stock de la tienda. El presupuesto de reposición utiliza el costo vigente del catálogo y el valor pendiente del proveedor utiliza el registrado en el pedido.
- Ejemplo con demanda de una unidad por día, objetivo de 24, stock de 2 y 12 unidades por llegar dentro del plazo. Se sugieren 10 unidades. Al recibir 5, el stock asciende a 7 y quedan otras 7 por recibir. La sugerencia se mantiene en 10. Si el proveedor cancela el resto, la sugerencia sube a 17 mientras no cambien los demás datos.
- Para avisar de faltantes, el plan compara el consumo acumulado hasta cada fecha con el stock físico y las entregas anteriores. Considera que la mercancía llega al inicio del día previsto. El aviso marca el mayor faltante proyectado, sin añadirlo por segunda vez al total por pedir.
- **Descargar en Excel** agrega a la hoja Qué comprar el detalle de saldos y faltantes. La hoja Pedidos muestra una fila por repuesto con cantidades, importes y estado del pedido.

### Recibir o cerrar

- Con **Abrir**, registrar únicamente las unidades recién recibidas que todavía no se hayan ingresado en la tienda. **Llegó todo** llena el saldo pendiente y permite revisarlo antes de confirmar. Evitar registrar la misma entrada manualmente en el catálogo.
- Cada recepción confirmada incrementa las existencias locales de los repuestos y deja en cola la sincronización de stock de los productos y combos vinculados. El límite propio de cada combo permanece igual. Si alguna línea excede su saldo o falla la actualización, se revierte toda la entrega. Dos confirmaciones de la misma versión del pedido solo pueden aplicarse una vez.
- **Cambiar la fecha** cambia la fecha prevista del saldo. **Cancelar lo que falta** requiere un motivo y conserva las cantidades recibidas. Ninguna acción comunica cambios al proveedor. Tras un fallo de conexión, actualizar el plan y consultar el historial antes de intentar otra recepción. El sistema guarda la fecha y el usuario de cada operación.

## Fase 8 · Despachos y seguimiento

### Activación

1. Revisar `npx prisma migrate status` en la base de destino. Aplicar las migraciones revisadas con `npx prisma migrate deploy` y generar el cliente con `npx prisma generate`. La migración `20261223040500_meli_dispatch` agrega una tabla por vendedor y envío. Solo guarda estado, modalidad, guía, plazo y fechas de consulta. La tabla de seguimiento no almacena etiquetas ni direcciones.
2. Confirmar la conexión de la cuenta colombiana, el tema `shipments` en el webhook y la programación de la fase 1. Probar en el entorno de destino con una venta autorizada, comprobando el número de envío, el límite y el PDF contra el panel del vendedor. Tratar el PDF como información personal del comprador.
3. Entrar en **Mercado Libre → Ventas → Despachos**. **Traer las ventas nuevas** usa la conciliación habitual, incluido el procesamiento de inventario. **Consultar envíos** consulta hasta seis envíos del filtro y da prioridad a los menos recientes. **Consultar**, en cada paquete, permite revisar uno en particular. Para ver cambios recibidos en segundo plano, volver a abrir la vista.

### Preparar y verificar

- Cada envío reúne sus órdenes locales. **Todos** cuenta grupos y el encabezado indica cuántas órdenes abarcan. Una orden sin guía se muestra por separado para revisión. El tablero incluye ventas pagadas, reembolsos parciales, devoluciones pendientes de recepción y otras órdenes que compartan sus envíos. El filtro **Reembolsos** de **Todas las ventas** permite encontrar también las devoluciones de dinero registradas en los pagos.
- **Atrasados** y **Para hoy** son subconjuntos de **Por despachar**. Se usa el [límite de despacho de MeLi](https://developers.mercadolibre.com.co/envios) con hora de Bogotá. Si el servicio omite el plazo o la zona horaria, el plazo queda sin confirmar. Si falla la consulta del envío se conserva la última guía conocida y se bloquea la impresión desde el tablero.
- El Excel **Lista de empaque** contiene los artículos de todos los envíos por despachar que coinciden con el filtro, incluso los que aún no se muestran en pantalla. Para alistar el pedido, identificar la publicación, la variante y la cantidad de cada línea. Actualizar los envíos antes de exportar. El Excel es una copia de la consulta local.
- Seleccionar hasta seis envíos para descargar sus [etiquetas PDF](https://developers.mercadolibre.com.co/es_co/mercadoenvios-modo-2). Solo están disponibles en ME2, fuera de Full, con estado `ready_to_ship` y subestado `ready_to_print` o `printed`. El servidor vuelve a consultar ventas, paquetes y envíos. Si cambian los artículos, las cantidades o el pago, importar las órdenes y resolver la incidencia. Ningún botón confirma la entrega al transportista.
- Los [subestados de recogida](https://developers.mercadolibre.com.co/en_us/paging-results/shipment-handling) como `picked_up` indican que el paquete ya salió. Ante una cancelación con inventario descontado, si la consulta falla o no acredita que el pedido sigue en preparación, la devolución queda pendiente de recepción física en **Control**.
- Al procesar un aviso de envío se vuelven a consultar las órdenes y el estado de la guía. Como respaldo, el cron consulta un máximo de seis envíos por ejecución si las tareas anteriores tardaron menos de 80 segundos. El intervalo mínimo es de 20 minutos para preparación y de dos horas para tránsito o Full. La frecuencia efectiva depende de la cola. Los envíos confirmados como entregados, cancelados o devueltos salen del sondeo periódico.

## Fase 9 · Devoluciones e inspección física

### Activación

1. En la base de destino con respaldo, revisar `npx prisma migrate status`. Aplicar las migraciones revisadas mediante `npx prisma migrate deploy` y generar el cliente con `npx prisma generate`. La migración `20261223043000_meli_returns` agrega el historial de inspecciones y protege la relación con la orden original.
2. Mantener activa la cola de inventario. Al guardar una revisión, la actualización de las publicaciones afectadas queda en la cola `MELI_STOCK`. Comprobar los trabajos pendientes en **Control**.
3. Entrar en **Ventas → Devoluciones**, o usar **Revisar la devolución** desde Control. En Despachos, cada orden con devolución pendiente tiene su propio acceso. El historial se limita a la cuenta MCO conectada.

### Inspeccionar un paquete

La vista incluye cancelaciones y reembolsos completos con un descuento de inventario registrado y pendiente de revisión, además de los casos cerrados por este flujo. Las reposiciones automáticas previas al despacho y las confirmaciones anteriores a la fase 9 no generan un historial retroactivo. Una devolución de dinero parcial se consulta en **Todas las ventas → Reembolsos**. El importe por sí solo no identifica las piezas que volvieron. Este módulo no solicita reembolsos ni modifica el estado de la venta en MeLi.

**Por recibir** suma las órdenes sin revisar y las parciales. Buscar por orden, número de envío, SKU o repuesto. Pulsar **Anotar lo que volvió** y clasificar solo las unidades resueltas en esta revisión.

| Clasificación | Efecto |
| --- | --- |
| Buenas | Suma existencias disponibles para vender. |
| Dañadas | Cierra la cantidad inspeccionada y la deja fuera del inventario vendible. |
| No vuelven | Cierra unidades cuya pérdida o ausencia definitiva ya está confirmada. |
| Sin clasificar | Conserva el saldo pendiente para otra revisión. |

El saldo de cada referencia parte de lo descontado originalmente y resta las tres cantidades acumuladas. Por ejemplo, con cinco unidades descontadas, dos aptas y una dañada, vuelven dos al stock y quedan dos por resolver. Dejar en cero las unidades que siguen en tránsito.

Revisar el resumen, escribir el motivo sin datos personales y confirmar. Cada registro conserva fecha, usuario y cantidades. Una revisión guardada no se edita desde el panel. Si se pierde la respuesta, **Actualizar** y verificar el saldo antes de repetir. El sistema rechaza las versiones antiguas, las cantidades superiores al saldo y los intentos de reabrir una recepción cerrada.

### Kits y excepciones

- Las piezas aptas se reponen por referencia original. El kit se repone únicamente al recuperar todas las piezas de la orden en estado vendible, con la composición original comprobada y suficientes unidades en el contador de ventas. Las repeticiones de una pieza en el mismo kit se suman.
- Si cambió la composición, si la venta es anterior al registro de la receta o si hubo daños o faltantes, comprobar el aviso de kits sin reponer antes de ajustar el catálogo. Las piezas que ya aparecen como repuestas se cuentan una sola vez.
- Si el descuento original no puede reconstruirse, el sistema bloquea la revisión. Si se eliminó una referencia, no se permite marcarla apta. Revisar el catálogo y el conteo físico antes de decidir cómo resolver el caso.

## Fase 10 · Conciliación de cobros

### Activación

1. Revisar el respaldo de la base de destino y `npx prisma migrate status`. Aplicar las migraciones revisadas con `npx prisma migrate deploy` y generar el cliente con `npx prisma generate`. La migración `20261223051000_meli_settlements` guarda el registro vigente de cada orden, su versión e historial. Cada comprobante activo es único por vendedor.
2. Actualizar las órdenes del vendedor colombiano en **Ventas**. Abrir **Reporte → Lo que te pagaron**. El período se basa en la fecha de venta en Bogotá. Usar **Historial** para incluir ventas sin fecha. **Actualizar** relee las ventas importadas y sus cobros. Los abonos se ingresan desde el extracto, manualmente o mediante la plantilla del módulo.
3. Probar con una orden y verificar el importe del extracto, la comisión, el envío y la fecha. Los registros son internos. El módulo no ordena pagos, retiros, anulaciones bancarias ni reembolsos.

### Interpretar el tablero

- **De dónde sale** muestra la venta bruta menos comisión y flete del vendedor. Los costos internos de compra y preparación corresponden al cálculo de contribución en **Reporte → Venta por venta**.
- La diferencia se calcula restando el neto esperado al importe recibido. Por ejemplo, si la venta es de $12.100, la comisión de $1.936 y el flete de $8.200, se esperan $1.964. Un abono de $1.900 deja $64 de faltante. Verificar otros ajustes o retenciones en el extracto antes de interpretar la causa.
- Los totales comparan únicamente las órdenes con ambos valores. Los importes se comparan en centésimas de COP. Un abono registrado por cero cuenta como valor conocido. Las ventas sin registro quedan fuera de la diferencia. Los faltantes y excedentes se muestran por separado aunque su suma neta sea cero.
- Las órdenes con cargos incompletos o un flete compartido sin verificar se muestran sin base. Una cancelación o reembolso posterior al registro conserva el historial y excluye la orden de la comparación. Si cambia el neto, el panel compara contra el valor actualizado y conserva el anterior en el historial.
- Los indicadores corresponden al período seleccionado. La búsqueda y los botones de estado filtran la lista y el Excel. Al pulsar una orden se abre su detalle.

### Registrar o corregir

1. Usar **Anotar el pago** para ingresar el total neto acreditado a una orden en COP, la fecha en Bogotá y un comprobante de 2 a 80 caracteres. Si hubo varios movimientos por una orden, consolidar el total antes de registrarlo. Si un comprobante cubre varias órdenes, usar referencias distintas y trazables por orden, por ejemplo `MP-250-01` y `MP-250-02`. Evitar repetir el importe total del lote en cada fila.
2. Para cargar varias órdenes, usar **Descargar en Excel**, completar solo las celdas verdes de la hoja **Pagos** y usar **Cargar el Excel**. Conservar los identificadores como texto. Escribir el monto numérico con hasta dos decimales, fecha de abono como texto `AAAA-MM-DD` y comprobante como texto. El archivo debe ser .xlsx, de hasta 3 MB y 20.000 filas de datos, con un máximo de 100 registros nuevos por importación.
3. Revisar todas las filas de la vista previa, incluso las que estén fuera del filtro actual. Escribir el motivo o la fuente, confirmar y guardar. Si una fila falla, el lote completo queda sin aplicar. Descargar una plantilla actualizada si cambió el neto o la versión.
4. Para modificar un cobro, usar **Corregir** o **Quitar** en la orden. Las acciones conservan importe, fecha, referencia, neto esperado, usuario y motivo en el historial. Ante una pérdida de conexión, actualizar y consultar el historial antes de repetir.

## Fase 11 · Liberaciones de Mercado Pago

### Conexión

1. Verificar la migración de cobros de la fase 10. Esta fase reutiliza la misma tabla e historial. No requiere una migración adicional.
2. Configurar `MELI_MP_ACCESS_TOKEN` únicamente en el servidor, con el token privado de Mercado Pago del vendedor conectado. No usar una variable pública ni incluir el valor en el repositorio. Reiniciar la aplicación al cambiar el entorno. Si falta el token, continúan disponibles la conciliación manual y la plantilla Excel.
3. Contar con un [reporte de Liberaciones](https://www.mercadopago.com.co/developers/es/docs/reports/released-money/generate) generado en Mercado Pago, en CSV UTF-8 y COP. El módulo [busca](https://www.mercadopago.com.co/developers/es/reference/releases-report/search-report/get) y [descarga](https://www.mercadopago.com.co/developers/es/reference/releases-report/download-report/get) reportes existentes por GET. La consulta se inicia desde el panel. No crea reportes ni ejecuta retiros, pagos o reembolsos.
4. Validar inicialmente una orden con su comprobante y su fecha en el extracto de la cuenta. El vendedor debe coincidir con el propietario del reporte. Si falla la consulta, revisar permisos, moneda, formato, período y cuenta antes de intentar otro registro.

### Revisión desde Cobros

- Entrar en **Reporte → Lo que te pagaron → Traer de Mercado Pago** y pulsar **Comparar los pagos**. Los períodos son los del reporte de liberación, expresados en Bogotá. Pueden incluir pagos de ventas anteriores al período de ventas elegido en el panel. Al volver a Cobros, usar **Historial** si una venta ya no está en el intervalo seleccionado.
- La vista muestra movimientos vinculados por el ID del pago de la orden importada. La referencia externa o la coincidencia de importes por sí solas no son suficientes. Se cuentan aparte los movimientos sin vínculo y las filas de saldo omitidas.
- **Marcar los que coinciden** reemplaza la selección por hasta 100 pagos del filtro cuyo crédito coincide exactamente con el neto confirmado. Una diferencia debe seleccionarse de manera individual tras revisar sus causas. Cambiar el filtro conserva la selección previa. **Quitar las marcas** la elimina.
- **Por revisar** reúne pagos compartidos o repetidos, varias operaciones asociadas, ajustes, estados dudosos, fechas inválidas, netos desconocidos y registros previos incompatibles. Revisar en Mercado Pago y en la orden antes de usar el flujo manual. El importe no se distribuye automáticamente entre varias órdenes.
- Al pulsar **Revisar los marcados** se muestran también las filas seleccionadas que un filtro haya ocultado. **Anotarlos** descarga de nuevo el reporte y vuelve a comprobar los pagos, versiones, importes y vendedor. Si una fila deja de ser válida se rechaza el lote completo. Después de una interrupción, actualizar la consulta y comprobar el historial antes de repetir.
- El comprobante toma la forma `MP-<ID de pago>`. El historial conserva el origen, el ID de reporte, usuario, fecha, importe y neto esperado. El CSV y los datos del comprador no se guardan en el historial. Las correcciones y anulaciones se hacen en **Lo que te pagaron** y no modifican la cuenta de Mercado Pago.

### Alcance de la comparación

Se leen los [campos de Liberaciones](https://www.mercadopago.com.co/developers/es/docs/reports/released-money/report-fields) `DATE`, `SOURCE_ID`, `RECORD_TYPE`, `DESCRIPTION`, `NET_CREDIT_AMOUNT` y `NET_DEBIT_AMOUNT`. Si existen, también se comprueban `ORDER_ID` y `CURRENCY_ID`. Usar encabezados técnicos y fechas con zona horaria. Se admiten separadores de coma, punto y coma o tabulación, e importes con hasta dos decimales sin separador de miles. Máximo 6 MB y 20.000 movimientos por archivo.

Se propone únicamente un crédito positivo de tipo `release` y concepto `payment`, sin débito, con un único pago aprobado identificable. La fecha es la de la liberación. La comparación se limita al archivo elegido y a las órdenes ya importadas. Otros períodos pueden contener cargos, retenciones o reembolsos posteriores. Las diferencias requieren revisar el extracto completo.

## Fase 12 · Explicación de diferencias de cobro

### Activación y alcance

La fase 12 reutiliza la tabla e historial de la fase 10. No requiere una nueva migración ni credenciales adicionales. Se puede trabajar sobre los cobros manuales, por Excel o por Mercado Pago. Los nuevos cobros de la fase 11 conservan los cargos opcionales que estén disponibles en el archivo. No se reconstruyen detalles que faltaban en importaciones anteriores.

Abrir **Reporte → Diferencias** o pulsar **Ver la diferencia** desde un cobro. El período es el de la venta en Bogotá. Usar **Historial** si la venta es antigua o no tiene fecha. Los indicadores abarcan el período completo y la lista se ordena por saldo pendiente de mayor a menor, sin importar el signo. Los filtros y la búsqueda determinan las filas que se exportan.

### Interpretación

- **Diferencia** es lo recibido menos el neto esperado. Un importe negativo indica faltante y uno positivo, excedente. Las ventas sin abono quedan en **Lo que te pagaron**. Un cobro que perdió la base de cálculo, por ejemplo tras un reembolso, aparece en **Falta un dato**. Ese importe no se conoce y queda fuera de las sumas.
- **Explicado** suma los conceptos vigentes de la orden con su signo. **Falta explicar** resta lo explicado a la diferencia. La tarjeta general de importe explicado suma el valor absoluto de lo explicado por orden. Los faltantes pendientes y los excedentes pendientes se muestran por separado.
- Ejemplo en COP. Si se esperaban $148.000 y entraron $144.500, la diferencia es −$3.500. Al documentar una retención de $3.000 con efecto **Resta**, quedan −$500 por aclarar. Si el soporte confirma otro descuento de $500, se edita el desglose, se conserva la primera línea y se añade la segunda. La diferencia queda explicada y el abono original sigue siendo $144.500.

### Registrar y revisar

1. Revisar la orden, el comprobante y el extracto. Los [campos de Mercado Pago](https://www.mercadopago.com.co/developers/es/docs/reports/released-money/report-fields) de bruto, comisión, envío, financiación, retenciones y descuento del vendedor se muestran con su signo original cuando están disponibles. Son una referencia. Comprobar si una comisión o un flete ya estaba incluido en el neto esperado antes de atribuirle una diferencia.
2. Pulsar **Explicar**. Seleccionar cada concepto una vez, indicar si suma o resta y escribir el importe positivo con hasta dos decimales. La suma firmada debe cubrir parte o toda la diferencia en la misma dirección. Es posible combinar ajustes de signo contrario. Documentar el soporte sin datos personales, revisar el saldo y confirmar.
3. **Corregir** reemplaza la explicación vigente completa. **Borrar la explicación** devuelve todo el importe al saldo pendiente y conserva las revisiones anteriores. Cada acción guarda la fecha, el usuario, el motivo y la base del cálculo. No modifica el comprobante, el importe acreditado, el stock ni la contribución comercial.
4. Si cambió el cobro, el bruto, la comisión o el flete, el desglose antiguo deja de contar. Si aún hay diferencia, explicarla de nuevo. Cuando se corrige el registro y pasa a coincidir o se anula el cobro, el historial sigue accesible en **Lo que te pagaron**. Ante un conflicto o una pérdida de conexión, actualizar antes de repetir.
5. Descargar el Excel de las filas filtradas. La hoja **Diferencias** contiene el saldo y los importes disponibles del reporte de Mercado Pago. **Qué las explica** incluye únicamente las líneas aplicables a la base actual. **Historial** conserva la secuencia de movimientos con hora UTC. El archivo es de consulta y es distinto de la plantilla para cargar cobros.

## Fase 13 · Calidad y actualización de publicaciones

### Activación

1. No requiere migraciones nuevas. Usa la tabla de fichas de la fase 3 y el registro de auditoría de la tienda.
2. En la aplicación de MeLi, verificar que la URL de notificaciones sea `https://<dominio>/api/webhooks/meli` y que estén activos los temas `orders_v2`, `items` y `shipments`. MeLi [no firma sus avisos](https://developers.mercadolibre.com.ar/es_ar/productos-recibe-notificaciones). La ruta acepta solo los que nombran la cuenta y la aplicación conectadas, los guarda en la cola y vuelve a leer cada recurso con el token de la tienda antes de cambiar algo. El calendario de la fase 1 concilia lo que no llegue por aviso.
3. La página de Mercado Libre y sus rutas exigen el rol de administrador y rechazan las solicitudes desde otros sitios. El rol de vendedor no las abre. Solo un administrador con sesión activa puede terminar la conexión de la cuenta.
4. La política de seguridad de `next.config.ts` admite imágenes de `*.mlstatic.com` para mostrar las fotos publicadas.

### Decidir qué mejorar

- **Fichas** abre la lista **Qué mejorar primero**. El orden multiplica los pendientes por las visitas de 30 días. Los pendientes salen de la tienda, sin consultar MeLi. Son menos de tres fotos, nombre en mayúsculas sostenidas o posiblemente cortado, descripción de menos de 200 caracteres y ficha sin aprobar. Las publicaciones cerradas se omiten.
- **Consultar los puntajes** consulta el [puntaje oficial](https://developers.mercadolibre.com.ar/calidad-de-publicaciones) de las publicaciones de la página, de 0 a 100. Una publicación nueva puede tardar en recibirlo. Al abrir una ficha se muestran las mejoras que pide MeLi, con las importantes primero.
- **Ver qué preguntan los compradores** muestra las últimas preguntas de la publicación. Una duda repetida señala un dato que falta en la descripción o en la ficha técnica.

### Preparar y comparar

1. La primera ficha de una publicación existente parte de lo que ven hoy los compradores. El límite del nombre y el número de fotos salen de la categoría. Casi todas las categorías en uso admiten nombres de 200 caracteres.
2. **Usar este nombre** y **Usar este texto** aplican las sugerencias de la tienda. El nombre pasa de mayúsculas sostenidas a lectura normal y conserva siglas, modelos y cilindrajes. La descripción reúne el texto del catálogo, la marca, las referencias, el contenido del kit, el aviso de compatibilidad y la garantía. No añade datos que falten en el catálogo.
3. El borrador con IA solo completa datos técnicos que se lean de forma literal en el catálogo y muestra el fragmento de origen. Marca, modelo, referencias, códigos y origen los confirma una persona. Las cifras que no están en el catálogo se señalan antes de usar el texto.
4. Los datos técnicos se agrupan en obligatorios, características, identificación y paquete de envío. Un dato vacío que ya estaba publicado se propone para quitar. No se puede quitar un dato obligatorio. Sin código de barras, elegir el motivo cuando la categoría lo ofrezca.
5. **Guardar la ficha** guarda una versión local y muestra las diferencias con la publicación. Guardar no envía nada.

### Enviar a Mercado Libre

1. Marcar los cambios y las fotos que se van a enviar. El precio y las existencias no cambian. El nombre queda sin marcar si la publicación ya tiene ventas, porque MeLi suele rechazarlo. Las publicaciones de catálogo toman estos datos del producto de MeLi y solo permiten cambiar la garantía y la descripción.
2. Al confirmar, el servidor vuelve a leer la publicación. Si algo cambió desde la comparación, no envía nada y pide comparar de nuevo. Dos envíos simultáneos de la misma ficha no pasan.
3. Lo publicado se guarda en la tabla `AuditLog` antes de enviar, con la acción `MELI_LISTING_UPDATE` y el ID de la publicación. Ese registro conserva el nombre, la descripción y los datos anteriores por si hay que recuperarlos. La pantalla de auditoría de seguridad lee otra tabla y no lo muestra.
4. Cada parte se informa por separado. **Cambió** significa que una nueva lectura ya muestra el cambio. **Lo recibió, aún no se ve** indica que MeLi lo aceptó y puede tardar unos minutos. **No lo aceptó** incluye el motivo. **No se sabe** exige volver a comparar antes de repetir.
5. Las fotos se agregan al final y conservan las publicadas. MeLi no informa a qué foto de la tienda corresponde cada una, por lo que se deben comparar a la vista. Quitar, ordenar o cambiar la portada se hace en MeLi.

### Sincronización, categorías y borrado

- La sincronización comercial conserva el texto escrito en MeLi. Solo lo reemplaza si hay una ficha aprobada y agrega una descripción si la publicación no tiene.
- **Enviar los cambios**, en **Productos**, envía solo los repuestos cuyo precio o unidades cambiaron. Arriba de la lista muestra los que fallaron, con el motivo y el acceso al repuesto.
- La sección de una publicación se cambia en **Productos**, al abrir el repuesto, con **Cambiar la sección**. Para varias a la vez se usa **Corregir** (fase 14).
- Un producto o combo con una publicación activa, pausada o en revisión no se puede eliminar de la tienda. Cerrar primero la publicación evita ventas sin inventario. Si MeLi no responde, el borrado se detiene.

## Fase 14 · Corrección en conjunto

La pestaña **Corregir** lee toda la cuenta de MeLi, la compara con la tienda y envía los arreglos de una en una con una sola confirmación. No requiere migraciones nuevas.

### Activación

1. Abrir **Mercado Libre → Corregir**. La lectura no cambia nada en MeLi. Actualiza en la tienda el estado y la sección de cada publicación enlazada.
2. Si la pestaña lo pide, indicar qué cubre el costo fijo por venta y elegir la logística de las publicaciones nuevas. Propone la que más usa la cuenta. Places aparece como **Entrega en punto de Mercado Libre (Places)**. Sin estos datos no se puede publicar. Sin el primero tampoco se actualizan los precios publicados.

### Qué muestra cada grupo

- **En otra sección**. Compara la sección publicada con la que corresponde a la pieza según su nombre. Las reglas están en `src/lib/meli/partCategory.ts`. Una propuesta dudosa dice **Por confirmar** y no empieza marcada. Tampoco empiezan marcadas las publicaciones que MeLi dio de baja.
- **Sin publicar**. Productos y kits con existencias y sin una publicación abierta. Muestra el precio de la tienda y el precio aproximado en MeLi. Si la pieza no está en las reglas, MeLi propone la sección y una persona la confirma. Una ficha aprobada conserva su sección.
- **Sin su repuesto**. Una publicación está cruzada cuando su SKU o su número de pieza es de otro producto. Sin esos datos se comparan los nombres y el resultado queda por confirmar. También aparecen las publicaciones de la cuenta que ningún producto tiene.
- **Retenidas por Mercado Libre**. Publicaciones ocultas o limitadas cuya sección sí corresponde a la pieza. Muestra el motivo y lo que pide MeLi. Se corrigen en **Fichas**.

### Enviar

1. Revisar la lista, completar los datos resaltados y desmarcar lo que no se va a enviar. **Editar producto** abre el producto para corregir el precio, las fotos o la marca, y vuelve a leer la cuenta al guardar.
2. Confirmar y dejar abierta la página hasta que termine. Se pueden usar las demás pestañas del panel. **Detener** espera la respuesta en curso y no envía las que faltan.
3. **Mover** conserva el número, las visitas y las preguntas. Antes de enviar se guardan la sección y los datos anteriores en `AuditLog`, con la acción `MELI_SECTION_MOVE`. El resultado sale de una nueva lectura, porque MeLi puede responder bien sin aplicar el cambio.
4. Si MeLi no deja mover una publicación, **Publicar de nuevo** pausa la anterior, crea otra en la sección correcta y finaliza la anterior. Las visitas, las preguntas y las ventas acumuladas no pasan a la nueva. Una orden tardía de la anterior sigue descontando del mismo producto gracias al registro `MELI_LISTING_REPLACED`.
5. **Unir** cambia el producto del que descuenta cada publicación y envía sus existencias. Si dos productos tenían la publicación del otro, se intercambian. El nombre y el precio publicados no cambian. Queda registrado como `MELI_LISTING_LINKED`.
6. Cada fila muestra lo que respondió MeLi. **Sin confirmar** exige volver a consultar antes de repetir. Si una publicación nueva quedó sin respuesta, el producto se bloquea durante una hora para no duplicarla.
7. El envío se detiene solo si MeLi niega el permiso, limita las consultas o deja dos solicitudes seguidas sin confirmar.

### Origen de las secciones equivocadas

Antes, cada categoría de la tienda tenía una sección predeterminada de MeLi y todos sus productos salían en ella, aunque fueran piezas distintas. La opción que creaba esa regla se retiró. El campo `categoryMap` de la configuración se conserva y ya no decide la sección. Una publicación nueva usa la sección confirmada en la pestaña, la de su ficha aprobada o la que corresponde a la pieza.

Para agregar una pieza o corregir una regla, editar `src/lib/meli/partCategory.ts` y añadir su nombre real a `tests/meliPartCategory.test.ts`.

## Verificación local

- `node --import tsx --test tests/meliAccounting.test.ts tests/meliAnalytics.test.ts tests/meliChannel.test.ts tests/meliPlan.test.ts tests/meliCosts.test.ts tests/meliStockHistory.test.ts tests/meliInbound.test.ts tests/meliDispatch.test.ts tests/meliReturns.test.ts tests/meliSettlements.test.ts tests/meliReleases.test.ts tests/meliDifferences.test.ts tests/meliListingText.test.ts tests/meliQuality.test.ts tests/meliNotices.test.ts tests/meliAccess.test.ts tests/meliPartCategory.test.ts tests/meliCorrections.test.ts tests/meliCorrectionsView.test.ts tests/meliListingStatus.test.ts` comprueba precios, envíos, contribuciones, textos, puntajes, avisos, permisos, secciones y vínculos sin servicios externos.
- `node --import tsx tests/meli-inventory.cjs` requiere `MELI_TEST_DATABASE_URL` con una base PostgreSQL local desechable llamada `meli_test`, con el esquema actualizado y tablas vacías. Inserta datos ficticios y sustituye la API de MeLi. Conserva los datos para inspección. Usar una nueva base vacía en cada ejecución.
- Después de la prueba de inventario, con la misma base local desechable, ejecutar `node --import tsx tests/meli-channel.cjs` para verificar ediciones simultáneas, respuestas duplicadas y compatibilidades sin enviar solicitudes a MeLi.
- A continuación ejecutar `node --import tsx tests/meli-price-review.cjs` en la misma base desechable. Simula cambios de tarifa y de precio, promociones, variantes, expiración, aprobación concurrente, sincronización protegida y recuperación ante pérdida de respuesta.
- Con esas mismas órdenes ficticias ejecutar `node --import tsx tests/meli-costs.cjs` para comprobar el rechazo de cambios simultáneos, el registro de auditoría, el manejo de reembolsos y el guardado conjunto de compras actuales e históricas.
- Ejecutar `node --import tsx tests/meli-stock-history.cjs` con las mismas publicaciones de prueba y la migración de historial. Prueba siete días completos, reintentos concurrentes, cambio de día, cambio de kit y una interrupción de lecturas. Restaura las existencias y composición de las referencias de prueba al terminar.
- Ejecutar `node --import tsx tests/meli-inbound.cjs` en la misma base desechable con la migración de compras. Verifica los saldos, la concurrencia, la reversión de una recepción con errores, el aislamiento por cuenta, la programación de stock y el cierre de pedidos. Se espera el rechazo de una referencia duplicada.
- Con la migración de despachos en la misma base de prueba, ejecutar `node --import tsx tests/meli-dispatch.cjs`. Simula dos cuentas, cambios en paquetes, variantes, reembolsos, respuestas PDF, aviso de envío, plazos, límites de consulta y cancelaciones. Limpia las ventas y guías creadas para esta prueba.
- Con la migración de devoluciones, ejecutar `node --import tsx tests/meli-returns.cjs` en la misma base local desechable. Prueba tres confirmaciones concurrentes, recepciones parciales, piezas dañadas o sin retorno, cantidades acumuladas, sincronización repetida, composición de kits, cambios de cuenta e historial. La prueba crea sus propias referencias y las elimina al terminar.
- Con la migración de cobros, ejecutar `node --import tsx tests/meli-settlements.cjs` en esa misma base local. Cubre reparto de flete, aislamiento por vendedor, simultaneidad, rechazo de comprobantes duplicados, reversión completa de un lote, corrección, reembolso y anulación. El rechazo de la referencia duplicada es intencional.
- Ejecutar `node --import tsx tests/meli-releases.cjs` en la misma base de prueba. Simula la API de Mercado Pago y comprueba permisos, propietario, moneda, lectura por GET, pagos compartidos, alteraciones del reporte, reembolsos, confirmación simultánea y rechazo de reintentos. La prueba no utiliza credenciales reales.
- Ejecutar `node --import tsx tests/meli-differences.cjs` en la misma base desechable. Verifica el aislamiento, los centavos, el rechazo de conceptos inválidos, tres revisiones simultáneas, la reapertura y los efectos de correcciones, cambios de base y reembolsos.
- Ejecutar `node --import tsx tests/meli-listing.cjs` en la misma base desechable. Simula una publicación que pierde los datos que no se reenvían y comprueba la comparación, el envío por partes, el doble clic, los rechazos, las respuestas perdidas, el texto publicado y el borrado seguro. Elimina sus registros al terminar.
- Ejecutar `node --import tsx tests/meli-corrections.cjs` en la misma base desechable. Simula una cuenta con secciones equivocadas, publicaciones retenidas, productos sin publicar y vínculos cruzados. Comprueba los cambios de sección, los rechazos, el reemplazo sin duplicar, las órdenes tardías y el intercambio de vínculos. Elimina sus registros al terminar.
- Ejecutar al final `node --import tsx tests/meli-notices.cjs` en la misma base desechable. Vacía la cola de trabajos y prueba avisos sin firma, duplicados y ajenos, el límite de la cola, los reintentos, la conexión de la cuenta y la renovación única del token. Restaura la conexión de prueba.
