# Manual de arranque y uso (entorno local de pruebas)

> Todo lo que se ve en este entorno es **ficticio**: menú, precios, costos, clientes, emisor fiscal (RUC 0000000000001), cuentas bancarias y pedidos. No se envían mensajes, no se cobra, no se contacta al SRI ni a las plataformas.

## 1. Requisitos

- Node.js 22 o superior y npm.
- PostgreSQL 16 local (en este entorno escucha en el puerto 5433).
- Navegador moderno (Chrome, Edge, Safari o Firefox actualizados).

## 2. Arranque

1. Copiar `.env.example` a `.env.local` y completar **solo valores locales**:
   - `AHP_AMBIENTE=local`.
   - Las URL de las bases desechables `al_horno_dev`, `al_horno_test` y `al_horno_e2e`, cada una con el rol de aplicación (`ahp_app`) y el de migración (`ahp_migrador`).
   - `AHP_SECRETO_SESION` y `AHP_LLAVE_RESPALDO`: valores **distintos**, de 32 o más caracteres aleatorios.
   - Todas las integraciones y la transmisión al SRI en `no`.
   - Un ambiente ausente o desconocido se trata como **producción**: sin simuladores ni accesos de demostración.
2. Instalar las dependencias: `npm ci`
3. Crear el esquema y la semilla ficticia: `npm run db:reset -- --confirmar=al_horno_dev`. El reinicio **solo** funciona si el ambiente es desechable, el host es local, la base está marcada como desechable y el nombre confirmado coincide. En cualquier otro caso se bloquea sin borrar nada.
4. Iniciar con `npm run dev` y abrir `http://localhost:3000`.

Comandos de verificación:
- `npm run typecheck`
- `npm test` (unidad e integración contra `al_horno_test`)
- `npm run test:e2e` (navegador, con su propio servidor en el puerto 3100 contra `al_horno_e2e`)
- `npm run seguridad:escaneo`
- `npm run respaldo:simulacro`
- `npm run capturas`
- `npx tsx scripts/carga.ts` (carga, solo contra una base desechable)
- `npx tsx scripts/ensayo-configuracion.ts` (requiere `AHP_DIST_DIR=.next-prod npx next build`)
- `npx tsx scripts/plantilla-menu.ts` (valida la plantilla de menú)

**No hay script de lint.** La verificación estática es `tsc` estricto más Semgrep, dentro del escaneo.

## 3. Cuentas de demostración

Contraseña común **solo para el equipo local del desarrollador**: `PruebaLocal-2026`. Los botones de acceso rápido aparecen solo con `AHP_AMBIENTE=local` y `AHP_ACCESOS_DEMO=si`, y nunca muestran la contraseña. En cualquier previsualización compartida se crean contraseñas **nuevas** por cuenta, entregadas en persona.

| Cuenta | Rol | Entra a | Puede |
|---|---|---|---|
| propietaria@demo.alhorno.test | Propietaria | Panel | Todo: recetas, usuarios, configuración, configuración fiscal |
| admin@demo.alhorno.test | Administración | Panel | Todo salvo recetas (salvo delegación), usuarios, configuración fiscal y general |
| caja@demo.alhorno.test | Caja | Caja | Vender, cobrar, turnos, verificar transferencias, aceptar plataformas, despachar, facturar, clientes. También la pantalla de **Cocina** (confirmar cambios de pedido, «Al horno», «Listo») y las mermas: en Al Horno cocina no tiene pantalla, solo la impresora de comandas |
| cocina@demo.alhorno.test | Cocina | Cocina | KDS, mermas, consultar recetas e inventario, reimprimir comanda |
| despacho@demo.alhorno.test | Despacho | Despacho | Entregar, servir, retirar, despachar y confirmar entrega |
| consulta@demo.alhorno.test | Consulta | Panel | Solo lectura de panel, pedidos, inventario, recetas, finanzas, clientes y auditoría |

## 4. Pantallas

Capturas actuales (rediseño Fuego & Masa) en `docs/capturas-ahp003/despues/`. La comparación con AHP-002 está en `docs/capturas-ahp003/comparacion.md`. Los nombres de archivo de la tabla son los de AHP-002, en `docs/capturas/`.

| Pantalla | Para qué | Captura |
|---|---|---|
| Panel | Ventas, ticket medio, tiempos de cocina, resultado operativo, alertas que necesitan atención | `01-panel.png` |
| Vender (POS) | Categorías, disponibilidad real por receta, tamaño/masa/extras, canal (mostrador o WhatsApp manual), 4 modalidades, cupón, nota a cocina | `02-pos.png`, `21-pos-configurador.png`, `31-telefono-pos.png` |
| Caja | Cola en vivo agrupada (necesitan a caja, en cocina, listos), filtros por canal/modalidad/estado, turno, arqueo, ingresos/retiros | `03-caja.png`, `32-telefono-caja.png` |
| Ficha del pedido | Estados independientes, cobro, verificación de transferencia, factura, ticket/precuenta, enlace de seguimiento, impresión, consumo e historial | `20-ficha-pedido.png` |
| Pedidos | En curso, hoy e historial con búsqueda por número | `04-pedidos.png` |
| Cocina (KDS) | Comandas con número grande, modalidad y canal destacados, cronómetro 10–25 min (configurable), horas de creación, preparación y horno, Al horno / Listo | `05-cocina.png`, `30-tablet-cocina.png` |
| Despacho | Cuatro columnas por modalidad con su cierre propio; domicilio exige evidencia | `06-despacho.png` |
| Tracker | Tablero interno por etapa; enlace público por pedido | `07-tracker.png`, `33-telefono-tracker-publico.png` |
| Canales | Estado de integraciones, simulador de WhatsApp con bandeja humana, simulador de plataformas y contingencia manual, mapeo, eventos recibidos | `08-canales.png`, `22-…`, `23-…` |
| Impresoras | Estado simulado de las dos impresoras, cola con reintento, confirmación manual y reimpresión como copia con motivo | `09-impresion.png` |
| Menú | Precios por tamaño, costo por receta, margen, unidades posibles | `10-menu.png` |
| Recetas | Versiones, componentes con merma, aprobación, simulador de consumo | `11-recetas.png` |
| Inventario | Existencias, lotes FEFO y caducidad, kardex, mermas y ajustes | `12-inventario.png` |
| Compras | Proveedores, órdenes, recepción parcial con lote/caducidad y gasto | `13-compras.png` |
| Finanzas | Resultado, productos, canales, gastos, liquidaciones de plataformas, banco (extracto CSV) y cierres | `14-finanzas.png` |
| Facturación | Comprobantes (RIDE/XML), ventas sin comprobante, emisor y respuesta simulada del SRI | `15-facturacion.png` |
| Clientes | Clientes con consentimiento, segmentos, cupones, campañas en borrador (no se envían) | `16-clientes.png` |
| Usuarios, Auditoría, Configuración | Roles y delegación de recetas; bitácora inmutable; tiempos, reservas, envío y datos de transferencia | `17-…`, `18-…`, `19-…` |

## 5. Recorridos de prueba sugeridos

1. **Mostrador para servir** (caja): Vender → Margarita → Agregar → *Para servir*, mesa 4 → *Crear pedido y enviar a cocina* → *Cobrar* → *Registrar cobro*. Con **cocina**: *Al horno*, *Listo*. Con caja en Despacho: *Servir en mesa*. El Tracker termina en "Servido en mesa".
2. **WhatsApp** (caja, Canales → WhatsApp): escribir `hola` como cliente y seguir el menú numerado hasta confirmar. Enviar "Cliente envía captura": el pedido queda *Transferencia por verificar*, **no** pasa a cocina. En la ficha: *Verificar transferencia* con banco, referencia, fecha y monto exacto, marcando "Vi el abono en el banco". Recién entonces sale la comanda.
3. **Plataformas** (Canales → PedidosYa y Uber Eats): simular un pedido; repetir el mismo evento (no se duplica); aceptar desde Caja (no pide transferencia); preparar y cerrar. Probar un código sin mapear: queda en *Revisar* y no se puede aceptar.
4. **Impresora sin papel** (propietaria, Impresoras): poner cocina en *Sin papel*, crear un pedido: la comanda sigue visible en el KDS, el trabajo queda con error, *Reintentar* no duplica y el cronómetro no se reinicia; *Reimprimir copia* pide motivo y queda marcada como copia.
5. **Cierre de turno** (caja, Caja → Turno y arqueo): contar efectivo; si hay diferencia se exige explicación.

## 6. Respaldo y restauración

- Crear: `npm run respaldo:crear` → `backups/ahp-AAAAMMDD-HHMMSS.ahpbak` (cifrado) y su manifiesto de conteos.
- Restaurar en una base aparte: `npm run respaldo:restaurar -- backups/<archivo>.ahpbak postgres://…/al_horno_restauracion`. Nunca restaura sobre la base de origen.
- Simulacro completo: `npm run respaldo:simulacro`. La llave `AHP_LLAVE_RESPALDO` se guarda **fuera** del servidor y de Git; sin ella el respaldo no se puede abrir.

## 7. Novedades de AHP-003

- **Conexión:** la barra muestra «Conectado en vivo» o «Sin conexión: reconectando». Al volver la red, la pantalla se pone al día sola. Un envío repetido durante un corte **no** duplica el pedido.
- **Contingencia** ante un corte de internet o de luz: procedimiento manual en `operacion-ahp003.md` §7.
- **Plantilla de menú:** `docs/plantillas/menu.csv`, `insumos.csv` y `recetas.csv`, separados por «;». `npx tsx scripts/plantilla-menu.ts` muestra los errores con archivo, fila y campo, más una vista previa con el costo de cada receta. Si falta el costo de un insumo, la receta queda «incompleta»: el costo nunca se inventa. **No escribe en la base.** Las recetas se aprueban en la pantalla Recetas.
- **Sesiones:** se cierran por inactividad según el rol (`AHP_INACTIVIDAD_MIN`). El bloqueo rápido está en el menú de usuario. Las acciones sensibles piden de nuevo la contraseña.
- **Finanzas:** «Ventas realizadas» incluye solo pedidos finalizados. Las reservas y los pedidos en curso se muestran aparte. Si faltan costos o comisiones, el resultado se rotula como incompleto o estimado.

## 8. Novedades de AHP-004

Capturas en `docs/capturas/ahp-004/`. Guion de la demostración: `docs/guion-demostracion.md`.

- **Modificar un pedido** (ficha → «Modificar pedido»). Disponible mientras el pedido está recibido, por pagar, confirmado, en preparación o en horno (no cuando ya está listo, despachado o finalizado). No se permite si ya tiene factura (se corrige con devolución y nota de crédito) ni en pedidos de plataformas (se modifican en la plataforma). El motivo es obligatorio. El total se recalcula y queda la diferencia por cobrar («Cobrar diferencia») o un saldo a favor («Devolver saldo a favor», con contraseña). Cada cambio guarda una versión: la ficha muestra todas y nada se borra.
  - **Si el pedido ya está en cocina:** sale un aviso impreso de cambio. El KDS muestra «Pedido modificado» con lo que se agrega (+), retira (−) o cambia (~). «Listo» queda bloqueado hasta que cocina pulsa «Enterado».
  - **Insumos:** se consume solo lo agregado. Lo retirado va a merma o, si se elige, se recupera.
- **Devoluciones** (ficha de un pedido finalizado → «Registrar devolución»).
  - Se devuelve por producto y cantidad, o el pedido completo, con motivo.
  - **Tope del reembolso:** nunca supera el valor devuelto ni lo efectivamente cobrado; la base de datos lo impide aunque se intente dos veces.
  - **Autorización:** por encima de `devolucion_limite_caja_centavos` (en Configuración; por defecto $15,00) solo administración o la propietaria autorizan.
  - **Insumos:** por defecto van a **merma**, no regresan al inventario. Recuperarlos requiere permiso de inventario.
  - **Fiscal:** con comprador identificado se genera una nota de crédito parcial **simulada**. Con consumidor final se registra tratamiento interno.
  - Los pedidos de plataformas se reembolsan en la plataforma, no en caja.
- **Caja.** La conciliación se muestra por forma de pago (cobrado, reembolsado, neto) y por usuario. Las transferencias por verificar **no** cuentan como ingreso.
  - **Cierre:** se puede contar por billetes y monedas; la suma debe coincidir con lo declarado. El lote de tarjeta se registra aparte, y una diferencia exige observaciones.
- **Reportes** (sección nueva).
  - 18 reportes agrupados, con datos de la base y filtros de período, canal, modalidad, producto, categoría, usuario y forma de pago (solo los que aplican a cada reporte).
  - Exportación a Excel, PDF o CSV con filtros, fecha, responsable y la marca DEMOSTRACIÓN. Cada exportación queda en la bitácora.
  - Un reporte con datos faltantes lo indica; el estado de resultados se rotula como **estimado**.
- **Carga de datos** (sección nueva, Sistema; permiso `datos.importar` más el del módulo).
  1. Elegir qué cargar y bajar la plantilla Excel (con instrucciones y listas desplegables) o CSV.
  2. Subir el archivo: la vista previa muestra fila por fila qué se crea, qué se actualiza y qué no cambia, y los errores. Nada se guarda todavía.
  3. «Confirmar carga» pide la contraseña y guarda todo o nada. El mismo archivo no se puede cargar dos veces.
  - **Origen:** en la demostración solo se aceptan archivos con origen «demo». En el ambiente del negocio, solo «propietaria».
  - **Qué entra y cómo:** las recetas entran como **borrador** y se aprueban en Recetas. Los usuarios reciben una contraseña temporal que se muestra una sola vez y deben cambiarla al ingresar.
  - **Lista «Antes de operar»:** lo que falta configurar en pantalla (bancos, datos tributarios, logo).
  - **Plantillas listas para descargar:** `docs/plantillas/carga/`.
- **Escenario de demostración:** `AHP_ESCENARIO_DEMO=si npx tsx scripts/escenario-demo.ts`. Herramienta de línea de comandos que solo agrega datos ficticios. No hay botón ni enlace público de reinicio.
