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

## Prioridad confirmada: facturación Contífico

Al Horno opera hoy dos sistemas: tickets internos no fiscales y facturación mediante Contífico. La nueva plataforma debe registrar una sola venta y vincular la comanda, el ticket, caja, inventario y comprobante fiscal. Revisar el puente Contífico de Dinamyca y validar su API y autorización para Al Horno. Seguir la sección «Facturación y caja unificadas» de AHP-001. Nunca simular que Contífico está conectado; no emitir ni cobrar en producción. No duplicar ventas, cobros o documentos en los reintentos.
