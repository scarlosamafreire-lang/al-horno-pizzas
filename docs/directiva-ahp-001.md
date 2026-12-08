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

# Facturación y caja unificadas (requisito confirmado)

Situación actual informada por Presidencia: Al Horno usa un sistema para emitir tickets sin validez tributaria y otro, Contífico, para generar facturación. El objetivo operativo es eliminar la doble digitación, sin alterar el cumplimiento fiscal ni duplicar las ventas.

- Una venta debe crearse una sola vez en el POS (o entrar desde la tienda). El mismo identificador relaciona pedido, comanda, pago, movimientos de inventario, ticket operativo y documento electrónico.
- La comanda de cocina y el ticket interno se pueden imprimir o reimprimir con la identificación «Documento interno — sin validez tributaria». Una reimpresión nunca genera otra venta ni otro cobro. No sustituye al comprobante fiscal que corresponda.
- **Contífico será el proveedor de facturación de referencia para la fase 1**, sujeto a validar contrato, acceso API, parámetros y compatibilidad. Dinamyca ya documenta un puente de facturación hacia Contífico; revisar su código, reutilizar solo la lógica genérica y adaptar el modelo de pedidos de restaurante. No asumir que las credenciales, el certificado, el RUC o la autorización de otro negocio sirven para Al Horno.
- El POS deberá preparar el documento fiscal desde los datos de la venta, validar cliente/identificación y totales, enviar al proveedor por adaptador y guardar el identificador externo, estado, autorizaciones y evidencia devuelta. No marcar «facturada» una venta hasta recibir confirmación verificable. Mantener estados de pedido, pago y facturación independientes.
- Implementar clave de idempotencia, conciliación de montos y documentos, cola/reintentos controlados, manejo de indisponibilidad del proveedor y revisión de errores. Ante resultado incierto, consultar el estado antes de volver a emitir. Los documentos autorizados no se modifican; cualquier corrección fiscal deberá seguir el mecanismo aplicable y quedar auditada.
- Exigir prueba de venta completa, pago dividido, factura rechazada, reintento y reimpresión sin duplicación. Hacer conciliación de cierre de caja contra ventas y documentos de Contífico; el registro fiscal no cuenta como segunda venta.
- Fase 1: levantar nombre del sistema de tickets, qué datos se reingresan hoy, formato/impresora de comandas, reglas de caja y facturación, parámetros de Contífico y disponibilidad de un entorno de pruebas. Nada de cobros reales, consumos de cupo ni transmisión fiscal hasta aprobación. Cualquier cambio de proveedor es decisión posterior de Presidencia y del propietario del negocio.

# Datos que se solicitarán al negocio

Menú real, precios, ingredientes y gramajes, tamaños y extras; locales y modalidades de servicio; horario y capacidad, proceso actual de caja y cocina, límites de reparto, métodos de pago, información fiscal, logo y guía de marca. No inventar datos ni fijar precios comerciales.