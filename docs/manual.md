# Manual de arranque y uso (entorno local de pruebas)

> Todo lo que se ve en este entorno es **ficticio**: menú, precios, costos, clientes, emisor fiscal (RUC 0000000000001), cuentas bancarias y pedidos. No se envían mensajes, no se cobra, no se contacta al SRI ni a las plataformas.

## 1. Requisitos

- Node.js 22 o superior y npm.
- PostgreSQL 16 local (en este entorno escucha en el puerto 5433).
- Navegador moderno (Chrome, Edge, Safari o Firefox actualizados).

## 2. Arranque

1. Copiar `.env.example` a `.env.local` y completar **solo valores locales**: las dos URL de base (`al_horno` y `al_horno_test`), `AHP_SECRETO_SESION` (32+ bytes aleatorios) y `AHP_LLAVE_RESPALDO` (32+ caracteres). Dejar todas las integraciones en `no`.
2. Instalar dependencias: `npm ci`
3. Crear el esquema y la semilla ficticia: `npm run db:reset` (borra y recrea la base local).
4. Iniciar: `npm run dev` y abrir `http://localhost:3000`.

Comandos de verificación: `npm run typecheck`, `npm test` (unidad + integración contra `al_horno_test`), `npm run test:e2e` (navegador), `npm run seguridad:escaneo`, `npm run respaldo:simulacro`, `npm run capturas`.

## 3. Cuentas de demostración

Contraseña común **solo local**: `PruebaLocal-2026` (fuera de producción la pantalla de ingreso ofrece botones de acceso rápido). Cada cuenta pide cambiar la contraseña solo si se restablece.

| Cuenta | Rol | Entra a | Puede |
|---|---|---|---|
| propietaria@demo.alhorno.test | Propietaria | Panel | Todo: recetas, usuarios, configuración, configuración fiscal |
| admin@demo.alhorno.test | Administración | Panel | Todo salvo recetas (salvo delegación), usuarios, configuración fiscal y general |
| caja@demo.alhorno.test | Caja | Caja | Vender, cobrar, turnos, verificar transferencias, aceptar plataformas, despachar, facturar, clientes |
| cocina@demo.alhorno.test | Cocina | Cocina | KDS, mermas, consultar recetas e inventario, reimprimir comanda |
| despacho@demo.alhorno.test | Despacho | Despacho | Entregar, servir, retirar, despachar y confirmar entrega |
| consulta@demo.alhorno.test | Consulta | Panel | Solo lectura de panel, pedidos, inventario, recetas, finanzas, clientes y auditoría |

## 4. Pantallas (ver capturas en `docs/capturas/`)

| Pantalla | Para qué | Captura |
|---|---|---|
| Panel | Ventas, ticket medio, tiempos de cocina, resultado operativo, alertas que necesitan atención | `01-panel.png` |
| Vender (POS) | Categorías, disponibilidad real por receta, tamaño/masa/extras, canal (mostrador o WhatsApp manual), 4 modalidades, cupón, nota a cocina | `02-pos.png`, `21-pos-configurador.png`, `31-telefono-pos.png` |
| Caja | Cola en vivo agrupada (necesitan a caja, en cocina, listos), filtros por canal/modalidad/estado, turno, arqueo, ingresos/retiros | `03-caja.png`, `32-telefono-caja.png` |
| Ficha del pedido | Estados independientes, cobro, verificación de transferencia, factura, ticket/precuenta, enlace de seguimiento, impresión, consumo e historial | `20-ficha-pedido.png` |
| Pedidos | En curso, hoy e historial con búsqueda por número | `04-pedidos.png` |
| Cocina (KDS) | Comandas con número grande, modalidad y canal destacados, cronómetro 10–20 min, Al horno / Listo | `05-cocina.png`, `30-tablet-cocina.png` |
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
