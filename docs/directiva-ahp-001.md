**Directiva Ejecutiva AHP-001 — Inicio del proyecto**

Estado: diseño de alcance y preparación. Al Horno Pizzas será una plataforma de gestión y venta para una pizzería, con pedidos por WhatsApp, POS, PedidosYa y Uber Eats, cocina, seguimiento web e inventario por recetas. Todos los datos de prueba serán ficticios; no hay publicación ni contratación autorizada.

# Bases reutilizables

| Proyecto | Base comprobada | Adaptación a Al Horno |
|---|---|---|
| [Dinamyca ERP](https://github.com/scarlosamafreire-lang/dinamyca-erp/blob/main/README.md) | Caja, estados, kardex, compras, usuarios, historial, facturación y seguimiento | Comandas, turnos de caja, cocina, insumos, recetas, despacho y seguimiento del pedido |
| [Beauty Shop](https://github.com/scarlosamafreire-lang/beauty-shop/blob/main/README.md) | E-commerce, carrito, promociones, CRM, permisos, integraciones y diseño adaptable | Menú digital, personalización de pizzas, selección de pedidos por WhatsApp, fidelización y atención en el mismo backoffice |
| Ambos | PostgreSQL, integridad transaccional, pruebas, auditoría, respaldos | Una base propia y aislada; reutilizar patrones y módulos genéricos tras revisión, nunca datos, llaves o marcas |

# Alcance funcional

## Pedidos multicanal y seguimiento
- Menú por categorías: pizzas, complementos, bebidas y combos; tamaños, masas, extras y opciones según disponibilidad. Pizzas mitad y mitad y reglas de precio solo si el negocio las aprueba.
- WhatsApp será el único bot propio y canal remoto directo; POS para mostrador y PedidosYa/Uber Eats como canales externos diferenciados. No desarrollar bots para otras redes ni checkout web independiente en esta fase. Permitir las cuatro modalidades indicadas abajo, con horarios, zonas, costos, disponibilidad y tiempos estimados. El bot permite elegir y personalizar productos sin exigir registro.
- Seguimiento web privado del pedido mediante enlace enviado por WhatsApp, sincronizado con caja y cocina; menú web informativo opcional. Avisos externos desactivados hasta aprobación.

## Operación del restaurante
- POS táctil con pedidos de mostrador obligatoriamente diferenciados entre para llevar y para servirse en el local, con mesa o identificador de servicio cuando aplique. Registro de efectivo, transferencia y otros métodos; caja por turno, arqueo, descuentos autorizados, devoluciones y cancelaciones auditadas.
- Pantalla de cocina (KDS) con comandas FIFO, impresora dedicada, prioridades autorizadas, cronómetro desde la emisión de la comanda y alertas. Estados: recibido, pendiente de transferencia, confirmado, preparación, horno (si se usa), listo, servido/entregado en mostrador, retirado o despachado y entregado según la modalidad, o cancelado. Pago, preparación/entrega, impresión y facturación tienen estados diferenciados.
- Control de horarios y capacidad de cocina, retiro y reparto. Reimpresión de comanda sin duplicar pedidos.

## Producción e inventario
- Recetas y subrecetas configurables por la dueña (masa, salsa), rendimiento y unidades convertibles; fórmula por pizza, tamaño, masa, extras y empaques. Versionar recetas sin modificar pedidos históricos. Costos reales y desglose por ingredientes, empaques y desperdicio.
- Reservas atómicas con vencimiento configurable mientras se espera transferencia; consumir ingredientes realmente comprometidos al emitir la comanda e iniciar preparación. Liberar reservas en cancelaciones previas; tras iniciar preparación registrar consumo y merma o recuperación física comprobada, sin devolver automáticamente insumos al stock. Lotes, caducidad, FEFO, kardex, compras, recepción y ajustes con motivo.
- Mermas y desperdicios, stock mínimo, costo de pizza/receta y margen sin cifras inventadas. Disponibilidad del menú calculada desde ingredientes y capacidad.

## Gestión comercial y administrativa
- CRM, historial, consentimientos, frecuencia de compra, cupones y campañas. Caja e ingresos no se confunden con utilidad.
- Dashboard de ventas, ticket medio, costo por receta, margen, productos/combos más vendidos, tiempos de preparación, mermas y rotación. Costos desconocidos se muestran como pendientes.
- Roles propietarios/administración, cajero, cocina, despacho y consulta; permisos validados en servidor, bitácora y autenticación segura. Integraciones de facturación SRI, pagos y mensajería mediante adaptadores desactivados hasta credenciales y validación.

# Flujo operativo confirmado: recepción → cocina → entrega según modalidad

## Motor de pedidos y transferencias (flujo directo por WhatsApp)

1. El bot de WhatsApp recibe el pedido, ofrece menú y variantes disponibles, calcula el total en el servidor y confirma el resumen, modalidad y dirección cuando corresponda. Genera un identificador único y reserva los insumos durante un plazo configurable.
2. El pedido queda pendiente de transferencia. Caja verifica el abono real en el banco (monto, referencia, fecha y conciliación); una foto de un comprobante no constituye confirmación bancaria. El bot no valida transferencias por su cuenta. Evitar referencias bancarias reutilizadas y confirmaciones duplicadas. Un conector bancario futuro requerirá autorización y validación.
3. Al confirmar el pago, registrar el pedido y emitir una sola comanda lógica para cocina mediante una transacción y una cola duradera. La emisión inicia preparación y cronómetro de 10–20 minutos estimados, configurables por capacidad y tipo de pedido; no equivale a entrega garantizada. El consumo de la fórmula congelada del pedido y la transición se registran atómicamente. No iniciar preparación antes de confirmar el pago en este flujo.
4. La impresora de cocina recibe la comanda con número, hora, pizzas, tamaños, extras, observaciones y modalidad; no incluye información financiera ni datos personales innecesarios. La pantalla de cocina muestra el mismo pedido. El personal marca horno (si se usa), listo y despacho/entrega según lo que efectivamente ocurra.
5. Caja ve todos los estados, canal y modalidad, pedidos pendientes, confirmaciones, impresión pendiente o fallida, tiempo transcurrido, alertas de demora y pedidos listos para servir, entregar en mostrador, retirar o despachar. El responsable registra cada entrega real según su modalidad.

## Impresión y continuidad

- Separar la impresora de caja (ticket/RIDE cuando corresponda) de la impresora de cocina (comanda). Diseñar adaptadores de impresión y una cola persistente con identificadores únicos, estado, acuse del agente cuando exista, reintentos controlados y bitácora. Validar modelos, USB/red y compatibilidad ESC/POS o controlador del fabricante antes de elegir un agente local seguro. No asumir que cualquier navegador puede imprimir silenciosamente a cualquier impresora.
- Si falla la conexión o el papel, alertar a caja/cocina, conservar la comanda en pantalla y permitir reimpresión autorizada marcada como copia. Un acuse perdido puede significar que ya se imprimió: no prometer impresión física exactamente una vez; evitar duplicaciones automáticas ambiguas y reconciliar con el operador. No duplicar pedidos, consumo ni reiniciar cronómetros.
- Probar ambos dispositivos reales, desconexión, reconexión y recuperación. Mantener procedimientos operativos de contingencia y reconciliación, sin inventar ventas ni estados.

## Al Horno Tracker

- Diseñar una experiencia propia, visualmente diferenciada y adaptable a móvil, inspirada en la funcionalidad de seguimiento de pedidos de pizza, no en una copia de interfaces ajenas.
- Para los pedidos propios, ofrecer enlace privado e impredecible por pedido (WhatsApp autorizado o QR opcional en ticket de caja), sin datos personales en la URL. El cliente ve recibido, pago según modalidad, preparando, en horno cuando aplique, listo y los estados finales específicos de su modalidad. Para marketplaces, el seguimiento del cliente continúa en su plataforma; el tracker interno de Al Horno registra el estado según integración y evidencia. Mostrar tiempos estimados y aviso de demora, actualización en tiempo real o sondeo con reconexión. No avanzar estados por reloj, no afirmar ubicación GPS ni entrega no confirmada.
- Caja, cocina y tracker consultan la misma fuente de verdad. Permisos por rol y solo los datos imprescindibles; probar aislamiento entre pedidos y accesos no autorizados.

## Modalidades independientes del canal de venta (requisito confirmado)

El origen (caja/mostrador, WhatsApp, PedidosYa o Uber Eats) y la modalidad de servicio son campos independientes y obligatorios. No confundir para llevar con retiro, ni canal de delivery con un método de pago.

| Modalidad | Flujo tras preparación | Identificación y destino |
|---|---|---|
| Para llevar (pedido en el local) | Listo para entregar en mostrador → entregado | Número de pedido; empaque para llevar |
| Para servirse (consumo en el local) | Listo para servir → servido | Mesa o referencia de servicio; sin exigir empaque de delivery |
| Para retirar (pedido anticipado) | Listo para retirar → retirado | Referencia de retiro y hora pactada cuando exista |
| A domicilio | Listo para despacho → en camino/entregado al repartidor → entregado, solo si existe confirmación | Dirección y responsable de reparto según canal; empaque de entrega |

La comanda de cocina, pantalla KDS, tablero de caja, cola de despacho y tracker interno deben mostrar canal y modalidad de forma destacada (etiqueta textual además del color). Los filtros y cronómetros son compartidos; la última acción permitida depende de la modalidad. Las fórmulas incluyen embalajes según tamaño y modalidad cuando proceda. Para los pedidos en local, aplicar método de pago y condiciones de servicio aprobados (p. ej. cuenta abierta en mesa); no imponer la verificación de transferencia de WhatsApp a una venta presencial. Ningún pedido se completa por agotarse el temporizador. Registrar estados, tiempos y permisos en la misma bitácora.

## PedidosYa y Uber Eats (requisito confirmado)

- Implementar un adaptador por proveedor mediante sus canales oficiales: [PedidosYa para restaurantes](https://integrar.pedidosya.com/es/documentation/) y [Uber Eats Marketplace](https://developer.uber.com/docs/eats/guides/order-integration). La conexión real depende de elegibilidad, autorización, credenciales, condiciones comerciales y pruebas de cada plataforma. No presentar conectores simulados como activos ni realizar integraciones no autorizadas.
- Centralizar los pedidos en la cola del POS y cocina, conservando identificador externo, origen, sucursal, modalidad, artículos, cantidades, variantes, extras, observaciones, totales, descuentos y estado de aceptación/pago según fuente oficial. Mapear códigos de productos y modificadores al catálogo y receta local; alertar si falta un mapeo o no hay disponibilidad. Autorizar aceptación o rechazo conforme a las reglas de la plataforma; emitir una sola comanda al aceptar y liberar a producción en condiciones verificadas. No exigir comprobante de transferencia propia a un pedido cobrado por un marketplace.
- Deduplicar por proveedor, local e identificador externo; verificar autenticidad de notificaciones, distinguir modificaciones/cancelaciones, respetar plazos de aceptación, reintentos, estado de entrega y gestión de disponibilidad admitidos. No inventar un pedido pagado ni confirmar entrega sin evidencia. No duplicar venta, consumo ni comanda si el pedido se reenvía.
- Conciliar por canal venta bruta, descuentos (diferenciar quién los financia), comisiones, retenciones, importe neto y liquidaciones efectivamente recibidas. Los saldos pendientes de plataforma no son efectivo de caja; registrar devoluciones, ajustes y discrepancias. No fijar tarifas/comisiones sin contrato y no duplicar facturación fiscal.
- Contingencia: registrar manualmente un pedido de plataforma con el identificador externo y procedencia, sin duplicarlo al recuperar la integración; mantener los dispositivos actuales hasta aceptación. No copiar datos personales del marketplace que el proveedor no autorice; el cliente externo usa el seguimiento propio de su plataforma y el equipo consulta Al Horno Tracker.
- Pruebas: cuatro recorridos de modalidad con cierre correcto, pedido duplicado por cada canal, mapa incompleto, cancelación, desconexión, pago externo y liquidación neta, inventario compartido, una comanda y una venta por pedido. Simulación previa y prueba real autorizada cuando existan cuentas y credenciales.

## Fórmulas de producción y stock

- La propietaria define y aprueba cada fórmula y su versión: ingredientes, cantidades, unidad, subrecetas y rendimiento, tamaños, extras y empaques. Validar unidades, cantidades positivas y recetas completas. El motor calcula consumo, costo y disponibilidad real a partir de existencias y lotes; una fórmula o costo incompleto se marca como pendiente.
- Congelar fórmula y condiciones económicas del pedido para preservar historial. Evitar doble descuento por reintentos, sobreventa simultánea y modificaciones retroactivas. Lotes FEFO, compras, recepción, kardex, mermas, alertas y ajustes auditados. Si se vence una reserva y llega un pago tardío, caja debe conciliar y resolver disponibilidad antes de emitir comanda; nunca consumir stock inexistente.
- Ejemplo ficticio para pruebas: pizza con 250 g de masa, 80 g de salsa, 150 g de queso y una caja; dos pizzas consumen exactamente el doble, más los extras elegidos. Las cantidades reales las configura la dueña.

## WhatsApp y validación del MVP multicanal

- Un único bot por WhatsApp usando integración oficial de WhatsApp Business Platform. Catálogo y precios del backoffice, entrada de pedidos, instrucciones de transferencia aprobadas, enlace del tracker, consultas de estado y derivación a caja ante excepciones; deduplicación de webhooks, autenticidad, permisos, consentimiento y datos mínimos. Sin credenciales, utilizar simulador y mostrar integración pendiente; ningún mensaje real, cuota paga, cuenta nueva ni servicio activado sin autorización.
- Aceptación obligatoria: pedido personalizado por WhatsApp simulado → transferencia confirmada por caja → comanda única → cronómetro → consumo exacto por fórmula → listo → despacho → tracker/caja sincronizados. Probar pago falso, referencia duplicada, stock insuficiente, reserva vencida, reimpresión y falla de impresora, cancelación antes/después de preparación, permisos, privacidad y demora superior a 20 minutos. Separar finalización fiscal de estado de cocina.

# Diseño y arquitectura propuesta

Interfaz original de pizzería: cálida, gastronómica y premium, con lectura rápida y controles táctiles grandes; paleta provisional tomate, crema, carbón y verde olivo, pendiente de identidad oficial. El menú informativo y el tracker serán mobile-first y el POS/cocina estarán optimizados para tablet y escritorio. Sin modales promocionales invasivos.

Evaluar Next.js + TypeScript + PostgreSQL como punto de partida de Dinamyca, reutilizando los patrones de la Beauty Shop. Un repositorio privado independiente y migraciones propias. Documentar la decisión de hosting y comparar el costo de operación antes de contratar. Nunca utilizar la base activa de otros proyectos.

# Fases y compuertas

1. Inventario de módulos reutilizables y modelo del dominio; diseño de pantallas y recorridos. Entregar mapa de dependencias, decisiones pendientes y estimación de costos.
2. MVP operativo: menú, POS, ingreso de pedidos, confirmación de transferencias, comandas y cola de impresión, cocina, recetas e inventario, caja y roles. Datos ficticios y pruebas automatizadas.
3. Bot de WhatsApp y adaptadores oficiales de PedidosYa y Uber Eats, desactivados hasta autorización; simulación de los cuatro canales, cuatro modalidades y tracker web; integración con el mismo motor de pedidos.
4. Compras, costos, reportes, CRM y administración. Seguridad, concurrencia, respaldo cifrado y restauración independiente.
5. Integraciones reales y aceptación: se requiere aprobación del propietario, datos fiscales, proveedor de pagos/entregas y pruebas en dispositivos físicos. Despliegue privado primero; publicación solamente aprobada.

# Criterios mínimos de aceptación

- Una pizza personalizada produce un precio único validado por el servidor y consume la receta correcta.
- Dos pedidos simultáneos por el último ingrediente no generan stock negativo. Cancelar, devolver o repetir una solicitud no genera cobro ni descuento duplicado.
- Caja, comandas, cocina, inventario y entrega reflejan el mismo pedido y su auditoría; un empleado no puede acceder a funciones ajenas a su rol.
- La restauración de datos funciona en una base distinta. Se comprueban recuperación, integridad, aislamiento y ausencia de secretos.
- Los conectores no se presentan como operativos si faltan credenciales. No activar pagos, mensajes, factura real ni publicar sin aprobación.

# Facturación fiscal propia y caja unificadas (requisito confirmado)

Situación actual: Al Horno usa un sistema de tickets no fiscales y Contífico para facturar. Presidencia confirma que la titular es persona natural del régimen general, no obligada a llevar contabilidad, y busca sustituir ambos sistemas para centralizar pedidos, ventas, caja, registro de ingresos y gastos y facturación en un solo backoffice. No pertenece al RIMPE; el régimen fiscal queda confirmado por Presidencia. Verificar los datos del RUC antes de activar facturación real.

- Una venta debe registrarse una sola vez, desde el POS o desde el pedido recibido por WhatsApp, PedidosYa o Uber Eats. El mismo identificador relaciona pedido, comanda, pago, inventario, ticket interno y documento tributario. Todas las ventas se reflejan en reportes, caja e inventario; no existe modo de venta oculto.

- El interruptor solicitado por la propietaria será **de tipo de documento, no de exclusión tributaria**. «Ticket interno / precuenta» imprime la comanda, cotización o resumen no fiscal, con leyenda «Sin validez tributaria», sin sustituir un comprobante obligatorio. Al concretarse la venta se emite el comprobante correspondiente conforme al régimen aplicable. «Factura electrónica» permite elegir consumidor final o datos fiscales identificados, cuando la normativa lo permita. Reimprimir no duplica cobros, ventas ni documentos.

- **Arquitectura objetivo: facturación propia directa al SRI.** Contífico será únicamente el sistema legado durante la transición. Reutilizar el trabajo de emisión/firma electrónica de Beauty Shop y la lógica genérica de facturas de Dinamyca tras auditoría de código y actualización a la ficha técnica vigente. La implementación debe aceptar RUC y establecimiento/punto de emisión, secuencial atómico, firma electrónica, XML, clave de acceso, autorización, RIDE, entrega al cliente y conciliación; credenciales propias aisladas y jamás en Git. Validar en ambiente de pruebas antes de solicitar autorización de producción.

- La obligación tributaria no depende de que el cliente pida factura. El art. 8 del [Reglamento de Comprobantes de Venta, Retención y Documentos Complementarios](https://www.sri.gob.ec/o/sri-portlet-biblioteca-alfresco-internet/descargar/9fb49475-f058-49a1-b08a-f31bf4deb074/Reglamento_Comprobantes_Venta_RetencionYDC_29122023.pdf#page=6) establece reglas generales y excepciones por régimen y monto; no habilitar ninguna excepción ni comprobante resumen sin verificar RUC y normativa aplicable al régimen general. Desde el 1 de enero de 2026 el [SRI exige transmisión inmediata de comprobantes electrónicos](https://www.sri.gob.ec/detalle-noticias?idnoticia=1239&marquesina=1). Consultar [facturación electrónica y ficha técnica](https://www.sri.gob.ec/facturacion-electronica).

- El SRI indica en sus [preguntas frecuentes de facturación física](https://www.sri.gob.ec/o/sri-portlet-biblioteca-alfresco-internet/descargar/4743da0e-4755-4b89-9b26-40061bb66813/Preguntas%20frecuentes%20facturaci%C3%B3n%20f%C3%ADsica.pdf#page=1) que, para personas naturales no obligadas a llevar contabilidad y conforme a las reglas aplicables, se emite comprobante por transacciones superiores a USD 4,00 y resumen diario de las menores o iguales a ese monto no facturadas; a pedido del cliente se emite por cualquier monto. Confirmar vigencia y aplicabilidad con RUC y asesoría tributaria antes de habilitar dicha excepción. Nunca fraccionar ventas ni tratar el ticket interno como comprobante autorizado. Mantener registro completo de ingresos y gastos, conciliación y reportes fiscales.

- Estados independientes: pedido, pago y documento fiscal. Validar identificación, impuestos y totales; claves idempotentes, conciliación, manejo de fallas y reintentos con consulta de estado antes de reemitir. No marcar facturada una venta sin autorización verificable. No transformar tickets en facturas duplicadas ni alterar documentos autorizados; aplicar solamente mecanismos de corrección admitidos por la normativa, incluida la restricción de consumidor final.

- Criterios: venta completa, factura identificada y consumidor final cuando aplique, comanda/ticket previo, factura rechazada, reintento y reimpresión, ninguna doble venta/cobro/consumo; una venta finalizada con comprobante obligatorio ausente permanece como incidencia fiscal visible y no como exenta. Conciliar ventas, pagos, comprobantes y pendientes en cierre de caja; probar la continuidad ante caída de internet o del SRI conforme a reglas vigentes y sin omitir ventas.

- Fase 1: verificar datos del RUC del régimen general ya confirmado, firma electrónica, autorización y secuenciales actuales; identificar sistema de tickets, impresoras, flujo de comandas y ventas, exportaciones autorizadas de histórico, y plan de coexistencia y corte sin duplicación. Priorizar migración gradual; no desconectar Contífico ni el sistema actual hasta aceptación del nuevo. No emitir comprobantes reales, cobrar, contratar ni publicar fuera de los permisos aprobados.

# Datos que se solicitarán al negocio

Menú real, precios, fórmulas de ingredientes y gramajes por tamaño y extra; locales y modalidades de servicio; horario y capacidad, proceso actual de caja y cocina, modelos y conexiones de las dos impresoras y dispositivo de impresión, número de WhatsApp Business, límites de reparto, procedimiento de verificación bancaria, datos del RUC y facturación del régimen general, logo y guía de marca. No inventar datos ni fijar precios comerciales.