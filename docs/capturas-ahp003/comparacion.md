# Comparación antes / después (AHP-003)

- **Antes:** v0.1, AHP-002, punto de restauración `claude/restauracion-ahp-002-v0.1`. Capturas tomadas al inicio de AHP-003.
- **Después:** rediseño «Fuego & Masa». Tamaños: escritorio 1440×900 (pantallas 00–23), matriz `m-` en 1600×900, 1440×900, 1024×768, 768×1024 y 390×844 (teléfono), tablet y teléfono (30–33).
- Escenas nuevas sin equivalente «antes» (40–51): Tracker por modalidad, POS con pedido, pago pendiente, cocina con retrasos (escenificados en la base desechable), permisos, errores y vacíos.
- **El diseño no está aprobado.** Esto es evidencia para la revisión de Presidencia y de la propietaria (DESIGN.md §6).

## Pantallas con antes y después (94)

| Pantalla | Antes | Después |
|---|---|---|
| `00-ingreso`<br>Panel carbón con horno ilustrado; ya no se muestra la contraseña de demostración (ni siquiera en local). | <img src="antes/00-ingreso.png" width="360"> | <img src="despues/00-ingreso.png" width="360"> |
| `01-panel`<br>Cifras honestas: «Ventas realizadas» (pedidos finalizados) separadas de «Pedidos recibidos»; resultado operativo «Incompleto» cuando faltan datos; gráfico rotulado como pedidos recibidos, no ventas. | <img src="antes/01-panel.png" width="360"> | <img src="despues/01-panel.png" width="360"> |
| `02-pos`<br>Buscador, categorías con icono, ilustraciones SVG rotuladas como demostración, comanda perforada con total grande; modalidades con icono fijo. | <img src="antes/02-pos.png" width="360"> | <img src="despues/02-pos.png" width="360"> |
| `03-caja` | <img src="antes/03-caja.png" width="360"> | <img src="despues/03-caja.png" width="360"> |
| `04-pedidos` | <img src="antes/04-pedidos.png" width="360"> | <img src="despues/04-pedidos.png" width="360"> |
| `05-cocina`<br>KDS: tablero de estado (preparación, horno, listos, retrasados, conexión e impresión), alta visibilidad y pantalla completa, botones grandes «Al horno» (brasa) y «Listo» (albahaca). | <img src="antes/05-cocina.png" width="360"> | <img src="despues/05-cocina.png" width="360"> |
| `06-despacho` | <img src="antes/06-despacho.png" width="360"> | <img src="despues/06-despacho.png" width="360"> |
| `07-tracker`<br>Tablero interno: retraso con palabra «Retrasado» además del color. | <img src="antes/07-tracker.png" width="360"> | <img src="despues/07-tracker.png" width="360"> |
| `08-canales` | <img src="antes/08-canales.png" width="360"> | <img src="despues/08-canales.png" width="360"> |
| `09-impresion` | <img src="antes/09-impresion.png" width="360"> | <img src="despues/09-impresion.png" width="360"> |
| `10-menu` | <img src="antes/10-menu.png" width="360"> | <img src="despues/10-menu.png" width="360"> |
| `11-recetas` | <img src="antes/11-recetas.png" width="360"> | <img src="despues/11-recetas.png" width="360"> |
| `12-inventario` | <img src="antes/12-inventario.png" width="360"> | <img src="despues/12-inventario.png" width="360"> |
| `13-compras` | <img src="antes/13-compras.png" width="360"> | <img src="despues/13-compras.png" width="360"> |
| `14-finanzas`<br>Estado de resultados con IVA, base neta, costo real con faltantes, comisiones reales/estimadas, margen de contribución o «Incompleto». | <img src="antes/14-finanzas.png" width="360"> | <img src="despues/14-finanzas.png" width="360"> |
| `15-facturacion` | <img src="antes/15-facturacion.png" width="360"> | <img src="despues/15-facturacion.png" width="360"> |
| `16-clientes` | <img src="antes/16-clientes.png" width="360"> | <img src="despues/16-clientes.png" width="360"> |
| `17-usuarios` | <img src="antes/17-usuarios.png" width="360"> | <img src="despues/17-usuarios.png" width="360"> |
| `18-auditoria` | <img src="antes/18-auditoria.png" width="360"> | <img src="despues/18-auditoria.png" width="360"> |
| `19-configuracion` | <img src="antes/19-configuracion.png" width="360"> | <img src="despues/19-configuracion.png" width="360"> |
| `20-ficha-pedido` | <img src="antes/20-ficha-pedido.png" width="360"> | <img src="despues/20-ficha-pedido.png" width="360"> |
| `21-pos-configurador` | <img src="antes/21-pos-configurador.png" width="360"> | <img src="despues/21-pos-configurador.png" width="360"> |
| `22-canales-plataformas` | <img src="antes/22-canales-plataformas.png" width="360"> | <img src="despues/22-canales-plataformas.png" width="360"> |
| `23-canales-eventos` | <img src="antes/23-canales-eventos.png" width="360"> | <img src="despues/23-canales-eventos.png" width="360"> |
| `30-tablet-cocina` | <img src="antes/30-tablet-cocina.png" width="360"> | <img src="despues/30-tablet-cocina.png" width="360"> |
| `31-telefono-pos` | <img src="antes/31-telefono-pos.png" width="360"> | <img src="despues/31-telefono-pos.png" width="360"> |
| `32-telefono-caja` | <img src="antes/32-telefono-caja.png" width="360"> | <img src="despues/32-telefono-caja.png" width="360"> |
| `33-telefono-tracker-publico`<br>Tracker: recorrido ilustrado con estaciones discretas por estado REAL del servidor (se quitó la brasa que crecía con el tiempo). | <img src="antes/33-telefono-tracker-publico.png" width="360"> | <img src="despues/33-telefono-tracker-publico.png" width="360"> |
| `m-1024x768-caja` | <img src="antes/m-1024x768-caja.png" width="360"> | <img src="despues/m-1024x768-caja.png" width="360"> |
| `m-1024x768-cocina` | <img src="antes/m-1024x768-cocina.png" width="360"> | <img src="despues/m-1024x768-cocina.png" width="360"> |
| `m-1024x768-despacho` | <img src="antes/m-1024x768-despacho.png" width="360"> | <img src="despues/m-1024x768-despacho.png" width="360"> |
| `m-1024x768-facturacion` | <img src="antes/m-1024x768-facturacion.png" width="360"> | <img src="despues/m-1024x768-facturacion.png" width="360"> |
| `m-1024x768-finanzas` | <img src="antes/m-1024x768-finanzas.png" width="360"> | <img src="despues/m-1024x768-finanzas.png" width="360"> |
| `m-1024x768-inventario` | <img src="antes/m-1024x768-inventario.png" width="360"> | <img src="despues/m-1024x768-inventario.png" width="360"> |
| `m-1024x768-menu` | <img src="antes/m-1024x768-menu.png" width="360"> | <img src="despues/m-1024x768-menu.png" width="360"> |
| `m-1024x768-panel` | <img src="antes/m-1024x768-panel.png" width="360"> | <img src="despues/m-1024x768-panel.png" width="360"> |
| `m-1024x768-pedidos` | <img src="antes/m-1024x768-pedidos.png" width="360"> | <img src="despues/m-1024x768-pedidos.png" width="360"> |
| `m-1024x768-pos` | <img src="antes/m-1024x768-pos.png" width="360"> | <img src="despues/m-1024x768-pos.png" width="360"> |
| `m-1024x768-tracker-publico` | <img src="antes/m-1024x768-tracker-publico.png" width="360"> | <img src="despues/m-1024x768-tracker-publico.png" width="360"> |
| `m-1440x900-caja` | <img src="antes/m-1440x900-caja.png" width="360"> | <img src="despues/m-1440x900-caja.png" width="360"> |
| `m-1440x900-cocina` | <img src="antes/m-1440x900-cocina.png" width="360"> | <img src="despues/m-1440x900-cocina.png" width="360"> |
| `m-1440x900-despacho` | <img src="antes/m-1440x900-despacho.png" width="360"> | <img src="despues/m-1440x900-despacho.png" width="360"> |
| `m-1440x900-facturacion` | <img src="antes/m-1440x900-facturacion.png" width="360"> | <img src="despues/m-1440x900-facturacion.png" width="360"> |
| `m-1440x900-finanzas` | <img src="antes/m-1440x900-finanzas.png" width="360"> | <img src="despues/m-1440x900-finanzas.png" width="360"> |
| `m-1440x900-inventario` | <img src="antes/m-1440x900-inventario.png" width="360"> | <img src="despues/m-1440x900-inventario.png" width="360"> |
| `m-1440x900-menu` | <img src="antes/m-1440x900-menu.png" width="360"> | <img src="despues/m-1440x900-menu.png" width="360"> |
| `m-1440x900-panel` | <img src="antes/m-1440x900-panel.png" width="360"> | <img src="despues/m-1440x900-panel.png" width="360"> |
| `m-1440x900-pedidos` | <img src="antes/m-1440x900-pedidos.png" width="360"> | <img src="despues/m-1440x900-pedidos.png" width="360"> |
| `m-1440x900-pos` | <img src="antes/m-1440x900-pos.png" width="360"> | <img src="despues/m-1440x900-pos.png" width="360"> |
| `m-1440x900-tracker-publico` | <img src="antes/m-1440x900-tracker-publico.png" width="360"> | <img src="despues/m-1440x900-tracker-publico.png" width="360"> |
| `m-1600x900-caja` | <img src="antes/m-1600x900-caja.png" width="360"> | <img src="despues/m-1600x900-caja.png" width="360"> |
| `m-1600x900-cocina` | <img src="antes/m-1600x900-cocina.png" width="360"> | <img src="despues/m-1600x900-cocina.png" width="360"> |
| `m-1600x900-despacho` | <img src="antes/m-1600x900-despacho.png" width="360"> | <img src="despues/m-1600x900-despacho.png" width="360"> |
| `m-1600x900-facturacion` | <img src="antes/m-1600x900-facturacion.png" width="360"> | <img src="despues/m-1600x900-facturacion.png" width="360"> |
| `m-1600x900-finanzas` | <img src="antes/m-1600x900-finanzas.png" width="360"> | <img src="despues/m-1600x900-finanzas.png" width="360"> |
| `m-1600x900-inventario` | <img src="antes/m-1600x900-inventario.png" width="360"> | <img src="despues/m-1600x900-inventario.png" width="360"> |
| `m-1600x900-menu` | <img src="antes/m-1600x900-menu.png" width="360"> | <img src="despues/m-1600x900-menu.png" width="360"> |
| `m-1600x900-panel` | <img src="antes/m-1600x900-panel.png" width="360"> | <img src="despues/m-1600x900-panel.png" width="360"> |
| `m-1600x900-pedidos` | <img src="antes/m-1600x900-pedidos.png" width="360"> | <img src="despues/m-1600x900-pedidos.png" width="360"> |
| `m-1600x900-pos` | <img src="antes/m-1600x900-pos.png" width="360"> | <img src="despues/m-1600x900-pos.png" width="360"> |
| `m-1600x900-tracker-publico` | <img src="antes/m-1600x900-tracker-publico.png" width="360"> | <img src="despues/m-1600x900-tracker-publico.png" width="360"> |
| `m-360x780-caja` | <img src="antes/m-360x780-caja.png" width="360"> | <img src="despues/m-360x780-caja.png" width="360"> |
| `m-360x780-cocina` | <img src="antes/m-360x780-cocina.png" width="360"> | <img src="despues/m-360x780-cocina.png" width="360"> |
| `m-360x780-despacho` | <img src="antes/m-360x780-despacho.png" width="360"> | <img src="despues/m-360x780-despacho.png" width="360"> |
| `m-360x780-facturacion` | <img src="antes/m-360x780-facturacion.png" width="360"> | <img src="despues/m-360x780-facturacion.png" width="360"> |
| `m-360x780-finanzas` | <img src="antes/m-360x780-finanzas.png" width="360"> | <img src="despues/m-360x780-finanzas.png" width="360"> |
| `m-360x780-inventario` | <img src="antes/m-360x780-inventario.png" width="360"> | <img src="despues/m-360x780-inventario.png" width="360"> |
| `m-360x780-menu` | <img src="antes/m-360x780-menu.png" width="360"> | <img src="despues/m-360x780-menu.png" width="360"> |
| `m-360x780-panel` | <img src="antes/m-360x780-panel.png" width="360"> | <img src="despues/m-360x780-panel.png" width="360"> |
| `m-360x780-pedidos` | <img src="antes/m-360x780-pedidos.png" width="360"> | <img src="despues/m-360x780-pedidos.png" width="360"> |
| `m-360x780-pos` | <img src="antes/m-360x780-pos.png" width="360"> | <img src="despues/m-360x780-pos.png" width="360"> |
| `m-360x780-tracker-publico` | <img src="antes/m-360x780-tracker-publico.png" width="360"> | <img src="despues/m-360x780-tracker-publico.png" width="360"> |
| `m-390x844-caja` | <img src="antes/m-390x844-caja.png" width="360"> | <img src="despues/m-390x844-caja.png" width="360"> |
| `m-390x844-cocina` | <img src="antes/m-390x844-cocina.png" width="360"> | <img src="despues/m-390x844-cocina.png" width="360"> |
| `m-390x844-despacho` | <img src="antes/m-390x844-despacho.png" width="360"> | <img src="despues/m-390x844-despacho.png" width="360"> |
| `m-390x844-facturacion` | <img src="antes/m-390x844-facturacion.png" width="360"> | <img src="despues/m-390x844-facturacion.png" width="360"> |
| `m-390x844-finanzas` | <img src="antes/m-390x844-finanzas.png" width="360"> | <img src="despues/m-390x844-finanzas.png" width="360"> |
| `m-390x844-inventario` | <img src="antes/m-390x844-inventario.png" width="360"> | <img src="despues/m-390x844-inventario.png" width="360"> |
| `m-390x844-menu` | <img src="antes/m-390x844-menu.png" width="360"> | <img src="despues/m-390x844-menu.png" width="360"> |
| `m-390x844-panel` | <img src="antes/m-390x844-panel.png" width="360"> | <img src="despues/m-390x844-panel.png" width="360"> |
| `m-390x844-pedidos` | <img src="antes/m-390x844-pedidos.png" width="360"> | <img src="despues/m-390x844-pedidos.png" width="360"> |
| `m-390x844-pos` | <img src="antes/m-390x844-pos.png" width="360"> | <img src="despues/m-390x844-pos.png" width="360"> |
| `m-390x844-tracker-publico` | <img src="antes/m-390x844-tracker-publico.png" width="360"> | <img src="despues/m-390x844-tracker-publico.png" width="360"> |
| `m-768x1024-caja` | <img src="antes/m-768x1024-caja.png" width="360"> | <img src="despues/m-768x1024-caja.png" width="360"> |
| `m-768x1024-cocina` | <img src="antes/m-768x1024-cocina.png" width="360"> | <img src="despues/m-768x1024-cocina.png" width="360"> |
| `m-768x1024-despacho` | <img src="antes/m-768x1024-despacho.png" width="360"> | <img src="despues/m-768x1024-despacho.png" width="360"> |
| `m-768x1024-facturacion` | <img src="antes/m-768x1024-facturacion.png" width="360"> | <img src="despues/m-768x1024-facturacion.png" width="360"> |
| `m-768x1024-finanzas` | <img src="antes/m-768x1024-finanzas.png" width="360"> | <img src="despues/m-768x1024-finanzas.png" width="360"> |
| `m-768x1024-inventario` | <img src="antes/m-768x1024-inventario.png" width="360"> | <img src="despues/m-768x1024-inventario.png" width="360"> |
| `m-768x1024-menu` | <img src="antes/m-768x1024-menu.png" width="360"> | <img src="despues/m-768x1024-menu.png" width="360"> |
| `m-768x1024-panel` | <img src="antes/m-768x1024-panel.png" width="360"> | <img src="despues/m-768x1024-panel.png" width="360"> |
| `m-768x1024-pedidos` | <img src="antes/m-768x1024-pedidos.png" width="360"> | <img src="despues/m-768x1024-pedidos.png" width="360"> |
| `m-768x1024-pos` | <img src="antes/m-768x1024-pos.png" width="360"> | <img src="despues/m-768x1024-pos.png" width="360"> |
| `m-768x1024-tracker-publico` | <img src="antes/m-768x1024-tracker-publico.png" width="360"> | <img src="despues/m-768x1024-tracker-publico.png" width="360"> |

## Escenas nuevas (13)

| Escena | Captura |
|---|---|
| `40-tracker-para-llevar-en-horno` | <img src="despues/40-tracker-para-llevar-en-horno.png" width="420"> |
| `41-tracker-servir-servido` | <img src="despues/41-tracker-servir-servido.png" width="420"> |
| `42-tracker-retirar-listo` | <img src="despues/42-tracker-retirar-listo.png" width="420"> |
| `43-tracker-domicilio-en-camino` | <img src="despues/43-tracker-domicilio-en-camino.png" width="420"> |
| `44-pos-con-pedido` | <img src="despues/44-pos-con-pedido.png" width="420"> |
| `45-pago-pendiente-verificacion` | <img src="despues/45-pago-pendiente-verificacion.png" width="420"> |
| `46-cocina-con-retrasos` | <img src="despues/46-cocina-con-retrasos.png" width="420"> |
| `46b-cocina-alta-visibilidad` | <img src="despues/46b-cocina-alta-visibilidad.png" width="420"> |
| `47-permisos-cocina-sin-acceso` | <img src="despues/47-permisos-cocina-sin-acceso.png" width="420"> |
| `48-error-ingreso` | <img src="despues/48-error-ingreso.png" width="420"> |
| `49-error-validacion-pos` | <img src="despues/49-error-validacion-pos.png" width="420"> |
| `50-finanzas-vacio` | <img src="despues/50-finanzas-vacio.png" width="420"> |
| `51-inventario-mermas-vacio` | <img src="despues/51-inventario-mermas-vacio.png" width="420"> |
