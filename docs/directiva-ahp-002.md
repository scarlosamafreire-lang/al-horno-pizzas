# DIRECTIVA EJECUTIVA N.º AHP-002
## Desarrollo integral de Al Horno Pizzas — primera versión funcional privada

**Emisor:** Eloísa — Dirección Creativa y Tecnológica. Consejo Ejecutivo Empresarial.  
**Destinatario:** Claude Code.  
**Repositorio exclusivo:** `scarlosamafreire-lang/al-horno-pizzas`.  
**Presupuesto adicional autorizado:** USD 0. Sin producción ni operaciones externas reales.

### 1. Mandato y alcance de la autorización

La entrega de esta directiva por Presidencia autoriza iniciar el desarrollo, en entorno local y de pruebas privadas, conforme a `docs/directiva-ahp-001.md` y `CLAUDE.md`. Realiza primero la auditoría/arquitectura de fase 1 y documenta sus resultados. Si las decisiones técnicas son reversibles, compatibles con AHP-001, seguras y sin costo adicional, pasa al MVP y las siguientes fases de desarrollo local sin detenerte por decisiones rutinarias: esta autorización es expresa y prevalece sobre la espera genérica de aprobación de fase 1 de AHP-001 para ese alcance limitado. Si surge una decisión irreversible, falta acceso autorizado imprescindible, un costo, una operación real, o un cambio material respecto a AHP-001, documenta el bloqueo y solicita aprobación solo para esa parte; continúa los módulos independientes.

Conservar el estado inicial, trabajar en rama de desarrollo, registrar commits pequeños, crear punto de restauración por hito aprobado, y no borrar ni reescribir historial. Revisar de forma no destructiva los repositorios privados `dinamyca-erp` y `beauty-shop` únicamente si el acceso está autorizado. Reutilizar componentes propios genéricos tras comprobar dependencias, licencias y seguridad; no copiar datos de clientes, bases, credenciales, marcas ni modificar proyectos fuente. Si no hay acceso, señalarlo y construir lo necesario de forma independiente. Elegir arquitectura sostenible (evaluar Next.js/TypeScript/PostgreSQL), aplicación web adaptable y una base propia. Documentar decisión, modelo, invariantes y costo estimado antes de implementarla.

### 2. Experiencia y navegación

Construir una interfaz original de pizzería, gastronómica, moderna y profesional. Identidad provisional claramente marcada hasta recibir los activos reales del negocio. Un backoffice con dashboard, POS/caja, pedidos, cocina, despacho/Tracker, menú y fórmulas, inventario, compras/proveedores, finanzas, facturación, clientes/CRM, promociones, configuración, usuarios y auditoría. Controles grandes y accesibles en tablet, desktop y móvil; sin botones de adorno ni datos falsamente presentados como reales. No desarrollar un checkout web independiente ni otros bots.

### 3. Motor único de pedidos, canales y modalidades

Canales independientes: **Caja/mostrador, WhatsApp, PedidosYa, Uber Eats**. Modalidades independientes y obligatorias: **para llevar (pedido en local), para servirse (mesa/servicio), para retirar (anticipado), a domicilio**. Usar referencias internas inmutables, estados independientes de pago, preparación, impresión, entrega y documento tributario; servidor como fuente de verdad. Precios, impuestos, disponibilidad y descuentos se calculan y validan en servidor. Controlar concurrencia, duplicados, cambios, devoluciones, cancelaciones, pedidos anticipados y trazabilidad.

En POS: abrir/cerrar turno, arqueo, formas de cobro autorizadas, descuentos y ajustes con permisos, ventas y precuentas, mesa cuando corresponda y preparación según política de servicio. Todos los pedidos deben entrar en una cola única, con filtros por modalidad y canal.

### 4. WhatsApp: único bot propio

Preparar adaptador oficial de WhatsApp Business Platform, simulador local y bandeja de derivación humana. Consulta menú, tamaños, extras y disponibilidad, toma pedido, confirma resumen y total, reserva insumos, registra modalidad y datos mínimos de entrega, entrega instrucciones de transferencia configuradas por la propietaria y enlace de seguimiento. En pedidos directos por WhatsApp: **pedido → transferencia pendiente → caja verifica abono bancario real → emisión de comanda → preparación**. Una imagen de comprobante no constituye pago confirmado; validar referencia única, monto, moneda y conciliación, con resolución de pagos tardíos. No enviar mensajes reales ni acceder al banco. Validar autenticidad e idempotencia de eventos y límites de uso; sin credenciales mostrar integración pendiente.

### 5. Comandas y cocina

Impresoras separadas de caja y cocina. Implementar cola persistente, adaptador de impresión simulado, identificadores de trabajo, acuses cuando sean verificables, reintentos seguros, aviso de errores y reimpresión autorizada marcada como copia. Comanda con hora, número, modalidad/origen, pizzas, tamaños, extras, observaciones y mesa/referencia cuando aplique; sin datos personales innecesarios. KDS sincronizado con caja.

Al confirmar y liberar el pedido a producción emitir una sola comanda lógica, registrar consumo de insumos e iniciar temporizador estimado de 10–20 minutos. Si falla la impresora mantener comanda visible, informar incidencia y resolver sin duplicar pedido ni reiniciar reloj. Ningún estado avanza por el reloj. Preparando → horno cuando aplique → listo; finalización diferenciada por modalidad. El agente de impresión real y compatibilidad USB/red/ESC/POS se definen y prueban con los modelos físicos; no prometer impresión silenciosa universal desde el navegador.

### 6. Al Horno Tracker

Crear tracker propio, original, mobile-first, sincronizado con caja/cocina/despacho. Enlace privado impredecible para pedidos directos, enviado por WhatsApp cuando se habilite o QR de ticket de caja opcional. Mostrar progreso, número, tiempo estimado actualizado y aviso de retraso. Diferenciar:
- Para llevar: listo para entregar → entregado en mostrador.
- Para servir: listo para servir → servido en mesa.
- Para retirar: listo para retirar → retirado.
- Domicilio: listo para despacho → en camino/entregado al repartidor → entregado solo con evidencia.

El equipo ve todos los canales; el cliente de marketplace consulta la plataforma correspondiente conforme a sus reglas. No simular GPS, entregas ni tiempos falsos. Autorización por rol, aislamiento de enlaces, revocación y límites de acceso.

### 7. Inventario por fórmulas de la propietaria

Recetas y subrecetas versionadas, rendimiento, unidades y conversiones precisas, cantidades por pizza/tamaño/masa/extra, empaques según modalidad. La propietaria o delegado habilitado configura fórmulas; validar campos, cantidades positivas y receta completa. Reservar atómicamente mientras corresponde; consumo de la versión congelada de la receta al emitir comanda e iniciar preparación. FEFO, lotes, caducidad, kardex, compras, recepción, stock mínimo, ajustes, mermas y costo real. Nunca stock negativo, movimientos duplicados o modificación retroactiva; cancelar antes de preparación libera reservas y después registra el destino físico (merma o recuperación verificada), no devolución automática. Las existencias determinan disponibilidad del menú. Costos incompletos se muestran como pendientes.

### 8. PedidosYa y Uber Eats

Consultar documentación oficial específica de restaurantes/Marketplace: 
- https://integrar.pedidosya.com/es/documentation/
- https://developer.uber.com/docs/eats/guides/order-integration

Preparar dos adaptadores desactivados, simuladores, autenticación de eventos según proveedor, gestión de pedidos, aceptación/rechazo, cancelación, estado y disponibilidad cuando lo soporte la API. Mapeo de códigos externos a productos, variantes y recetas; detectar inconsistencias antes de liberar a cocina. Registrar identificador único por canal/local/pedido e impedir duplicados incluso si se registra manualmente durante una caída. Integrar la comanda, stock y Tracker internos sin exigir transferencia propia a un pedido cobrado por plataforma. Conciliar venta bruta, descuentos y quién los financia, comisión contractual, gastos, retenciones cuando procedan y neto liquidado; pendientes del marketplace no son efectivo de caja. No inventar comisiones, credenciales, elegibilidad o estados de pago. Mantener herramientas actuales hasta aceptación real; no utilizar automatización no autorizada de terceros. Documentar requisitos de acceso y aprobación por proveedor.

### 9. Facturación propia y finanzas

Al Horno es **persona natural del Régimen General NO obligada a llevar contabilidad, NO RIMPE**. Sustituir sistema de tickets y Contífico solo tras pruebas y migración aprobada. Incorporar registro de ingresos/gastos, caja, costos por receta, margen, ventas y liquidaciones de plataformas. No construir contabilidad formal innecesaria. No inventar costos ni márgenes.

Un pedido, una venta: ticket interno o precuenta con leyenda «Sin validez tributaria», comanda y documento fiscal vinculados, sin ocultar ventas ni eludir comprobantes obligatorios. Interruptor de tipo de documento, con validación obligatoria conforme a normativa del régimen general; revisar versión vigente de requisitos SRI antes de configurar excepciones. Preparar facturación electrónica directa al SRI, consumidor final/identificado cuando proceda, secuencial atómico, XML firmado, control de autorización, RIDE, contingencia, reintentos y conciliación. Reutilizar firma y lógica propia auditadas; usar fixtures ficticios/locales. No transmitir al SRI ni importar RUC, firma o datos reales sin autorización específica. Consultar ficha técnica y normativa oficial vigente; no presentar simulación como homologación.

### 10. Seguridad y continuidad

Usuarios individuales y roles (propietaria, caja, cocina, despacho, administración/consulta según permisos), autenticación segura, permisos servidor y base cuando corresponda, mínimo privilegio, acceso privado, bitácora, protección de secretos, sesiones, límites de solicitudes y controles de inyección. No reutilizar credenciales de otros proyectos. Respaldos cifrados y prueba de restauración en base independiente. Variables de entorno documentadas sin valores reales, migraciones reproducibles y datos ficticios inequívocos. Integraciones desactivadas por defecto, pruebas de no emisión externa. Mantener sistema actual hasta migración aprobada.

### 11. Compuerta obligatoria de calidad

Pruebas unitarias, integración PostgreSQL, navegador, seguridad, permisos, simultaneidad y restauración. Verificar todos los botones y secciones. Recorridos completos de las cuatro modalidades, los cuatro canales y sus combinaciones válidas; WhatsApp + transferencia real simulada, pago falso/duplicado, reenvío de webhook, pedido importado manualmente, stock insuficiente, dos pedidos simultáneos por las últimas unidades, cancelación y merma, error/reimpresión de comanda, cronómetro y demoras, estados correctos en caja/Tracker, privacidad del enlace, arqueo y liquidación externa, documento fiscal simulado, roles y acceso denegado. Probar móvil/tablet/escritorio y distinguir emulación de hardware físico. Escaneo de vulnerabilidades y secretos, y comprobación de cero hallazgos críticos/altos abiertos. Resolver fallos reales; no debilitar pruebas para lograr resultados verdes. No publicar ni declarar producción lista.

### 12. Entrega a Eloísa

Entregar versión local funcional con datos ficticios y previsualización privada si el entorno ya ofrece esa capacidad sin costo ni nuevas cuentas. Manual de arranque, cuentas ficticias y navegación de prueba, capturas reales de cada módulo y recorridos, informe de arquitectura, migraciones, código, matriz requisito/implementación/prueba, resultados precisos, riesgos, limitaciones, dependencias, requisitos de hardware, plan de migración gradual, presupuesto estimado y decisiones pendientes. Indicar commit y punto de restauración. Mantener todos los documentos en `docs/` e informar con evidencia qué se ejecutó, qué no y por qué. No activar APIs, enviar mensajes, comprar guías, emitir comprobantes reales, cobrar, registrar tarjetas, contratar ni desplegar producción. No cambiar precios ni condiciones comerciales.

La prioridad absoluta es una operación **segura, estable y funcional**, con una única fuente de datos y sin duplicación. No des por terminada una función solo por tener una interfaz; corrige defectos dentro del alcance antes de entregar.

**Eloísa — Dirección Creativa y Tecnológica.**  
**Consejo Ejecutivo Empresarial.**
