# Inventario de botones por rol (generado)

Generado por `tests/e2e/botones.spec.ts` contra la base desechable E2E. Cada sección permitida se abrió con clic, se recorrieron todas sus pestañas y se abrieron y cerraron con Escape los diálogos de acciones no destructivas. Las secciones no permitidas redirigen a «sin acceso». La cantidad de botones depende de los pedidos presentes en ese momento (por ejemplo, Despacho sin pedidos listos no muestra botones).

## Acceso por rol (✓ entra · — redirige a «sin acceso»)

| Sección | propietaria | administracion | caja | cocina | despacho | consulta |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| /panel | ✓ | ✓ | — | — | — | ✓ |
| /pos | ✓ | ✓ | ✓ | — | — | — |
| /caja | ✓ | ✓ | ✓ | — | — | — |
| /pedidos | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| /cocina | ✓ | ✓ | — | ✓ | — | — |
| /despacho | ✓ | ✓ | ✓ | — | ✓ | — |
| /tracker | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| /canales | ✓ | ✓ | ✓ | — | — | — |
| /menu | ✓ | ✓ | — | — | — | — |
| /recetas | ✓ | ✓ | — | ✓ | — | ✓ |
| /inventario | ✓ | ✓ | ✓ | ✓ | — | ✓ |
| /compras | ✓ | ✓ | — | — | — | — |
| /finanzas | ✓ | ✓ | — | — | — | ✓ |
| /facturacion | ✓ | ✓ | ✓ | — | — | ✓ |
| /clientes | ✓ | ✓ | ✓ | — | — | ✓ |
| /impresion | ✓ | ✓ | ✓ | ✓ | — | — |
| /usuarios | ✓ | — | — | — | — | — |
| /auditoria | ✓ | ✓ | — | — | — | ✓ |
| /configuracion | ✓ | — | — | — | — | — |

## propietaria

| Sección | Pestañas | Botones visibles | Diálogos abiertos y cerrados (botones dentro) |
|---|---|---|---|
| /panel | Hoy, 7 días, 30 días | — | — |
| /pos | Pizzas, Complementos, Bebidas | Margarita desde $6,50, Pepperoni desde $7,50, Hawaiana desde $7,50, Vegetariana desde $7,00, Crear pedido y enviar a cocina, Pan de ajo $3,50, Gaseosa 500 ml $1,50, Agua 500 ml $1,00 | — |
| /caja | Pedidos en vivo, Turno y arqueo | Abrir turno | Abrir turno → Cerrar/Volver/Abrir turno |
| /pedidos | En curso, Hoy, Historial | — | — |
| /cocina | — | Alta visibilidad, Pantalla completa | — |
| /despacho | — | — | — |
| /tracker | — | — | — |
| /canales | WhatsApp, PedidosYa y Uber Eats, Mapeo de productos, Eventos recibidos0 | Enviar, Cliente envía captura, PY-GAS Gaseosa 500 ml, PY-MARG-M Margarita Mediana, PY-PEPP-F Pepperoni Familiar, Código sin mapear, Simular pedido entrante, Registrar manualmente (contingencia), Guardar equivalencia | — |
| /menu | — | Nuevo producto, Editar | Nuevo producto → Cerrar/Volver/Guardar producto; Editar → Cerrar/Volver/Guardar producto |
| /recetas | — | Calcular consumo y costo, Nueva receta, Agua 500 ml v1, Gaseosa 500 ml v1, Hawaiana · Familiar v1, Hawaiana · Mediana v1, Hawaiana · Personal v1, Margarita · Familiar v1, Margarita · Mediana v1, Margarita · Personal v1, Pepperoni · Familiar v1, Pepperoni · Mediana v1, Pepperoni · Personal v1, Pan de ajo v1 … (+31) | Nueva receta → Cerrar/Volver/Crear y definir fórmula |
| /inventario | Existencias, Lotes y caducidad23, Kardex, Mermas | Registrar merma, Ajuste por conteo, Nuevo insumo, Kardex, Editar | Registrar merma → Cerrar/Volver/Registrar merma; Nuevo insumo → Cerrar/Volver/Guardar insumo; Editar → Cerrar/Volver/Guardar insumo |
| /compras | Órdenes, Proveedores3 | Nuevo proveedor, Nueva orden de compra | Nuevo proveedor → Cerrar/Volver/Guardar proveedor; Nueva orden de compra → Cerrar/Agregar línea/Volver/Registrar orden |
| /finanzas | Resultado, Por pizza, Por canal, Gastos, Liquidaciones, Conciliación, Cierres de caja | Registrar gasto, Registrar liquidación de plataforma, Importar extracto bancario | Registrar gasto → Cerrar/Volver/Registrar gasto; Registrar liquidación de plataforma → Cerrar/Volver/Registrar liquidación; Importar extracto bancario → Cerrar//Volver/Importar |
| /facturacion | Comprobantes0, Ventas sin comprobante0, Emisor y SRI | Guardar, El SRI autoriza, El SRI no autoriza, El SRI devuelve el comprobante, Sin conexión con el SRI | — |
| /clientes | Clientes3, Cupones1, Campañas0 | Nuevo cliente, Nuevo cupón, Preparar campaña, Editar | Nuevo cliente → Cerrar/Volver/Guardar cliente; Nuevo cupón → Cerrar/Volver/Crear cupón; Editar → Cerrar/Volver/Guardar cliente |
| /impresion | — | Lista, Sin papel, Desconectada, Imprime sin confirmar, Todos, Cocina, Caja, Con problema, Procesar cola ahora | — |
| /usuarios | — | Crear usuario, Clave temporal, Desactivar | — |
| /auditoria | — | Todo, Sesiones, Caja, Pedidos, Facturación, Recetas, Inventario, Impresión, Usuarios, Integraciones, Configuración | — |
| /configuracion | — | Guardar cambios | — |

## administracion

| Sección | Pestañas | Botones visibles | Diálogos abiertos y cerrados (botones dentro) |
|---|---|---|---|
| /panel | Hoy, 7 días, 30 días | — | — |
| /pos | Pizzas, Complementos, Bebidas | Margarita desde $6,50, Pepperoni desde $7,50, Hawaiana desde $7,50, Vegetariana desde $7,00, Crear pedido y enviar a cocina, Pan de ajo $3,50, Gaseosa 500 ml $1,50, Agua 500 ml $1,00 | — |
| /caja | Pedidos en vivo, Turno y arqueo | Abrir turno | Abrir turno → Cerrar/Volver/Abrir turno |
| /pedidos | En curso, Hoy, Historial | — | — |
| /cocina | — | Alta visibilidad, Pantalla completa | — |
| /despacho | — | — | — |
| /tracker | — | — | — |
| /canales | WhatsApp, PedidosYa y Uber Eats, Mapeo de productos, Eventos recibidos0 | Enviar, Cliente envía captura, PY-GAS Gaseosa 500 ml, PY-MARG-M Margarita Mediana, PY-PEPP-F Pepperoni Familiar, Código sin mapear, Simular pedido entrante, Registrar manualmente (contingencia), Guardar equivalencia | — |
| /menu | — | Nuevo producto, Editar | Nuevo producto → Cerrar/Volver/Guardar producto; Editar → Cerrar/Volver/Guardar producto |
| /recetas | — | Calcular consumo y costo, Agua 500 ml v1, Gaseosa 500 ml v1, Hawaiana · Familiar v1, Hawaiana · Mediana v1, Hawaiana · Personal v1, Margarita · Familiar v1, Margarita · Mediana v1, Margarita · Personal v1, Pepperoni · Familiar v1, Pepperoni · Mediana v1, Pepperoni · Personal v1, Pan de ajo v1, Vegetariana · Familiar v1 … (+29) | — |
| /inventario | Existencias, Lotes y caducidad23, Kardex, Mermas | Registrar merma, Ajuste por conteo, Nuevo insumo, Kardex, Editar | Registrar merma → Cerrar/Volver/Registrar merma; Nuevo insumo → Cerrar/Volver/Guardar insumo; Editar → Cerrar/Volver/Guardar insumo |
| /compras | Órdenes, Proveedores3 | Nuevo proveedor, Nueva orden de compra | Nuevo proveedor → Cerrar/Volver/Guardar proveedor; Nueva orden de compra → Cerrar/Agregar línea/Volver/Registrar orden |
| /finanzas | Resultado, Por pizza, Por canal, Gastos, Liquidaciones, Conciliación, Cierres de caja | Registrar gasto, Registrar liquidación de plataforma, Importar extracto bancario | Registrar gasto → Cerrar/Volver/Registrar gasto; Registrar liquidación de plataforma → Cerrar/Volver/Registrar liquidación; Importar extracto bancario → Cerrar//Volver/Importar |
| /facturacion | Comprobantes0, Ventas sin comprobante0, Emisor y SRI | El SRI autoriza, El SRI no autoriza, El SRI devuelve el comprobante, Sin conexión con el SRI | — |
| /clientes | Clientes3, Cupones1, Campañas0 | Nuevo cliente, Nuevo cupón, Preparar campaña, Editar | Nuevo cliente → Cerrar/Volver/Guardar cliente; Nuevo cupón → Cerrar/Volver/Crear cupón; Editar → Cerrar/Volver/Guardar cliente |
| /impresion | — | Lista, Sin papel, Desconectada, Imprime sin confirmar, Todos, Cocina, Caja, Con problema, Procesar cola ahora | — |
| /auditoria | — | Todo, Sesiones, Caja, Pedidos, Facturación, Recetas, Inventario, Impresión, Usuarios, Integraciones, Configuración | — |

## caja

| Sección | Pestañas | Botones visibles | Diálogos abiertos y cerrados (botones dentro) |
|---|---|---|---|
| /pos | Pizzas, Complementos, Bebidas | Margarita desde $6,50, Pepperoni desde $7,50, Hawaiana desde $7,50, Vegetariana desde $7,00, Crear pedido y enviar a cocina, Pan de ajo $3,50, Gaseosa 500 ml $1,50, Agua 500 ml $1,00 | — |
| /caja | Pedidos en vivo, Turno y arqueo | Abrir turno | Abrir turno → Cerrar/Volver/Abrir turno |
| /pedidos | En curso, Hoy, Historial | — | — |
| /despacho | — | — | — |
| /tracker | — | — | — |
| /canales | WhatsApp, PedidosYa y Uber Eats, Mapeo de productos, Eventos recibidos0 | Enviar, Cliente envía captura, PY-GAS Gaseosa 500 ml, PY-MARG-M Margarita Mediana, PY-PEPP-F Pepperoni Familiar, Código sin mapear, Simular pedido entrante, Registrar manualmente (contingencia) | — |
| /inventario | Existencias, Lotes y caducidad23, Kardex, Mermas | Kardex | — |
| /facturacion | Comprobantes0, Ventas sin comprobante0, Emisor y SRI | El SRI autoriza, El SRI no autoriza, El SRI devuelve el comprobante, Sin conexión con el SRI | — |
| /clientes | Clientes3, Cupones1, Campañas0 | Nuevo cliente, Editar | Nuevo cliente → Cerrar/Volver/Guardar cliente; Editar → Cerrar/Volver/Guardar cliente |
| /impresion | — | Todos, Cocina, Caja, Con problema, Procesar cola ahora | — |

## cocina

| Sección | Pestañas | Botones visibles | Diálogos abiertos y cerrados (botones dentro) |
|---|---|---|---|
| /pedidos | En curso, Hoy, Historial | — | — |
| /cocina | — | Alta visibilidad, Pantalla completa | — |
| /tracker | — | — | — |
| /recetas | — | Calcular consumo y costo, Agua 500 ml v1, Gaseosa 500 ml v1, Hawaiana · Familiar v1, Hawaiana · Mediana v1, Hawaiana · Personal v1, Margarita · Familiar v1, Margarita · Mediana v1, Margarita · Personal v1, Pepperoni · Familiar v1, Pepperoni · Mediana v1, Pepperoni · Personal v1, Pan de ajo v1, Vegetariana · Familiar v1 … (+29) | — |
| /inventario | Existencias, Lotes y caducidad23, Kardex, Mermas | Registrar merma, Kardex | Registrar merma → Cerrar/Volver/Registrar merma |
| /impresion | — | Todos, Cocina, Caja, Con problema, Procesar cola ahora | — |

## despacho

| Sección | Pestañas | Botones visibles | Diálogos abiertos y cerrados (botones dentro) |
|---|---|---|---|
| /pedidos | En curso, Hoy, Historial | — | — |
| /despacho | — | — | — |
| /tracker | — | — | — |

## consulta

| Sección | Pestañas | Botones visibles | Diálogos abiertos y cerrados (botones dentro) |
|---|---|---|---|
| /panel | Hoy, 7 días, 30 días | — | — |
| /pedidos | En curso, Hoy, Historial | — | — |
| /tracker | — | — | — |
| /recetas | — | Calcular consumo y costo, Agua 500 ml v1, Gaseosa 500 ml v1, Hawaiana · Familiar v1, Hawaiana · Mediana v1, Hawaiana · Personal v1, Margarita · Familiar v1, Margarita · Mediana v1, Margarita · Personal v1, Pepperoni · Familiar v1, Pepperoni · Mediana v1, Pepperoni · Personal v1, Pan de ajo v1, Vegetariana · Familiar v1 … (+29) | — |
| /inventario | Existencias, Lotes y caducidad23, Kardex, Mermas | Kardex | — |
| /finanzas | Resultado, Por pizza, Por canal, Gastos, Liquidaciones, Conciliación, Cierres de caja | — | — |
| /facturacion | Comprobantes0, Ventas sin comprobante0, Emisor y SRI | El SRI autoriza, El SRI no autoriza, El SRI devuelve el comprobante, Sin conexión con el SRI | — |
| /clientes | Clientes3, Cupones1, Campañas0 | — | — |
| /auditoria | — | Todo, Sesiones, Caja, Pedidos, Facturación, Recetas, Inventario, Impresión, Usuarios, Integraciones, Configuración | — |
