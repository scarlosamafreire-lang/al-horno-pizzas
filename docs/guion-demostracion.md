# Guion de demostración para la propietaria (AHP-004 §9)

Recorrido de unos 30 minutos por los 12 pasos que pide la directiva. Todos los datos son **ficticios**: el menú, los precios, los costos, los clientes, los bancos y las cuentas de usuario son de demostración y no representan al negocio. La factura es **simulada**: no se transmite nada al SRI.

## Antes de la reunión

1. **Elegir dónde mostrarlo.**
   - **Local (recomendado mientras la previsualización tenga la versión anterior):** `npm run db:reset -- --confirmar=al_horno_dev` y `npm run dev`. Se abre en `http://localhost:3000`.
   - **Previsualización de Render:** hoy tiene la versión de AHP-003.1. Las funciones de AHP-004 (modificación de pedidos, devoluciones, arqueo por denominaciones, reportes y carga de datos) solo aparecen allí **después** de que Dirección autorice el despliegue (ver `docs/directiva-ahp-004.md`).
2. **Cargar el escenario.** No es un botón de la aplicación ni un enlace público: es una herramienta de línea de comandos que **solo agrega** datos ficticios a través de la API, con las cuentas de demostración. No borra nada.
   ```bash
   AHP_ESCENARIO_DEMO=si npx tsx scripts/escenario-demo.ts
   ```
   Se niega a correr si falta `AHP_ESCENARIO_DEMO=si`, si el servidor no se declara ambiente de demostración o si las cuentas ficticias no responden. Para Render hace falta además `AHP_URL` y `AHP_CLAVE_DEMO` en el entorno (nunca en el chat ni en un archivo).
3. **Qué deja el escenario:** tres ventas cerradas (para llevar, servir con factura simulada, retirar), un pedido en horno con una modificación que cocina aún no confirma, un pedido sin cobrar, dos pedidos de WhatsApp (uno esperando verificación bancaria y otro verificado), un PedidosYa por aceptar y un Uber Eats con un producto sin mapear (solo si los simuladores están encendidos en ese servidor; si no, el paso se omite con aviso), una devolución parcial con reembolso y un gasto. El turno de caja queda abierto.
4. **Ventanas:** una con **Caja** (cuenta `caja`), otra con **Cocina** (con la misma cuenta `caja`: en Al Horno cocina no tiene pantalla, solo la impresora de comandas, y es caja quien marca «Al horno» y «Listo»; la cuenta `cocina` sigue disponible si algún día se instala una pantalla) y otra con la cuenta `propietaria`. Si hay una segunda pantalla, poner allí Cocina en «Pantalla completa».

> Si se prefiere empezar desde cero en el paso 1, se puede omitir el escenario después de reiniciar la base: el turno se abre en el paso 1 y los pedidos se crean en vivo.

## Recorrido

| Paso | Dónde | Qué se hace | Qué mirar |
|---|---|---|---|
| 1. Abrir caja | Caja | «Abrir turno» con un fondo de $50,00. | El turno muestra fondo, ventas por forma de pago y transferencias por verificar **aparte** del efectivo. |
| 2. Crear y personalizar una pizza | Vender | Pepperoni familiar, masa delgada, con «Queso extra»; agregar una bebida. Elegir canal **Mostrador** y modalidad **Para servir, mesa 3**. | Precio con IVA en vivo; disponibilidad según insumos (un producto sin stock aparece agotado). |
| 3. Cobrar | Ficha del pedido | «Cobrar», efectivo, monto recibido mayor que el total (por ejemplo $40,00). | Vuelto calculado; estado de pago «Pagado» separado del estado de preparación. |
| 4. Cocina lo recibe sola | Cocina | No se toca nada: aparece la tarjeta con mesa y modalidad, y sale la comanda en la impresora de cocina (simulada). | La tarjeta llega en vivo, sin recargar. El cronómetro marca el rango estimado de 10–25 minutos. |
| 5. Modificación controlada | Ficha del pedido → «Modificar pedido» (antes de que cocina marque «Listo» y antes de facturar) | Agregar una gaseosa con el motivo «El cliente pide otra bebida». | Se recotiza y queda la diferencia por cobrar. En Cocina aparece el aviso **Pedido modificado** con «+ Agregar» y el botón «Listo» se bloquea hasta pulsar **Enterado**. La ficha guarda la versión anterior y la nueva. |
| 6. Preparación y despacho | Cocina, Caja | «Al horno», «Listo». Cobrar la diferencia de la bebida. Para un pedido a domicilio de WhatsApp: verificar la transferencia en Caja y, cuando esté listo, despacharlo en Despacho. | La transferencia **no** se confirma con una captura: caja registra banco, referencia, fecha y monto. |
| 7. Tracker | Ficha → «Enlace de seguimiento» | Abrir el enlace en un teléfono o en una ventana privada. | Muestra solo número, estado y tiempo estimado, sin datos personales. Cambia en vivo cuando cocina avanza. |
| 8. Entrega | Caja o Despacho | «Servir en mesa» para la mesa; para el domicilio, «Entregar al repartidor» y luego confirmar la entrega con la evidencia (quién recibió). | El pedido pasa a finalizado y sale de las colas activas. |
| 9. Descuento de insumos | Inventario → Kardex | Buscar mozzarella o masa. | Cada pedido consume según su receta aprobada: lote, cantidad y costo. La bebida añadida en el paso 5 consumió solo lo añadido. La devolución del escenario **no** devolvió insumos al inventario: quedó como merma. |
| 10. Actualización financiera | Finanzas | Ver el día. | Ventas = solo pedidos finalizados. Devoluciones restan. Costo de insumos, comisiones de plataformas y gastos aparte. Las utilidades se presentan como **estimadas**, nunca como resultado contable. |
| 11. Documento tributario simulado | Ficha → «Factura» | Consumidor final o cliente identificado ficticio. | RIDE con la banda «SIN VALIDEZ TRIBUTARIA» en cada página. No hay transmisión al SRI. |
| 12. Reportes | Reportes | Ventas por canal del día; exportar a Excel y a PDF. Cerrar caja con conteo por billetes y monedas. | Los reportes salen de la base, con filtros, fecha, responsable y la marca DEMOSTRACIÓN. Un reporte al que le faltan datos lo dice en vez de rellenar con ceros. El cierre muestra la diferencia de efectivo y el lote de tarjeta. |

## Cierre y preguntas para la propietaria

- **Carga de datos (opcional, 5 minutos):** en «Carga de datos» bajar la plantilla de insumos, mostrar las instrucciones y la vista previa con un archivo que tenga un error. Explicar que sus datos reales se cargan en el ambiente del negocio, no en esta demostración.
- **Qué necesitamos de ella:** menú y precios reales, recetas, costos de insumos, comisiones de sus contratos con las plataformas, bancos donde recibe transferencias, datos del RUC y logo. La lista «Antes de operar» de la pantalla Carga de datos muestra lo que falta.
- **Qué no se hizo y por qué:** no hay factura real (falta firma electrónica y verificación del RUC), no hay WhatsApp Business, PedidosYa ni Uber Eats conectados (requieren contratos y autorización), y la plataforma no está publicada comercialmente.

## Si algo falla durante la reunión

- **No llega la tarjeta a cocina:** el indicador «Conectado en vivo» de Cocina debe estar verde. Si dice «Reconectando», esperar unos segundos; la pantalla se pone al día sola.
- **La impresora simulada marca error:** en Impresoras se ve el trabajo con error y se reintenta. Es parte de la contingencia, se puede mostrar.
- **Una acción pide la contraseña otra vez:** los reembolsos y las cargas de datos piden confirmar la contraseña. Es intencional.
