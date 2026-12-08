# Matriz requisito → implementación → prueba (AHP-002)

Leyenda: **✔ probado**: implementado y cubierto por una prueba automática ejecutada. **◐ manual**: implementado y revisado en el navegador, sin prueba automática. **◑ parcial**: implementado en parte. **✖ bloqueado**: requiere autorización, credenciales o hardware.

Archivos de prueba: `U` = `tests/unit/seguridad.test.ts`; `I1` = `tests/int/pedidos.test.ts`; `I2` = `tests/int/modulos.test.ts`; `E1` = `tests/e2e/circuito-ui.spec.ts`; `E2` = `tests/e2e/matriz.spec.ts`. Las salidas están en `docs/resultados/`.

| § | Requisito | Implementación | Prueba | Estado |
|---|---|---|---|---|
| 1 | Rama de desarrollo, commits pequeños, sin reescribir historial | `claude/ahp-002-plataforma`, etiquetas de restauración | `git log` | ✔ |
| 1 | Revisión no destructiva de Dinamyca y Beauty Shop | [auditoria-reutilizacion.md](auditoria-reutilizacion.md) | `git status` limpio en ambos | ✔ |
| 2 | Backoffice completo (19 secciones) con identidad provisional | `src/app/(app)/*`, `globals.css` | Carga sin errores de consola en 1280 px y 390 px; capturas | ◐ |
| 2 | Controles grandes, tablet/escritorio/móvil | Marco adaptable, objetivos ≥ 44 px | E1 en escritorio, tablet y teléfono **emulados** | ✔ (emulado) |
| 2 | Sin checkout web ni otros bots | No existen | Revisión de código | ✔ |
| 3 | 4 canales × 4 modalidades con combinaciones válidas | `pedidos.ts` (`crearPedido`, reglas por canal) | E2: 10 válidas completas; 6 no válidas rechazadas | ✔ |
| 3 | Estados independientes de pago, preparación, impresión, entrega y fiscal | Columnas separadas en `pedidos` y `trabajos_impresion` | I1, E2 | ✔ |
| 3 | Precio, impuesto, descuento y disponibilidad en servidor | `cotizar`, `formulaUnidad` | I1 "el precio lo calcula el servidor…" | ✔ |
| 3 | Duplicados y concurrencia | Claves de idempotencia, únicos, `FOR UPDATE` | I1 "dos pedidos simultáneos…", "solicitud repetida…" | ✔ |
| 3 | Turno, arqueo, formas de cobro | `caja.ts` | I1 "el arqueo detecta diferencias…", E1 cobro desde la interfaz | ✔ |
| 3 | Cola única con filtros canal/modalidad | `components/cola.tsx`, `/api/pedidos` | E2 (API); filtros revisados en el navegador | ◐ |
| 4 | Bot de WhatsApp: menú, disponibilidad, resumen, reserva, transferencia, enlace | `canales/whatsapp.ts` | I2 "conversación completa…", E2 "bot simulado" | ✔ |
| 4 | La captura no confirma pago; monto, referencia única, pago tardío | `caja.ts` | I1 "flujo completo…", "reserva vencida y pago tardío…"; E2 | ✔ |
| 4 | Firma e idempotencia de eventos de Meta | `validarFirmaMeta`, `eventos_entrantes` | U "Meta…", I2 (mensaje repetido) | ✔ |
| 4 | Derivación humana | Bandeja en Canales | I2 | ✔ |
| 4 | Envío real de mensajes | — | — | ✖ bloqueado (autorización y cuenta de Meta) |
| 5 | Una comanda lógica; cola persistente; reintento seguro; copia autorizada | `impresion.ts` | I1 "una comanda original por pedido; falla de impresora…" | ✔ |
| 5 | KDS sincronizado | `/cocina` + SSE | E1 (cocina en sesión aparte ve la comanda de caja) | ✔ |
| 5 | Cronómetro 10–20 min; nada avanza por reloj; demoras | `tracker.ts` `calcularTiempo` | U "cronómetro 10–20 min y demoras" | ✔ |
| 5 | Impresoras físicas, ESC/POS, agente local | Adaptador simulado | — | ✖ bloqueado (modelos físicos) |
| 6 | Tracker por modalidad con su final propio | `construirPasos` | U "final distinto por modalidad", E1, E2 | ✔ |
| 6 | Enlace impredecible, revocable, sin datos personales | Token de 192 bits, solo hash | E2 "Tracker público…", I1 | ✔ |
| 7 | Recetas versionadas, solo propietaria o delegado, inmutables | `recetas.ts`, trigger | I2 "nueva versión…" | ✔ |
| 7 | Consumo exacto con fórmula congelada, empaque por modalidad | `formulaUnidad`, `consumirReservas` | I1 "consumo exacto por fórmula" | ✔ |
| 7 | FEFO, lotes, caducidad, compras, recepción parcial | `inventario.ts`, `compras.ts` | I2 "recepción parcial crea lote…" | ✔ |
| 7 | Stock nunca negativo | CHECK en base | I1 "la base rechaza stock negativo…" | ✔ |
| 7 | Cancelación: antes libera, después merma | `cancelarPedido` | I1 "cancelaciones" | ✔ |
| 7 | Disponibilidad del menú por existencias | `catalogoConDisponibilidad` | Revisado en Menú y POS | ◐ |
| 8 | Adaptadores desactivados, simuladores, firma | `marketplaces.ts`, webhooks | U (firmas), E2 "webhooks… 423" | ✔ |
| 8 | Mapeo e inconsistencias antes de cocina | `mapear` | I1 "Uber Eats con mapeo incompleto…" | ✔ |
| 8 | Sin duplicados, incluso con ingreso manual | Únicos + conflicto | I1, I2, E2 (contingencia) | ✔ (defecto encontrado y corregido) |
| 8 | Aceptar sin transferencia propia; cancelación de la plataforma | `aceptarExterno`, `cancelacionExterna` | I2, E2 | ✔ |
| 8 | Liquidación bruto, descuentos, comisión, neto | `finanzas.ts` | I2 "…la liquidación concilia bruto, comisión y neto" | ✔ |
| 8 | Conexión real con PedidosYa / Uber Eats | — | — | ✖ bloqueado (aprobación del proveedor) |
| 9 | Factura simulada, secuencial atómico, XML firmado, RIDE, nota de crédito | `fiscal/*`, `lib/sri/*` | I1 "cobra, factura (simulada…)", "consumidor final no supera USD 50" | ✔ (simulado) |
| 9 | Ticket/precuenta con "Sin validez tributaria", copia marcada, sin duplicar el original | `textoTicket`, `imprimirTicket` | U "ticket interno y precuenta"; I1 (impresión) | ✔ |
| 9 | Gastos, conciliación bancaria, resultado por producto y canal | `finanzas.ts` | I2 "el extracto concilia…" | ✔ |
| 9 | Transmisión real al SRI y migración desde Contífico | — | — | ✖ bloqueado (RUC, firma y autorización) |
| 10 | Roles, mínimo privilegio, permisos en servidor | `permisos.ts`, `ruta()`, `exigir` | U "matriz de permisos", E2 "sin sesión… rol sin permiso…" | ✔ |
| 10 | Sesiones, bloqueo por intentos, invalidación al cambiar rol | `sesiones.ts` | I2 "sesiones y cuentas" | ✔ |
| 10 | CSRF, CSP, encabezados | `http.ts`, `proxy.ts`, `next.config.ts` | E2 "cabeceras de seguridad", origen ajeno = 403 | ✔ |
| 10 | Respaldo cifrado y restauración en base independiente | `scripts/respaldo.ts` | `npm run respaldo:simulacro` | ✔ |
| 10 | Escaneo de vulnerabilidades y secretos: 0 críticos/altos | `scripts/escaneo-seguridad.ts` | `npm run seguridad:escaneo` | ✔ |
| 11 | Verificar todos los botones y secciones | — | Todas las secciones cargan sin error; los flujos principales se recorren con clics reales (E1); los demás botones se cubren por API (E2) o se revisaron a mano | ◑ parcial |
| 11 | Hardware físico (impresoras, tablet de cocina, teléfonos) | — | — | ✖ bloqueado (dispositivos del local) |
| 12 | Manual, capturas, arquitectura, riesgos, presupuesto, migración | `docs/` | — | ✔ |

## Actualización AHP-003

Archivos de prueba nuevos:
- `G` = `tests/int/guardia-bd.test.ts`
- `S` = `tests/int/sesiones.test.ts`
- `F` = `tests/int/finanzas.test.ts`
- `FI` = `tests/int/fiscal.test.ts`
- `UF` = `tests/unit/formato.test.ts`
- `UP` = `tests/unit/plantilla.test.ts`
- `E3` = `tests/e2e/whatsapp-ui.spec.ts`
- `E4` = `tests/e2e/botones.spec.ts`
- `E5` = `tests/e2e/calidad.spec.ts`
- `E6` = `tests/e2e/conectividad.spec.ts`

Los hallazgos (H-xx) están detallados en [revision-ahp-003.md](revision-ahp-003.md).

| § AHP-003 | Requisito | Implementación | Prueba | Estado |
|---|---|---|---|---|
| 2 | Reset solo sobre una base desechable, verificada y confirmada | `guardia-bd.ts`, roles separados | G (H-01) | ✔ |
| 2 | E2E aislado, sin accesos de demostración ni simuladores fuera de local | Servidor 3100 con `al_horno_e2e`; `ambiente()` | Ensayo de configuración (H-02, H-03) | ✔ |
| 2 | Sesiones: inactividad, bloqueo, revocación con SSE abierto, reautenticación, IP reenviada | `sesiones.ts` | S (H-04, H-05) | ✔ |
| 2 | Escaneo sin falsos ceros; Semgrep; historial por contenido | `escaneo-seguridad.ts` | Compuerta bloqueada sin evidencia; escaneo final 0/0/0 (H-06, H-08) | ✔ (gitleaks no disponible) |
| 3 | Venta realizada, base neta, comisiones reales o estimadas, resultado incompleto, liquidación, conciliación única, CSV | `finanzas.ts` | F, 10 de 10 (H-09) | ✔ |
| 4 | Emisor congelado, inmutabilidad, simulación distinta de autorización, bloqueo de transmisión, consumidor final hasta USD 50 | `fiscal/emision.ts`, migración 004 | FI (H-10a a H-10c) | ✔ (simulado; sin contacto con el SRI) |
| 5 | Inventario de botones por rol con clic real | `botones.spec.ts` | E4: 6 roles × 19 secciones (`qa-ahp003/inventario-botones.md`) | ✔ (antes ◑) |
| 5 | Recorrido WhatsApp por la interfaz, de la verificación al Tracker | — | E3 en escritorio, tablet y teléfono **emulados** | ✔ (emulado) |
| 5 | 10 combinaciones válidas y 6 no válidas | `pedidos.ts` | E2 | ✔ |
| 5 | Reserva expirada y pago tardío | `pedidos.ts` | I1 y E2 | ✔ |
| 5 | Idempotencia concurrente | `db.ts` (`transaccion`) | I1 «dos envíos SIMULTÁNEOS» (H-11) | ✔ |
| 5 | Corte de red y reanudación SSE | `lib/cliente.ts`, `/api/eventos` | E6 (H-12) | ✔ |
| 5 | Carga sostenida con percentiles | `scripts/carga.ts` | `qa-ahp003/carga.json` | ✔ (local) |
| 5 | Firefox y WebKit | — | — | ✖ no disponibles en el entorno |
| 5 | Agente de impresión local | Arquitectura en `operacion-ahp003.md` §6; cola con estado «incierto» | Simulado | ◑ (falta hardware) |
| 5 | Contingencia ante corte de luz o internet | `operacion-ahp003.md` §7 | E6 (aviso y reconexión) | ◑ (falta ensayo en el local) |
| 5 | Plantilla de menú, insumos y recetas con vista previa | `lib/plantilla-menu.ts` | UP, 6 pruebas | ✔ (validación; la carga a la base es pendiente) |
| 6 | Previsualización privada | Recorrido estático privado con capturas | — | ◑ (previsualización viva bloqueada: requiere una cuenta autorizada) |
| 6 | Comparativa de alojamiento y presupuesto revisado | `previsualizacion-y-hosting.md`, `presupuesto.md` | — | ✔ |
| 7 | Rediseño Fuego & Masa y DESIGN.md | `globals.css`, `components/ui.tsx` y pantallas | Capturas antes y después | ◐ **pendiente de aprobación visual** |
| 7.4 | WCAG AA, teclado, sin desborde, LCP ≤ 2,5 s y CLS ≤ 0,1 | — | E5: 126 pantallas, 0 violaciones graves y 0 desbordes; `qa-ahp003/vitales-web.json` | ✔ (automático; falta lector de pantalla real) |
| 8 | Ensayo de reinicio con configuración errónea | `scripts/ensayo-configuracion.ts` | 5 de 5 | ✔ |
| 8 | Restauración cifrada comparando contenido | `scripts/respaldo.ts` | 48 de 48 tablas idénticas (H-07) | ✔ |
