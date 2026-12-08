# Al Horno Pizzas — directrices permanentes

Lee primero [Directiva AHP-001](docs/directiva-ahp-001.md). Este repositorio es exclusivamente para la plataforma de gestión de una pizzería.

- Reutilizar patrones y módulos genéricos de `scarlosamafreire-lang/dinamyca-erp` y `scarlosamafreire-lang/beauty-shop` únicamente con acceso autorizado y revisión de dependencias. No modificar esos repositorios.
- No copiar bases de datos, datos de clientes, contraseñas, credenciales, marcas, archivos .env ni tokens. Usar una base PostgreSQL independiente; semillas ficticias inequívocas.
- Primera entrega: fase 1 de AHP-001. Analizar módulos reutilizables si están accesibles, documentar arquitectura, modelo de dominio, mapa de pantallas, dependencias y criterios de aceptación. Si no hay acceso a los repositorios fuente, indicar el bloqueo; no inventar una auditoría.
- Después de la aprobación de la fase 1, desarrollar por etapas; no implementar un ERP genérico ni adaptar pantallas de un taller de forma literal. Priorizar un POS rápido, cocina sincronizada y recetas con disponibilidad real.
- Operación: importes en centavos, cantidades precisas y transacciones atómicas. Estados independientes de pago y preparación/entrega. Evitar duplicación de cobros, pedidos y movimientos. Inventario por insumos, recetas, mermas, lotes y caducidades.
- Validar permisos en servidor, mínimos privilegios, aislamiento, auditoría, pruebas unitarias/integración/navegador y restauración cifrada. No debilitar criterios de seguridad por rendimiento.
- No contratar servicios, emitir facturas reales, cobrar, enviar mensajes, crear cuentas externas, activar integraciones ni publicar producción sin autorización. No registrar tarjetas ni añadir secretos a Git.
- Documentar pruebas que realmente se ejecutaron, riesgos y pendientes. No declarar producción lista sin pruebas reales y aceptación del negocio.
- El diseño es provisional hasta recibir logo y marca del cliente. No presentar menú, precios o costos ficticios como reales.

## Prioridad confirmada: facturación propia y cumplimiento fiscal

Al Horno desea sustituir tanto su programa de tickets internos como Contífico. Construir un único POS/backoffice con factura electrónica propia directa al SRI, validada en pruebas y con requisitos fiscales del negocio confirmados. Revisar la firma SRI de Beauty Shop y la lógica de facturación de Dinamyca. El interruptor de documento distingue precuenta/ticket interno y factura, nunca permite excluir ventas de comprobantes obligatorios. Todos los pedidos, caja, costos e ingresos permanecen visibles. La factura identificada o consumidor final se determina según normativa; no asumir excepciones RIMPE. Seguir AHP-001. Mantener ambos sistemas actuales hasta una migración autorizada; sin transmisión real al SRI, cobros, cambios de secuenciales ni secretos en Git.

## Prioridad confirmada: circuito de pizzería

WhatsApp será el único bot y canal de pedidos remotos inicial. No añadir otros bots ni checkout independiente. El flujo prioritario es WhatsApp → reserva de insumos → comprobación bancaria por caja → comanda única en impresora dedicada de cocina y cronómetro de 10–20 minutos estimados → preparación/horno → listo → despacho/entrega → seguimiento privado sincronizado con caja. Nunca confirmar transferencias basándose solo en capturas. Recetas configurables exclusivamente por la propietaria o su delegado autorizado, versionadas por pizza, tamaño, extras y subrecetas; consumir de forma atómica al emitir la comanda e iniciar preparación, con kardex, cancelaciones y mermas trazables. Dos impresoras, KDS, cola de impresión con reintentos seguros y contingencia. Usar el contrato y pruebas de AHP-001; validar los dispositivos físicos antes de operar. La propietaria es persona natural no obligada a llevar contabilidad; el régimen fiscal concreto sigue pendiente. Registrar ingresos/gastos y todas las ventas, no habilitar excepciones sin comprobación fiscal. Las integraciones reales siguen desactivadas. No empezar implementación antes de aprobar fase 1.
