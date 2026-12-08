# Arquitectura de Al Horno Pizzas (AHP-002, versión local privada)

Estado: **primera versión funcional local, con datos ficticios.** Sin despliegue, sin integraciones reales y sin transmisión al SRI.
Rama: `claude/ahp-002-plataforma`. Puntos de restauración: ver [entrega.md](entrega.md).

## 1. Decisiones (ADR resumidos)

| # | Decisión | Alternativas evaluadas | Motivo | Reversible |
|---|----------|------------------------|--------|------------|
| ADR-1 | **Next.js 16 (App Router) + TypeScript + React 19**, una sola aplicación web adaptable para escritorio, tablet y teléfono | SPA + API separada; app nativa | Mismo stack que Dinamyca ERP (patrones probados por el equipo), un solo despliegue, renderizado en servidor para guardas de página | Sí |
| ADR-2 | **PostgreSQL 16 propio** (`al_horno`), acceso con `pg` y SQL explícito | Prisma (usado en Dinamyca) | Las invariantes críticas (stock no negativo, kardex y bitácora inmutables, secuenciales atómicos, únicos por canal/pedido externo) se expresan mejor como restricciones y triggers de la base; transacciones `SELECT … FOR UPDATE` controladas a mano | Sí (migración a ORM posible) |
| ADR-3 | **Servidor como única fuente de verdad**: precios, impuestos, descuentos, disponibilidad, estados y tiempos se calculan en servidor | Cálculo en cliente | Evita manipulación y divergencias entre caja, cocina, Tracker y plataformas | — |
| ADR-4 | **Dinero en centavos enteros** (`bigint`), cantidades `numeric(14,3)` en g/ml/und, costos en centavos por unidad base | Decimales flotantes | Sin errores de redondeo; conversiones explícitas | — |
| ADR-5 | **Estados independientes**: `estado` (preparación/entrega), `estado_pago`, `estado_fiscal`, `cierre` por modalidad, más estado de cada trabajo de impresión | Un solo estado | Un pago no mueve la cocina y una impresora no detiene la venta | — |
| ADR-6 | **Tiempo real con `LISTEN/NOTIFY` → Server-Sent Events** (`/api/eventos`) y sondeo de respaldo | WebSockets, servicio externo | Sin servicios pagos; funciona en un solo servidor; el cliente se recupera solo si se corta | Sí |
| ADR-7 | **Integraciones apagadas por defecto** (`*_HABILITADO=no`): webhooks responden 423; acciones salientes solo se registran | Activarlas con credenciales de prueba | Mandato AHP-002: no activar APIs ni enviar mensajes | Sí, por variable y autorización |
| ADR-8 | **Facturación electrónica propia** reutilizando módulos SRI de Beauty Shop (clave de acceso, XML, XAdES-BES, RIDE, cliente SOAP) con transporte simulado | Contífico / proveedor externo | Mandato confirmado (sustituir Contífico tras pruebas y migración aprobada) | Sí |
| ADR-9 | **Estilos con Tailwind 4 y tokens propios**; tipografías del sistema | Librería de componentes | Identidad provisional sin dependencias ni descargas externas; CSP estricta sin orígenes externos | Sí |

## 2. Vista de componentes

```
Navegador (caja · cocina/KDS · despacho · propietaria · cliente con enlace)
   │  HTTPS, cookie de sesión httpOnly/SameSite=strict, cabecera x-ahp (CSRF), CSP con nonce
   ▼
Next.js (src/app)
   ├─ Páginas del backoffice (app)/…  → guardas exigirPagina(ruta) en servidor
   ├─ /t/[token]  Tracker público (sin sesión, sin datos personales, límite por IP)
   ├─ /api/*      rutas envueltas en ruta(permiso, fn): sesión + permiso + CSRF + límite + tamaño
   ├─ /api/webhooks/{whatsapp,ubereats,pedidosya}  423 si desactivado; firma verificada si se activa
   └─ /api/eventos  SSE (requiere sesión)
   ▼
Dominio (src/server)
   pedidos · inventario · recetas · caja · impresion · tracker · fiscal/* · finanzas · compras · crm
   canales/whatsapp (bot) · canales/marketplaces (PedidosYa/Uber Eats) · seguridad/* · auditoria
   ▼
PostgreSQL 16 (al_horno) — 47 tablas, restricciones CHECK/UNIQUE, triggers de inmutabilidad, pg_notify
```

## 3. Modelo de dominio (principales entidades)

- **Catálogo**: `categorias`, `productos`, `tamanos`, `masas`, `extras`, `precios`, `extra_precios`.
- **Recetas**: `recetas` (clase producto/masa/extra/subreceta/empaque) → `receta_versiones` (borrador → aprobada → archivada) → `receta_componentes` (insumo o subreceta, cantidad neta, merma estándar). Los componentes solo cambian en borrador (trigger).
- **Inventario**: `insumos` (existencia, reservado, mínimo), `lotes` (FEFO, caducidad, costo), `kardex` (inmutable), `reservas`, `mermas`.
- **Pedidos**: `pedidos` (canal, modalidad, estados, versión, tracker por hash), `pedido_items` (fórmula congelada), `pedido_eventos`, `comandas` (una por pedido), `pagos`.
- **Caja**: `turnos_caja`, `movimientos_caja`; **impresión**: `impresoras`, `trabajos_impresion` (clave única por documento original).
- **Canales**: `eventos_entrantes` (único por canal + id de evento), `mapeos_externos`, `conversaciones_whatsapp`, `mensajes_whatsapp`, `integraciones`.
- **Fiscal**: `config_fiscal`, `secuenciales` (atómicos por documento/establecimiento/punto/ambiente), `comprobantes`.
- **Finanzas**: `gastos`, `liquidaciones` + `liquidacion_pedidos`, `movimientos_bancarios`.
- **Compras**: `proveedores`, `compras`, `compra_items`. **CRM**: `clientes`, `promociones`, `campanas`.
- **Seguridad**: `usuarios`, `sesiones` (solo hash del token), `intentos_ingreso`, `limites_solicitud`, `bitacora` (inmutable).

## 4. Invariantes garantizadas (y dónde)

| Invariante | Garantía |
|---|---|
| Stock nunca negativo | `CHECK (existencia >= 0)`, `CHECK (reservado <= existencia)` en base + bloqueo `FOR UPDATE` |
| Kardex y bitácora no se modifican ni borran | Triggers `kardex_sin_cambios`, `bitacora_sin_cambios` |
| Fórmula aprobada inmutable; pedidos conservan la versión usada | Trigger `componentes_solo_borrador`; consumo congelado en `pedido_items` |
| Una sola comanda original por pedido | Único en `comandas.pedido_id` y en la clave del trabajo de impresión |
| Sin pedidos duplicados por reintento | `clave_idempotencia` única; eventos externos únicos por canal + id |
| Un pedido externo existe una vez (aunque entre a mano) | Único (canal, local, id externo); la contingencia manual con el mismo id devuelve conflicto |
| Transferencia: referencia bancaria no reutilizable | Único (banco, referencia) en pagos confirmados |
| Secuencial fiscal sin huecos ni repetidos | `UPDATE … RETURNING` atómico en la misma transacción |
| WhatsApp no pasa a cocina sin verificación de caja | Máquina de estados en `emitirComanda` / `verificarTransferencia` |
| Ningún estado avanza por reloj | El cronómetro es solo informativo; cambios solo por acción autorizada |

## 5. Flujo principal por canal

- **Mostrador**: POS → `crearPedido` (precio en servidor, reserva y consumo FEFO, comanda inmediata) → cocina (horno, listo) → cierre según modalidad → cobro (efectivo/tarjeta/transferencia) → factura.
- **WhatsApp**: bot o caja → `pendiente_pago` con reserva temporal → cliente envía referencia (una imagen solo marca "por verificar") → caja verifica banco, referencia, fecha y monto exacto → comanda única → preparación → Tracker.
- **PedidosYa / Uber Eats**: evento (simulado o, cuando se autorice, webhook firmado) → mapeo → `recibido` → caja acepta (sin transferencia propia; pagado por la plataforma) o rechaza → comanda → cierre → liquidación (bruto, descuentos y quién los financia, comisión, retenciones, neto).

## 6. Seguridad

Contraseñas scrypt; sesiones de 12 h con token aleatorio (solo hash en base) e invalidación al cambiar rol, clave o estado; bloqueo tras 5 intentos fallidos y límite por IP; permisos verificados en servidor en cada ruta y en el dominio (`exigir`); CSRF por cabecera propia y origen; CSP con nonce sin orígenes externos; `X-Frame-Options: DENY`; Tracker con token de 192 bits (solo hash), revocable, caduca 6 h tras el cierre y no expone datos personales; respaldos AES-256-GCM. Detalle de pruebas en [resultados-pruebas.md](resultados-pruebas.md).
