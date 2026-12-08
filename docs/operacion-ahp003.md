# Operación y pruebas que faltaban (AHP-003 §5)

Estado: **entorno local de pruebas con datos ficticios.** Lo que aquí se reporta como «pasa» se ejecutó en esta sesión (8-12-2026). Los dispositivos son **emulados**: no reemplazan la prueba en las tablets, teléfonos, impresoras y red reales del local.

## 1. Inventario de botones y acciones por rol, con clic real

- **Prueba:** `tests/e2e/botones.spec.ts`. Recorre 6 roles × 19 secciones = 114 combinaciones:
  - Si el rol tiene permiso, la página carga, se recorren **todas** las pestañas y se abren y cierran con Escape los diálogos de las acciones no destructivas. Al final se recarga la página.
  - Si no tiene permiso, la página redirige a «sin acceso».
  - La prueba falla ante cualquier error de JavaScript o respuesta 5xx.
- **Resultado:** 6/6 roles pasan.
  - Detalle generado: [`qa-ahp003/inventario-botones.md`](qa-ahp003/inventario-botones.md), con una matriz de acceso y los botones, pestañas y diálogos de cada sección.
  - Datos brutos: [`qa-ahp003/inventario-botones.json`](qa-ahp003/inventario-botones.json).
- **Acciones irreversibles:** cobrar, cancelar, emitir, anular, verificar, despachar y similares **no** se pulsan en el recorrido genérico, porque tienen pruebas propias de flujo (tabla del §2). La prueba lo declara en su encabezado.
- **Entradas inválidas:**
  - Validaciones de servidor: servir sin mesa y domicilio sin dirección → 400; monto de transferencia distinto → 400; doble verificación → 409; evidencia de entrega vacía → 400 (`tests/e2e/matriz.spec.ts`).
  - Validaciones de interfaz: el botón de verificar queda bloqueado hasta completar los datos del banco y marcar la casilla, y «Confirmar entrega» queda bloqueado sin evidencia (`tests/e2e/whatsapp-ui.spec.ts`). El POS sin dirección muestra un error (captura `49-error-validacion-pos.png`).
- **Límite honesto:** el número de botones depende de los pedidos que existían en la base E2E al momento de la prueba. Por ejemplo, Despacho sin pedidos listos no muestra botones. No se declara «todo probado»: las acciones destructivas se cubren solo en los flujos enumerados abajo.

## 2. Combinaciones canal × modalidad: 10 válidas y 6 inválidas

Todas pasan por la API real del servidor, con sesiones, cookies, CSRF y permisos (`tests/e2e/matriz.spec.ts`). Además se probaron con clics en la interfaz las combinaciones marcadas con ●.

| # | Canal | Modalidad | ¿Válida? | Cierre esperado | Prueba |
|---|---|---|---|---|---|
| 1 | Mostrador | Para llevar | Sí | Entregado en mostrador | matriz «mostrador · para_llevar» |
| 2 | Mostrador | Para servir | Sí | Servido en mesa | matriz + ● `circuito-ui` (escritorio, tablet, teléfono) |
| 3 | Mostrador | Para retirar | Sí | Retirado | matriz |
| 4 | Mostrador | A domicilio | Sí | Entregado con evidencia | matriz |
| 5 | WhatsApp | Para retirar | Sí | Retirado, tras verificación bancaria | matriz |
| 6 | WhatsApp | A domicilio | Sí | Entregado con evidencia, tras verificación bancaria | matriz + ● `whatsapp-ui` (escritorio, tablet, teléfono) |
| 7 | PedidosYa | Para retirar (pickup) | Sí | Retirado; sin transferencia | matriz (simulador; adaptador real desactivado) |
| 8 | PedidosYa | A domicilio (delivery) | Sí | Entregado al repartidor de la plataforma | matriz |
| 9 | Uber Eats | Para retirar (pickup) | Sí | Retirado; sin transferencia | matriz |
| 10 | Uber Eats | A domicilio (delivery) | Sí | Entregado al repartidor de la plataforma | matriz |
| 11 | WhatsApp | Para llevar | **No** | Rechazo 400 | matriz «whatsapp · para_llevar no se admite» |
| 12 | WhatsApp | Para servir | **No** | Rechazo 400 | matriz |
| 13 | PedidosYa | Para llevar | **No** | Rechazo | matriz |
| 14 | PedidosYa | Para servir | **No** | Rechazo | matriz |
| 15 | Uber Eats | Para llevar | **No** | Rechazo | matriz |
| 16 | Uber Eats | Para servir | **No** | Rechazo | matriz |

Además:
- Las plataformas aceptan el reenvío idempotente del mismo pedido externo.
- Existe la contingencia manual por identificador externo (matriz «contingencia…»).
- Reserva vencida y pago tardío: al verificar se vuelve a comprobar la disponibilidad (`tests/int/pedidos.test.ts`).
- Dos pedidos simultáneos por las últimas unidades: pasa uno y el otro falla, sin stock negativo.

## 3. Recorrido real por la interfaz: WhatsApp → verificación → comanda → cocina → despacho → Tracker

`tests/e2e/whatsapp-ui.spec.ts` usa **solo clics y teclado** para avanzar los estados. La API se usa únicamente para leer y comprobar.

1. Caja elige «WhatsApp (manual)» en el POS, agrega una pizza, elige «A domicilio» y escribe dirección y referencia.
2. La ficha se abre en «esperando pago». Se comprueba que **no hay comanda**.
3. En «Verificar transferencia», el botón sigue bloqueado aunque se completen banco, referencia y monto; solo se habilita al marcar «Vi el abono acreditado».
4. Tras verificar, el pedido pasa a preparación con **una sola comanda original**.
5. Cocina, en su propia sesión, ve canal y modalidad, y pulsa «Al horno» y luego «Listo».
6. Despacho elige «Despachar con repartidor», escribe el nombre y luego «Confirmar entrega». Sin evidencia, el botón está deshabilitado.
7. El Tracker público termina en «Entregado» y **no** muestra la dirección.

**Resultado:** pasa en escritorio, en iPad (gen 7) emulado y en Pixel 7 emulado.

## 4. Conectividad, SSE y carga

| Prueba | Qué comprueba | Resultado |
|---|---|---|
| `tests/e2e/conectividad.spec.ts` | Se corta la red de la cocina: aparece el aviso «Sin conexión: reconectando…». Caja crea un pedido durante el corte. Al volver la red, la cocina lo muestra en **menos de 5 s**, una sola vez. | Pasa, **después de corregir** el hallazgo H-12 de `revision-ahp-003.md`. Antes, la pantalla seguía diciendo «Conectado en vivo». |
| `tests/e2e/matriz.spec.ts` «sesiones…SSE» | Cerrar, bloquear o revocar la sesión corta también un flujo SSE ya abierto | Pasa |
| `tests/int/pedidos.test.ts` «envíos SIMULTÁNEOS» | 4 envíos concurrentes con la misma clave dan 1 pedido y 4 respuestas con el mismo id, sin error | Pasa, **después de corregir** H-11. Antes, el segundo envío recibía un 409. |
| `scripts/carga.ts` | Prueba de 120 s contra la compilación de producción local y una base desechable. Mantiene 40 pantallas SSE abiertas mientras 8 cajas crean pedidos en paralelo, cada uno enviado **dos veces a la vez** con la misma clave. En paralelo se lee la pantalla de cocina. | Ver la tabla siguiente |

**Carga** (`docs/qa-ahp003/carga.json`), sin errores 5xx:

| Medición | Resultado |
|---|---|
| Solicitudes de creación | 384 |
| Pedidos únicos | 150 |
| Respuestas 200 | 300 |
| Rechazos 409 STOCK | 84 |
| Claves duplicadas en la base | 0 |
| Insumos negativos | 0 |
| Crear pedido (doble envío) | p50 43 ms · p95 164 ms · p99 290 ms |
| Aviso SSE a las 40 pantallas | p50 40 ms · p95 155 ms · p99 281 ms |
| Lectura de cocina | p50 12 ms · p95 18 ms |
| Conexiones Postgres al final | 10 |

Notas sobre la carga:
- **Rechazos 409 STOCK:** son correctos, porque se agotó el inventario ficticio de la semilla.
- **Límite por usuario:** el servidor limita a 240 escrituras por minuto y usuario (`src/server/http.ts`). Las 8 cajas de la prueba comparten la cuenta demo «caja», así que la prueba usa una pausa de 5 s entre pedidos. Sin pausa se mide el limitador, no la capacidad: la primera corrida sin pausa recibió 34 264 respuestas 429. Ese límite es una protección deliberada.
- **Alcance:** servidor y base en la misma máquina, sin red real ni hosting. Las cifras **no** predicen el rendimiento en el alojamiento definitivo.

## 5. Navegadores y dispositivos

| Navegador o dispositivo | Estado |
|---|---|
| Chromium de escritorio (1366×860 y los 6 tamaños de la auditoría) | Ejecutado |
| iPad (gen 7) emulado en Chromium | Ejecutado |
| Pixel 7 emulado | Ejecutado |
| Firefox y WebKit | **No ejecutados.** El entorno solo trae Chromium preinstalado y sus reglas prohíben `playwright install`. Pendiente, sin costo, en el equipo de quien valide: `npx playwright install firefox webkit` y añadir los proyectos en `playwright.config.ts`. |
| Tablets, teléfonos, impresoras y pantallas reales del local | **Pendiente físico.** La emulación no prueba el tacto real, el brillo, la red wifi del local ni los controladores. |

## 6. Impresoras: arquitectura del agente local (propuesta; no se eligió protocolo ni hardware)

**Qué existe hoy (probado):**
- Cola persistente en la base (`trabajos_impresion`) para dos destinos, cocina y caja, con clave única por trabajo.
- La comanda original existe una sola vez. Las copias exigen permiso y motivo y salen marcadas «COPIA».
- Si una impresora falla, la comanda no se duplica ni se reinicia el reloj.
- Un acuse perdido deja el trabajo en **«incierto»**: no se reintenta solo y la persona decide mirando la impresora.
- El adaptador actual es **simulado** (`tests/int/pedidos.test.ts` «una comanda original por pedido…»; pantalla Impresoras).

**Agente local propuesto** (proceso pequeño en el equipo de caja o de cocina; se implementa cuando se conozcan los equipos):

| Aspecto | Diseño |
|---|---|
| Identidad | Cada agente tiene una **credencial propia** (token largo, rotativo y revocable) ligada a **una** impresora configurada. No usa cuentas de personas. |
| Superficie | El agente **solo acepta** trabajos de las impresoras que tiene configuradas. No ejecuta comandos, no abre puertos de entrada, no lee archivos arbitrarios. Solo hace conexiones salientes HTTPS al servidor. |
| Arrendamiento (*leasing*) | El agente pide «el siguiente trabajo de mi impresora». El servidor lo marca `en_impresion` con un vencimiento (p. ej. 60 s) y un intento numerado. Si el agente no responde a tiempo, el trabajo pasa a **incierto**, no a pendiente. |
| Acuse | Tras escribir en el dispositivo, el agente envía un acuse con el id y el intento. El servidor ignora acuses viejos o repetidos (idempotente). |
| Reintentos | Solo se reintenta automáticamente cuando **se sabe que no se imprimió**: error de conexión antes de enviar o impresora «sin papel» informada **antes** de enviar. Lo dudoso queda incierto. |
| Reconciliación | Al reconectar, el agente informa los trabajos que tenía arrendados y su resultado conocido. El servidor no recrea trabajos ya acusados. |
| Pérdida de red | El agente no imprime trabajos viejos: si un trabajo arrendado vence, lo descarta, porque el servidor ya lo marcó incierto. La cocina ve en el KDS «comanda sin imprimir» y trabaja con la pantalla. |
| Papel y tapa | Si el protocolo de la impresora informa el estado, se muestra en Impresoras y en el tablero de cocina. Si no, se depende del operador. |
| Garantía | **Nunca se promete «exactamente una vez» en papel.** Con un acuse perdido, es imposible saber si salió. El sistema garantiza una comanda **lógica** única y hace visible la duda. |
| Protocolo físico | ESC/POS por red (puerto 9100), USB o Bluetooth: **se decide al inventariar los equipos existentes**. No se asume que haga falta comprar dos impresoras: una impresora puede cubrir caja y cocina con dos destinos lógicos si el local lo prefiere. |
| Pruebas | Con el adaptador simulado se cubren falla, incierto, copia y reintento seguro. Las pruebas pendientes con equipo real son: papel agotado, cable desconectado durante la impresión, corte de luz y reinicio del agente. |

## 7. Contingencia ante caída de internet o de luz

**Comportamiento actual verificado:**
- Las pantallas avisan «Sin conexión: reconectando…» y se ponen al día solas al volver la red (§4).
- Las acciones usan claves de idempotencia: reintentar no duplica pedidos, cobros ni verificaciones.
- No hay modo offline: sin conexión con el servidor **no** se pueden registrar ventas en el sistema.

**Procedimiento manual propuesto** (a validar con la propietaria; hasta entonces se mantienen los sistemas actuales del local):

1. **Detectar.** El aviso aparece en caja y en cocina. Si dura más de 2 minutos, la persona encargada declara la contingencia.
2. **Vender en papel.** Usar un talonario de comandas numerado y preimpreso, con canal, modalidad, productos, total y forma de pago. Las transferencias **no** se confirman sin ver el banco; si no hay banca, el pedido de WhatsApp espera.
3. **Cocina** trabaja con las comandas en papel por orden de número.
4. **Plataformas:** se gestionan desde sus propias tabletas o portales. Luego se registran con la «contingencia manual por identificador externo», que no duplica si el pedido llega después.
5. **Al volver.** Caja registra cada comanda de papel en el POS como pedido de mostrador ya entregado, con su número de papel en la nota. Las facturas se emiten **dentro del plazo** de la normativa vigente (ver `docs/fiscal/normativa-sri-2026.md`) y la contingencia queda anotada en la auditoría.
6. **Cuadre.** Se cierra el turno comparando el talonario con lo registrado.

**Corte de luz:** el servidor estará en el alojamiento, no en el local. El riesgo local es perder la red y los equipos: hacen falta un UPS para el router y una tableta con batería. Esto depende del inventario físico y **no se recomienda comprar nada** sin ese inventario.

**Propuesta futura de modo offline** (no implementada, por riesgo):
- Sería una cola local cifrada en el navegador de caja, con numeración provisional y sincronización idempotente.
- **Riesgos:** dobles ventas del último insumo, numeración fiscal (las facturas no pueden emitirse sin conexión al SRI en línea) y pérdida de la cola si se borra el navegador.
- **Pruebas necesarias:** desconexión en mitad de un cobro, dos cajas sin conexión vendiendo el último insumo, y reconciliación tras 4 h.

## 8. Carga estructurada de menú, precios y recetas

- **Plantillas:** `docs/plantillas/menu.csv`, `insumos.csv` y `recetas.csv` (demostración, precios y costos ficticios).
- **Validador con vista previa:** `npx tsx scripts/plantilla-menu.ts docs/plantillas`. Hace lo siguiente:
  - Valida códigos, tamaños, precios (hasta 2 decimales), unidades base, referencias entre archivos, duplicados y columnas faltantes.
  - Informa cada problema con archivo, fila y campo.
  - **No mezcla** filas «demo» con filas «propietaria».
  - Calcula el costo de cada receta con su merma, o lo marca **INCOMPLETO** si falta un costo; nunca usa cero.
  - **No escribe en la base.**
- **Pruebas:** `tests/unit/plantilla.test.ts`, con 6 pruebas que incluyen 6 entradas inválidas.
- **Carga real:** solo con los datos que entregue la propietaria. Las recetas entran en **borrador** y se aprueban en la pantalla Recetas, versionadas por pizza y tamaño. El paso de «aplicar» a la base se construirá cuando existan esos datos.

## 9. Canales

- **WhatsApp:** sigue siendo el **único bot propio**, simulado y desactivado en real. El webhook real responde 423.
- **PedidosYa y Uber Eats:** adaptadores **desactivados**. El esquema de PedidosYa es **provisional** hasta tener acceso oficial de proveedor. **No son conectores productivos**.
- No hay ninguna API externa activa. El ensayo `scripts/ensayo-configuracion.ts` lo comprueba con la compilación de producción.
