# Integraciones externas: estado y requisitos

Todas están **desactivadas**. Sus webhooks responden `423` (comprobado en `tests/e2e/matriz.spec.ts`) y las acciones salientes (aceptar, rechazar, listo, despachado) solo se registran en la bitácora como "no enviada". Activar cualquiera requiere autorización escrita de Presidencia, credenciales propias guardadas como secreto del servidor y pruebas con el proveedor.

## WhatsApp Business Platform (único bot propio)

- **Hecho**: bot conversacional (menú con disponibilidad real, tamaño, masa, extras, retiro o domicilio, resumen con total, reserva de insumos, instrucciones de transferencia configurables, enlace de seguimiento), derivación a persona con bandeja, idempotencia por id de mensaje, verificación `X-Hub-Signature-256` (HMAC-SHA256 del cuerpo con el app secret) y `hub.verify_token` en la suscripción.
- **No hecho**: envío real de mensajes. Hoy las respuestas quedan en la bandeja local del simulador.
- **Requisitos para activar**: cuenta de WhatsApp Business verificada del negocio, número dedicado, app de Meta con permiso `whatsapp_business_messaging`, plantillas aprobadas para mensajes fuera de la ventana de 24 h, URL HTTPS pública para el webhook, y aceptar los costos por conversación vigentes de Meta.

## Uber Eats (Marketplace)

Según la guía oficial de integración de pedidos (developer.uber.com/docs/eats/guides/order-integration), revisada para este trabajo:
- Webhook `orders.notification` firmado con `X-Uber-Signature` = HMAC-SHA256 en hexadecimal del cuerpo con el client secret → **implementado y probado** (`validarFirmaUber`).
- El detalle se obtiene con `GET /eats/order/{order_id}` y el pedido debe aceptarse o rechazarse en un plazo limitado (la guía indicaba 11,5 minutos) → **pendiente**: requiere credenciales; hoy se acepta/rechaza en Caja y la salida queda registrada.
- **Requisitos**: aprobación escrita de Uber como integrador o uso de un proveedor ya aprobado, credenciales OAuth del cliente, `store_id` del local y mapeo de productos.

## PedidosYa (Delivery Hero POS plugin)

- La documentación pública (integrar.pedidosya.com) describe webhooks de despacho de pedido y de actualización de estado sobre HTTPS con lista de IP permitidas. El esquema de autenticación y los campos exactos están en documentación protegida por acuerdo de confidencialidad.
- Por eso el formato de entrada implementado es **provisional** (token Bearer comparado en tiempo constante) y debe ajustarse al recibir la documentación oficial.
- **Requisitos**: alta como integrador o plugin POS con PedidosYa, acuerdo de confidencialidad, credenciales, identificador del local y lista de IP.

## Común a ambas plataformas (implementado)

- Formato interno normalizado, deduplicación por (canal, id de evento) y por (canal, local, id externo).
- Mapeo de códigos externos a producto, tamaño y extras. Un código sin mapear marca el pedido como **Revisar** y no puede aceptarse ni pasar a cocina.
- Cancelación enviada por la plataforma: idempotente. Antes de la comanda libera reservas; después registra merma.
- Contingencia manual: caja transcribe el pedido con su identificador externo. Si ese identificador ya existe, recibe un **conflicto** y no se crea un duplicado. Esto se corrigió durante las pruebas de esta entrega; antes la contingencia fallaba siempre.
- Liquidación: venta bruta, descuentos según quién los financia, comisión **tomada del reporte oficial** (no se inventa), retenciones y otros cargos, y neto esperado frente al neto recibido, con conciliación contra el extracto bancario.
- Lo pendiente de cobro a la plataforma **no** se suma como efectivo de caja.

## SRI (facturación electrónica)

- Transporte simulado: `SRI_TRANSMISION_HABILITADA=no`. Producción bloqueada: `SRI_PRODUCCION_HABILITADA=no`. Además, la configuración no admite ambiente 2.
- El emisor es ficticio y el certificado de prueba se genera en memoria. Cada documento queda marcado como simulado y sin validez tributaria.
- **Requisitos para activar**: verificar el RUC de la propietaria (régimen general, persona natural no obligada a llevar contabilidad), contar con firma electrónica vigente (.p12), definir establecimiento y punto de emisión propios para no chocar con la secuencia de Contífico, probar en el ambiente de pruebas del SRI y luego obtener autorización de Presidencia para producción.

## Banco

No existe conector. Caja verifica cada abono en la banca en línea del negocio. Para conciliar se importa un extracto CSV descargado manualmente.
