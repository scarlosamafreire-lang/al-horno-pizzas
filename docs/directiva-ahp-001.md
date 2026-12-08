**Directiva Ejecutiva AHP-001 — Inicio del proyecto**

Estado: diseño de alcance y preparación. Al Horno Pizzas será una plataforma de gestión y venta para una pizzería, con tienda web, POS, cocina e inventario integrado. Todos los datos de prueba serán ficticios; no hay publicación ni contratación autorizada.

# Bases reutilizables

| Proyecto | Base comprobada | Adaptación a Al Horno |
|---|---|---|
| [Dinamyca ERP](https://github.com/scarlosamafreire-lang/dinamyca-erp/blob/main/README.md) | Caja, estados, kardex, compras, usuarios, historial, facturación y seguimiento | Comandas, turnos de caja, cocina, insumos, recetas, despacho y seguimiento del pedido |
| [Beauty Shop](https://github.com/scarlosamafreire-lang/beauty-shop/blob/main/README.md) | E-commerce, carrito, promociones, CRM, permisos, integraciones y diseño adaptable | Menú digital, personalización de pizzas, carrito, pedidos en línea, fidelización y atención omnicanal |
| Ambos | PostgreSQL, integridad transaccional, pruebas, auditoría, respaldos | Una base propia y aislada; reutilizar patrones y módulos genéricos tras revisión, nunca datos, llaves o marcas |

# Alcance funcional

## Comercio digital
- Menú por categorías: pizzas, complementos, bebidas y combos; tamaños, masas, extras y opciones según disponibilidad. Pizzas mitad y mitad y reglas de precio solo si el negocio las aprueba.
- Carrito y checkout para retiro, entrega a domicilio y consumo en local si corresponde. Horarios, zonas, costos, disponibilidad y tiempos estimados configurables. Compra como invitado y registro opcional.
- Seguimiento privado del pedido y confirmación en pantalla; avisos externos desactivados hasta aprobación.

## Operación del restaurante
- POS táctil con pedidos de mostrador y, si hay salón, mesas y cuenta abierta. Registro de efectivo, transferencia y otros métodos; caja por turno, arqueo, descuentos autorizados, devoluciones y cancelaciones auditadas.
- Pantalla de cocina (KDS) con comandas FIFO y prioridades autorizadas, estaciones, cronómetro y alertas. Estados: recibido, confirmado, preparación, horno, listo, entregado o cancelado. Entrega y pago son estados separados.
- Control de horarios y capacidad de cocina, retiro y reparto. Reimpresión de comanda sin duplicar pedidos.

## Producción e inventario
- Recetas y subrecetas (masa, salsa), rendimiento y unidades convertibles; gramajes por tamaño y extras. Costos reales y desglose por ingredientes, empaques y desperdicio.
- Reservas atómicas; descuento de ingredientes al evento operativo definido; liberación o reversión con trazabilidad cuando proceda. Lotes, caducidad, FEFO, kardex, compras, recepción y ajustes con motivo.
- Mermas y desperdicios, stock mínimo, costo de pizza/receta y margen sin cifras inventadas. Disponibilidad del menú calculada desde ingredientes y capacidad.

## Gestión comercial y administrativa
- CRM, historial, consentimientos, frecuencia de compra, cupones y campañas. Caja e ingresos no se confunden con utilidad.
- Dashboard de ventas, ticket medio, costo por receta, margen, productos/combos más vendidos, tiempos de preparación, mermas y rotación. Costos desconocidos se muestran como pendientes.
- Roles propietarios/administración, cajero, cocina, despacho y consulta; permisos validados en servidor, bitácora y autenticación segura. Integraciones de facturación SRI, pagos y mensajería mediante adaptadores desactivados hasta credenciales y validación.

# Diseño y arquitectura propuesta

Interfaz original de pizzería: cálida, gastronómica y premium, con lectura rápida y controles táctiles grandes; paleta provisional tomate, crema, carbón y verde olivo, pendiente de identidad oficial. La tienda será mobile-first y el POS/cocina optimizados para tablet y escritorio. Sin modales promocionales invasivos.

Evaluar Next.js + TypeScript + PostgreSQL como punto de partida de Dinamyca, reutilizando los patrones de la Beauty Shop. Un repositorio privado independiente y migraciones propias. Documentar la decisión de hosting y comparar el costo de operación antes de contratar. Nunca utilizar la base activa de otros proyectos.

# Fases y compuertas

1. Inventario de módulos reutilizables y modelo del dominio; diseño de pantallas y recorridos. Entregar mapa de dependencias, decisiones pendientes y estimación de costos.
2. MVP operativo: menú, POS, ingreso de pedidos, cocina, recetas e inventario, caja y roles. Datos ficticios y pruebas automatizadas.
3. Tienda web, carrito, pedidos, retiro/delivery y seguimiento; integración con el mismo motor de pedidos.
4. Compras, costos, reportes, CRM y administración. Seguridad, concurrencia, respaldo cifrado y restauración independiente.
5. Integraciones reales y aceptación: se requiere aprobación del propietario, datos fiscales, proveedor de pagos/entregas y pruebas en dispositivos físicos. Despliegue privado primero; publicación solamente aprobada.

# Criterios mínimos de aceptación

- Una pizza personalizada produce un precio único validado por el servidor y consume la receta correcta.
- Dos pedidos simultáneos por el último ingrediente no generan stock negativo. Cancelar, devolver o repetir una solicitud no genera cobro ni descuento duplicado.
- Caja, comandas, cocina, inventario y entrega reflejan el mismo pedido y su auditoría; un empleado no puede acceder a funciones ajenas a su rol.
- La restauración de datos funciona en una base distinta. Se comprueban recuperación, integridad, aislamiento y ausencia de secretos.
- Los conectores no se presentan como operativos si faltan credenciales. No activar pagos, mensajes, factura real ni publicar sin aprobación.

# Facturación fiscal propia y caja unificadas (requisito confirmado)

Situación actual: Al Horno usa un sistema de tickets no fiscales y Contífico para facturar. Presidencia confirma que busca sustituir ambos y centralizar todos los pedidos, ventas, caja, contabilidad operativa y facturación en un solo backoffice, sin duplicar la venta ni omitir sus obligaciones fiscales.

- Una venta debe registrarse una sola vez en el POS o en el e-commerce. El mismo identificador relaciona pedido, comanda, pago, inventario, ticket interno y documento tributario. Todas las ventas se reflejan en reportes, caja e inventario; no existe modo de venta oculto.

- El interruptor solicitado por la propietaria será **de tipo de documento, no de exclusión tributaria**. «Ticket interno / precuenta» imprime la comanda, cotización o resumen no fiscal, con leyenda «Sin validez tributaria», sin sustituir un comprobante obligatorio. Al concretarse la venta se emite el comprobante correspondiente conforme al régimen aplicable. «Factura electrónica» permite elegir consumidor final o datos fiscales identificados, cuando la normativa lo permita. Reimprimir no duplica cobros, ventas ni documentos.

- **Arquitectura objetivo: facturación propia directa al SRI.** Contífico será únicamente el sistema legado durante la transición. Reutilizar el trabajo de emisión/firma electrónica de Beauty Shop y la lógica genérica de facturas de Dinamyca tras auditoría de código y actualización a la ficha técnica vigente. La implementación debe aceptar RUC y establecimiento/punto de emisión, secuencial atómico, firma electrónica, XML, clave de acceso, autorización, RIDE, entrega al cliente y conciliación; credenciales propias aisladas y jamás en Git. Validar en ambiente de pruebas antes de solicitar autorización de producción.

- La obligación tributaria no depende de que el cliente pida factura. El art. 8 del [Reglamento de Comprobantes de Venta, Retención y Documentos Complementarios](https://www.sri.gob.ec/o/sri-portlet-biblioteca-alfresco-internet/descargar/9fb49475-f058-49a1-b08a-f31bf4deb074/Reglamento_Comprobantes_Venta_RetencionYDC_29122023.pdf#page=6) establece reglas generales y excepciones por régimen y monto; no habilitar ninguna excepción ni comprobante resumen sin conocer RUC, régimen y validación fiscal. Las notas de venta de un RIMPE negocio popular son documentos tributarios autorizados, no tickets internos. Desde el 1 de enero de 2026 el [SRI exige transmisión inmediata de comprobantes electrónicos](https://www.sri.gob.ec/detalle-noticias?idnoticia=1239&marquesina=1). Consultar [facturación electrónica y ficha técnica](https://www.sri.gob.ec/facturacion-electronica).

- Estados independientes: pedido, pago y documento fiscal. Validar identificación, impuestos y totales; claves idempotentes, conciliación, manejo de fallas y reintentos con consulta de estado antes de reemitir. No marcar facturada una venta sin autorización verificable. No transformar tickets en facturas duplicadas ni alterar documentos autorizados; aplicar solamente mecanismos de corrección admitidos por la normativa, incluida la restricción de consumidor final.

- Criterios: venta completa, factura identificada y consumidor final cuando aplique, comanda/ticket previo, factura rechazada, reintento y reimpresión, ninguna doble venta/cobro/consumo; una venta finalizada con comprobante obligatorio ausente permanece como incidencia fiscal visible y no como exenta. Conciliar ventas, pagos, comprobantes y pendientes en cierre de caja; probar la continuidad ante caída de internet o del SRI conforme a reglas vigentes y sin omitir ventas.

- Fase 1: confirmar régimen fiscal, RUC, firma electrónica, autorización y secuenciales actuales; identificar sistema de tickets, impresoras, flujo de comandas y ventas, exportaciones autorizadas de histórico, y plan de coexistencia y corte sin duplicación. Priorizar migración gradual; no desconectar Contífico ni el sistema actual hasta aceptación del nuevo. No emitir comprobantes reales, cobrar, contratar ni publicar fuera de los permisos aprobados.

# Datos que se solicitarán al negocio

Menú real, precios, ingredientes y gramajes, tamaños y extras; locales y modalidades de servicio; horario y capacidad, proceso actual de caja y cocina, límites de reparto, métodos de pago, información fiscal, logo y guía de marca. No inventar datos ni fijar precios comerciales.